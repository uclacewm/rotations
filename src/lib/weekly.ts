// Weekly preceptor calendar and email. Pure; ported from public/legacy/js/planner-app.js
// (getAllWeeksAcrossGrids, collectWeekData, renderSharedCalTable/provChip, buildWeeklyEmail).
import { LOC_OVERRIDES, PROVIDER_EMAILS, WEEKLY_CC } from '../data/contacts';
import { UCLA_HOLIDAYS } from '../data/holidays';
import { MULTI_OK } from '../data/scheduling';
import { SCHEDULE, DAYS, type Day, type Tier } from './providers';
import { rotatorTypeLabel, sessionDates, todayISO, type CherngMap, type ISODate, type Rotator, type SchedEntry } from './rotators';

// ---------- dates ----------
const toDate = (iso: ISODate) => new Date(iso + 'T00:00:00');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function addDays(iso: ISODate, n: number): ISODate {
  const d = toDate(iso); d.setDate(d.getDate() + n);
  return todayISO(d);
}
/** Monday of the week containing the date. */
export function mondayOf(iso: ISODate): ISODate {
  const dow = toDate(iso).getDay();
  return addDays(iso, -(dow === 0 ? 6 : dow - 1));
}
export function weekDates(monday: ISODate): ISODate[] {
  return [0, 1, 2, 3, 4].map(i => addDays(monday, i));
}
/** "Dec 7 – Dec 11, 2026" */
export function weekOptionLabel(monday: ISODate): string {
  const m = toDate(monday), f = toDate(addDays(monday, 4));
  return `${MONTHS[m.getMonth()]} ${m.getDate()} – ${MONTHS[f.getMonth()]} ${f.getDate()}, ${f.getFullYear()}`;
}
/** "12/7/26 – 12/11/26" */
export function weekRangeShort(monday: ISODate): string {
  const f = (iso: ISODate) => { const d = toDate(iso); return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`; };
  return `${f(monday)} – ${f(addDays(monday, 4))}`;
}
/** "12/7" */
export const monthDay = (iso: ISODate) => { const d = toDate(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };

export const holidayName = (iso: ISODate): string | undefined => UCLA_HOLIDAYS[iso];

function weekdaysBetween(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const dow = toDate(d).getDay();
    if (dow !== 0 && dow !== 6) out.push(d);
    if (out.length > 1000) break; // bad data guard
  }
  return out;
}

/**
 * Whether a rotator is on a date: their specific dates (scattered rotators), else their date
 * ranges, else start–end. One rule for the week list, the calendar and the email.
 */
export function rotatorOn(r: Rotator, d: ISODate): boolean {
  const days = sessionDates(r);
  if (days) return days.includes(d);
  if (r.dateRanges?.length) return r.dateRanges.some(({ start, end }) => d >= start && d <= end);
  return !!(r.start && r.end && d >= r.start && d <= r.end);
}

/** Every Monday on which any rotator has a day. */
export function rotatorWeeks(rotators: Rotator[]): ISODate[] {
  const weeks = new Set<ISODate>();
  for (const r of rotators) {
    const days = sessionDates(r);
    if (days) days.forEach(d => weeks.add(mondayOf(d)));
    else if (r.dateRanges?.length) r.dateRanges.forEach(({ start, end }) => weekdaysBetween(start, end).forEach(d => weeks.add(mondayOf(d))));
    else if (r.start && r.end) weekdaysBetween(r.start, r.end).forEach(d => weeks.add(mondayOf(d)));
  }
  return [...weeks].sort();
}

/** Monday of the week after the date's week. */
export const nextMonday = (iso: ISODate) => addDays(mondayOf(iso), 7);

/**
 * The week to send: the email goes out before the week (Thu/Fri), so next week, or the first
 * later week with rotators; the last week once all are past.
 */
export function defaultWeek(weeks: ISODate[], today: ISODate): ISODate {
  const next = nextMonday(today);
  return weeks.find(w => w >= next) ?? weeks[weeks.length - 1] ?? '';
}

// ---------- calendar ----------
export interface DayInfo { dayType: string; am: string; pm: string; amLoc?: string; pmLoc?: string }
export interface WeekRow { rotId: string; rotName: string; rotType: string; /** "GI Fellow", "MS4"… */ rotLabel?: string; days: Record<ISODate, DayInfo | null> }

/** The rotator's days in the week. Cherng scholars come only on their session dates (approved, or listed), not every day of the year. */
function activeDatesInWeek(r: Rotator, dates: ISODate[], cherng: CherngMap): Set<ISODate> {
  if (r.type === 'cherng') return new Set(dates.filter(d => r.dates?.includes(d) || !!cherng[`${r.id}:${d}`]));
  return new Set(dates.filter(d => rotatorOn(r, d)));
}

/** Only approved schedules: what preceptors are sent. */
export const approvedOnly = (history: SchedEntry[]) => history.filter(h => h.approved);

const DOW: Day[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
function dayKey(iso: ISODate): Day | undefined {
  const dow = toDate(iso).getDay();
  return dow >= 1 && dow <= 5 ? DOW[dow - 1] : undefined;
}

/** First template entry for a provider (Monday first), as the legacy lookup did. */
export function providerInfo(name: string): { cred: string; tier: Tier; loc: string } | null {
  for (const d of DAYS) {
    const p = SCHEDULE[d].find(x => x.name === name);
    if (p) return { cred: p.cred, tier: p.tier, loc: p.loc };
  }
  return null;
}

/** Location of a provider on a date: that weekday's template, else their usual location. */
export function providerLoc(name: string, iso: ISODate): string {
  if (!name || name.startsWith('__')) return '';
  const day = dayKey(iso);
  const p = day ? SCHEDULE[day].find(x => x.name === name) : undefined;
  return p?.loc || LOC_OVERRIDES[name] || providerInfo(name)?.loc || '';
}

/**
 * One row per rotator active in the week. Each day comes from the rotator's
 * newest saved schedule, then Cherng pre-assignments, else "not built yet" (TBD).
 * (Legacy also showed unsaved Draft Schedule edits; React can't see those.)
 */
export function collectWeek(monday: ISODate, rotators: Rotator[], history: SchedEntry[], cherng: CherngMap): WeekRow[] {
  const dates = weekDates(monday);
  const saved = new Map<string, DayInfo>();
  // An entry saved without a rotator id is matched by name
  const idOf = (h: SchedEntry) => String(h.rotatorId ?? rotators.find(r => r.name === h.rotatorName)?.id ?? '');
  for (const h of history) { // newest first: first match wins
    const grid = h.ms4Grid || h.resGrid;
    if (!grid) continue;
    for (const row of grid) {
      if (!row.date) continue;
      const k = `${idOf(h)}:${row.date}`;
      if (saved.has(k)) continue;
      saved.set(k, {
        dayType: row.dayType || 'clinical', am: row.am || '', pm: row.pm || '',
        amLoc: row.amLoc || providerLoc(row.am || '', row.date), pmLoc: row.pmLoc || providerLoc(row.pm || '', row.date),
      });
    }
  }
  const rows: WeekRow[] = [];
  for (const r of rotators) {
    const id = String(r.id);
    const active = activeDatesInWeek(r, dates, cherng);
    if (!active.size) continue;
    // (Scholars' sessions carry their own AM/PM providers, so their per-date half-day settings don't lock a half.)
    const locks = new Map(r.type === 'cherng' ? [] : (r.dateSessions ?? []).filter(s => s.date && s.session).map(s => [s.date, s.session!.toLowerCase()]));
    const days: Record<ISODate, DayInfo | null> = {};
    for (const d of dates) {
      if (!active.has(d)) { days[d] = null; continue; }
      const k = `${id}:${d}`;
      let info: DayInfo = saved.get(k)
        ?? (cherng[k] ? {
          dayType: 'clinical', am: cherng[k].am || '', pm: cherng[k].pm || '',
          amLoc: cherng[k].amLoc || providerLoc(cherng[k].am || '', d), pmLoc: cherng[k].pmLoc || providerLoc(cherng[k].pm || '', d),
        } : { dayType: 'unbuilt', am: '', pm: '' });
      // A date limited to one half-day always shows the other half as unavailable.
      const lock = locks.get(d);
      if (lock && !['online', 'jeopardy', 'sick'].includes(info.dayType)) {
        if (lock === 'pm') info = { ...info, am: '__locked__' };
        if (lock === 'am') info = { ...info, pm: '__locked__' };
      }
      days[d] = info;
    }
    rows.push({ rotId: id, rotName: r.name || '', rotType: r.type || 'ms4', rotLabel: rotatorTypeLabel(r.type || 'ms4', r.specialty), days });
  }
  return rows;
}

const NOT_PROVIDERS = new Set(['', 'Online Curriculum', '__out__', '__conflict__', '__locked__', '__blocked__']);

/**
 * Preceptors with two or more rotators on the same day, by date (the one-rotator-per-preceptor-
 * per-day rule; Dr. Ka-Kit Hui and Dr. Ma excepted). AM and PM with the same rotator is fine.
 */
export function doubleBookedDays(rows: WeekRow[]): Map<string, ISODate[]> {
  const who = new Map<string, Set<string>>(); // "date|name" → rotator ids
  for (const r of rows) for (const [d, info] of Object.entries(r.days)) {
    if (!info || info.dayType !== 'clinical') continue;
    for (const v of [info.am, info.pm]) if (!NOT_PROVIDERS.has(v) && !MULTI_OK.has(v)) {
      const k = `${d}|${v}`;
      (who.get(k) ?? who.set(k, new Set()).get(k)!).add(r.rotId);
    }
  }
  const out = new Map<string, ISODate[]>();
  for (const [k, ids] of who) if (ids.size >= 2) { const [d, v] = k.split('|'); out.set(v, [...(out.get(v) ?? []), d].sort()); }
  return out;
}
/** Preceptors with two rotators on some day of the week (marked ⚠️ in the calendar). */
export const doubleBooked = (rows: WeekRow[]): Set<string> => new Set(doubleBookedDays(rows).keys());

export function locAbbr(loc: string): string {
  if (!loc) return '';
  if (loc.includes('Westlake')) return 'WLV';
  if (loc.includes('Westwood') || loc.includes('WW Ext') || loc.includes('WWX')) return 'WW';
  if (loc.includes('SMMC')) return 'SMMC';
  if (loc.includes('RRUMC')) return 'RRUMC';
  if (loc.includes('Inpatient')) return 'Inpt';
  if (loc.includes('Torrance')) return 'Torrance';
  if (loc.includes('CSC')) return 'CSC';
  return 'SM';
}

export type Chip =
  | { kind: 'dash' }
  | { kind: 'tbd' }
  | { kind: 'blocked' }
  | { kind: 'online' }
  | { kind: 'provider'; name: string; cred: string; tier: string; loc: string; fullLoc: string; doubleBooked: boolean };

/** How one half-day cell shows. (Legacy: provChip.) */
export function chipFor(val: string, rotType: string, loc: string, booked: Set<string>): Chip {
  if (val === '__locked__' || val === '__out__' || val === '__conflict__') return { kind: 'dash' };
  if (!val) return rotType === 'cherng' ? { kind: 'dash' } : { kind: 'tbd' }; // Cherng schedules are fixed
  if (val === '__blocked__') return { kind: 'blocked' };
  if (val === 'Online Curriculum') return { kind: 'online' };
  const p = providerInfo(val);
  const fullLoc = loc || p?.loc || '';
  return { kind: 'provider', name: val, cred: p?.cred ?? '', tier: p?.tier ?? 'md', loc: locAbbr(fullLoc), fullLoc, doubleBooked: booked.has(val) };
}

export type Cell =
  | { kind: 'none' }
  | { kind: 'online' | 'jeopardy' | 'sick' | 'blocked' }
  | { kind: 'clinical'; both: Chip | null; am: Chip; pm: Chip };

export function cellFor(info: DayInfo | null, rotType: string, booked: Set<string>): Cell {
  if (!info) return { kind: 'none' };
  if (info.dayType === 'online' || info.dayType === 'jeopardy' || info.dayType === 'sick' || info.dayType === 'blocked') return { kind: info.dayType };
  const am = chipFor(info.am, rotType, info.amLoc || '', booked);
  const pm = chipFor(info.pm, rotType, info.pmLoc || '', booked);
  const same = !!info.am && info.am === info.pm && info.am !== '__out__' && info.am !== '__conflict__' && (info.amLoc || '') === (info.pmLoc || '');
  return { kind: 'clinical', both: same ? am : null, am, pm };
}

// ---------- email ----------
/** Rotators on the email: listed dates in the week, or a start–end overlapping it. */
export function emailRotators(rotators: Rotator[], monday: ISODate, cherng: CherngMap = {}): Rotator[] {
  const dates = weekDates(monday);
  return rotators.filter(r => activeDatesInWeek(r, dates, cherng).size > 0);
}

/** "MD, UCLA IM PGY2" style label. (Legacy: rotatorLabel.) */
export function rotatorLabel(r: Rotator): string {
  const t = (r.type || '').toLowerCase();
  const degree = r.degree || '';
  const affil = (r.affiliation as string) || r.affil || '';
  const specialty = r.specialty || '';
  const year = r.trainingYear || (r.training_year as string) || '';
  const join = (parts: string[], sep: string) => parts.filter(Boolean).join(sep);
  if (t === 'ms4') return join([degree, 'UCLA MS4'], ', ');
  if (t === 'resident') return join([degree, join([specialty, year], ' ')], ', ');
  if (t === 'fellow' || t === 'hpm') return join([degree, join([affil || 'UCLA', specialty.replace(/\s*fellow(ship)?$/i, ''), 'Fellow'], ' ')], ', ');
  if (t === 'cherng') return join([degree, 'UCLA Cherng Scholar'], ', ');
  if (t === 'visiting') return join([degree, join([affil, specialty, year], ' ')], ', ') || 'Visiting';
  return join([degree, join([affil || 'UCLA', specialty, year], ' ')], ', ') || r.type || '';
}

/** Providers with a clinical half-day in the week's calendar: the To line is exactly who the calendar shows. */
export function providersThisWeek(rows: WeekRow[]): string[] {
  const used = new Set<string>();
  for (const r of rows) for (const info of Object.values(r.days)) {
    if (!info || info.dayType !== 'clinical') continue;
    for (const v of [info.am, info.pm]) if (v && !NOT_PROVIDERS.has(v)) used.add(v);
  }
  return [...used].sort();
}

export interface Recipient { name: string; email: string }

const ED_HUI = new Set(['Ed Hui', 'Edward Hui']);

export function recipients(providers: string[], fromName: string): { to: Recipient[]; cc: Recipient[] } {
  const to: Recipient[] = [];
  const seen = new Set<string>();
  for (const name of providers) {
    const email = PROVIDER_EMAILS[name] ?? '';
    const key = email || name;
    if (seen.has(key)) continue;
    seen.add(key);
    to.push({ name, email });
  }
  const sender = fromName.trim().toLowerCase();
  const cc = WEEKLY_CC.filter(c => {
    if (to.some(t => t.name === c.name || (t.email && t.email === c.email) || (ED_HUI.has(c.name) && ED_HUI.has(t.name)))) return false;
    if (sender) {
      const nick = /\(([^)]+)\)/.exec(c.name)?.[1].toLowerCase() ?? '';
      if (sender === c.name.split(' ')[0].toLowerCase() || sender === c.name.toLowerCase() || (nick && sender === nick)) return false;
    }
    return true;
  });
  return { to, cc };
}

export const fmtRecipients = (list: Recipient[]) => list.map(r => (r.email ? `${r.name} <${r.email}>` : r.name)).join('; ');

export const NO_PROVIDERS_TO = '(No providers scheduled — build schedules on the Draft Schedule tab first)';

export interface WeeklyEmail {
  subject: string;
  to: string;
  cc: string;
  /** Plain-text body, with the schedule written out as text */
  body: string;
  /** Lines before and after the schedule (the copied HTML puts the calendar table between them) */
  before: string[];
  after: string[];
  /** The week's calendar rows (same as the calendar above) */
  rows: WeekRow[];
  /** Addresses only, for a mailto link */
  toEmails: string[];
  ccEmails: string[];
  /** Scheduled preceptors with no address on file (left off the To addresses) */
  noEmail: string[];
}

/**
 * The email for a week. Calendar, rotator list and To line all come from the same rows, built
 * from approved schedules only (drafts are never sent to preceptors; see weekChecks).
 */
export function weeklyEmail(monday: ISODate, rotators: Rotator[], history: SchedEntry[], cherng: CherngMap, fromName: string): WeeklyEmail {
  const range = weekRangeShort(monday);
  const rows = collectWeek(monday, rotators, approvedOnly(history), cherng);
  const ids = new Set(rows.map(r => r.rotId));
  const active = rotators.filter(r => ids.has(String(r.id)));
  const { to, cc } = recipients(providersThisWeek(rows), fromName);
  const lines = active.length ? active.map(r => `• ${r.name}, ${rotatorLabel(r)}`) : ['• [No rotators found for this week]'];
  const before = [
    'Hi everyone,',
    '',
    "Please find next week's rotation schedule below for your reference.",
    '',
    `Rotators coming on the week of ${range}:`,
    ...lines,
    '',
  ];
  const after = ['', 'Best regards,', fromName.trim() || '[Your Name]'];
  const body = [...before, 'Schedule:', ...calendarText(monday, rows), ...after].join('\n');
  return {
    subject: `Weekly Rotator's Schedule - ${range}`, to: to.length ? fmtRecipients(to) : NO_PROVIDERS_TO, cc: fmtRecipients(cc),
    body, before, after, rows, toEmails: to.map(t => t.email).filter(Boolean), ccEmails: cc.map(c => c.email).filter(Boolean),
    noEmail: to.filter(t => !t.email).map(t => t.name),
  };
}

// ---------- checks before sending ----------
export interface WeekCheck { kind: 'unapproved' | 'tbd' | 'double' | 'noEmail'; text: string }

const shortDay = (iso: ISODate) => `${DAY_LONG[toDate(iso).getDay() - 1] ?? ''} ${monthDay(iso)}`;

/**
 * What to look at before sending (warnings only; they never stop the email): rotators whose days
 * have no approved schedule (a draft saved in this browser is named), half-days still TBD,
 * preceptors with two rotators the same day, and preceptors with no email address.
 */
export function weekChecks(e: WeeklyEmail, history: SchedEntry[]): WeekCheck[] {
  const out: WeekCheck[] = [];
  const tbd: string[] = [];
  for (const r of e.rows) {
    const days = Object.entries(r.days).filter(([, i]) => i?.dayType === 'unbuilt').map(([d]) => d).sort();
    // Cherng scholars' sessions are approved in Draft Schedule → Cherng Scholar and come through as pre-assignments
    if (days.length) {
      const draft = history.some(h => !h.approved && (String(h.rotatorId) === r.rotId || h.rotatorName === r.rotName)
        && (h.ms4Grid || h.resGrid)?.some(row => days.includes(row.date)));
      const when = days.length === 1 ? shortDay(days[0]) : `${days.length} days`;
      out.push({ kind: 'unapproved', text: `${r.rotName}: no approved schedule for ${when}${draft ? ' (a draft is saved; approve it in Draft Schedule)' : ''}` });
    }
    let n = 0;
    for (const info of Object.values(r.days)) {
      if (!info || info.dayType !== 'clinical') continue;
      for (const v of [info.am, info.pm]) if (chipFor(v, r.rotType, '', new Set()).kind === 'tbd') n++;
    }
    if (n) tbd.push(`${r.rotName} (${n})`);
  }
  if (tbd.length) out.push({ kind: 'tbd', text: `Half-days still TBD: ${tbd.join(', ')}` });
  for (const [name, days] of doubleBookedDays(e.rows)) out.push({ kind: 'double', text: `${name} has two rotators on ${days.map(shortDay).join(', ')}` });
  if (e.noEmail.length) out.push({ kind: 'noEmail', text: `No email address on file for ${e.noEmail.join(', ')}: add them to the To line by hand` });
  return out;
}

// ---------- the calendar in the email ----------
const DAY_LONG = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** One half-day as email text: "Dr. Katie Hu (SM)", "TBD", "Online", or "" for nothing. */
export function chipText(c: Chip): string {
  switch (c.kind) {
    case 'dash': return '';
    case 'tbd': return 'TBD';
    case 'blocked': return 'Not available';
    case 'online': return 'Online curriculum';
    case 'provider': return `${c.name}${c.cred ? ', ' + c.cred : ''}${c.loc ? ` (${c.loc})` : ''}`;
  }
}

const SPECIAL_TEXT: Record<string, string> = { online: 'Online curriculum', jeopardy: 'Jeopardy', sick: 'Sick', blocked: '' };

/** A day's cell as lines of text: ["Full day: Katie Hu, MD (SM)"] or ["AM: …", "PM: …"]. Empty when nothing is on. */
export function cellLines(cell: Cell): string[] {
  if (cell.kind === 'none') return [];
  if (cell.kind !== 'clinical') return SPECIAL_TEXT[cell.kind] ? [SPECIAL_TEXT[cell.kind]] : [];
  if (cell.both) { const t = chipText(cell.both); return t ? [`Full day: ${t}`] : []; }
  const am = chipText(cell.am), pm = chipText(cell.pm);
  return [...(am ? [`AM: ${am}`] : []), ...(pm ? [`PM: ${pm}`] : [])];
}

/** The schedule as plain text, day by day (for email apps that drop the table). */
export function calendarText(monday: ISODate, rows: WeekRow[]): string[] {
  const out: string[] = [];
  weekDates(monday).forEach((d, i) => {
    const head = `${DAY_LONG[i]} ${monthDay(d)}`;
    if (holidayName(d)) { out.push(`${head}: ${holidayName(d)} (holiday)`); return; }
    const items = rows.map(r => ({ r, lines: cellLines(cellFor(r.days[d], r.rotType, new Set())) })).filter(x => x.lines.length);
    if (!items.length) return;
    out.push(head);
    for (const { r, lines } of items) out.push(`  • ${r.rotName}: ${lines.join('; ')}`);
  });
  return out.length ? out : ['  [No sessions scheduled yet]'];
}

// ---------- the email as HTML (pasted into Outlook / Gmail) ----------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TYPE_SHORT: Record<string, string> = {
  ms4: 'MS4', fellow: 'Fellow', hpm: 'Fellow', resident: 'Resident', visiting: 'Visiting', cherng: 'Cherng Scholar',
};
// Fixed light colors, the same as the planner's calendar (src/styles/weekly.css): [background, text].
type Colors = [bg: string, fg: string];
const GRAY: Colors = ['#f3f4f6', '#374151'];
const AMBER: Colors = ['#fef3c7', '#92400e'];
const TYPE_COLORS: Record<string, Colors> = {
  ms4: ['#dbeafe', '#1e40af'], resident: ['#d1fae5', '#065f46'], fellow: AMBER, hpm: AMBER, cherng: ['#ede9fe', '#5b21b6'],
};
const TIER_COLORS: Record<string, Colors> = {
  md: ['#d1fae5', '#065f46'], fellow: ['#dbeafe', '#1e40af'], lac: ['#ede9fe', '#5b21b6'],
};
const SPECIAL_HTML: Record<string, { icon: string; label: string; colors: Colors }> = {
  online: { icon: '📗', label: 'Online', colors: ['#ffffff', '#6b7280'] },
  jeopardy: { icon: '🔔', label: 'Jeopardy', colors: AMBER },
  sick: { icon: '🤒', label: 'Sick', colors: ['#fee2e2', '#991b1b'] },
};
const HOLIDAY: Colors = ['#fff7ed', '#92400e'];
const MUTED = '#6b7280';

// Pasting into an email app often drops the styling of text inside a cell (color, size, rounded
// corners) but keeps the cells themselves. So every label and preceptor is a table cell of its own:
// the layout and background colors hold, and it still reads clearly if the text turns plain black.
const FONT = 'font-family:Arial,Helvetica,sans-serif;line-height:1.35;';
const BORDER = 'border:1px solid #d1d5db;';

function td(html: string, o: { bg?: string; fg?: string; size?: number; bold?: boolean; css?: string; attrs?: string }): string {
  const { bg, fg = '#1f2937', size = 13, bold, css = '', attrs = '' } = o;
  const style = `${FONT}font-size:${size}px;color:${fg};font-weight:${bold ? 'bold' : 'normal'};${bg ? `background:${bg};` : ''}${css}`;
  return `<td${attrs && ' ' + attrs}${bg ? ` bgcolor="${bg}"` : ''} style="${style}"><font color="${fg}">${bold ? `<b>${html}</b>` : html}</font></td>`;
}
const innerTable = (rows: string) => `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:0;">${rows}</table>`;
/** Escaped, with spaces that don't wrap (some email apps ignore white-space: nowrap). */
const escNoWrap = (s: string) => esc(s).replace(/ /g, '&nbsp;');

/** A preceptor (or TBD, Online…) as colored cells: name, then site. */
function chipCells(c: Chip): string {
  const pad = 'padding:3px 7px;white-space:nowrap;';
  if (c.kind === 'dash') return td('—', { fg: MUTED, css: pad });
  if (c.kind !== 'provider') return td(escNoWrap(chipText(c)), { bg: c.kind === 'online' ? AMBER[0] : GRAY[0], fg: c.kind === 'online' ? AMBER[1] : GRAY[1], bold: true, size: 12, css: pad });
  const [bg, fg] = TIER_COLORS[c.tier] ?? GRAY;
  return td(escNoWrap(`${c.name}${c.cred ? `, ${c.cred}` : ''}`), { bg, fg, bold: true, css: pad })
    + (c.loc ? td(esc(c.loc), { bg: GRAY[0], fg: GRAY[1], size: 11, css: pad }) : '');
}

function dayCell(cell: Cell): string {
  const base = `${BORDER}padding:8px;`;
  const attrs = 'valign="top"';
  if (cell.kind === 'none' || cell.kind === 'blocked') return td('—', { fg: MUTED, css: base + 'text-align:center;vertical-align:middle;', attrs: 'align="center" valign="middle"' });
  if (cell.kind !== 'clinical') {
    const s = SPECIAL_HTML[cell.kind];
    return td(`${s.icon}<br>${s.label}`, { bg: s.colors[0], fg: s.colors[1], css: base + 'text-align:center;vertical-align:middle;', attrs: 'align="center" valign="middle"' });
  }
  // Nothing on either half: one dash, not two
  if (!cell.both && cell.am.kind === 'dash' && cell.pm.kind === 'dash') return dayCell({ kind: 'none' });
  const half = (label: string, fg: string, chip: Chip) =>
    innerTable(`<tr>${td(label, { fg, bold: true, size: 11, css: 'padding:3px 6px 3px 0;white-space:nowrap;' })}${chipCells(chip)}</tr>`);
  const inner = cell.both
    ? half('AM+PM', MUTED, cell.both)
    : innerTable(`<tr><td>${half('AM', '#2774ae', cell.am)}</td></tr><tr><td style="padding-top:4px;">${half('PM', '#15803d', cell.pm)}</td></tr>`);
  return `<td ${attrs} style="${base}vertical-align:top;">${inner}</td>`;
}

/** The week's calendar as an email-safe HTML table that looks like the planner's (inline styles only). */
export function calendarHtml(monday: ISODate, rows: WeekRow[]): string {
  const dates = weekDates(monday);
  const headCss = `${BORDER}padding:8px 10px;`;
  const head = dates.map((d, i) => {
    const [bg, fg] = holidayName(d) ? HOLIDAY : [GRAY[0], '#1f2937'];
    return td(`<b>${DAY_LONG[i]}</b><br>${monthDay(d)}`, { bg, fg, css: headCss + 'text-align:center;white-space:nowrap;', attrs: 'align="center" width="140"' });
  }).join('');
  const n = Math.max(rows.length, 1);
  const holiday = (d: ISODate) => td(`🎊<br><b>${esc(holidayName(d) ?? '')}</b>`, {
    bg: HOLIDAY[0], fg: HOLIDAY[1], css: `${BORDER}padding:8px;text-align:center;vertical-align:middle;`, attrs: `rowspan="${n}" align="center" valign="middle"`,
  });
  const body = rows.length ? rows.map((r, ri) => {
    const [bg, fg] = TYPE_COLORS[r.rotType] ?? GRAY;
    const cells = dates.map(d => {
      if (holidayName(d)) return ri === 0 ? holiday(d) : '';
      return dayCell(cellFor(r.days[d], r.rotType, new Set()));
    }).join('');
    const who = innerTable(`<tr>${td(escNoWrap(r.rotLabel ?? TYPE_SHORT[r.rotType] ?? r.rotType), { bg, fg, size: 11, css: 'padding:2px 7px;white-space:nowrap;' })}</tr>`)
      + innerTable(`<tr>${td(esc(r.rotName || '—'), { bold: true, css: 'padding:4px 0 0;' })}</tr>`);
    return `<tr><td valign="middle" style="${BORDER}padding:8px 10px;vertical-align:middle;">${who}</td>${cells}</tr>`;
  }).join('') : `<tr>${td('<i>No sessions scheduled yet</i>', { fg: MUTED, css: `${BORDER}padding:8px 10px;`, attrs: 'colspan="6"' })}</tr>`;
  const key = legend(rows);
  return `<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#ffffff;"><tbody><tr>${td('Rotator', { bg: GRAY[0], fg: GRAY[1], bold: true, css: headCss, attrs: 'width="140"' })}${head}</tr>${body}</tbody></table>`
    + (key ? innerTable(`<tr>${td(esc(key), { fg: MUTED, size: 11, css: 'padding:6px 0 0;' })}</tr>`) : '');
}

const LOC_NAMES: Record<string, string> = {
  SM: 'Santa Monica', WLV: 'Westlake Village', WW: 'Westwood Extensivist', Torrance: '', SMMC: 'Santa Monica Medical Center (inpatient)',
  RRUMC: 'Ronald Reagan (inpatient)', Inpt: 'Inpatient', CSC: 'Chinatown Service Center',
};

/** "SM = Santa Monica · WLV = Westlake Village", for the sites in the week's calendar. */
export function legend(rows: WeekRow[]): string {
  const used = new Set<string>();
  for (const r of rows) for (const info of Object.values(r.days)) {
    const c = cellFor(info, r.rotType, new Set());
    if (c.kind !== 'clinical') continue;
    for (const ch of [c.both, c.am, c.pm]) if (ch?.kind === 'provider' && ch.loc) used.add(ch.loc);
  }
  return Object.keys(LOC_NAMES).filter(k => used.has(k) && LOC_NAMES[k]).map(k => `${k} = ${LOC_NAMES[k]}`).join(' · ');
}

/** The whole body as HTML: the lines before, the calendar table, the lines after. */
export function emailHtml(e: WeeklyEmail, monday: ISODate): string {
  const p = (lines: string[]) => lines.map(l => (l ? esc(l) : '')).join('<br>');
  const font = 'font-family:Arial,Helvetica,sans-serif;font-size:14px;';
  return `<div style="${font}">${p(e.before)}<br>${calendarHtml(monday, e.rows)}<br>${p(e.after.slice(1))}</div>`;
}

/** mailto: link with To, Cc and Subject filled in (the body is pasted, since mailto can't carry a table). */
export function emailMailto(e: WeeklyEmail): string {
  const q = [`subject=${encodeURIComponent(e.subject)}`, ...(e.ccEmails.length ? [`cc=${encodeURIComponent(e.ccEmails.join(','))}`] : [])];
  return `mailto:${e.toEmails.map(encodeURIComponent).join(',')}?${q.join('&')}`;
}
