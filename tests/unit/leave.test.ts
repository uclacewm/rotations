import { describe, expect, it } from 'vitest';
import {
  addLeave, daysBetween, detectHalf, isOnLeave, leaveRange, parseLeaveText, removeLeave, splitLeave, type LeaveEntry,
} from '../../src/lib/leave';

describe('daysBetween / leaveRange', () => {
  it('includes both ends and crosses months', () => {
    expect(daysBetween('2099-01-30', '2099-02-02')).toEqual(['2099-01-30', '2099-01-31', '2099-02-01', '2099-02-02']);
  });
  it('is empty for a backwards range', () => {
    expect(daysBetween('2099-02-02', '2099-02-01')).toEqual([]);
  });
  it('uses From alone when To is blank', () => {
    expect(leaveRange('Mary Fok', '2099-03-04', '', 'am')).toEqual([{ name: 'Mary Fok', date: '2099-03-04', half: 'am' }]);
  });
});

describe('add / remove / lookup', () => {
  const a: LeaveEntry = { name: 'Mary Fok', date: '2099-03-04', half: 'both' };
  const b: LeaveEntry = { name: 'Alan Chu', date: '2099-03-04', half: 'pm' };
  it('skips duplicates and counts what was added', () => {
    const r = addLeave([a], [a, b]);
    expect(r.added).toBe(1);
    expect(r.list).toEqual([a, b]);
  });
  it('removes only the exact entry', () => {
    expect(removeLeave([a, b], { ...b, half: 'am' })).toEqual([a, b]);
    expect(removeLeave([a, b], b)).toEqual([a]);
  });
  it('all-day leave covers both halves; half-day only its half', () => {
    expect(isOnLeave([a, b], 'Mary Fok', '2099-03-04', 'am')).toBe(true);
    expect(isOnLeave([a, b], 'Alan Chu', '2099-03-04', 'am')).toBe(false);
    expect(isOnLeave([a, b], 'Alan Chu', '2099-03-04', 'pm')).toBe(true);
  });
  it('splits upcoming (soonest first) from past (latest first)', () => {
    const list = [{ ...a, date: '2099-01-01' }, { ...a, date: '2099-01-05' }, { ...a, date: '2098-12-01' }, { ...a, date: '2098-12-20' }];
    const s = splitLeave(list, '2099-01-01');
    expect(s.upcoming.map(e => e.date)).toEqual(['2099-01-01', '2099-01-05']);
    expect(s.past.map(e => e.date)).toEqual(['2098-12-20', '2098-12-01']);
  });
});

describe('detectHalf', () => {
  it.each([
    ['Alan - Out', 'both'],
    ['Alan - Out @ 12pm', 'am'],
    ['Alan - Out @ 2:30pm', 'pm'],
    ['Alan - Out 8am - 12pm', 'am'],
    ['Alan - Out 1 - 5pm', 'pm'],
    ['Alan - Out 3 - 4pm', 'pm'],
    ['Alan - Out 9 - 1pm', 'both'],
    ['Alan - Out (AM only)', 'am'],
    ['Alan - Out PM only', 'pm'],
  ])('%s → %s', (title, half) => expect(detectHalf(title)).toBe(half));
});

describe('parseLeaveText', () => {
  it('reads titles followed by date lines, ranges and several names', () => {
    const text = [
      'Monday, November 2, 2099',
      'Alan - Out (conference)',
      'Mon 11/2/2099 to Wed 11/4/2099',
      'Organizer: someone',
      'Mary & Katie - Out @ 12pm',
      'Thu 11/5/2099 (All day)',
      'Zed - Out',               // unknown name: skipped
      'Fri 11/6/2099',
      'Staff meeting in room 3', // unrelated line resets the title
      'Fri 11/6/2099',
    ].join('\n');
    expect(parseLeaveText(text)).toEqual([
      { name: 'Alan Chu', date: '2099-11-02', half: 'both' },
      { name: 'Alan Chu', date: '2099-11-03', half: 'both' },
      { name: 'Alan Chu', date: '2099-11-04', half: 'both' },
      { name: 'Mary Fok', date: '2099-11-05', half: 'am' },
      { name: 'Katie Hu', date: '2099-11-05', half: 'am' },
    ]);
  });
  it('ignores date lines with no title before them', () => {
    expect(parseLeaveText('Mon 11/2/2099\nTue 11/3/2099')).toEqual([]);
  });
});
