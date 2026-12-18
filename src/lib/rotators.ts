// Rotators and saved schedules, as the legacy planner stores them in rot_docs.
// Pure functions only (no Supabase); ported from public/legacy/js/planner-app.js.
//
// Where the data lives:
//   rot_docs private/seed .seed_rotators   master rotator list (coordinators only)
//   rot_docs rotators/<id>                  rotators edited or added in the planner
//   rot_docs rotator_tombstones/<id>        rotators deleted in the planner
//   rot_docs approved_schedules/<key>       approved schedules
//   localStorage 'cewm-sched-history'       this browser's saved drafts

export type ISODate = string; // YYYY-MM-DD

export interface DateSession { date: ISODate; session?: string }

export interface Rotator {
  id: string | number;
  name: string;
  type?: string;
  start?: ISODate;
  end?: ISODate;
  /** Scattered rotators: specific dates. */
  dates?: ISODate[];
  /** Scattered rotators: specific dates with am/pm. */
  dateSessions?: DateSession[];
  /** Hybrid rotators: continuous blocks in addition to (or instead of) dates. */
  dateRanges?: { start: ISODate; end: ISODate }[];
  degree?: string;
  affil?: string;
  specialty?: string;
  trainingYear?: string;
  [field: string]: unknown;
}

/**
 * One day of a saved schedule. am/pm hold a provider name or a marker:
 * '__out__', '__locked__', '__blocked__', '__conflict__', 'Online Curriculum'.
 */
export interface SchedRow {
  date: ISODate;
  am?: string;
  pm?: string;
  amLoc?: string;
  pmLoc?: string;
  /** 'clinical' | 'online' | 'holiday' | 'jeopardy' | 'sick' | 'blocked' */
  dayType?: string;
  dow?: string;
}

/** Cherng scholars' pre-assigned providers, keyed "rotatorId:YYYY-MM-DD" (rot_docs private/seed). */
export type CherngMap = Record<string, { am?: string; pm?: string; amLoc?: string; pmLoc?: string }>;

export interface SchedEntry {
  key?: string;
  rotatorId?: string | number;
  rotatorName?: string;
  rotatorType?: string;
  startDate?: ISODate;
  ms4Grid?: SchedRow[] | null;
  resGrid?: SchedRow[] | null;
  approved?: boolean;
  version?: number;
  savedAt?: string;
  /** ⛔ rule-check items allowed as exceptions (their text), confirmed by the approver */
  exceptions?: string[];
}

export const TYPE_LABELS: Record<string, string> = {
  ms4: 'MS4', fellow: 'Fellow', hpm: 'Fellow', resident: 'Resident',
  visiting: 'Visiting', cherng: 'Cherng Scholar',
};

/**
 * A rotator's type as shown in lists, calendars and emails. Fellows are named by
 * their specialty ("GI Fellow"), or plain "Fellow" without one. Every fellow added
 * in the planner is saved as type 'hpm', so the type alone never means HPM.
 */
export function rotatorTypeLabel(type?: string, specialty?: string): string {
  const t = type ?? '';
  if (t !== 'fellow' && t !== 'hpm') return TYPE_LABELS[t] ?? t;
  const spec = (specialty ?? '').trim().replace(/\s*fellow(ship)?$/i, '');
  return spec ? `${spec} Fellow` : 'Fellow';
}

const sameId = (a: unknown, b: unknown) => String(a) === String(b);

/**
 * Fields a coordinator can change on a rotator from the master list (seed). Edits
 * are saved as rot_docs rotators/<id>; everything else keeps coming from the seed.
 */
export const SEED_EDITABLE = ['email', 'notes', 'session', 'coordName', 'coordEmail', 'gmeStatus', 'blockedDates'] as const;

/**
 * The planner's rotator list: rotators added in the planner, plus seed rotators
 * that weren't deleted (with any saved edits to SEED_EDITABLE fields applied).
 * Seed classification fields always win. (Legacy: _applyRotatorMerge, which
 * ignored saved edits to seed rotators, so they were lost on reload.)
 */
export function mergeRotators(seed: Rotator[], saved: Rotator[], tombstones: Iterable<string>): Rotator[] {
  const dead = new Set([...tombstones].map(String));
  const seedIds = new Set(seed.map(s => String(s.id)));
  const valid = saved.filter(r => r && r.id != null && r.name);
  const added = valid.filter(r => !seedIds.has(String(r.id)));
  const edits = new Map(valid.filter(r => seedIds.has(String(r.id))).map(r => [String(r.id), r]));
  const addedIds = new Set(added.map(r => String(r.id)));
  const seedFill = seed.filter(s => !addedIds.has(String(s.id)) && !dead.has(String(s.id))).map(s => {
    const e = edits.get(String(s.id));
    if (!e) return s;
    const patch: Partial<Rotator> = {};
    for (const k of SEED_EDITABLE) if (e[k] !== undefined) patch[k] = e[k];
    return { ...s, ...patch };
  });
  const byId = new Map(seed.map(s => [String(s.id), s]));
  const byName = new Map(seed.map(s => [s.name.toLowerCase(), s]));
  const merged = [...added, ...seedFill].map(r => {
    const s = byId.get(String(r.id));
    if (s) {
      return {
        ...r, specialty: s.specialty, trainingYear: s.trainingYear, affil: s.affil || '', degree: s.degree,
        type: s.type, name: s.name, start: s.start, end: s.end,
        dates: r.dates || s.dates, dateSessions: r.dateSessions || s.dateSessions,
      };
    }
    const n = byName.get((r.name || '').toLowerCase());
    if (n) return { ...r, specialty: n.specialty, trainingYear: n.trainingYear, affil: n.affil || '', degree: n.degree, type: n.type };
    return r;
  });
  return merged.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}

/** A Cherng scholar's pre-assigned providers for one session date. */
export interface Preassigned { am?: string; pm?: string; /** set only when not the provider's template location */ amLoc?: string; pmLoc?: string }

/**
 * One-time move to a single source: every rotator the planner shows today, as a
 * full record to save in rot_docs rotators/<id>. The records match what mergeRotators
 * shows, so nothing on screen changes; Cherng pre-assignments from the seed's
 * provider map move onto their scholar's record as `preassigned` (date → am/pm).
 */
export function consolidateRotators(seed: Rotator[], saved: Rotator[], tombstones: Iterable<string>, cherng: CherngMap): Rotator[] {
  const byRotator = new Map<string, Record<ISODate, Preassigned>>();
  for (const [key, v] of Object.entries(cherng)) {
    const i = key.lastIndexOf(':');
    if (i < 1 || !v) continue;
    const id = key.slice(0, i), date = key.slice(i + 1);
    const map = byRotator.get(id) ?? {};
    map[date] = { am: v.am || '', pm: v.pm || '' };
    byRotator.set(id, map);
  }
  return mergeRotators(seed, saved, tombstones).map(r => {
    const pre = byRotator.get(String(r.id));
    return pre ? { ...r, preassigned: { ...pre, ...(r.preassigned as Record<ISODate, Preassigned> | undefined) } } : r;
  });
}

/** The planner's rotator list once consolidated: saved records, minus deleted ones. */
/** Older records say "external" for a visiting rotator; it means the same, so it's read as "visiting". */
export function withVisitingType<T extends { type?: string; rotatorType?: string }>(r: T): T {
  if (!r || (r.type !== 'external' && r.rotatorType !== 'external')) return r;
  return { ...r, ...(r.type === 'external' ? { type: 'visiting' } : {}), ...(r.rotatorType === 'external' ? { rotatorType: 'visiting' } : {}) };
}

export function recordRotators(saved: Rotator[], tombstones: Iterable<string>): Rotator[] {
  const dead = new Set([...tombstones].map(String));
  return saved.filter(r => r && r.id != null && r.name && !dead.has(String(r.id)))
    .sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}

/** Cherng pre-assignments keyed "rotatorId:YYYY-MM-DD", built from rotator records. */
export function cherngMapFrom(rotators: Rotator[]): CherngMap {
  const out: CherngMap = {};
  for (const r of rotators) {
    const pre = r.preassigned as Record<ISODate, Preassigned> | undefined;
    if (!pre) continue;
    for (const [date, v] of Object.entries(pre)) {
      if (v && (v.am || v.pm)) out[`${r.id}:${date}`] = { am: v.am || '', pm: v.pm || '', ...(v.amLoc ? { amLoc: v.amLoc } : {}), ...(v.pmLoc ? { pmLoc: v.pmLoc } : {}) };
    }
  }
  return out;
}

/**
 * Saved schedules: this browser's drafts merged with the shared approved ones.
 * For the same key, an approved shared entry wins unless the local one is a newer
 * approved version. Newest first. (Legacy: getSchedHistory.)
 */
export function mergeSchedHistory(local: SchedEntry[], shared: SchedEntry[]): SchedEntry[] {
  const valid = (h: SchedEntry) => !!h && !!h.rotatorName && !!(h.ms4Grid || h.resGrid);
  const loc = local.filter(valid);
  const sh = shared.filter(valid);
  if (sh.length === 0) return loc;
  const merged = new Map<string, SchedEntry>();
  for (const h of loc) if (h.key) merged.set(h.key, h);
  for (const h of sh) {
    if (!h.key) continue;
    const cur = merged.get(h.key);
    if (!cur || (h.approved && (!cur.approved || (h.version || 1) >= (cur.version || 1)))) merged.set(h.key, h);
  }
  return [...merged.values()].sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
}

/** A cell that holds a real provider (not out, online or locked). */
export function isRealProvider(p: string | undefined): p is string {
  return !!p && p !== '__out__' && p !== 'Online Curriculum' && p !== '__locked__';
}

/** Scattered rotators have specific dates; block rotators have only start–end. */
export function isScattered(r: Rotator): boolean {
  return !!(r.dateSessions?.length || r.dates?.length);
}

/** The rotator's specific dates (scattered), sorted, or null for a block rotation. */
export function sessionDates(r: Rotator): ISODate[] | null {
  const d = r.dateSessions?.length ? r.dateSessions.map(s => s.date) : r.dates?.length ? r.dates : null;
  return d ? [...d].sort() : null;
}

export function lastDay(r: Rotator): ISODate {
  return sessionDates(r)?.slice(-1)[0] ?? r.end ?? '';
}

// ---------- date formatting (all dates are local calendar days) ----------
const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
/** 2026-10-19 → 10/19/26 */
export const fmtShort = (iso: ISODate) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${m}/${d}/${y.slice(2)}`; };
/** 2026-10-19 → 10/19/26 without leading zeros (e.g. 1/5/27) */
export const fmtShortNz = (iso: ISODate) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+m}/${+d}/${y.slice(2)}`; };
/** 2026-10-19 → October 19, 2026 */
export const fmtMedium = (iso: ISODate) => iso ? at(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
/** 2026-10-19 → Monday, October 19, 2026 */
export const fmtLong = (iso: ISODate) => iso ? at(iso).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : '';

/** Today's local date as YYYY-MM-DD. */
export function todayISO(now = new Date()): ISODate {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Dates shown next to a rotator's name: each scattered date, or the start–end range. */
export function dateDisplay(r: Rotator): string {
  const s = sessionDates(r);
  if (s) return s.map(fmtShort).join(', ');
  return [r.start ? fmtShort(r.start) : '', r.end ? fmtShort(r.end) : ''].filter(Boolean).join('–');
}

export interface RotatorOption { id: string; label: string }
export interface RotatorOptions { upcoming: RotatorOption[]; completed: RotatorOption[] }

/** Rotators for a picker: upcoming (soonest start first), then completed (most recent first). */
export function rotatorOptions(rotators: Rotator[], filter: (r: Rotator) => boolean, today: ISODate): RotatorOptions {
  const label = (r: Rotator) => {
    const t = rotatorTypeLabel(r.type, r.specialty);
    const d = dateDisplay(r);
    return `${r.name}, ${t}${d ? ' · ' + d : ''}`;
  };
  const list = rotators.filter(filter);
  const done = (r: Rotator) => (r.end || '9') < today;
  return {
    upcoming: list.filter(r => !done(r)).sort((a, b) => (a.start || '').localeCompare(b.start || ''))
      .map(r => ({ id: String(r.id), label: label(r) })),
    completed: list.filter(done).sort((a, b) => (b.start || '').localeCompare(a.start || ''))
      .map(r => ({ id: String(r.id), label: label(r) })),
  };
}

/** Rotators for the evaluation picker: by last day, soonest first; finished ones after. */
export function evalOptions(rotators: Rotator[], today: ISODate): RotatorOptions {
  const label = (r: Rotator) => { const l = lastDay(r); return `${r.name}${l ? ' · last day ' + fmtMedium(l) : ''}`; };
  return {
    upcoming: rotators.filter(r => lastDay(r) >= today).sort((a, b) => lastDay(a).localeCompare(lastDay(b)))
      .map(r => ({ id: String(r.id), label: label(r) })),
    completed: rotators.filter(r => lastDay(r) < today).sort((a, b) => lastDay(b).localeCompare(lastDay(a)))
      .map(r => ({ id: String(r.id), label: label(r) })),
  };
}

export function findRotator(rotators: Rotator[], id: string): Rotator | undefined {
  return rotators.find(r => sameId(r.id, id));
}

/** First and last name, split on the first space. */
export function splitName(name: string): { first: string; last: string } {
  const parts = (name || '').trim().split(/\s+/);
  return { first: parts[0] || '', last: parts.slice(1).join(' ') };
}
