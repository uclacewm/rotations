import { describe, expect, it } from 'vitest';
import {
  cherngMapFrom, consolidateRotators, dateDisplay, evalOptions, fmtLong, fmtMedium, fmtShortNz, isRealProvider, lastDay, mergeRotators,
  mergeSchedHistory, recordRotators, rotatorOptions, splitName, todayISO, type Rotator, type SchedEntry,
} from '../../src/lib/rotators';

// Made-up rotators only: real names never go in the repo.
const seed: Rotator[] = [
  { id: 1, name: 'Ada Example', type: 'ms4', start: '2026-12-07', end: '2026-12-24', degree: 'MS4' },
  { id: 2, name: 'Ben Sample', type: 'resident', start: '2026-11-02', end: '2026-11-13', specialty: 'IM', affil: 'UCLA' },
  { id: 3, name: 'Cy Test', type: 'hpm', start: '2027-01-04', end: '2027-01-15' },
];

describe('mergeRotators', () => {
  it('keeps seed rotators, adds planner-added ones and drops deleted ones', () => {
    const added: Rotator = { id: 'x9', name: 'Dee Added', type: 'fellow', start: '2026-12-01' };
    const out = mergeRotators(seed, [added], ['3']);
    expect(out.map(r => r.name)).toEqual(['Ben Sample', 'Dee Added', 'Ada Example']);
  });

  it('keeps seed data for saved copies of seed rotators, applying only coordinator edits', () => {
    const out = mergeRotators(seed, [{
      id: 1, name: 'Renamed', type: 'resident', start: '2020-01-01', dates: ['2020-01-02'],
      notes: 'prefers PM', coordName: 'Pat Coord', blockedDates: [{ date: '2026-12-08', session: '' }],
    }], []);
    expect(out).toHaveLength(3);
    expect(out.find(r => r.id === 1)).toMatchObject({
      name: 'Ada Example', type: 'ms4', start: '2026-12-07',
      notes: 'prefers PM', coordName: 'Pat Coord', blockedDates: [{ date: '2026-12-08', session: '' }],
    });
    expect(out.find(r => r.id === 1)?.dates).toBeUndefined();
  });

  it('copies classification from a seed rotator with the same name', () => {
    const out = mergeRotators(seed, [{ id: 'y1', name: 'ben sample', type: 'other', start: '2026-12-10' }], []);
    expect(out.find(r => r.id === 'y1')).toMatchObject({ type: 'resident', specialty: 'IM', affil: 'UCLA' });
  });
});

describe('consolidateRotators', () => {
  it('makes full records that match what the planner shows today', () => {
    const saved: Rotator[] = [
      { id: 1, name: 'Renamed', type: 'resident', notes: 'prefers PM' },
      { id: 'x9', name: 'Dee Added', type: 'fellow', start: '2026-12-01' },
    ];
    expect(consolidateRotators(seed, saved, ['3'], {})).toEqual(mergeRotators(seed, saved, ['3']));
  });

  it('moves Cherng pre-assignments onto their scholar', () => {
    const scholars: Rotator[] = [{ id: 'c1', name: 'Eve Scholar', type: 'cherng', start: '2027-02-01', end: '2027-02-28' }];
    const out = consolidateRotators(scholars, [], [], {
      'c1:2027-02-03': { am: 'Pat Preceptor', pm: '' },
      'c1:2027-02-10': { pm: 'Lee Preceptor' },
      'gone:2027-02-03': { am: 'Pat Preceptor' },
    });
    expect(out).toHaveLength(1);
    expect(out[0].preassigned).toEqual({
      '2027-02-03': { am: 'Pat Preceptor', pm: '' },
      '2027-02-10': { am: '', pm: 'Lee Preceptor' },
    });
  });

  it('round-trips pre-assignments back to the provider map', () => {
    const map = { 'c1:2027-02-03': { am: 'Pat Preceptor', pm: '' }, 'c1:2027-02-10': { am: '', pm: 'Lee Preceptor' } };
    const scholars: Rotator[] = [{ id: 'c1', name: 'Eve Scholar', type: 'cherng', start: '2027-02-01' }];
    expect(cherngMapFrom(consolidateRotators(scholars, [], [], map))).toEqual(map);
  });
});

describe('recordRotators', () => {
  it('uses saved records only, without seed data, minus deleted ones', () => {
    const saved: Rotator[] = [
      { id: 1, name: 'Ada Renamed', type: 'resident', start: '2026-12-08' },
      { id: 2, name: 'Ben Sample', start: '2026-11-02' },
      { id: 4, name: '' },
    ];
    const out = recordRotators(saved, ['2']);
    expect(out).toEqual([{ id: 1, name: 'Ada Renamed', type: 'resident', start: '2026-12-08' }]);
  });
});

describe('mergeSchedHistory', () => {
  const grid = [{ date: '2026-11-02', am: 'Mary Fok' }];
  const e = (over: Partial<SchedEntry>): SchedEntry => ({ key: 'k', rotatorName: 'Ben Sample', resGrid: grid, ...over });

  it('returns local drafts when nothing is shared', () => {
    expect(mergeSchedHistory([e({})], [])).toHaveLength(1);
  });

  it('prefers the approved shared copy of the same schedule', () => {
    const out = mergeSchedHistory([e({ approved: false, savedAt: 'a' })], [e({ approved: true, savedAt: 'b' })]);
    expect(out).toEqual([expect.objectContaining({ approved: true, savedAt: 'b' })]);
  });

  it('keeps a newer local approved version', () => {
    const out = mergeSchedHistory([e({ approved: true, version: 3 })], [e({ approved: true, version: 2 })]);
    expect(out[0].version).toBe(3);
  });

  it('drops entries without a name or grid, and sorts newest first', () => {
    const out = mergeSchedHistory([], [e({ key: 'a', savedAt: '1' }), e({ key: 'b', savedAt: '2' }), { key: 'c', rotatorName: 'x' }]);
    expect(out.map(h => h.key)).toEqual(['b', 'a']);
  });
});

describe('helpers', () => {
  it('formats dates', () => {
    expect(fmtMedium('2026-10-19')).toBe('October 19, 2026');
    expect(fmtLong('2026-10-19')).toBe('Monday, October 19, 2026');
    expect(fmtShortNz('2027-01-05')).toBe('1/5/27');
    expect(todayISO(new Date(2026, 0, 9, 23, 30))).toBe('2026-01-09');
  });

  it('recognises real providers', () => {
    expect(['Mary Fok', '__out__', 'Online Curriculum', '__locked__', '', undefined].map(isRealProvider))
      .toEqual([true, false, false, false, false, false]);
  });

  it('shows scattered dates or the block range', () => {
    expect(dateDisplay({ id: 1, name: 'a', dates: ['2026-11-05', '2026-11-02'] })).toBe('11/02/26, 11/05/26');
    expect(dateDisplay({ id: 1, name: 'a', start: '2026-11-02', end: '2026-11-13' })).toBe('11/02/26–11/13/26');
    expect(lastDay({ id: 1, name: 'a', dateSessions: [{ date: '2026-11-09' }, { date: '2026-11-03' }], end: '2026-12-01' })).toBe('2026-11-09');
  });

  it('splits names on the first space', () => {
    expect(splitName('  Mary Ann  de Fok ')).toEqual({ first: 'Mary', last: 'Ann de Fok' });
  });
});

describe('pickers', () => {
  it('groups upcoming and completed rotators', () => {
    const o = rotatorOptions(seed, () => true, '2026-12-01');
    expect(o.upcoming.map(x => x.label)).toEqual([
      'Ada Example, MS4 · 12/07/26–12/24/26',
      'Cy Test, HPM Fellow · 01/04/27–01/15/27',
    ]);
    expect(o.completed.map(x => x.id)).toEqual(['2']);
  });

  it('orders the evaluation picker by last day', () => {
    const o = evalOptions(seed, '2026-12-01');
    expect(o.upcoming.map(x => x.label)).toEqual(['Ada Example · last day December 24, 2026', 'Cy Test · last day January 15, 2027']);
    expect(o.completed.map(x => x.label)).toEqual(['Ben Sample · last day November 13, 2026']);
  });
});
