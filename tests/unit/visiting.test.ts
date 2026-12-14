import { describe, expect, it } from 'vitest';
import { VISITING_STEPS } from '../../src/data/visiting';
import { withVisitingType, type Rotator } from '../../src/lib/rotators';
import { planningTasks, visitingTasks } from '../../src/lib/tasks';
import { stepHow, stepStatus, visitingCards, waitingIds, withSkipped, type VisitingInfo } from '../../src/lib/visiting';

// Made-up people only. Today is Wed 2099-03-04.
const today = '2099-03-04';
const dee: Rotator = { id: 4, name: 'Dee Visit', type: 'visiting', start: '2099-09-07', end: '2099-09-18' };
const eli: Rotator = { id: 6, name: 'Eli Later', type: 'visiting', start: '2099-05-04', end: '2099-05-15' };
const old: Rotator = { id: 5, name: 'Eve Past', type: 'visiting', start: '2098-01-05', end: '2098-01-16' };
const none: VisitingInfo = { steps: {}, rotators: {} };

describe('visitingTasks', () => {
  it('has every step of the procedure, dated back from the start', () => {
    const t = visitingTasks(dee);
    expect(t).toHaveLength(VISITING_STEPS.length);
    const by = Object.fromEntries(t.map(x => [x.id, x]));
    expect(by['vis-inquiry-4']).toMatchObject({ due: '2099-03-09', milestone: '6+ months · Inquiry and approval' }); // 26 weeks
    expect(by['vis-gme-4']).toMatchObject({ due: '2099-06-15', milestone: 'By 12 weeks · GME intake' });
    expect(by['vis-patent-4'].due).toBe('2099-09-10'); // within 3 days of the start
    expect(by['vis-eval-4'].due).toBe('2099-09-14'); // Monday of the last week
    expect(by['vis-badge-ret-4']).toMatchObject({ due: '2099-09-18', milestone: 'Day 1 – last day · Arrival and completion' });
  });
});

describe('planningTasks for visiting rotators', () => {
  it('gives onboarding steps, with no separate rotator email or evaluation task', () => {
    const tasks = planningTasks([dee, eli], today);
    expect(tasks.filter(t => t.id.endsWith('-6') && t.category === 'visiting')).toHaveLength(VISITING_STEPS.length);
    expect(tasks.map(t => t.id)).toEqual(expect.arrayContaining(['draft-4', 'draft-6']));
    expect(tasks.some(t => /^(rot-email|eval)-[46]$/.test(t.id))).toBe(false);
  });
});

describe('step status', () => {
  const info: VisitingInfo = { steps: { 'vis-aa-4': 'waiting', 'vis-pla-4': 'skipped', 'vis-docs-4': 'waiting' }, rotators: {} };
  const state = { 'vis-inquiry-4': true, 'vis-docs-4': true };
  it('reads to do, waiting, done and not needed', () => {
    expect(['vis-inquiry-4', 'vis-aa-4', 'vis-pla-4', 'vis-confirm-4', 'vis-docs-4'].map(id => stepStatus(id, state, info)))
      .toEqual(['done', 'waiting', 'skipped', 'todo', 'done']);
  });
  it('counts not needed as done and keeps waiting steps (not done ones) apart', () => {
    expect(withSkipped(state, info)).toMatchObject({ 'vis-pla-4': true, 'vis-inquiry-4': true });
    expect([...waitingIds(state, info)]).toEqual(['vis-aa-4']);
  });
  it('finds each step’s how-to, even when one key starts another', () => {
    expect(stepHow('vis-ucpath-4', 4)).toMatch(/^Template 6/);
    expect(stepHow('vis-ucpath-sub-4', 4)).toMatch(/^Template 8/);
    expect(stepHow('draft-4', 4)).toBe('');
  });
});

describe('visitingCards', () => {
  it('shows the next step, overdue and waiting counts; current rotators first', () => {
    const info: VisitingInfo = { steps: { 'vis-confirm-6': 'waiting', 'vis-pd-6': 'skipped' }, rotators: {} };
    const cards = visitingCards([old, dee, eli], { 'vis-inquiry-6': true }, info, today);
    expect(cards.map(c => [c.rotator.name, c.finished])).toEqual([['Eli Later', false], ['Dee Visit', false], ['Eve Past', true]]);
    const e = cards[0];
    expect([e.done, e.waiting, e.next?.id]).toEqual([2, 1, 'vis-aa-6']);
    expect(e.overdue).toBe(5); // aa, pla, docs, lra and gme are past due
    expect(e.phases.map(p => p.label)[0]).toBe('6+ months · Inquiry and approval');
    expect(cards[1].next?.id).toBe('vis-inquiry-4');
    expect(visitingCards([dee], {}, none, today)[0].overdue).toBe(0);
  });
});

describe('withVisitingType', () => {
  it('reads older "external" records and schedules as "visiting"', () => {
    expect(withVisitingType({ id: 1, name: 'A', type: 'external' }).type).toBe('visiting');
    expect(withVisitingType({ key: 'k', rotatorType: 'external' }).rotatorType).toBe('visiting');
    const r = { id: 2, name: 'B', type: 'resident' };
    expect(withVisitingType(r)).toBe(r);
  });
});
