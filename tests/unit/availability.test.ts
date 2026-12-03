import { describe, expect, it } from 'vitest';
import {
  allProviderNames, buildProviderIndex, cycleSlot, describeChange, getSlot, hasDayEntry, lastCheckedAt, lastUpdatedAt,
  locationsFor, notesFor, orderedLocations, providersForHalfDay, sortProviderEntries, timeAgo, toggleAvail, togglePref,
  type OverrideMap,
} from '../../src/lib/availability';
import { overrideKey, type Schedule } from '../../src/lib/providers';

const p = (name: string, loc: string, am: [boolean, boolean], pm: [boolean, boolean], tier = 'md', cred = 'MD') =>
  ({ name, cred, tier, loc, avail: { am: am[0], pm: pm[0] }, pref: { am: am[1], pm: pm[1] } });

const schedule: Schedule = {
  mon: [p('Alan Chu', 'Santa Monica', [true, false], [true, true]), p('Pat Fellow', 'Santa Monica', [true, false], [false, false], 'fellow')],
  tue: [p('Alan Chu', 'Santa Monica', [false, false], [true, false]), p('Sam Lac', 'Santa Monica', [true, true], [false, false], 'lac', 'LAc')],
  wed: [], thu: [],
  fri: [p('Irene Wang', 'Santa Monica', [true, false], [false, false]), p('Irene Wang', 'RRUMC Inpatient', [true, false], [false, false])],
};
const row = (name: string, loc: string, day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri', half: 'am' | 'pm', avail: boolean, pref = false, at = 1) =>
  ({ key: overrideKey(name, loc, day, half), avail, pref, updated_by: name, updated_at: at });
const map = (...rows: ReturnType<typeof row>[]): OverrideMap => Object.fromEntries(rows.map(r => [r.key, r]));

describe('buildProviderIndex', () => {
  it('groups by location then provider, keeping one entry per day', () => {
    const idx = buildProviderIndex(schedule);
    expect(Object.keys(idx).sort()).toEqual(['RRUMC Inpatient', 'Santa Monica']);
    expect(Object.keys(idx['Santa Monica']['Alan Chu'].days)).toEqual(['mon', 'tue']);
  });
  it('adds coordinator-added providers with no template days', () => {
    const idx = buildProviderIndex(schedule, [{ name: 'New Doc', cred: 'DO', tier: 'md', locs: ['Torrance'] }]);
    expect(idx['Torrance']['New Doc']).toEqual({ cred: 'DO', tier: 'md', days: {} });
    expect(allProviderNames(idx)).toContain('New Doc');
  });
  it('ignores malformed custom entries', () => {
    const idx = buildProviderIndex(schedule, [{ name: '', locs: ['X'] }, { name: 'Y' } as never]);
    expect(idx['X']).toBeUndefined();
  });
});

describe('getSlot precedence', () => {
  const idx = buildProviderIndex(schedule);
  it('uses the template when nothing else is set', () => {
    expect(getSlot(idx, {}, 'Alan Chu', 'Santa Monica', 'mon', 'pm')).toEqual({ avail: true, pref: true });
  });
  it('saved override beats the template', () => {
    const ov = map(row('Alan Chu', 'Santa Monica', 'mon', 'pm', false));
    expect(getSlot(idx, ov, 'Alan Chu', 'Santa Monica', 'mon', 'pm')).toEqual({ avail: false, pref: false });
  });
  it('unsaved edit beats the saved override', () => {
    const ov = map(row('Alan Chu', 'Santa Monica', 'mon', 'pm', false));
    const pending = { [overrideKey('Alan Chu', 'Santa Monica', 'mon', 'pm')]: { avail: true, pref: false } };
    expect(getSlot(idx, ov, 'Alan Chu', 'Santa Monica', 'mon', 'pm', pending)).toEqual({ avail: true, pref: false });
  });
  it('never reports preferred when not available', () => {
    const ov = map(row('Alan Chu', 'Santa Monica', 'mon', 'am', false, true));
    expect(getSlot(idx, ov, 'Alan Chu', 'Santa Monica', 'mon', 'am').pref).toBe(false);
  });
  it('is off for days without template or override', () => {
    expect(getSlot(idx, {}, 'Alan Chu', 'Santa Monica', 'wed', 'am')).toEqual({ avail: false, pref: false });
  });
  it('keeps the same provider at two locations separate', () => {
    const ov = map(row('Irene Wang', 'Santa Monica', 'fri', 'am', false));
    expect(getSlot(idx, ov, 'Irene Wang', 'Santa Monica', 'fri', 'am').avail).toBe(false);
    expect(getSlot(idx, ov, 'Irene Wang', 'RRUMC Inpatient', 'fri', 'am').avail).toBe(true);
  });
});

describe('hasDayEntry', () => {
  const idx = buildProviderIndex(schedule);
  it('is true for template days and for override-only days', () => {
    expect(hasDayEntry(idx, {}, 'Alan Chu', 'Santa Monica', 'mon')).toBe(true);
    expect(hasDayEntry(idx, {}, 'Alan Chu', 'Santa Monica', 'wed')).toBe(false);
    expect(hasDayEntry(idx, map(row('Alan Chu', 'Santa Monica', 'wed', 'pm', true)), 'Alan Chu', 'Santa Monica', 'wed')).toBe(true);
  });
});

describe('slot toggles', () => {
  it('preceptor AM/PM button turns on, and off clears preferred', () => {
    expect(toggleAvail({ avail: false, pref: false })).toEqual({ avail: true, pref: false });
    expect(toggleAvail({ avail: true, pref: true })).toEqual({ avail: false, pref: false });
  });
  it('preferred star only works when available', () => {
    expect(togglePref({ avail: true, pref: false })).toEqual({ avail: true, pref: true });
    expect(togglePref({ avail: false, pref: false })).toEqual({ avail: false, pref: false });
  });
  it('coordinator click cycles off → available → preferred → off', () => {
    const a = cycleSlot({ avail: false, pref: false });
    const b = cycleSlot(a);
    const c = cycleSlot(b);
    expect([a, b, c]).toEqual([{ avail: true, pref: false }, { avail: true, pref: true }, { avail: false, pref: false }]);
  });
});

describe('providersForHalfDay (schedule dropdowns)', () => {
  const idx = buildProviderIndex(schedule);
  it('lists available providers, preferred first, then fellows before attendings', () => {
    expect(providersForHalfDay(idx, {}, 'mon', 'am').map(x => x.name)).toEqual(['Pat Fellow', 'Alan Chu']);
    expect(providersForHalfDay(idx, {}, 'mon', 'pm').map(x => [x.name, x.pref])).toEqual([['Alan Chu', true]]);
  });
  it('includes a provider whose availability exists only as an override', () => {
    // A preceptor added Wednesday at RRUMC, which is not in the template
    const ov = map(row('Irene Wang', 'RRUMC Inpatient', 'wed', 'am', true));
    expect(providersForHalfDay(idx, ov, 'wed', 'am')).toEqual([
      { name: 'Irene Wang', loc: 'RRUMC Inpatient', cred: 'MD', tier: 'md', pref: false },
    ]);
  });
  it('drops providers turned off by an override and blocked providers', () => {
    const ov = map(row('Alan Chu', 'Santa Monica', 'mon', 'am', false));
    expect(providersForHalfDay(idx, ov, 'mon', 'am').map(x => x.name)).toEqual(['Pat Fellow']);
    expect(providersForHalfDay(idx, {}, 'mon', 'am', n => n === 'Pat Fellow').map(x => x.name)).toEqual(['Alan Chu']);
  });
});

describe('ordering and display helpers', () => {
  it('orders template locations first, then extra ones', () => {
    const idx = buildProviderIndex(schedule, [{ name: 'Z', locs: ['Zeta Clinic'] }]);
    expect(orderedLocations(idx)).toEqual(['Santa Monica', 'RRUMC Inpatient', 'Zeta Clinic']);
  });
  it('sorts fellows, attendings, acupuncturists, then by name', () => {
    const e = sortProviderEntries([['B', { tier: 'lac' }], ['C', { tier: 'md' }], ['A', { tier: 'md' }], ['D', { tier: 'fellow' }]]);
    expect(e.map(x => x[0])).toEqual(['D', 'A', 'C', 'B']);
  });
  it('finds the newest edit per provider', () => {
    const ov = map(row('Alan Chu', 'Santa Monica', 'mon', 'am', true, false, 5), row('Alan Chu', 'Santa Monica', 'tue', 'am', true, false, 9), row('Alan Chuang', 'X', 'mon', 'am', true, false, 99));
    expect(lastUpdatedAt(ov, 'Alan Chu')).toBe(9);
  });
  it('formats relative times', () => {
    const now = 1_000_000_000;
    expect(timeAgo(null, now)).toBe('');
    expect(timeAgo(now - 10_000, now)).toBe('just now');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5m ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe('2d ago');
  });
  it('describes a change for the log', () => {
    expect(describeChange(row('Alan Chu', 'Santa Monica', 'fri', 'pm', true, true))).toEqual({
      who: 'Alan Chu', what: 'Alan Chu · Santa Monica · FRI PM → ★ preferred',
    });
  });
});

describe('preceptor page helpers', () => {
  it('lastCheckedAt takes the newer of the last edit and the "still correct" stamp', () => {
    const ov: OverrideMap = { 'A||X|mon|am': { key: 'A||X|mon|am', avail: true, pref: false, updated_at: 100 } };
    expect(lastCheckedAt(ov, {}, 'A')).toBe(100);
    expect(lastCheckedAt(ov, { A: 250 }, 'A')).toBe(250);
    expect(lastCheckedAt(ov, { A: 50 }, 'A')).toBe(100);
    expect(lastCheckedAt({}, {}, 'B')).toBe(0);
  });

  it('locationsFor lists every site a provider works at, in page order', () => {
    const idx = buildProviderIndex({
      mon: [
        { name: 'Pat', cred: 'MD', tier: 'md', loc: 'CSC Health', avail: { am: true, pm: false }, pref: { am: false, pm: false } },
        { name: 'Pat', cred: 'MD', tier: 'md', loc: 'Santa Monica', avail: { am: true, pm: false }, pref: { am: false, pm: false } },
      ], tue: [], wed: [], thu: [], fri: [],
    });
    expect(locationsFor(idx, 'Pat')).toEqual(['Santa Monica', 'CSC Health']);
    expect(locationsFor(idx, 'Nobody')).toEqual([]);
  });

  it('notesFor picks the provider\'s own notes and site-wide notes for their sites', () => {
    const notes = [
      { loc: 'Site A', items: ['Pat Doe, MD — Fri AM only', 'Sam Roe, DO — blocked'] },
      { loc: 'Site B', items: ['Reservation required'] },
      { loc: 'Site C', items: ['Parking validation at front desk'] },
    ];
    expect(notesFor(notes, 'Pat Doe', ['Site A', 'Site B'])).toEqual([
      { loc: 'Site A', text: 'Fri AM only' },
      { loc: 'Site B', text: 'Reservation required' },
    ]);
    expect(notesFor(notes, 'Sam Roe', ['Site A'])).toEqual([{ loc: 'Site A', text: 'blocked' }]);
  });
});
