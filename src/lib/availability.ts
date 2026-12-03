// Pure availability logic: base template + live overrides. No network, fully unit-tested.
import {
  DAYS, LOCATION_ORDER, overrideKey, parseOverrideKey,
  type Day, type Half, type ProviderSlot, type Schedule, type Tier,
} from './providers';

export interface SlotValue { avail: boolean; pref: boolean }

export interface OverrideRow {
  key: string;
  avail: boolean;
  pref: boolean;
  updated_by?: string | null;
  updated_at?: number | null;
}
export type OverrideMap = Record<string, OverrideRow>;
export type PendingMap = Record<string, SlotValue>;

export interface CustomProvider { name: string; cred?: string; tier?: Tier; locs: string[] }

export interface ProviderEntry {
  cred: string;
  tier: Tier;
  days: Partial<Record<Day, { avail: { am: boolean; pm: boolean }; pref: { am: boolean; pm: boolean } }>>;
}
/** location → provider name → entry */
export type ProviderIndex = Record<string, Record<string, ProviderEntry>>;

export function buildProviderIndex(schedule: Schedule, custom: CustomProvider[] = []): ProviderIndex {
  const idx: ProviderIndex = {};
  for (const day of DAYS) {
    for (const p of schedule[day] ?? []) {
      const loc = p.loc || 'Other';
      idx[loc] ??= {};
      idx[loc][p.name] ??= { cred: p.cred, tier: p.tier, days: {} };
      idx[loc][p.name].days[day] ??= { avail: { ...p.avail }, pref: { ...p.pref } };
    }
  }
  for (const cp of custom) {
    if (!cp?.name || !Array.isArray(cp.locs)) continue;
    for (const loc of cp.locs) {
      idx[loc] ??= {};
      idx[loc][cp.name] ??= { cred: cp.cred ?? '', tier: cp.tier ?? 'md', days: {} };
    }
  }
  return idx;
}

export function allProviderNames(idx: ProviderIndex): string[] {
  return [...new Set(Object.values(idx).flatMap(l => Object.keys(l)))].sort((a, b) => a.localeCompare(b));
}

/** Template locations first (in order), then any extra locations alphabetically. */
export function orderedLocations(idx: ProviderIndex): string[] {
  const extra = Object.keys(idx).filter(l => !LOCATION_ORDER.includes(l)).sort();
  return [...LOCATION_ORDER.filter(l => idx[l]), ...extra];
}

const TIER_ORDER: Record<string, number> = { fellow: 0, md: 1, lac: 2 };
/** Fellows first (schedule first), then attendings, then acupuncturists; by name within a tier. */
export function sortProviderEntries<T extends { tier: Tier }>(entries: [string, T][]): [string, T][] {
  return [...entries].sort((a, b) => {
    const ta = TIER_ORDER[a[1].tier] ?? 3, tb = TIER_ORDER[b[1].tier] ?? 3;
    return ta !== tb ? ta - tb : a[0].localeCompare(b[0]);
  });
}

/** Effective value of one half-day: unsaved edit → saved override → template → off. */
export function getSlot(
  idx: ProviderIndex, overrides: OverrideMap,
  name: string, loc: string, day: Day, half: Half, pending: PendingMap = {},
): SlotValue {
  const k = overrideKey(name, loc, day, half);
  const v = pending[k] ?? overrides[k] ?? baseSlot(idx, name, loc, day, half);
  return { avail: !!v.avail, pref: !!v.avail && !!v.pref };
}

function baseSlot(idx: ProviderIndex, name: string, loc: string, day: Day, half: Half): SlotValue {
  const d = idx[loc]?.[name]?.days?.[day];
  return d ? { avail: d.avail[half], pref: d.pref[half] } : { avail: false, pref: false };
}

/** Whether a provider has anything to show on a day (template entry or a saved override). */
export function hasDayEntry(idx: ProviderIndex, overrides: OverrideMap, name: string, loc: string, day: Day): boolean {
  if (idx[loc]?.[name]?.days?.[day]) return true;
  return overrides[overrideKey(name, loc, day, 'am')] !== undefined
    || overrides[overrideKey(name, loc, day, 'pm')] !== undefined;
}

/** Preceptor page: AM/PM button toggles availability (clears preferred when turned off). */
export function toggleAvail(cur: SlotValue): SlotValue {
  return cur.avail ? { avail: false, pref: false } : { avail: true, pref: false };
}
/** Preceptor page: star toggles preferred; ignored when not available. */
export function togglePref(cur: SlotValue): SlotValue {
  return cur.avail ? { avail: true, pref: !cur.pref } : cur;
}
/** Coordinator grid: one click cycles off → available → preferred → off. */
export function cycleSlot(cur: SlotValue): SlotValue {
  if (!cur.avail) return { avail: true, pref: false };
  if (!cur.pref) return { avail: true, pref: true };
  return { avail: false, pref: false };
}

export interface AvailableProvider {
  name: string; loc: string; cred: string; tier: Tier; pref: boolean; note?: string;
}

/**
 * Providers available for a half-day, as the schedule dropdowns need them.
 * Includes providers whose availability exists only as an override
 * (e.g. a preceptor added an extra clinic day), and skips blocked providers.
 */
export function providersForHalfDay(
  idx: ProviderIndex, overrides: OverrideMap, day: Day, half: Half,
  isBlocked: (name: string) => boolean = () => false,
  schedule?: Schedule,
): AvailableProvider[] {
  const seen = new Set<string>();
  const out: AvailableProvider[] = [];
  const consider = (name: string, loc: string) => {
    const id = name + '||' + loc;
    if (seen.has(id)) return;
    seen.add(id);
    if (isBlocked(name)) return;
    const s = getSlot(idx, overrides, name, loc, day, half);
    if (!s.avail) return;
    const e = idx[loc]?.[name];
    const note = schedule?.[day]?.find((p: ProviderSlot) => p.name === name && p.loc === loc)?.note;
    out.push({ name, loc, cred: e?.cred ?? '', tier: e?.tier ?? 'md', pref: s.pref, ...(note ? { note } : {}) });
  };
  for (const loc of Object.keys(idx)) for (const name of Object.keys(idx[loc])) {
    if (idx[loc][name].days[day]) consider(name, loc);
  }
  for (const key of Object.keys(overrides)) {
    const k = parseOverrideKey(key);
    if (k && k.day === day && k.half === half) consider(k.name, k.loc);
  }
  return out.sort((a, b) => (Number(b.pref) - Number(a.pref))
    || ((TIER_ORDER[a.tier] ?? 3) - (TIER_ORDER[b.tier] ?? 3)) || a.name.localeCompare(b.name));
}

/** Newest override timestamp for a provider (any location/day). */
export function lastUpdatedAt(overrides: OverrideMap, name: string): number {
  let max = 0;
  for (const [k, v] of Object.entries(overrides)) {
    if (k.startsWith(name + '||')) max = Math.max(max, v.updated_at ?? 0);
  }
  return max;
}

/** When a preceptor last looked at their availability: newest "still correct" stamp or edit. */
export function lastCheckedAt(overrides: OverrideMap, confirmations: Record<string, number>, name: string): number {
  return Math.max(lastUpdatedAt(overrides, name), confirmations[name] ?? 0);
}

/** Locations a provider works at, in page order. */
export function locationsFor(idx: ProviderIndex, name: string): string[] {
  return orderedLocations(idx).filter(l => idx[l]?.[name]);
}

/**
 * Notes that apply to one provider: items that start with their name, plus
 * site-wide items (no name) for the sites they work at.
 */
export function notesFor(
  notes: { loc: string; items: string[] }[], name: string, locs: string[],
): { loc: string; text: string }[] {
  const out: { loc: string; text: string }[] = [];
  for (const g of notes) {
    for (const item of g.items) {
      const m = /^([^,—]+),[^—]*—\s*(.*)$/.exec(item);
      if (m) { if (m[1].trim() === name) out.push({ loc: g.loc, text: m[2] }); }
      else if (locs.includes(g.loc)) out.push({ loc: g.loc, text: item });
    }
  }
  return out;
}

export function timeAgo(ts: number | null | undefined, now: number = Date.now()): string {
  if (!ts) return '';
  const d = now - ts;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return Math.floor(d / 60_000) + 'm ago';
  if (d < 86_400_000) return Math.floor(d / 3_600_000) + 'h ago';
  return Math.floor(d / 86_400_000) + 'd ago';
}

/** Readable description of an override row, for the coordinator's change log. */
export function describeChange(row: OverrideRow): { who: string; what: string } {
  const k = parseOverrideKey(row.key);
  const status = row.avail ? (row.pref ? '★ preferred' : '✓ available') : '✗ unavailable';
  if (!k) return { who: row.updated_by ?? '', what: status };
  return { who: row.updated_by || k.name, what: `${k.name} · ${k.loc} · ${k.day.toUpperCase()} ${k.half.toUpperCase()} → ${status}` };
}
