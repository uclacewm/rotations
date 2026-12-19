// Providers whose name changed. Records saved before the change (schedules, leave, rotators,
// availability) still hold the old spelling; they are read with the current one, so the same
// person is never treated as two. Saving a record again stores the current name. Pure.
import type { OverrideMap, OverrideRow } from './availability';

/** Old spelling → the name in src/data/providers.json. */
const RENAMED: [RegExp, string][] = [
  [/\bEd Hui\b/g, 'Edward Hui'],
];

export const currentName = (text: string): string => RENAMED.reduce((s, [old, name]) => s.replace(old, name), text);

/** A copy of saved data with the current names in every text, at any depth. */
export function withCurrentNames<T>(data: T): T {
  if (typeof data === 'string') return currentName(data) as T;
  if (Array.isArray(data)) return data.map(withCurrentNames) as T;
  if (data && typeof data === 'object') {
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, withCurrentNames(v)])) as T;
  }
  return data;
}

/** Availability rows by key (the key holds the name). If both spellings were saved, the newest edit counts. */
export function overridesByCurrentName(rows: OverrideRow[]): OverrideMap {
  const out: OverrideMap = {};
  for (const r of rows) {
    const row = { ...r, key: currentName(r.key), updated_by: r.updated_by && currentName(r.updated_by) };
    const prev = out[row.key];
    if (!prev || Number(row.updated_at ?? 0) >= Number(prev.updated_at ?? 0)) out[row.key] = row;
  }
  return out;
}
