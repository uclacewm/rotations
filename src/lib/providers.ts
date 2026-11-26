// Provider base template (shared with the legacy planner via scripts/gen-legacy-providers.mjs)
import data from '../data/providers.json';

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri';
export type Half = 'am' | 'pm';
export type Tier = 'fellow' | 'md' | 'lac' | (string & {});

export interface HalfFlags { am: boolean; pm: boolean }

export interface ProviderSlot {
  name: string;
  cred: string;
  tier: Tier;
  loc: string;
  avail: HalfFlags;
  pref: HalfFlags;
  note?: string;
}

export type Schedule = Record<Day, ProviderSlot[]>;

export const DAYS: Day[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
export const HALVES: Half[] = ['am', 'pm'];
export const DAY_LABELS: Record<Day, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday',
};

export const SCHEDULE = data.schedule as Schedule;
export const LOCATION_ORDER: string[] = data.locationOrder;
export const LOCATION_STYLES: Record<string, { bg: string; text: string }> = data.locationStyles;
export const BLOCKED_UNTIL: Record<string, string> = data.blockedUntil;
export const BLOCKED_LABEL: Record<string, string> = data.blockedLabel;
export const TEMPLATE_SOURCE: string = data.source;

/** Supabase `overrides` row key, shared by every page: "Name||Location|day|half" */
export function overrideKey(name: string, loc: string, day: Day, half: Half): string {
  return `${name}||${loc}|${day}|${half}`;
}

export function parseOverrideKey(key: string): { name: string; loc: string; day: Day; half: Half } | null {
  const m = /^(.*)\|\|(.*)\|(mon|tue|wed|thu|fri)\|(am|pm)$/.exec(key);
  if (!m) return null;
  return { name: m[1], loc: m[2], day: m[3] as Day, half: m[4] as Half };
}

/** True while a provider must not be scheduled (BLOCKED_UNTIL is exclusive). */
export function isBlocked(name: string, today: Date = new Date(), blockedUntil = BLOCKED_UNTIL): boolean {
  const until = blockedUntil[name];
  if (!until) return false;
  return today < new Date(until + 'T00:00:00');
}

export function blockedLabel(name: string): string {
  return BLOCKED_LABEL[name] ?? `blocked until ${BLOCKED_UNTIL[name]}`;
}
