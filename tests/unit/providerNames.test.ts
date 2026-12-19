import { describe, expect, it } from 'vitest';
import { currentName, overridesByCurrentName, withCurrentNames } from '../../src/lib/providerNames';
import { parseLeaveText } from '../../src/lib/leave';
import { SCHEDULE } from '../../src/lib/providers';
import { othersByDay } from '../../src/lib/scheduleRules';

describe('providers whose name changed', () => {
  it('reads the old spelling as the current one, and leaves other names alone', () => {
    expect(currentName('Ed Hui')).toBe('Edward Hui');
    expect(currentName('Katie Hu / Ed Hui')).toBe('Katie Hu / Edward Hui');
    for (const n of ['Edward Hui', 'Ka-Kit Hui', 'Katie Hu', '']) expect(currentName(n)).toBe(n);
  });

  it('changes saved data at any depth without touching the original', () => {
    const saved = { id: 1, grid: [{ am: 'Ed Hui', pm: null }], approved: true };
    expect(withCurrentNames(saved)).toEqual({ id: 1, grid: [{ am: 'Edward Hui', pm: null }], approved: true });
    expect(saved.grid[0].am).toBe('Ed Hui');
  });

  it('keeps availability saved under the old name; the newest edit counts', () => {
    const old = { key: 'Ed Hui||Santa Monica|mon|am', avail: false, pref: false, updated_by: 'Ed Hui', updated_at: 1 };
    const now = { key: 'Edward Hui||Santa Monica|mon|am', avail: true, pref: true, updated_by: 'Edward Hui', updated_at: 2 };
    expect(overridesByCurrentName([old])[now.key]).toMatchObject({ avail: false, updated_by: 'Edward Hui' });
    for (const rows of [[old, now], [now, old]]) expect(overridesByCurrentName(rows)).toEqual({ [now.key]: now });
  });

  it('counts both spellings as one person when checking for a second rotator', () => {
    const history = withCurrentNames([{ key: '1-a', rotatorId: 1, rotatorName: 'A', approved: true, version: 1,
      resGrid: [{ date: '2099-03-03', am: 'Ed Hui', pm: 'Edward Hui' }] }]);
    expect(Object.fromEntries(othersByDay(history, [], {}, '9').get('2099-03-03')!)).toEqual({ 'Edward Hui': 1 });
  });

  it('matches "Ed" on the uploaded faculty calendar, and the provider list uses the full name', () => {
    expect(parseLeaveText('Ed - Out\nMon 11/2/2026')).toEqual([{ name: 'Edward Hui', date: '2026-11-02', half: 'both' }]);
    const names = Object.values(SCHEDULE).flat().map(p => p.name);
    expect(names).toContain('Edward Hui');
    expect(names.filter(n => currentName(n) !== n)).toEqual([]);
  });
});
