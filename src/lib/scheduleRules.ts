// Scheduling rules checked while a grid is built (Rules & Guide, "Universal Hard Rules").
// Hard rules block approval; the rest are warnings shown beside the grid. Pure.
//
// Blocks: a second acupuncturist on the same day; a preceptor already with another
// rotator that day (except Dr. Ka-Kit Hui and Dr. Ma); a saved provider who is on leave,
// has a date conflict, or whose clinic is closed (leave, conflicts and closures are
// already greyed out in the dropdowns, and holidays already lock the day).
// Warnings: same preceptor more than once in a rotation; more than 2 rotators at a
// location in a session (Dr. Ma and Dr. Ka-Kit Hui may take 2 each, 3 at the site); a week
// short of 2–3 acupuncturist sessions when acupuncturists were free; an MS4's first
// clinical session away from Santa Monica.
// Cherng Scholar tab (a year of single sessions): no once-per-rotation or weekly
// acupuncturist target; instead a provider who doesn't work that weekday/half (e.g.
// after a session is moved) blocks, and one preceptor taking a large share warns.
import { MA_FELLOWSHIP_DATES, MULTI_OK } from '../data/scheduling';
import { providersForHalfDay, type ProviderIndex } from './availability';
import { isOnLeave } from './leave';
import { SCHEDULE, type Half } from './providers';
import type { CherngMap, ISODate, Rotator, SchedEntry } from './rotators';
import { cellLoc, dateConflict, dowOf, md, rowLoc, siteBlock, type GridRow, type OptionContext, type Tab } from './schedule';
import { mondayOf } from './weekly';

export interface Issue { level: 'block' | 'warn'; text: string; date?: ISODate; half?: Half }

const HALVES: Half[] = ['am', 'pm'];
const NOT_PROVIDER = new Set(['', 'Online Curriculum', '__out__', '__conflict__', '__locked__', '__blocked__']);
const isProvider = (v: string | undefined): v is string => !!v && !NOT_PROVIDER.has(v);
/** "Katie Hu / Ka-Kit Hui" counts as both. */
const names = (v: string) => v.split(' / ').map(x => x.trim()).filter(Boolean);
const H = (h: Half) => h.toUpperCase();

/** Whether a provider is an acupuncturist (tier "lac" anywhere in the index). */
export function isAcupuncturist(index: ProviderIndex, name: string): boolean {
  return Object.values(index).some(loc => loc[name]?.tier === 'lac');
}

/** Each other rotator's current schedule: the newest approved version per schedule, else its newest draft. */
export function currentEntries(history: SchedEntry[]): SchedEntry[] {
  const base = (h: SchedEntry) => (h.key || `${h.rotatorId}-${h.startDate}`).replace(/-v\d+$/, '');
  const pick = new Map<string, SchedEntry>();
  for (const h of history) { // newest first
    const cur = pick.get(base(h));
    if (!cur || (h.approved && (!cur.approved || (h.version || 1) > (cur.version || 1)))) pick.set(base(h), h);
  }
  return [...pick.values()];
}

/** Who other rotators are with in each session, keyed "date|am": one entry per rotator. */
export function othersBySession(history: SchedEntry[], rotators: Rotator[], cherng: CherngMap, excludeRotatorId: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (date: ISODate, half: Half, v: string | undefined) => {
    if (!isProvider(v)) return;
    const k = `${date}|${half}`;
    (out.get(k) ?? out.set(k, []).get(k)!).push(v);
  };
  for (const h of currentEntries(history)) {
    if (String(h.rotatorId) === excludeRotatorId) continue;
    for (const row of h.ms4Grid || h.resGrid || []) if (row.date) { add(row.date, 'am', row.am); add(row.date, 'pm', row.pm); }
  }
  const cherngIds = new Set(rotators.filter(r => r.type === 'cherng').map(r => String(r.id)));
  for (const [k, v] of Object.entries(cherng)) {
    const i = k.lastIndexOf(':');
    const id = k.slice(0, i), date = k.slice(i + 1);
    if (id === excludeRotatorId || !cherngIds.has(id)) continue;
    add(date, 'am', v.am); add(date, 'pm', v.pm);
  }
  return out;
}

/**
 * How many other rotators each preceptor has on each date (either half), keyed by date:
 * date → name → rotator count. A rotator with the same preceptor all day counts once.
 */
export function othersByDay(history: SchedEntry[], rotators: Rotator[], cherng: CherngMap, excludeRotatorId: string): Map<ISODate, Map<string, number>> {
  const seen = new Map<ISODate, Map<string, Set<string>>>();
  const add = (rot: string, date: ISODate, v: string | undefined) => {
    if (!isProvider(v)) return;
    const day = seen.get(date) ?? seen.set(date, new Map()).get(date)!;
    for (const n of names(v)) (day.get(n) ?? day.set(n, new Set()).get(n)!).add(rot);
  };
  for (const h of currentEntries(history)) {
    const id = String(h.rotatorId ?? h.rotatorName ?? '');
    if (id === excludeRotatorId) continue;
    for (const row of h.ms4Grid || h.resGrid || []) if (row.date) { add(id, row.date, row.am); add(id, row.date, row.pm); }
  }
  const cherngIds = new Set(rotators.filter(r => r.type === 'cherng').map(r => String(r.id)));
  for (const [k, v] of Object.entries(cherng)) {
    const i = k.lastIndexOf(':');
    const id = k.slice(0, i), date = k.slice(i + 1);
    if (id === excludeRotatorId || !cherngIds.has(id)) continue;
    add(id, date, v.am); add(id, date, v.pm);
  }
  const out = new Map<ISODate, Map<string, number>>();
  for (const [date, day] of seen) out.set(date, new Map([...day].map(([n, set]) => [n, set.size])));
  return out;
}

export interface RuleContext extends OptionContext {
  tab: Tab;
  /** othersBySession for this rotator */
  sessions: Map<string, string[]>;
}

export function scheduleIssues(rows: GridRow[], ctx: RuleContext): Issue[] {
  const issues: Issue[] = [];
  const lac = (n: string) => isAcupuncturist(ctx.index, n);
  const clinical = rows.filter(r => r.type === 'clinical');
  const cells = clinical.flatMap(r => HALVES.filter(h => !(h === 'am' ? r.lockAM : r.lockPM)).map(h => ({ r, h, v: r[h] })));

  // ---- blocks ----
  for (const r of clinical) {
    const a = isProvider(r.am) && !r.lockAM ? names(r.am).filter(lac) : [];
    const p = isProvider(r.pm) && !r.lockPM ? names(r.pm).filter(lac) : [];
    const lacs = [...new Set([...a, ...p])]; // the same acupuncturist all day counts once
    if (lacs.length > 1) issues.push({ level: 'block', date: r.date, text: `${md(r.date)}: two acupuncturists the same day (${lacs.join(', ')}). Use MD/LAc or MD/MD.` });
  }
  for (const { r, h, v } of cells) {
    if (!isProvider(v)) continue;
    for (const n of names(v)) {
      if (isOnLeave(ctx.leave, n, r.date, h)) issues.push({ level: 'block', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${n} is on leave.` });
      const c = dateConflict(n, r.date, h);
      if (c) issues.push({ level: 'block', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${n} is unavailable (${c.label}).` });
    }
    const b = siteBlock(rowLoc(r, h), r.date, h);
    if (b) issues.push({ level: 'block', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${b.label}.` });
  }
  // A preceptor already with another rotator that day (Dr. Ka-Kit Hui and Dr. Ma's didactics excepted).
  const busyDone = new Set<string>();
  for (const { r, v } of cells) {
    if (!isProvider(v)) continue;
    for (const n of names(v)) {
      const n2 = ctx.byDay?.get(r.date)?.get(n) ?? 0;
      const k = `${r.date}|${n}`;
      if (!n2 || MULTI_OK.has(n) || busyDone.has(k)) continue;
      busyDone.add(k);
      issues.push({ level: 'block', date: r.date, text: `${md(r.date)}: ${n} is already with ${n2 > 1 ? `${n2} other rotators` : 'another rotator'} that day.` });
    }
  }

  // ---- warnings ----
  // Same preceptor more than once in the rotation (Dr. Ma's didactics are a class, not a preceptorship)
  const seen = new Map<string, ISODate[]>();
  for (const { r, v } of cells) {
    if (!isProvider(v)) continue;
    for (const n of names(v)) {
      if (n === 'Xiuling Ma' && MA_FELLOWSHIP_DATES.has(r.date)) continue;
      const d = seen.get(n) ?? [];
      if (!d.includes(r.date)) d.push(r.date);
      seen.set(n, d);
    }
  }
  if (ctx.tab !== 'cherng') for (const [n, dates] of seen) if (dates.length > 1) {
    issues.push({ level: 'warn', text: `${n} is with this rotator ${dates.length} times (${dates.map(md).join(', ')}). Aim for once per rotation; if unavoidable, use fellows and avoid consecutive weeks.` });
  }

  // Location and preceptor caps per session
  for (const { r, h, v } of cells) {
    if (!isProvider(v)) continue;
    const others = ctx.sessions.get(`${r.date}|${h}`) ?? [];
    const loc = rowLoc(r, h);
    for (const n of names(v)) {
      if (!MULTI_OK.has(n)) continue; // others: blocked above when busy that day
      const same = others.filter(o => names(o).includes(n)).length;
      const cap = 2;
      if (same + 1 > cap) issues.push({ level: 'warn', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${n} already has ${same} other rotator${same > 1 ? 's' : ''} this session${MULTI_OK.has(n) ? ' (limit 2)' : ''}.` });
    }
    const atLoc = others.filter(o => cellLoc(o, r.date) === loc);
    const multi = [v, ...atLoc].some(o => names(o).some(n => MULTI_OK.has(n)));
    const limit = multi ? 3 : 2;
    if (atLoc.length + 1 > limit) issues.push({ level: 'warn', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${atLoc.length + 1} rotators at ${loc} (limit ${limit}).` });
  }

  // 2–3 acupuncturist sessions a week, when acupuncturists were free (weeks with no
  // provider assigned yet are skipped: they haven't been drafted)
  if (rows.some(r => r.week != null)) {
    const weeks = new Map<ISODate, typeof cells>();
    for (const c of cells) { const w = mondayOf(c.r.date); (weeks.get(w) ?? weeks.set(w, []).get(w)!).push(c); }
    for (const [w, list] of weeks) {
      if (!list.some(c => isProvider(c.v))) continue; // not drafted yet
      const used = list.filter(c => isProvider(c.v) && names(c.v).some(lac)).length;
      const free = list.filter(c => providersForHalfDay(ctx.index, ctx.overrides, dowOf(c.r.date), c.h, () => false, SCHEDULE)
        .some(p => p.tier === 'lac' && !isOnLeave(ctx.leave, p.name, c.r.date, c.h) && !dateConflict(p.name, c.r.date, c.h))).length;
      const label = `Week of ${md(w)}`;
      if (used > 3) issues.push({ level: 'warn', text: `${label}: ${used} acupuncturist sessions (target 2–3).` });
      else if (used < 2 && free > used) issues.push({ level: 'warn', text: `${label}: ${used} acupuncturist session${used === 1 ? '' : 's'}, target 2–3 (acupuncturists are free on ${free} half-day${free === 1 ? '' : 's'}).` });
    }
  }

  if (ctx.tab === 'cherng') {
    // A session date that became a holiday or a full-day block has to move or go.
    for (const r of rows) if (r.type === 'holiday' || r.type === 'blocked') {
      issues.push({ level: 'block', date: r.date, text: `${md(r.date)}: ${r.type === 'holiday' ? 'holiday, no clinic' : 'the scholar is blocked that day'}. Move or remove this date.` });
    }
    issues.push(...cherngIssues(cells, seen, ctx));
  }

  // MS4: first clinical session at Santa Monica
  if (ctx.tab === 'ms4') {
    const first = cells.find(c => isProvider(c.v));
    if (first) {
      const loc = rowLoc(first.r, first.h);
      if (loc !== 'Santa Monica') issues.push({ level: 'warn', date: first.r.date, half: first.h, text: `${md(first.r.date)} ${H(first.h)}: an MS4's first clinical session should be at Santa Monica (this one is ${loc}).` });
    }
  }
  return issues;
}

/** Above this share of a scholar's sessions, one preceptor gets a warning (from 6 sessions up). */
export const CHERNG_SHARE_LIMIT = 0.4;
const CHERNG_SHARE_MIN = 6;

function cherngIssues(cells: { r: GridRow; h: Half; v: string }[], seen: Map<string, ISODate[]>, ctx: RuleContext): Issue[] {
  const out: Issue[] = [];
  // Provider not in clinic that weekday/half (the dropdown never offers this, but a moved session keeps its provider)
  for (const { r, h, v } of cells) {
    if (!isProvider(v)) continue;
    const here = providersForHalfDay(ctx.index, ctx.overrides, dowOf(r.date), h, () => false, SCHEDULE);
    for (const n of names(v)) {
      const maOk = n !== 'Xiuling Ma' || MA_FELLOWSHIP_DATES.has(r.date);
      if (!maOk || !here.some(p => p.name === n)) {
        out.push({ level: 'block', date: r.date, half: h, text: `${md(r.date)} ${H(h)}: ${n} isn't in clinic ${DAY_NAMES[dowOf(r.date)]} ${H(h)}. Pick another provider or date.` });
      }
    }
  }
  // One preceptor with a large share of the year's sessions
  const sessions = new Set(cells.filter(c => isProvider(c.v)).map(c => c.r.date)).size;
  if (sessions >= CHERNG_SHARE_MIN) {
    for (const [n, dates] of seen) {
      if (dates.length / sessions > CHERNG_SHARE_LIMIT) {
        out.push({ level: 'warn', text: `${n} has ${dates.length} of ${sessions} sessions (${Math.round((dates.length / sessions) * 100)}%). Spread the year across more preceptors.` });
      }
    }
  }
  return out;
}
const DAY_NAMES: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };

/** Exceptions that still match a current ⛔ item (stale ones drop off once the problem is gone). */
export function liveExceptions(issues: Issue[], allowed: string[]): string[] {
  const blocks = new Set(issues.filter(i => i.level === 'block').map(i => i.text));
  return [...new Set(allowed)].filter(t => blocks.has(t));
}

/** ⛔ items not allowed as exceptions: these hold Approve. */
export function openBlocks(issues: Issue[], allowed: string[]): Issue[] {
  const ok = new Set(allowed);
  return issues.filter(i => i.level === 'block' && !ok.has(i.text));
}
