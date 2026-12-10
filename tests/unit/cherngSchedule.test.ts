import { describe, expect, it } from 'vitest';
import {
  addCherngDate, byMonth, cherngDefaultEnd, cherngKey, cherngRows, emptyCherngDates, moveCherngDate, preassignedFromRows,
  removeCherngDate, scholarInitials,
} from '../../src/lib/cherngSchedule';
import type { Rotator, SchedEntry } from '../../src/lib/rotators';
import { restoreRows, rowLoc, setCell, setLoc, toSchedRows } from '../../src/lib/schedule';

// Made-up scholar; dates in 2099 avoid real holidays and closures.
const scholar: Rotator = {
  id: 9, name: 'Eve Scholar', type: 'cherng', start: '2099-07-01', end: '2100-06-30',
  preassigned: { '2099-09-08': { am: 'Mary Fok', pm: '' }, '2099-08-24': { am: 'Mary Fok', pm: 'Mary Fok' }, '2099-08-29': { am: 'Katie Hu' }, '2099-10-06': { am: '', pm: '' } },
};

describe('Cherng schedule', () => {
  it('ends June 30 of the program year by default', () => {
    expect(cherngDefaultEnd('2026-07-01')).toBe('2027-06-30');
    expect(cherngDefaultEnd('2026-09-15')).toBe('2027-06-30');
    expect(cherngDefaultEnd('2027-01-04')).toBe('2027-06-30');
    expect(cherngDefaultEnd('')).toBe('');
  });

  it('builds rows from the record, skipping weekends, sorted', () => {
    const rows = cherngRows(scholar);
    // 8/29/2099 is a Saturday
    expect(rows.map(r => [r.date, r.am, r.pm])).toEqual([
      ['2099-08-24', 'Mary Fok', 'Mary Fok'], ['2099-09-08', 'Mary Fok', ''], ['2099-10-06', '', ''],
    ]);
    expect(cherngKey(scholar)).toBe('9-2099-07-01');
  });

  it("ignores the rotator-wide AM/PM-only settings: a scholar's own providers decide the halves", () => {
    const pmOnly: Rotator = { ...scholar, session: 'pm', dateSessions: [{ date: '2099-08-24', session: 'pm' }], notes: 'PM only: 9/8' };
    const rows = cherngRows(pmOnly);
    expect(rows.map(r => [r.date, r.lockAM, r.am, r.pm])).toEqual([
      ['2099-08-24', false, 'Mary Fok', 'Mary Fok'], ['2099-09-08', false, 'Mary Fok', ''], ['2099-10-06', false, '', ''],
    ]);
    // A half an earlier version saved as locked falls back to the record
    const entry: SchedEntry = { rotatorType: 'cherng', resGrid: [{ date: '2099-08-24', am: '__locked__', pm: 'Mary Fok', dayType: 'clinical' }] };
    expect(cherngRows(pmOnly, entry).map(r => [r.am, r.pm])).toEqual([['Mary Fok', 'Mary Fok']]);
    expect(preassignedFromRows(rows)['2099-08-24']).toEqual({ am: 'Mary Fok', pm: 'Mary Fok' });
  });

  it('prefers the newest saved schedule over the record', () => {
    const entry: SchedEntry = { key: '9-2099-07-01', rotatorType: 'cherng', resGrid: [{ date: '2099-11-03', am: 'Katie Hu', pm: '', dayType: 'clinical' }] };
    expect(cherngRows(scholar, entry).map(r => [r.date, r.am])).toEqual([['2099-11-03', 'Katie Hu']]);
  });

  it('adds, moves and removes dates, refusing weekends, duplicates and dates outside the year', () => {
    const rows = cherngRows(scholar);
    expect(addCherngDate(rows, scholar, '2099-08-29').problem).toBe('weekend');
    expect(addCherngDate(rows, scholar, '2099-09-08').problem).toBe('duplicate');
    expect(addCherngDate(rows, scholar, '2100-07-01').problem).toBe('outside');
    const added = addCherngDate(rows, scholar, '2099-09-01').rows;
    expect(added.map(r => r.date)).toEqual(['2099-08-24', '2099-09-01', '2099-09-08', '2099-10-06']);

    const moved = moveCherngDate(rows, 1, scholar, '2099-09-10');
    expect(moved.problem).toBeNull();
    expect(moved.rows.map(r => [r.date, r.dow, r.am])).toEqual([['2099-08-24', 'mon', 'Mary Fok'], ['2099-09-10', 'thu', 'Mary Fok'], ['2099-10-06', 'tue', '']]);
    expect(moveCherngDate(rows, 1, scholar, '2099-08-24').problem).toBe('duplicate');
    expect(moveCherngDate(rows, 1, scholar, '2099-09-08').problem).toBeNull(); // same date is fine

    expect(removeCherngDate(rows, 0).map(r => r.date)).toEqual(['2099-09-08', '2099-10-06']);
  });

  it('writes approved sessions back as preassigned, leaving out empty dates', () => {
    const rows = cherngRows(scholar);
    expect(emptyCherngDates(rows)).toEqual(['2099-10-06']);
    expect(preassignedFromRows(rows)).toEqual({ '2099-08-24': { am: 'Mary Fok', pm: 'Mary Fok' }, '2099-09-08': { am: 'Mary Fok', pm: '' } });
  });

  it("keeps a session's chosen location (e.g. SMMC instead of the template's RRUMC) through saves and the record", () => {
    const rows = cherngRows({ ...scholar, preassigned: { '2099-08-24': { am: 'Mary Fok', pm: 'Mary Fok', pmLoc: 'SMMC Inpatient' } } });
    expect([rowLoc(rows[0], 'am'), rowLoc(rows[0], 'pm')]).toEqual(['Santa Monica', 'SMMC Inpatient']);
    const am = setLoc(rows, 0, 'am', 'SMMC Inpatient');
    expect(preassignedFromRows(am)['2099-08-24']).toEqual({ am: 'Mary Fok', pm: 'Mary Fok', amLoc: 'SMMC Inpatient', pmLoc: 'SMMC Inpatient' });
    // Picking the template location again clears the choice; a new provider drops it
    expect(setLoc(am, 0, 'am', 'Santa Monica')[0].amLoc).toBeUndefined();
    expect(setCell(am, 0, 'am', 'Katie Hu')[0].amLoc).toBeUndefined();
    // Saved rows carry it, and restoring brings it back
    const saved = toSchedRows(am);
    expect([saved[0].amLoc, saved[0].pmLoc]).toEqual(['SMMC Inpatient', 'SMMC Inpatient']);
    const back = restoreRows(cherngRows({ ...scholar, preassigned: { '2099-08-24': { am: '', pm: '' } } }), { resGrid: saved }, 'res');
    expect([back[0].amLoc, back[0].pmLoc]).toEqual(['SMMC Inpatient', 'SMMC Inpatient']);
  });

  it('groups rows by month', () => {
    expect(byMonth(cherngRows(scholar)).map(g => [g.label, g.items.map(x => x.i)])).toEqual([
      ['August 2099', [0]], ['September 2099', [1]], ['October 2099', [2]],
    ]);
  });

  it('makes initials from the first and last name', () => {
    expect(scholarInitials('Grace Liu')).toBe('GL');
    expect(scholarInitials('Mary-Ann de la Cruz')).toBe('MC');
    expect(scholarInitials('Yu-Ting (Tina) Chen, MD')).toBe('YC');
    expect(scholarInitials('Cher')).toBe('C');
  });
});
