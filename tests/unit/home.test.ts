import { describe, expect, it } from 'vitest';
import type { Cohort } from '../../src/data/scholars';
import type { Rotator } from '../../src/lib/rotators';
import { evaluationsDue, evalTaskIds, homeSummary, homeTasks, startMinutes, taskPanel, weekEvents, weekHeading, withEvalSent } from '../../src/lib/home';
import type { Task } from '../../src/lib/tasks';

// Made-up people only. Today is Wed 2099-04-15; the week runs Mon 4/13 – Sun 4/19.
const today = '2099-04-15';
const now: Rotator = { id: 1, name: 'Ann Now', type: 'resident', email: 'ann@example.org', start: '2099-04-06', end: '2099-04-17' };
const missed: Rotator = { id: 2, name: 'Bo Missed', type: 'fellow', email: 'bo@example.org', start: '2099-03-23', end: '2099-04-03' };
const sentPast: Rotator = { id: 3, name: 'Cal Sent', type: 'resident', start: '2099-03-23', end: '2099-04-03' };
const tooOld: Rotator = { id: 4, name: 'Di Old', type: 'resident', start: '2099-02-02', end: '2099-03-06' };
const ms4: Rotator = { id: 5, name: 'Ed Ms4', type: 'ms4', start: '2099-04-06', end: '2099-04-17' };
const later: Rotator = { id: 6, name: 'Fay Later', type: 'resident', start: '2099-04-20', end: '2099-05-01' };

describe('evaluationsDue', () => {
  it('lists this week’s finishers and recent unsent ones, oldest first', () => {
    const rows = evaluationsDue([now, missed, sentPast, tooOld, ms4, later], [], { 3: '2099-04-04' }, today);
    expect(rows.map(r => [r.rotator.name, r.end, r.sent ?? null])).toEqual([
      ['Bo Missed', '2099-04-03', null],
      ['Ann Now', '2099-04-17', null],
    ]);
  });
  it('keeps rows sent this week, with the date', () => {
    const rows = evaluationsDue([now, missed], [], { 1: '2099-04-15', 2: '2099-04-13' }, today);
    expect(rows.map(r => [r.rotator.name, r.sent])).toEqual([['Bo Missed', '2099-04-13'], ['Ann Now', '2099-04-15']]);
  });
});

describe('withEvalSent', () => {
  it('ticks the reminder tasks of rotators already sent, not the follow-up', () => {
    const state = withEvalSent({ 'draft-1': true }, { 7: '2099-04-10' });
    expect(state).toMatchObject({ 'draft-1': true, 'eval-wed-7': true, 'eval-7': true, 'vis-eval-7': true });
    expect(state['eval-day-7']).toBeUndefined();
    expect(evalTaskIds(7)).toHaveLength(3);
  });
});

describe('weekEvents', () => {
  const s = (date: string, title: string, extra = {}) => ({ date, title, time: '12:10–1:00 PM', format: 'zoom' as const, ...extra });
  const cohort: Cohort = {
    label: '2098–2099', start: '2098-07-01', end: '2099-06-30',
    workshops: [s('2099-03-01', 'W1'), s('2099-04-18', 'Moxa', { time: '9:00 AM', format: 'in-person' })],
    caseReviews: [s('2099-04-14', 'Pain', { cancelled: true })],
    academic: [s('2099-04-16', 'Tai chi', { speaker: 'Dr. Example' }), s('2099-04-16', 'Case', { talk: 'case', time: '1:10 PM' }), s('2099-04-23', 'Next')],
  };
  it('lists this week’s talks and sessions in date order with their kind', () => {
    expect(weekEvents([cohort], '2099-04-13').map(e => [e.date, e.kind, e.title, e.panel, !!e.cancelled])).toEqual([
      ['2099-04-14', 'Cherng case review 1', 'Pain', 'cherng', true],
      ['2099-04-16', 'Academic Day', 'Tai chi', 'academic', false],
      ['2099-04-16', 'Case Conference', 'Case', 'academic', false],
      ['2099-04-18', 'Cherng workshop 2', 'Moxa', 'cherng', false],
    ]);
  });
  it('shows placeholder Thursdays when no talks are saved, and skips other years', () => {
    const { academic: _drop, ...noTalks } = cohort;
    void _drop;
    // 2099-04-02 is the 1st Thursday of April
    expect(weekEvents([noTalks], '2099-03-30').map(e => [e.date, e.kind, e.title])).toEqual([['2099-04-02', 'Academic Day', '']]);
    expect(weekEvents([cohort], '2099-07-06')).toEqual([]);
  });
});

describe('startMinutes', () => {
  it('reads the start of a time or range', () => {
    expect(startMinutes('12:10–1:00 PM')).toBe(12 * 60 + 10);
    expect(startMinutes('1:10 PM')).toBe(13 * 60 + 10);
    expect(startMinutes('9:00 AM')).toBe(9 * 60);
    expect(startMinutes('5:30–9:00 PM')).toBe(17 * 60 + 30);
    expect(startMinutes('11:00–1:00 PM')).toBe(11 * 60);
    expect(startMinutes('TBD')).toBe(24 * 60);
  });
});

describe('homeTasks', () => {
  const t = (id: string, due: string, category: Task['category'] = 'scheduling'): Task => ({ id, label: id, due, rotName: 'X', category });
  const tasks = [t('a-old', '2099-04-08'), t('b-today', '2099-04-15'), t('c-sun', '2099-04-19'), t('d-next', '2099-04-21'),
    t('e-later', '2099-05-06'), t('eval-1', '2099-04-14', 'eval'), t('done-1', '2099-04-10')];
  it('splits open tasks into due by Sunday and coming up by week, and keeps ticked ones', () => {
    const h = homeTasks(tasks, { 'done-1': true }, [], today);
    expect(h.needs.map(x => x.id)).toEqual(['a-old', 'b-today', 'c-sun', 'eval-1']);
    expect(h.comingUp.map(g => [g.label, g.tasks.map(x => x.id)])).toEqual([
      ['Next week (Apr 20–Apr 26)', ['d-next']],
      ['Week of May 4–May 10', ['e-later']],
    ]);
    expect(h.comingUpCount).toBe(2);
    expect(h.done.map(x => x.id)).toEqual(['done-1']);
  });
  it('leaves out reminder tasks of rotators listed under Evaluations to send', () => {
    const evals = evaluationsDue([now], [], {}, today);
    expect(homeTasks(tasks, {}, evals, today).needs.map(x => x.id)).not.toContain('eval-1');
  });
});

describe('taskPanel', () => {
  const t = (id: string, category: Task['category'], folder?: Task['folder']): Task => ({ id, label: '', due: today, rotName: '', category, folder });
  it('names the page where each task gets done', () => {
    expect([
      t('prov-email-week-2099-04-13', 'scheduling'), t('rot-email-1', 'scheduling'), t('draft-1', 'scheduling'),
      t('mycourses-1', 'scheduling'), t('eval-day-1', 'eval'), t('vis-gme-1', 'visiting'),
      t('rec-t1', 'recording', 'talks'), t('rec-c1', 'recording', 'caseReviews'),
    ].map(x => taskPanel(x)?.panel)).toEqual(['weekly', 'emails', 'schedule', 'rotators', 'emails', 'visiting', 'academic', 'cherng']);
  });
});

describe('weekHeading and homeSummary', () => {
  it('names the week relative to today', () => {
    expect(weekHeading('2099-04-13', today)).toBe('This week · Apr 13 – Apr 17');
    expect(weekHeading('2099-04-20', today)).toBe('Next week · Apr 20 – Apr 24');
    expect(weekHeading('2099-04-06', today)).toBe('Last week · Apr 6 – Apr 10');
    expect(weekHeading('2099-04-27', today)).toBe('Week of Apr 27 – May 1');
  });
  it('sums up the week', () => {
    expect(homeSummary(3, 2, 1)).toBe('3 things to do · 2 rotators · 1 talk or session');
    expect(homeSummary(0, 1, 0)).toBe('Nothing due · 1 rotator · 0 talks and sessions');
  });
});
