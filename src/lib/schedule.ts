// Draft Schedule: building a rotator's grid, provider dropdowns, saving and approving.
// Pure functions only; ported from public/legacy/js/planner-app.js (buildRotatorGrid,
// buildRotatorGridFromDates, buildProviderOptions, restoreDraftToGrid, collectGridState,
// saveDraft, approveSchedule, refreshHistoryDropdown).
import { MA_FELLOWSHIP_DATES, MULTI_OK, PROVIDER_DATE_CONFLICTS, SITE_BLOCKS, type DateConflict, type SiteBlock } from '../data/scheduling';
import { MA_SESSIONS, type DidacticSession } from '../data/didactics';
import { providersForHalfDay, type OverrideMap, type ProviderIndex } from './availability';
import { isOnLeave, type LeaveEntry } from './leave';
import { BLOCKED_LABEL, BLOCKED_UNTIL, SCHEDULE, type Day, type Half } from './providers';
import { blockedDates } from './rotatorList';
import { findRotator, type CherngMap, type ISODate, type Rotator, type SchedEntry, type SchedRow } from './rotators';
import { addDays, holidayName, locAbbr, mondayOf, providerLoc } from './weekly';

export type Tab = 'ms4' | 'res' | 'cherng';
export type DayType = 'clinical' | 'online' | 'jeopardy' | 'sick' | 'holiday' | 'blocked';
export const EDITABLE_TYPES = ['clinical', 'online', 'jeopardy', 'sick'] as const;
export const WHOLE_DAY_LABELS: Record<string, string> = {
  online: 'Online Curriculum — self-directed modules',
  jeopardy: 'Jeopardy day — on-call backup',
  sick: 'Sick day — providers not needed',
};

export const MS4_TYPES = ['ms4'];
export const RES_TYPES = ['resident', 'fellow', 'hpm', 'visiting'];

/** Seeded draft rows (rot_docs private/seed .draft_schedules), by rotator id. */
export type DraftSchedules = Record<string, { type?: string; am?: string; pm?: string }[]>;

/** One editable row of the grid. */
export interface GridRow {
  date: ISODate;
  dow: Day;
  /** Week number for week-based grids (null for date lists) */
  week: number | null;
  type: DayType;
  am: string;
  pm: string;
  /** The rotator only comes for the other half on this date */
  lockAM: boolean;
  lockPM: boolean;
  /** Part-day conflict on the rotator's side ('AM' / 'PM' / 'CONFLICT'), shown as a badge */
  conflict: string;
  /** Clinic closure label, e.g. "SM PM closed" */
  siteClosed: string;
  /** Location chosen for a half when it differs from the provider's template location (e.g. an agreed exception) */
  amLoc?: string;
  pmLoc?: string;
}

// ---------- dates ----------
const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
const DOW: Day[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
export const DAY_SHORT: Record<Day, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri' };
const isWeekday = (iso: ISODate) => { const d = at(iso).getDay(); return d >= 1 && d <= 5; };
export const dowOf = (iso: ISODate): Day => DOW[at(iso).getDay() - 1];
export const isMonday = (iso: ISODate) => at(iso).getDay() === 1;
/** 2026-10-19 → 10/19 */
export const md = (iso: ISODate) => { const d = at(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
/** 2026-10-19 → 10/19/26 (no leading zeros) */
const mdy = (iso: ISODate) => { const d = at(iso); return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear() % 100).padStart(2, '0')}`; };

export function weekdaysBetween(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end && out.length < 1000; d = addDays(d, 1)) if (isWeekday(d)) out.push(d);
  return out;
}

// ---------- which dates a rotator's grid covers ----------
export function tabFor(r: Rotator | undefined, entry?: SchedEntry): Tab {
  const t = r?.type || entry?.rotatorType || '';
  if (t === 'cherng') return 'cherng';
  if (RES_TYPES.includes(t) || (entry?.resGrid && !entry?.ms4Grid)) return 'res';
  return 'ms4';
}

export interface DateOption { value: string; label: string; past: boolean }

/**
 * Residents/fellows with blocks, specific dates or per-date sessions pick one
 * block or date at a time; others ("continuous") pick a start date.
 * Returns null for continuous rotators.
 */
export function dateOptions(r: Rotator, today: ISODate): DateOption[] | null {
  const hasBlock = !!r.dateRanges?.length;
  const hasDates = !!r.dates?.length;
  const hasSessions = !!(r.dateSessions?.length && r.start && r.end);
  if (!hasBlock && !hasDates && !hasSessions) return null;
  const out: DateOption[] = [];
  for (const g of r.dateRanges ?? []) out.push({ value: `block:${g.start}:${g.end}`, label: `${mdy(g.start)}–${mdy(g.end)}`, past: g.end < today });
  if (!hasBlock && !hasDates && hasSessions) out.push({ value: `block:${r.start}:${r.end}`, label: `${mdy(r.start!)}–${mdy(r.end!)}`, past: r.end! < today });
  for (const d of r.dates ?? []) out.push({ value: d, label: mdy(d), past: d < today });
  return out;
}

/** The next upcoming option, else the last one. */
export function defaultDateOption(opts: DateOption[]): string {
  return (opts.find(o => !o.past) ?? opts[opts.length - 1])?.value ?? '';
}

/** Dates for a res-tab selection: "block:start:end" or one date. */
export function selectionDates(sel: string): ISODate[] {
  const m = /^block:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})$/.exec(sel);
  if (m) return weekdaysBetween(m[1], m[2]);
  return /^\d{4}-\d{2}-\d{2}$/.test(sel) && isWeekday(sel) ? [sel] : [];
}

/**
 * Week-based grid: weekdays from `start` for `weeks` weeks (counted from the
 * Monday of the start week), stopping at the rotator's end date.
 */
export function weekGridDates(start: ISODate, weeks: number, end?: ISODate): { date: ISODate; week: number }[] {
  const monday = mondayOf(start);
  const out: { date: ISODate; week: number }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(monday, i);
    if (!isWeekday(date) || date < start || (end && date > end)) continue;
    out.push({ date, week: Math.floor(i / 7) + 1 });
  }
  return out;
}

/** Weeks needed to cover a continuous rotator (legacy: ceil(days / 7) + 1, at least 1; 2 without dates). */
export function weeksFor(r: Rotator): number {
  if (!r.start || !r.end) return 2;
  const days = (at(r.end).getTime() - at(r.start).getTime()) / 86_400_000;
  return Math.max(1, Math.ceil(days / 7) + 1);
}

/** 'am' / 'pm' when the rotator only comes for that half on a date (dateSessions, then notes, then session). */
export function sessionLocks(r: Rotator, dates: ISODate[]): Record<ISODate, Half> {
  const map: Record<ISODate, Half> = {};
  for (const s of r.dateSessions ?? []) {
    const v = (s.session || '').toLowerCase();
    if (s.date && (v === 'am' || v === 'pm')) map[s.date] = v;
  }
  // "AM only: 11/6" / "PM only: 10/29, 11/2" in the notes, matched to the grid's dates
  const notes = typeof r.notes === 'string' ? r.notes : '';
  for (const half of ['am', 'pm'] as Half[]) {
    const m = new RegExp(`\\b${half} only[:\\s]+([\\d,/\\s]+)`, 'i').exec(notes);
    if (!m) continue;
    for (const part of m[1].split(',')) {
      const [mo, d] = part.trim().split('/').map(Number);
      if (!mo || !d) continue;
      const iso = dates.find(x => { const t = at(x); return t.getMonth() + 1 === mo && t.getDate() === d; });
      if (iso && !map[iso]) map[iso] = half;
    }
  }
  const whole = typeof r.session === 'string' ? r.session.toLowerCase() : '';
  if (whole === 'am' || whole === 'pm') for (const d of dates) if (!map[d]) map[d] = whole;
  return map;
}

export function siteBlock(loc: string, date: ISODate, half: Half, blocks: SiteBlock[] = SITE_BLOCKS): SiteBlock | undefined {
  return blocks.find(b => b.loc === loc && b.date === date && (b.half === 'both' || b.half === half));
}

/** "SM PM closed" when a clinic is closed on part of a date. */
export function siteClosedLabel(date: ISODate, blocks: SiteBlock[] = SITE_BLOCKS): string {
  const day = blocks.filter(b => b.date === date);
  if (!day.length) return '';
  return day.map(b => `${locAbbr(b.loc)}${b.half === 'both' ? '' : ' ' + b.half.toUpperCase()} closed`).join(', ');
}

export function dateConflict(name: string, date: ISODate, half: Half, list: DateConflict[] = PROVIDER_DATE_CONFLICTS): DateConflict | undefined {
  return list.find(c => c.name === name && date >= c.from && date <= c.to && (c.half === 'both' || c.half === half));
}

/**
 * Rows for a list of dates. Holidays and full-day rotator conflicts can't be
 * scheduled; seeded drafts pre-fill rows by position; MS4s start with two
 * online days.
 */
export function buildRows(r: Rotator | undefined, dates: { date: ISODate; week: number | null }[], opts: { ms4?: boolean; draft?: DraftSchedules[string] } = {}): GridRow[] {
  const blocked = new Map(r ? blockedDates(r).map(b => [b.date, (b.session || '').toUpperCase()]) : []);
  const locks = r ? sessionLocks(r, dates.map(d => d.date)) : {};
  return dates.map(({ date, week }, i) => {
    const seed = opts.draft?.[i];
    const blk = blocked.get(date);
    const lock = locks[date];
    const base = { date, dow: dowOf(date), week, lockAM: lock === 'pm', lockPM: lock === 'am', siteClosed: siteClosedLabel(date) };
    if (holidayName(date)) return { ...base, type: 'holiday', am: '', pm: '', conflict: '' };
    if (blk === '') return { ...base, type: 'blocked', am: '', pm: '', conflict: '' };
    const seedType = EDITABLE_TYPES.includes(seed?.type as never) ? (seed!.type as DayType) : null;
    const type: DayType = seedType ?? (opts.ms4 && i < 2 ? 'online' : 'clinical');
    const clinical = type === 'clinical';
    const lockedConflict = (blk === 'AM' && base.lockAM) || (blk === 'PM' && base.lockPM);
    return {
      ...base, type,
      am: clinical && !base.lockAM ? seed?.am || '' : '',
      pm: clinical && !base.lockPM ? seed?.pm || '' : '',
      conflict: blk !== undefined && !lockedConflict ? blk || 'CONFLICT' : '',
    };
  });
}

/** Changing a row's type clears its providers (only clinical days have them). */
export function setRowType(rows: GridRow[], i: number, type: DayType): GridRow[] {
  return rows.map((r, j) => (j === i ? { ...r, type, am: '', pm: '', amLoc: undefined, pmLoc: undefined } : r));
}
/** A new provider for a half; a location chosen for the old one is dropped. */
export function setCell(rows: GridRow[], i: number, half: Half, value: string): GridRow[] {
  return rows.map((r, j) => (j === i ? { ...r, [half]: value, ...(r[half] !== value ? { [half + 'Loc']: undefined } : {}) } : r));
}
/** Sets the location for a half ('' = back to the provider's template location). */
export function setLoc(rows: GridRow[], i: number, half: Half, loc: string): GridRow[] {
  return rows.map((r, j) => (j === i ? { ...r, [half + 'Loc']: loc && loc !== cellLoc(r[half], r.date) ? loc : undefined } : r));
}
/** Where a half takes place: the chosen location, else the provider's template location. */
export function rowLoc(r: GridRow, half: Half): string {
  return (half === 'am' ? r.amLoc : r.pmLoc) || cellLoc(r[half], r.date);
}

// ---------- saved schedules ----------
const RESTORABLE_SKIP = new Set(['', '__conflict__', '__locked__']);

/** Newest saved entry in a schedule's family (the key itself or key-vN). */
export function familyEntries(history: SchedEntry[], key: string): SchedEntry[] {
  return history.filter(h => h.key === key || (h.key ?? '').startsWith(key + '-v'));
}

/** Entry to restore into a new grid: same key (newest version), else the rotator's newest. */
export function entryToRestore(history: SchedEntry[], rotId: string, key: string): SchedEntry | undefined {
  return familyEntries(history, key)[0] ?? history.find(h => String(h.rotatorId) === rotId);
}

/** Puts saved day types and providers back into matching dates of a freshly built grid. */
export function restoreRows(rows: GridRow[], entry: SchedEntry | undefined, tab: Tab): GridRow[] {
  const grid = (tab === 'res' ? entry?.resGrid : entry?.ms4Grid) || entry?.ms4Grid || entry?.resGrid;
  if (!grid?.length) return rows;
  const byDate = new Map(grid.filter(g => g.date).map(g => [g.date, g]));
  return rows.map(r => {
    const s = byDate.get(r.date);
    if (!s || r.type === 'holiday' || r.type === 'blocked') return r;
    let next = r;
    if (s.dayType && s.dayType !== r.type && EDITABLE_TYPES.includes(s.dayType as never)) next = { ...next, type: s.dayType as DayType, am: '', pm: '' };
    if (next.type !== 'clinical') return next;
    // (Legacy skipped "Out"; it is restored here too.)
    if (!next.lockAM && s.am && !RESTORABLE_SKIP.has(s.am)) next = { ...next, am: s.am, amLoc: chosenLoc(s.amLoc, s.am, r.date) };
    if (!next.lockPM && s.pm && !RESTORABLE_SKIP.has(s.pm)) next = { ...next, pm: s.pm, pmLoc: chosenLoc(s.pmLoc, s.pm, r.date) };
    return next;
  });
}

/** A saved location kept only when it differs from the provider's template location. */
const chosenLoc = (saved: string | undefined, value: string, date: ISODate) => (saved && saved !== cellLoc(value, date) ? saved : undefined);

/** Location shown next to a cell value. */
export function cellLoc(value: string, date: ISODate): string {
  if (value === 'Online Curriculum') return 'Online';
  if (!value || value.startsWith('__')) return '';
  return providerLoc(value, date) || 'Santa Monica';
}

/** Grid rows as saved (legacy collectGridState): locked halves are '__locked__', other day types are empty. */
export function toSchedRows(rows: GridRow[]): SchedRow[] {
  return rows.map(r => {
    const clinical = r.type === 'clinical';
    const am = clinical ? (r.lockAM ? '__locked__' : r.am) : '';
    const pm = clinical ? (r.lockPM ? '__locked__' : r.pm) : '';
    const loc = (h: Half, v: string) => (clinical && v && !v.startsWith('__') ? rowLoc({ ...r, [h]: v }, h) : clinical ? cellLoc(v, r.date) : '');
    return { date: r.date, dayType: r.type, dow: r.dow, am, pm, amLoc: loc('am', am), pmLoc: loc('pm', pm) };
  });
}

/** Clinical dates with an empty, unlocked half (warned about before the first approval). */
export function emptyClinicalDates(rows: GridRow[]): ISODate[] {
  return rows.filter(r => r.type === 'clinical' && ((!r.lockAM && !r.am) || (!r.lockPM && !r.pm))).map(r => r.date);
}

export interface SaveTarget { key: string; rotator: Rotator; startDate: string; tab: Tab }

/** Draft for the active tab only (legacy also stored whatever the other tab's grid held). Cherng grids are kept in resGrid. */
export function draftEntry(t: SaveTarget, rows: GridRow[], now: Date, exceptions: string[] = []): SchedEntry {
  const grid = toSchedRows(rows);
  return {
    key: t.key, rotatorName: t.rotator.name, rotatorId: String(t.rotator.id), startDate: t.startDate,
    rotatorType: t.rotator.type || '', ms4Grid: t.tab === 'ms4' ? grid : null, resGrid: t.tab !== 'ms4' ? grid : null,
    approved: false, savedAt: now.toISOString(), ...(exceptions.length ? { exceptions } : {}),
  };
}

export interface ApprovedEntry extends SchedEntry { approvedAt: string; approvedBy: string; updateReason?: string }

/**
 * First approval saves the key as v1. Later approvals save key-vN with N one
 * higher than any saved version (legacy always wrote v2), keeping earlier ones.
 * `exceptions` are the ⛔ items the approver allowed (their text).
 */
export function approvedEntry(t: SaveTarget, rows: GridRow[], history: SchedEntry[], by: string, reason: string, now: Date, exceptions: string[] = []): ApprovedEntry {
  const fam = familyEntries(history, t.key).filter(h => h.approved);
  const version = fam.length ? Math.max(...fam.map(h => h.version || 1)) + 1 : 1;
  const base = draftEntry(t, rows, now, exceptions);
  return {
    ...base, key: version === 1 ? t.key : `${t.key}-v${version}`, approved: true, version,
    approvedAt: now.toISOString(), approvedBy: by, ...(version > 1 ? { updateReason: reason } : {}),
  };
}

export interface ScheduleStatus { approved: boolean; version: number }
export function scheduleStatus(history: SchedEntry[], key: string): ScheduleStatus {
  const fam = familyEntries(history, key).filter(h => h.approved);
  return fam.length ? { approved: true, version: Math.max(...fam.map(h => h.version || 1)) } : { approved: false, version: 0 };
}

/** Saved-schedule picker label, e.g. "Ada Example ✓ · Mar 2–Mar 20, 2099 · v1" or "… [Draft]". */
export function historyLabel(h: SchedEntry, rotators: Rotator[], today: ISODate): string {
  const r = h.rotatorId != null ? findRotator(rotators, String(h.rotatorId)) : undefined;
  const short = (iso: string) => at(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  let range = '';
  if (!r?.dateSessions?.length && r?.start && r.end && r.start !== r.end) range = `${short(r.start)}–${short(r.end)}, ${at(r.end).getFullYear()}`;
  else if (h.startDate) {
    const first = selectionDates(h.startDate)[0] ?? h.startDate;
    const d = at(first);
    range = isNaN(d.getTime()) ? h.startDate : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  const version = h.version && h.version > 1 ? ` · v${h.version}` : h.approved ? ' · v1' : '';
  const name = (h.rotatorName || '').split(' · ')[0].replace(/\s*✓\s*$/, '').trim();
  const end = r?.end || selectionDates(h.startDate ?? '').slice(-1)[0] || h.startDate || '';
  const past = !!end && end < today;
  return `${name}${past ? ' ✓' : ''}${range ? ' · ' + range : ''}${version}${h.approved ? '' : ' [Draft]'}`;
}

// ---------- provider dropdowns ----------
export interface ProvOption { value: string; label: string; disabled?: boolean; tone?: 'warn' | 'muted' | 'didactics' }
export interface ProvGroup { label: string; options: ProvOption[] }

/** Providers someone else already has in a week: other rotators' saved schedules and Cherng pre-assignments. */
export function othersByWeek(history: SchedEntry[], rotators: Rotator[], cherng: CherngMap, excludeRotatorId: string): Map<ISODate, Set<string>> {
  const out = new Map<ISODate, Set<string>>();
  const add = (date: ISODate, v: string | undefined) => {
    if (!v || NOT_PROVIDER.has(v)) return;
    const w = mondayOf(date);
    (out.get(w) ?? out.set(w, new Set()).get(w)!).add(v);
  };
  for (const h of history) {
    if (String(h.rotatorId) === excludeRotatorId) continue; // (legacy also flagged the rotator's own saved schedule)
    for (const row of h.ms4Grid || h.resGrid || []) if (row.date) { add(row.date, row.am); add(row.date, row.pm); }
  }
  for (const r of rotators) {
    if (r.type !== 'cherng' || String(r.id) === excludeRotatorId) continue;
    for (const [k, v] of Object.entries(cherng)) {
      const [id, date] = k.split(':');
      if (id === String(r.id) && date) { add(date, v.am); add(date, v.pm); }
    }
  }
  return out;
}
const NOT_PROVIDER = new Set(['', 'Online Curriculum', '__out__', '__conflict__', '__locked__', '__blocked__']);

/** Providers counted as "already assigned this week" for one cell (the rest of the week; the same day's other half doesn't count). */
export function assignedFor(rows: GridRow[], i: number, half: Half, others: Map<ISODate, Set<string>>): Set<string> {
  const week = mondayOf(rows[i].date);
  const set = new Set(others.get(week) ?? []);
  rows.forEach((r, j) => {
    if (r.type !== 'clinical' || mondayOf(r.date) !== week) return;
    for (const h of ['am', 'pm'] as Half[]) {
      if (j === i) continue; // the cell itself, and its other half: one preceptor all day is a full day, not a repeat
      const v = r[h];
      if (v && !NOT_PROVIDER.has(v)) set.add(v);
    }
  });
  set.delete(rows[i][half]);
  return set;
}

export interface OptionContext {
  index: ProviderIndex;
  overrides: OverrideMap;
  leave: LeaveEntry[];
  today: ISODate;
  /** Other rotators per preceptor per date (othersByDay); busy preceptors are greyed out */
  byDay?: Map<ISODate, Map<string, number>>;
}

const fmtBlocked = (iso: string) => at(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

/**
 * Dropdown choices for one half-day: Attendings, Fellows (Santa Monica only),
 * Acupuncturists, preferred (★) first; then providers who can't come that day.
 */
export function providerGroups(ctx: OptionContext, date: ISODate, half: Half, current: string, assigned: Set<string>, otherHalf = ''): ProvGroup[] {
  const day = dowOf(date);
  const maDate = MA_FELLOWSHIP_DATES.has(date);
  const avail = providersForHalfDay(ctx.index, ctx.overrides, day, half, () => false, SCHEDULE)
    .filter(p => p.name !== 'Xiuling Ma' || maDate); // Dr. Ma only on her teaching dates
  const leave = (n: string) => isOnLeave(ctx.leave, n, date, half);
  const closed = (loc: string) => !!siteBlock(loc, date, half);
  // Hard rule: never two acupuncturists on the same day for one rotator.
  // The same acupuncturist both halves is one acupuncturist (a full day), so they stay available.
  const otherLacs = otherHalf ? otherHalf.split(' / ').map(n => n.trim()).filter(n => Object.values(ctx.index).some(l => l[n]?.tier === 'lac')) : [];
  const secondLac = (p: (typeof avail)[number]) => p.tier === 'lac' && otherLacs.length > 0 && !otherLacs.includes(p.name);
  // Already with another rotator that day (Dr. Ka-Kit Hui and Dr. Ma excepted)
  const busy = (n: string) => !MULTI_OK.has(n) && (ctx.byDay?.get(date)?.get(n) ?? 0) > 0;
  const ok = avail.filter(p => !leave(p.name) && !dateConflict(p.name, date, half) && !closed(p.loc) && !secondLac(p) && !busy(p.name));

  const seen = new Set<string>();
  const option = (p: (typeof avail)[number]): ProvOption | null => {
    if (seen.has(p.name)) return null; // one entry per provider (first = preferred location)
    seen.add(p.name);
    const blocked = !!BLOCKED_UNTIL[p.name] && BLOCKED_UNTIL[p.name] > ctx.today;
    const warn = assigned.has(p.name) && p.name !== current && !MULTI_OK.has(p.name);
    if (p.name === 'Xiuling Ma' && maDate) {
      return { value: p.name, label: `★ ${p.name}, ${p.cred} · 📚 Didactics · ${p.loc}`, tone: 'didactics' };
    }
    const blockedNote = blocked ? ' 🚫 ' + (BLOCKED_LABEL[p.name] || 'blocked until ' + fmtBlocked(BLOCKED_UNTIL[p.name])) : '';
    const warnNote = warn ? ' · ⚠ already assigned this week' : '';
    const loc = !blocked && !warn && p.loc ? ` · ${p.loc}` : '';
    return {
      value: p.name, label: `${p.pref ? '★ ' : ''}${p.name}, ${p.cred}${blockedNote}${warnNote}${loc}`,
      ...(blocked ? { disabled: true } : {}), ...(warn ? { tone: 'warn' as const } : !p.pref ? { tone: 'muted' as const } : {}),
    };
  };
  const group = (label: string, list: typeof avail): ProvGroup => ({ label, options: list.map(option).filter((o): o is ProvOption => !!o) });

  const groups: ProvGroup[] = [
    group('Attendings', ok.filter(p => p.tier === 'md')),
    group('Fellows', ok.filter(p => p.tier === 'fellow' && p.loc === 'Santa Monica')),
    group('Acupuncturists', ok.filter(p => p.tier === 'lac')),
  ].filter(g => g.options.length);

  const unavailable: ProvOption[] = [];
  const listed = new Set(seen);
  const addOut = (name: string, label: string, tone: ProvOption['tone']) => {
    if (name === current || listed.has(name)) return;
    listed.add(name);
    unavailable.push({ value: name, label, disabled: true, tone });
  };
  for (const p of avail) { const b = siteBlock(p.loc, date, half); if (b) addOut(p.name, `🚫 ${p.name} · ${b.label}`, 'warn'); }
  for (const p of avail) if (leave(p.name)) addOut(p.name, `🏖️ ${p.name} · Out`, 'muted');
  for (const p of avail) { const c = dateConflict(p.name, date, half); if (c) addOut(p.name, `${c.icon || '⚠'} ${p.name} · ${c.label || c.note}`, 'warn'); }
  for (const p of avail) if (secondLac(p)) addOut(p.name, `🚫 ${p.name} · acupuncturist already this day`, 'warn');
  for (const p of avail) if (busy(p.name)) addOut(p.name, `🚫 ${p.name} · with another rotator this day`, 'warn');
  if (unavailable.length) groups.push({ label: 'Not available', options: unavailable });

  // A saved provider who is no longer offered stays selectable so it isn't lost.
  const fixed = ['', 'Online Curriculum', '__out__'];
  if (current && !fixed.includes(current) && !groups.some(g => g.options.some(o => o.value === current && !o.disabled))) {
    // …with the reason, when it clashes with another rotator that day
    const clash = current.split(' / ').some(n => busy(n.trim()));
    groups.push({ label: 'Saved choice', options: [clash
      ? { value: current, label: `⚠ ${current} · with another rotator this day`, tone: 'warn' }
      : { value: current, label: current }] });
  }
  return groups;
}

export const FIXED_OPTIONS: ProvOption[] = [
  { value: '', label: '— unassigned —' },
  { value: 'Online Curriculum', label: '📗 Online Curriculum' },
  { value: '__out__', label: '— Out', tone: 'muted' },
];

// ---------- location badges ----------
/** Colour class for a location badge (legacy getLocStyle). */
export function locClass(loc: string): string {
  const l = (loc || '').toLowerCase();
  if (l.includes('santa monica')) return 'loc-sm';
  if (l.includes('westwood') || l.includes('ww ext')) return 'loc-ww';
  if (/rrumc|rrmc|ranch|inpatient/.test(l)) return 'loc-inpt';
  if (l.includes('westlake')) return 'loc-wlv';
  if (l.includes('online')) return 'loc-online';
  if (l.includes('torrance')) return 'loc-torrance';
  if (l.includes('csc')) return 'loc-csc';
  return 'loc-other';
}
/** Badge text (legacy locBadgeHTML). */
export function locLabel(loc: string): string {
  return loc.replace('WW Extensivist', 'Westwood Ext.').replace('Westlake Village', 'Westlake Vil.').toUpperCase();
}

// ---------- didactics ----------
export function didacticsOn(date: ISODate): DidacticSession | undefined {
  return MA_FELLOWSHIP_DATES.has(date) ? MA_SESSIONS.find(s => s.date === date) : undefined;
}
/** Dr. Ma's sessions that fall on the schedule's dates (visiting rotators attend too). */
export function didacticsFor(dates: ISODate[]): DidacticSession[] {
  const set = new Set(dates);
  return MA_SESSIONS.filter(s => MA_FELLOWSHIP_DATES.has(s.date) && set.has(s.date));
}
