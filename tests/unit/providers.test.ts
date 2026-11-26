import { describe, expect, it } from 'vitest';
import {
  BLOCKED_UNTIL, DAYS, LOCATION_ORDER, LOCATION_STYLES, SCHEDULE, isBlocked, overrideKey, parseOverrideKey,
} from '../../src/lib/providers';

describe('override keys', () => {
  it('round-trips names with spaces and hyphens', () => {
    const k = overrideKey('Ka-Kit Hui', 'RRUMC Inpatient', 'wed', 'pm');
    expect(k).toBe('Ka-Kit Hui||RRUMC Inpatient|wed|pm');
    expect(parseOverrideKey(k)).toEqual({ name: 'Ka-Kit Hui', loc: 'RRUMC Inpatient', day: 'wed', half: 'pm' });
  });
  it('rejects malformed keys', () => {
    expect(parseOverrideKey('Alan Chu|mon|Santa Monica')).toBeNull();
    expect(parseOverrideKey('Alan Chu||Santa Monica|sat|am')).toBeNull();
  });
});

describe('isBlocked', () => {
  it('blocks before the date and releases on it', () => {
    const until = { X: '2027-01-01' };
    expect(isBlocked('X', new Date('2026-12-31T12:00:00'), until)).toBe(true);
    expect(isBlocked('X', new Date('2027-01-01T08:00:00'), until)).toBe(false);
    expect(isBlocked('Y', new Date(), until)).toBe(false);
  });
});

describe('provider template data', () => {
  const all = DAYS.flatMap(d => SCHEDULE[d].map(p => ({ ...p, day: d })));
  it('has entries for every weekday', () => {
    DAYS.forEach(d => expect(SCHEDULE[d].length).toBeGreaterThan(0));
  });
  it('uses only known locations, each with a color', () => {
    all.forEach(p => {
      expect(LOCATION_ORDER, `${p.name} ${p.day}`).toContain(p.loc);
      expect(LOCATION_STYLES[p.loc]).toBeDefined();
    });
  });
  it('uses known tiers', () => {
    all.forEach(p => expect(['md', 'fellow', 'lac']).toContain(p.tier));
  });
  it('never marks a half preferred that is not available', () => {
    all.forEach(p => {
      if (p.pref.am) expect(p.avail.am, `${p.name} ${p.day} AM`).toBe(true);
      if (p.pref.pm) expect(p.avail.pm, `${p.name} ${p.day} PM`).toBe(true);
    });
  });
  it('lists no provider twice for the same day and location', () => {
    const seen = new Set<string>();
    all.forEach(p => {
      const id = `${p.day}|${p.loc}|${p.name}`;
      expect(seen.has(id), id).toBe(false);
      seen.add(id);
    });
  });
  it('has valid ISO dates in the do-not-schedule list', () => {
    Object.values(BLOCKED_UNTIL).forEach(d => expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/));
  });
});
