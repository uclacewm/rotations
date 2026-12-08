// Availability for a dated week: the usual half-days (template + preceptor edits),
// with that week's leave, provider date conflicts, clinic closures and UCLA holidays
// marked on top. Pure; the page passes in the loaded data.
import { SITE_BLOCKS, PROVIDER_DATE_CONFLICTS, type DateConflict, type SiteBlock } from '../data/scheduling';
import { getSlot, type OverrideMap, type ProviderIndex } from './availability';
import { isOnLeave, type LeaveEntry } from './leave';
import { DAYS, type Day, type Half } from './providers';
import type { ISODate } from './rotators';
import { addDays, holidayName } from './weekly';

export type CellState = 'off' | 'on' | 'pref' | 'leave' | 'conflict' | 'closed' | 'holiday';
export interface WeekCell { state: CellState; label?: string }
export interface WeekDay { date: ISODate; day: Day; holiday?: string; closures: SiteBlock[] }

export interface WeekContext {
  index: ProviderIndex;
  overrides: OverrideMap;
  leave: LeaveEntry[];
  conflicts?: DateConflict[];
  blocks?: SiteBlock[];
}

/** Monday–Friday of the week starting on `monday`, with holidays and closures. */
export function weekDays(monday: ISODate, blocks: SiteBlock[] = SITE_BLOCKS): WeekDay[] {
  return DAYS.map((day, i) => {
    const date = addDays(monday, i);
    return { date, day, holiday: holidayName(date), closures: blocks.filter(b => b.date === date) };
  });
}

/**
 * One half-day for one provider at one site. A holiday or closure wins; otherwise
 * a slot the provider doesn't usually work is off, and a usual slot shows leave or
 * a date conflict if there is one.
 */
export function weekCell(ctx: WeekContext, name: string, loc: string, date: ISODate, day: Day, half: Half): WeekCell {
  const hol = holidayName(date);
  if (hol) return { state: 'holiday', label: hol };
  const block = (ctx.blocks ?? SITE_BLOCKS).find(b => b.loc === loc && b.date === date && (b.half === 'both' || b.half === half));
  const slot = getSlot(ctx.index, ctx.overrides, name, loc, day, half);
  if (!slot.avail) return { state: 'off' };
  if (block) return { state: 'closed', label: block.label };
  if (isOnLeave(ctx.leave, name, date, half)) return { state: 'leave', label: 'On leave' };
  const c = (ctx.conflicts ?? PROVIDER_DATE_CONFLICTS).find(x => x.name === name && date >= x.from && date <= x.to && (x.half === 'both' || x.half === half));
  if (c) return { state: 'conflict', label: `${c.icon} ${c.label}${c.note ? ' — ' + c.note : ''}` };
  return { state: slot.pref ? 'pref' : 'on' };
}

/** Who is out this week and when, for the summary above the grid. */
export function outThisWeek(ctx: WeekContext, monday: ISODate): { name: string; what: string }[] {
  const days = weekDays(monday, ctx.blocks);
  const out = new Map<string, string[]>();
  const add = (name: string, s: string) => (out.get(name) ?? out.set(name, []).get(name)!).push(s);
  const short = (d: WeekDay) => d.day.charAt(0).toUpperCase() + d.day.slice(1, 3);
  for (const d of days) {
    if (d.holiday) continue;
    const names = new Set(ctx.leave.filter(e => e.date === d.date).map(e => e.name));
    for (const n of names) {
      const am = isOnLeave(ctx.leave, n, d.date, 'am'), pm = isOnLeave(ctx.leave, n, d.date, 'pm');
      add(n, short(d) + (am && pm ? '' : am ? ' AM' : ' PM'));
    }
    for (const c of ctx.conflicts ?? PROVIDER_DATE_CONFLICTS) {
      if (d.date < c.from || d.date > c.to || names.has(c.name)) continue;
      add(c.name, short(d) + (c.half === 'both' ? '' : ' ' + c.half.toUpperCase()) + ` (${c.label})`);
    }
  }
  return [...out.entries()].map(([name, parts]) => ({ name, what: parts.join(', ') })).sort((a, b) => a.name.localeCompare(b.name));
}
