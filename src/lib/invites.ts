// Calendar invitations for Cherng Scholars: after a Cherng schedule is approved, the
// coordinator downloads an .ics file of the scholar's upcoming clinic sessions and sends it
// with a short email. Event UIDs are stable per scholar, date and half, so a later file
// updates the same events, and sessions dropped since the last version go out as cancelled.
// Pure functions only.
import { CLINICS, clinicLines } from '../data/clinics';
import { isRealProvider, type ISODate, type SchedRow } from './rotators';

/** Usual session hours (24h). AM sessions start at 8:00, PM at 1:00. */
export const SESSION_HOURS = { am: ['08:00', '12:00'], pm: ['13:00', '17:00'] } as const;
const TZID = 'America/Los_Angeles';

export interface SessionEvent {
  uid: string;
  date: ISODate;
  half: 'am' | 'pm' | 'day';
  start: string; // "08:00"
  end: string;
  provider: string;
  loc: string;
}

/** The clinic's full name, and "name, address" for the calendar's location field. */
export const locName = (loc: string) => CLINICS[loc]?.name ?? loc;
export const locWithAddress = (loc: string) => (CLINICS[loc] ? `${CLINICS[loc].name}, ${CLINICS[loc].address}` : loc);
const drName = (p: string) => (p.startsWith('Dr.') ? p : `Dr. ${p}`);
const bookable = (p?: string): p is string => isRealProvider(p) && !p.startsWith('__');

/** One event per session; a full day with the same preceptor and place is one event. */
export function sessionEvents(grid: SchedRow[], rotatorId: string | number): SessionEvent[] {
  const out: SessionEvent[] = [];
  const uid = (date: string, half: string) => `cherng-${rotatorId}-${date}-${half}@uclacewm.github.io`;
  for (const g of [...grid].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!g.date || (g.dayType && g.dayType !== 'clinical')) continue;
    const am = bookable(g.am), pm = bookable(g.pm);
    if (am && pm && g.am === g.pm && (g.amLoc || '') === (g.pmLoc || '')) {
      out.push({ uid: uid(g.date, 'day'), date: g.date, half: 'day', start: SESSION_HOURS.am[0], end: SESSION_HOURS.pm[1], provider: g.am!, loc: g.amLoc || '' });
      continue;
    }
    if (am) out.push({ uid: uid(g.date, 'am'), date: g.date, half: 'am', start: SESSION_HOURS.am[0], end: SESSION_HOURS.am[1], provider: g.am!, loc: g.amLoc || '' });
    if (pm) out.push({ uid: uid(g.date, 'pm'), date: g.date, half: 'pm', start: SESSION_HOURS.pm[0], end: SESSION_HOURS.pm[1], provider: g.pm!, loc: g.pmLoc || '' });
  }
  return out;
}

export interface InviteChanges { added: SessionEvent[]; changed: SessionEvent[]; removed: SessionEvent[] }

/** What changed from the previous approved version (upcoming sessions only). */
export function inviteChanges(prev: SessionEvent[] | null, next: SessionEvent[], today: ISODate): InviteChanges {
  const up = (e: SessionEvent) => e.date >= today;
  if (!prev) return { added: next.filter(up), changed: [], removed: [] };
  const before = new Map(prev.map(e => [e.uid, e]));
  const after = new Map(next.map(e => [e.uid, e]));
  return {
    added: next.filter(e => up(e) && !before.has(e.uid)),
    changed: next.filter(e => up(e) && before.has(e.uid) && (before.get(e.uid)!.provider !== e.provider || before.get(e.uid)!.loc !== e.loc)),
    removed: prev.filter(e => up(e) && !after.has(e.uid)),
  };
}

// ---------- .ics ----------
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const local = (date: ISODate, hm: string) => `${date.replace(/-/g, '')}T${hm.replace(':', '')}00`;

/** Folds lines longer than 75 octets, as the calendar format requires. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes.encode(cur + ch).length > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', `TZID:${TZID}`,
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0800', 'TZOFFSETTO:-0700', 'TZNAME:PDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0700', 'TZOFFSETTO:-0800', 'TZNAME:PST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
  'END:VTIMEZONE',
];

/**
 * The calendar file: every upcoming session, plus sessions removed since the last version
 * marked cancelled. `sequence` should grow with each version so calendars take the update.
 */
export function icsFile(opts: { events: SessionEvent[]; removed: SessionEvent[]; sequence: number; now: Date; today: ISODate; pagers?: Record<string, string> }): string {
  const { events, removed, sequence, now, today, pagers = {} } = opts;
  const vevent = (e: SessionEvent, cancelled: boolean) => [
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `SEQUENCE:${sequence}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;TZID=${TZID}:${local(e.date, e.start)}`,
    `DTEND;TZID=${TZID}:${local(e.date, e.end)}`,
    `SUMMARY:${esc((cancelled ? 'Cancelled: ' : '') + `Cherng clinical training with ${drName(e.provider)}`)}`,
    ...(e.loc ? [`LOCATION:${esc(locWithAddress(e.loc))}`] : []),
    `DESCRIPTION:${esc(cancelled
      ? 'This clinical training session was removed from your schedule.'
      : [`Cherng Scholar clinical training`, `Preceptor: ${drName(e.provider)}`,
        ...(CLINICS[e.loc] ? ['', CLINICS[e.loc].name, ...clinicLines(CLINICS[e.loc], pagers[e.loc])] : e.loc ? [`Location: ${e.loc}`] : [])].join('\n'))}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
    'END:VEVENT',
  ];
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UCLA CEWM//Rotation Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Cherng clinical training', `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE,
    ...events.filter(e => e.date >= today).flatMap(e => vevent(e, false)),
    ...removed.filter(e => e.date >= today).flatMap(e => vevent(e, true)),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** "cherng-sessions-tian-v2.ics" */
export function icsFileName(name: string, version: number): string {
  const last = name.split(',')[0].trim().split(/\s+/).slice(-1)[0] || 'scholar';
  return `cherng-sessions-${last.toLowerCase().replace(/[^a-z0-9]+/g, '')}-v${version}.ics`;
}

// ---------- email ----------
const longDay = (iso: ISODate) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const hours = (e: SessionEvent) => (e.half === 'day' ? '8:00 AM–5:00 PM' : e.half === 'am' ? '8:00 AM–12:00 PM' : '1:00–5:00 PM');
const line = (e: SessionEvent) => `• ${longDay(e.date)}, ${hours(e)}: ${drName(e.provider)}${e.loc ? `, ${CLINICS[e.loc]?.short ?? e.loc}` : ''}`;

/** Email to send with the file. First version: the full list; later versions lead with what changed. */
export function inviteEmail(opts: { name: string; events: SessionEvent[]; changes: InviteChanges; version: number; today: ISODate; from: string; pagers?: Record<string, string> }): { subject: string; body: string } {
  const { name, events, changes, version, today, from, pagers = {} } = opts;
  const first = name.split(',')[0].replace(/\(.*?\)/g, ' ').trim().split(/\s+/)[0] || name;
  const upcoming = events.filter(e => e.date >= today);
  const subject = version > 1 ? 'Updated Cherng Scholar clinical training schedule' : 'Your Cherng Scholar clinical training schedule';
  const parts = [`Dear ${first},`, ''];
  if (version > 1) {
    parts.push('Your clinical training schedule has been updated. Changes:');
    if (changes.added.length) parts.push('', 'Added:', ...changes.added.map(line));
    if (changes.changed.length) parts.push('', 'Changed:', ...changes.changed.map(line));
    if (changes.removed.length) parts.push('', 'Removed:', ...changes.removed.map(line));
    if (!changes.added.length && !changes.changed.length && !changes.removed.length) parts.push('No changes to your upcoming sessions.');
    parts.push('');
  } else {
    parts.push('Here is your clinical training schedule for the Cherng Scholar program.', '');
  }
  parts.push(`Upcoming sessions (${upcoming.length}):`, ...(upcoming.length ? upcoming.map(line) : ['• None scheduled']), '');
  const sites = [...new Set([...upcoming, ...changes.removed].map(e => e.loc))].filter(l => CLINICS[l]);
  if (sites.length) parts.push('Locations:', '', ...sites.flatMap(l => [CLINICS[l].name, ...clinicLines(CLINICS[l], pagers[l]), '']));
  parts.push(
    'The attached calendar file (.ics) adds these sessions to your calendar: open it, or import it into Outlook, Google or Apple Calendar.'
    + (version > 1 ? ' It updates the sessions from the earlier file, and removed sessions show as cancelled.' : ''),
    '',
    'Workshop and case review dates are on the Cherng Scholar Curriculum & Calendar page: https://uclacewm.github.io/rotations/#/cherngscholars',
    '',
    'Please let me know if you have any questions.',
    '',
    'Best,',
    from.trim() || '[Your Name]',
  );
  return { subject, body: parts.join('\n') };
}

/** Inpatient sites among these sessions that have no pager number yet. */
export function missingPagers(events: SessionEvent[], pagers: Record<string, string>, today: ISODate): string[] {
  return [...new Set(events.filter(e => e.date >= today && CLINICS[e.loc]?.pager && !pagers[e.loc]?.trim()).map(e => e.loc))];
}
