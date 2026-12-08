import { describe, expect, it } from 'vitest';
import { EVAL_CSV_HEADER, evaluationCsv, finishingInWeek, preceptorsFor } from '../../src/lib/evaluations';
import type { Rotator, SchedEntry } from '../../src/lib/rotators';

// Made-up people only.
const ben: Rotator = { id: 102, name: 'Ben Sample', type: 'resident', email: 'ben@example.org', start: '2099-04-06', end: '2099-04-17' };
const cy: Rotator = { id: 103, name: 'Cy Q Test', type: 'hpm', email: 'cy@example.org', start: '2099-04-09', end: '2099-04-16', dates: ['2099-04-09', '2099-04-16'] };
const ada: Rotator = { id: 101, name: 'Ada Example', type: 'ms4', start: '2099-03-30', end: '2099-04-17' };
const eve: Rotator = { id: 104, name: 'Eve Scholar', type: 'cherng', email: 'eve@example.org', start: '2099-04-14', end: '2099-04-14' };
const dee: Rotator = { id: 105, name: 'Dee New', type: 'visiting', start: '2099-04-13', end: '2099-04-19' };

const history: SchedEntry[] = [
  { key: '102-2099-04-06-v2', rotatorId: 102, rotatorName: 'Ben Sample', approved: true, version: 2,
    resGrid: [{ date: '2099-04-06', am: 'Mary Fok', pm: '__out__' }, { date: '2099-04-07', am: 'Katie Hu / Alan Chu', pm: 'Online Curriculum' }] },
  { key: '102-2099-04-06', rotatorId: 102, rotatorName: 'Ben Sample', approved: true, version: 1,
    resGrid: [{ date: '2099-04-06', am: 'Irene Wang' }] },
  { key: '103-x', rotatorId: 103, rotatorName: 'Cy Q Test', approved: false, resGrid: [{ date: '2099-04-09', pm: 'Mary Fok' }] },
];

describe('preceptorsFor', () => {
  it('uses the newest approved version, splits shared slots and skips markers', () => {
    expect(preceptorsFor(ben, history)).toEqual({ preceptors: ['Mary Fok', 'Katie Hu', 'Alan Chu'], source: 'approved' });
  });
  it('falls back to drafts, then to nothing', () => {
    expect(preceptorsFor(cy, history)).toEqual({ preceptors: ['Mary Fok'], source: 'draft' });
    expect(preceptorsFor(dee, history)).toEqual({ preceptors: [], source: 'none' });
  });
});

describe('finishingInWeek', () => {
  it('lists Qualtrics rotators whose last day is in the week, leaving out MS4 and Cherng', () => {
    const rows = finishingInWeek('2099-04-13', [ben, cy, ada, eve, dee], history);
    expect(rows.map(r => [r.rotator.name, r.end, r.type])).toEqual([
      ['Cy Q Test', '2099-04-16', 'HPM Fellow'],
      ['Ben Sample', '2099-04-17', 'Resident'],
      ['Dee New', '2099-04-19', 'Visiting'],
    ]);
    expect(finishingInWeek('2099-04-06', [ben, cy], history)).toEqual([]);
  });
});

describe('evaluationCsv', () => {
  it('writes Qualtrics contact columns, quoting where needed', () => {
    const rows = finishingInWeek('2099-04-13', [ben, { ...dee, name: 'Dee "DJ" New', email: 'dee@example.org' }], history);
    expect(evaluationCsv(rows).split('\r\n')).toEqual([
      EVAL_CSV_HEADER.join(','),
      'Ben,Sample,ben@example.org,Resident,2099-04-17,Mary Fok; Katie Hu; Alan Chu',
      'Dee,"""DJ"" New",dee@example.org,Visiting,2099-04-19,',
      '',
    ]);
  });
});
