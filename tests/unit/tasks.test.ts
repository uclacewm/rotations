import { describe, expect, it } from 'vitest';
import type { Rotator } from '../../src/lib/rotators';
import {
  bucketTasks, fmtDue, overdueCount, planningTasks, schedulingTasks, urgency, visitingCards, visitingTasks, wednesdayBefore, weekLabel,
} from '../../src/lib/tasks';

// Made-up rotators only. 2099-03-04 is a Wednesday.
const today = '2099-03-04';
const ms4: Rotator = { id: 1, name: 'Ada Example', type: 'ms4', start: '2099-03-16', end: '2099-04-03' };
const res: Rotator = { id: 2, name: 'Ben Sample', type: 'resident', start: '2099-03-11', end: '2099-03-20' };
const scattered: Rotator = { id: 3, name: 'Cy Test', type: 'hpm', start: '2099-03-05', end: '2099-03-19',
  dateSessions: [{ date: '2099-03-05', session: 'pm' }, { date: '2099-03-12', session: 'am' }], dates: ['2099-03-19'] };
const visiting: Rotator = { id: 4, name: 'Dee Visit', type: 'visiting', start: '2099-09-06', end: '2099-09-17' };

describe('dates', () => {
  it('finds the Wednesday of the week before', () => {
    expect(wednesdayBefore('2099-03-16')).toBe('2099-03-11'); // Mon → previous Wed
    expect(wednesdayBefore('2099-03-19')).toBe('2099-03-11'); // Thu → previous Wed
  });
  it('formats due dates', () => expect(fmtDue('2099-03-05')).toBe('Thu Mar 5'));
});

describe('schedulingTasks', () => {
  it('block MS4: draft 2 weeks before, rotator email the Wednesday before, MyCourses on day 1', () => {
    expect(schedulingTasks(ms4, today).map(t => [t.id, t.due])).toEqual([
      ['draft-1', '2099-03-02'], ['rot-email-1', '2099-03-11'], ['mycourses-1', '2099-03-16'],
    ]);
  });
  it('block resident: evaluation reminder 3 days before the end', () => {
    expect(schedulingTasks(res, today).map(t => t.id)).toEqual(['draft-2', 'rot-email-2', 'eval-2']);
    expect(schedulingTasks(res, today)[2].due).toBe('2099-03-17');
  });
  it('scattered: one email per upcoming week, evaluation around the last session', () => {
    const t = schedulingTasks(scattered, today);
    expect(t.map(x => [x.id, x.due])).toEqual([
      ['rot-email-3-2099-03-05', '2099-02-25'],
      ['rot-email-3-2099-03-12', '2099-03-04'],
      ['rot-email-3-2099-03-19', '2099-03-11'],
      ['eval-wed-3', '2099-03-11'],
      ['eval-day-3', '2099-03-19'],
    ]);
  });
  it('skips sessions already past', () => {
    expect(schedulingTasks(scattered, '2099-03-13').map(x => x.id)).toEqual(['rot-email-3-2099-03-19', 'eval-wed-3', 'eval-day-3']);
  });
});

describe('planningTasks', () => {
  it('adds one weekly provider email per clinic week, due the Thursday before, and leaves out finished rotators', () => {
    const done: Rotator = { id: 9, name: 'Old', type: 'ms4', start: '2099-01-05', end: '2099-01-23' };
    const tasks = planningTasks([ms4, res, scattered, done], today);
    const prov = tasks.filter(t => t.id.startsWith('prov-email-week-'));
    expect(prov.map(t => [t.id, t.due, t.rotName])).toEqual([
      ['prov-email-week-2099-02-23', '2099-02-26', 'Mar 2 – Mar 6'],
      ['prov-email-week-2099-03-02', '2099-03-05', 'Mar 9 – Mar 13'],
      ['prov-email-week-2099-03-09', '2099-03-12', 'Mar 16 – Mar 20'],
    ]);
    expect(tasks.some(t => t.rotName === 'Old')).toBe(false);
    expect(tasks.map(t => t.due)).toEqual([...tasks.map(t => t.due)].sort());
  });
  it('includes onboarding tasks for visiting rotators', () => {
    expect(planningTasks([visiting], today).filter(t => t.category === 'visiting')).toHaveLength(14);
  });
});

describe('buckets and urgency', () => {
  it('rates urgency', () => {
    expect(urgency('2099-03-03', false, today)).toBe('overdue');
    expect(urgency('2099-03-06', false, today)).toBe('soon');
    expect(urgency('2099-03-07', false, today)).toBe('upcoming');
    expect(urgency('2099-03-01', true, today)).toBe('done');
  });
  it('labels weeks', () => {
    expect(weekLabel('2099-02-27', today)).toBe('Overdue');
    expect(weekLabel('2099-03-02', today)).toBe('This week (Mar 2–Mar 8)');
    expect(weekLabel('2099-03-10', today)).toBe('Week of Mar 9–Mar 15');
  });
  it('splits open tasks by the 2-week horizon and moves checked ones to done', () => {
    const tasks = planningTasks([ms4, res], today);
    const b = bucketTasks(tasks, { 'draft-1': true }, today);
    expect(b.done.map(t => t.id)).toEqual(['draft-1']);
    expect(b.upcoming.map(g => g.label)).toEqual(['Overdue', 'This week (Mar 2–Mar 8)', 'Week of Mar 9–Mar 15', 'Week of Mar 16–Mar 22']);
    expect(b.laterCount).toBe(0);
    expect(overdueCount(tasks, {}, today)).toBe(2); // draft-1 and draft-2 (the next provider email is due Thu Mar 5)
  });
});

describe('visiting', () => {
  it('keeps the legacy task ids and milestones', () => {
    const t = visitingTasks(visiting);
    expect(t[0]).toMatchObject({ id: 'vis-inquiry-4', due: '2099-03-08', milestone: '6+ months' });
    expect(t.at(-1)).toMatchObject({ id: 'vis-badge-ret-4', due: '2099-09-17', milestone: 'Last day' });
  });
  it('builds cards with progress, current rotators first', () => {
    const old: Rotator = { id: 5, name: 'Eve Past', type: 'external', start: '2098-01-05', end: '2098-01-16' };
    const cards = visitingCards([old, visiting, ms4], { 'vis-inquiry-4': true }, today);
    expect(cards.map(c => [c.rotator.name, c.finished, c.done, c.total])).toEqual([['Dee Visit', false, 1, 14], ['Eve Past', true, 0, 14]]);
    expect(cards[0].milestones[0]).toMatchObject({ label: '6+ months' });
  });
});
