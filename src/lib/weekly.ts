// Weekly preceptor calendar and email. Pure; ported from public/legacy/js/planner-app.js
// (getAllWeeksAcrossGrids, collectWeekData, renderSharedCalTable/provChip, buildWeeklyEmail).
import { LOC_OVERRIDES, PROVIDER_EMAILS, WEEKLY_CC } from '../data/contacts';
import { UCLA_HOLIDAYS } from '../data/holidays';
import { SCHEDULE, DAYS, type Day, type Tier } from './providers';
import { todayISO, type CherngMap, type ISODate, type Rotator, type SchedEntry } from './rotators';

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

/** Every Monday on which any rotator has a day. */
export function rotatorWeeks(rotators: Rotator[]): ISODate[] {
  const weeks = new Set<ISODate>();
  for (const r of rotators) {
    r.dates?.forEach(d => weeks.add(mondayOf(d)));
    r.dateRanges?.forEach(({ start, end }) => weekdaysBetween(start, end).forEach(d => weeks.add(mondayOf(d))));
    if (!r.dates && !r.dateRanges && r.start && r.end) weekdaysBetween(r.start, r.end).forEach(d => weeks.add(mondayOf(d)));
  }
  return [...weeks].sort();
}

/** The latest week that has started, else the first week. */
export function defaultWeek(weeks: ISODate[], today: ISODate): ISODate {
  const mon = mondayOf(today);
  let best = weeks[0] ?? '';
  for (const w of weeks) if (w <= mon) best = w;
  return best;
}

// ---------- calendar ----------
export interface DayInfo { dayType: string; am: string; pm: string; amLoc?: string; pmLoc?: string }
export interface WeekRow { rotId: string; rotName: string; rotType: string; days: Record<ISODate, DayInfo | null> }

function activeDatesInWeek(r: Rotator, dates: ISODate[]): Set<ISODate> {
  const out = new Set<ISODate>();
  r.dates?.forEach(d => { if (dates.includes(d)) out.add(d); });
  r.dateRanges?.forEach(({ start, end }) => dates.forEach(d => { if (d >= start && d <= end) out.add(d); }));
  if (!r.dates && !r.dateRanges && r.start && r.end) dates.forEach(d => { if (d >= r.start! && d <= r.end!) out.add(d); });
  return out;
}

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
  for (const h of history) { // newest first: first match wins
    const grid = h.ms4Grid || h.resGrid;
    if (!grid) continue;
    for (const row of grid) {
      if (!row.date) continue;
      const k = `${h.rotatorId ?? ''}:${row.date}`;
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
    // Cherng scholars come only on their session dates, not every day of the year.
    const active = r.type === 'cherng'
      ? new Set(dates.filter(d => saved.has(`${id}:${d}`) || cherng[`${id}:${d}`]))
      : activeDatesInWeek(r, dates);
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
    rows.push({ rotId: id, rotName: r.name || '', rotType: r.type || 'ms4', days });
  }
  return rows;
}

const NOT_PROVIDERS = new Set(['', 'Online Curriculum', '__out__', '__conflict__', '__locked__', '__blocked__']);

/**
 * Providers booked for two or more rotators in the week (shown with a warning).
 * Counts rotators, so AM and PM with the same rotator isn't flagged (legacy counted half-days).
 */
export function doubleBooked(rows: WeekRow[]): Set<string> {
  const who = new Map<string, Set<string>>();
  for (const r of rows) for (const info of Object.values(r.days)) {
    if (!info || info.dayType !== 'clinical') continue;
    for (const v of [info.am, info.pm]) if (!NOT_PROVIDERS.has(v)) (who.get(v) ?? who.set(v, new Set()).get(v)!).add(r.rotId);
  }
  return new Set([...who].filter(([, s]) => s.size >= 2).map(([v]) => v));
}

export function locAbbr(loc: string): string {
  if (!loc) return '';
  if (loc.includes('Westlake')) return 'WLV';
  if (loc.includes('Westwood') || loc.includes('WW Ext') || loc.includes('WWX')) return 'WW';
  if (loc.includes('Inpatient') || loc.includes('RRUMC')) return 'Inpt';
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
  const same = !!info.am && info.am === info.pm && info.am !== '__out__' && info.am !== '__conflict__';
  return { kind: 'clinical', both: same ? am : null, am, pm };
}

// ---------- email ----------
/** Rotators on the email: listed dates in the week, or a start–end overlapping it. */
export function emailRotators(rotators: Rotator[], monday: ISODate): Rotator[] {
  const dates = weekDates(monday);
  return rotators.filter(r => (r.dates?.length ? r.dates.some(d => dates.includes(d)) : !!(r.start && r.end && r.start <= dates[4] && r.end >= dates[0])));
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
  if (t === 'fellow') return join([degree, join([affil || 'UCLA', specialty, 'Fellow'], ' ')], ', ');
  if (t === 'cherng') return join([degree, 'UCLA Cherng Scholar'], ', ');
  if (t === 'external' || t === 'visiting') return join([degree, join([affil, specialty, year], ' ')], ', ') || 'Visiting';
  return join([degree, join([affil || 'UCLA', specialty, year], ' ')], ', ') || r.type || '';
}

/** Providers with a clinical session this week, from saved schedules and Cherng pre-assignments. */
export function providersThisWeek(active: Rotator[], monday: ISODate, history: SchedEntry[], cherng: CherngMap): string[] {
  const dates = weekDates(monday);
  const used = new Set<string>();
  const add = (v: string | undefined) => { if (v && !NOT_PROVIDERS.has(v)) used.add(v); };
  for (const r of active) {
    const entries = history.filter(h => (String(h.rotatorId) === String(r.id) || h.rotatorName === r.name)
      && (h.ms4Grid || h.resGrid)?.some(row => dates.includes(row.date)));
    if (entries.length) {
      // Approved first, then newest
      entries.sort((a, b) => (a.approved !== b.approved ? (a.approved ? -1 : 1) : (b.savedAt || '').localeCompare(a.savedAt || '')));
      for (const row of entries[0].ms4Grid || entries[0].resGrid || []) {
        if (dates.includes(row.date) && row.dayType === 'clinical') { add(row.am); add(row.pm); }
      }
    }
    if ((r.type || '').toLowerCase() === 'cherng') for (const d of dates) { const c = cherng[`${r.id}:${d}`]; add(c?.am); add(c?.pm); }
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

export interface WeeklyEmail { subject: string; to: string; cc: string; body: string }

export function weeklyEmail(monday: ISODate, rotators: Rotator[], history: SchedEntry[], cherng: CherngMap, fromName: string): WeeklyEmail {
  const range = weekRangeShort(monday);
  const active = emailRotators(rotators, monday);
  const { to, cc } = recipients(providersThisWeek(active, monday, history, cherng), fromName);
  const lines = active.length ? active.map(r => `• ${r.name}, ${rotatorLabel(r)}`).join('\n') : '• [No rotators found for this week]';
  const body = [
    'Hi everyone,',
    '',
    "Please find next week's rotation schedule below for your reference.",
    '',
    `Rotators coming on the week of ${range}:`,
    lines,
    '',
    '[Please attach a screenshot of the weekly calendar above for the full schedule view.]',
    '',
    'Best regards,',
    fromName.trim() || '[Your Name]',
  ].join('\n');
  return { subject: `Weekly Rotator's Schedule - ${range}`, to: to.length ? fmtRecipients(to) : NO_PROVIDERS_TO, cc: fmtRecipients(cc), body };
}

/** Text put on the clipboard: Subject/To/Cc headers, a blank line, then the body. */
export function emailClipboardText(e: WeeklyEmail): string {
  return [`Subject: ${e.subject}`, `To: ${e.to}`, e.cc ? `Cc: ${e.cc}` : '', '', e.body]
    .filter((l, i) => l !== '' || i === 3).join('\n');
}
