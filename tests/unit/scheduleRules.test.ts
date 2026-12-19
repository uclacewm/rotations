import { describe, expect, it } from 'vitest';
import { buildProviderIndex } from '../../src/lib/availability';
import { SCHEDULE } from '../../src/lib/providers';
import type { SchedEntry } from '../../src/lib/rotators';
import { assignedFor, providerGroups, type GridRow } from '../../src/lib/schedule';
import { currentEntries, isAcupuncturist, liveExceptions, openBlocks, othersByDay, othersBySession, scheduleIssues, type Issue, type RuleContext } from '../../src/lib/scheduleRules';

// Provider names and sites come from the public template (src/data/providers.json); rotators are made up.
// Week of Mon 2099-03-02: no holidays, closures or date conflicts.
const index = buildProviderIndex(SCHEDULE);
const row = (date: string, dow: GridRow['dow'], am = '', pm = '', week: number | null = 1): GridRow =>
  ({ date, dow, week, type: 'clinical', am, pm, lockAM: false, lockPM: false, conflict: '', siteClosed: '' });
const ctx = (over: Partial<RuleContext> = {}): RuleContext =>
  ({ index, overrides: {}, leave: [], today: '2099-01-01', tab: 'res', sessions: new Map(), ...over });
const texts = (rows: GridRow[], c = ctx()) => scheduleIssues(rows, c).map(i => `${i.level}: ${i.text}`);

describe('blocks', () => {
  it('two acupuncturists on the same day', () => {
    expect(isAcupuncturist(index, 'Ping Wang')).toBe(true);
    expect(isAcupuncturist(index, 'Mary Fok')).toBe(false);
    expect(texts([row('2099-03-03', 'tue', 'Ping Wang', 'Anne Wang', null)])).toContainEqual(expect.stringMatching(/^block: 3\/3: two acupuncturists/));
    expect(texts([row('2099-03-03', 'tue', 'Ping Wang', 'Mary Fok', null)]).filter(t => t.startsWith('block'))).toEqual([]);
  });
  it('a saved provider on leave', () => {
    const c = ctx({ leave: [{ name: 'Mary Fok', date: '2099-03-03', half: 'pm' }] });
    expect(texts([row('2099-03-03', 'tue', 'Katie Hu', 'Mary Fok', null)], c)).toContain('block: 3/3 PM: Mary Fok is on leave.');
  });
});

describe('warnings', () => {
  it('same preceptor more than once in the rotation', () => {
    const t = texts([row('2099-03-02', 'mon', 'Mary Fok'), row('2099-03-03', 'tue', '', 'Mary Fok')]);
    expect(t).toContainEqual(expect.stringMatching(/^warn: Mary Fok is with this rotator 2 times \(3\/2, 3\/3\)/));
  });
  it('more than 2 rotators at a site, and a preceptor shared in one session', () => {
    const sessions = new Map([['2099-03-03|am', ['Mary Fok', 'Katie Hu']]]);
    expect(texts([row('2099-03-03', 'tue', 'Edward Hui', '', null)], ctx({ sessions }))).toContain('warn: 3/3 AM: 3 rotators at Santa Monica (limit 2).');
    // (A non-exempt preceptor shared in a session is now blocked through byDay; see "same day" below.)
    expect(texts([row('2099-03-03', 'tue', 'Mary Fok', '', null)], ctx({ sessions })).filter(t => t.includes('this session'))).toEqual([]);
    // Dr. Ka-Kit Hui may take 2 rotators, and the site may then have 3
    const kk = new Map([['2099-03-03|pm', ['Ka-Kit Hui', 'Mary Fok']]]);
    expect(texts([row('2099-03-03', 'tue', '', 'Ka-Kit Hui', null)], ctx({ sessions: kk }))).toEqual([]);
  });
  it('acupuncturist sessions per week: too few when they were free, or too many', () => {
    const none = [row('2099-03-02', 'mon', 'Alan Chu', 'Edward Hui'), row('2099-03-03', 'tue', 'Katie Hu', 'Payam Bokhoor'), row('2099-03-04', 'wed', 'Emily Chang', 'Ricky Chang')];
    expect(texts(none)).toContainEqual(expect.stringMatching(/^warn: Week of 3\/2: 0 acupuncturist sessions, target 2–3/));
    const two = [row('2099-03-02', 'mon', 'Alan Chu', 'Edward Hui'), row('2099-03-03', 'tue', 'Ping Wang', 'Mary Fok'), row('2099-03-04', 'wed', 'Sandi Chiu', 'Ricky Chang')];
    expect(texts(two).filter(t => t.includes('acupuncturist'))).toEqual([]);
    // Scattered dates (no weeks) aren't checked
    expect(texts(none.map(r => ({ ...r, week: null }))).filter(t => t.includes('acupuncturist'))).toEqual([]);
  });
  it("MS4's first clinical session away from Santa Monica", () => {
    const rows = [row('2099-03-03', 'tue', 'Andrew Shubov', 'Mary Fok', null)];
    expect(texts(rows, ctx({ tab: 'ms4' }))).toContain('warn: 3/3 AM: an MS4\'s first clinical session should be at Santa Monica (this one is RRUMC Inpatient).');
    expect(texts(rows, ctx({ tab: 'res' })).filter(t => t.includes('MS4'))).toEqual([]);
  });
  it('a clean grid has no issues', () => {
    expect(texts([row('2099-03-03', 'tue', 'Ping Wang', 'Mary Fok', null)])).toEqual([]);
  });
});

describe('other rotators', () => {
  const h = (key: string, rotatorId: number, approved: boolean, version: number, am: string): SchedEntry =>
    ({ key, rotatorId, rotatorName: 'x', approved, version, resGrid: [{ date: '2099-03-03', am }] });
  it('uses the newest approved version of each schedule, else its newest draft', () => {
    const history = [h('7-a-v2', 7, true, 2, 'Katie Hu'), h('7-a', 7, true, 1, 'Mary Fok'), h('8-b', 8, false, 1, 'Edward Hui'), h('9-c', 9, true, 1, 'Alan Chu')];
    expect(currentEntries(history).map(e => e.key).sort()).toEqual(['7-a-v2', '8-b', '9-c']);
    const s = othersBySession(history, [{ id: 10, name: 'Sc', type: 'cherng' }], { '10:2099-03-03': { am: 'Sara Ptasnik', pm: '' } }, '9');
    expect(s.get('2099-03-03|am')?.sort()).toEqual(['Edward Hui', 'Katie Hu', 'Sara Ptasnik']);
  });
});

describe('dropdown', () => {
  it('moves acupuncturists to "Not available" when the other half already has one', () => {
    const c = { index, overrides: {}, leave: [], today: '2099-01-01' };
    const offered = (other: string) => providerGroups(c, '2099-03-03', 'am', '', new Set(), other);
    const acu = (other: string) => offered(other).find(g => g.label === 'Acupuncturists')?.options.map(o => o.value) ?? [];
    expect(acu('Mary Fok')).toContain('Ping Wang');
    expect(acu('Anne Wang')).toEqual(['Anne Wang']); // only the same acupuncturist, for a full day
    expect(offered('Anne Wang').find(g => g.label === 'Not available')?.options).toContainEqual(
      expect.objectContaining({ value: 'Ping Wang', disabled: true, label: expect.stringContaining('acupuncturist already this day') }));
  });
});

describe('Cherng Scholar tab', () => {
  const c = ctx({ tab: 'cherng' });
  it('skips once-per-rotation; warns when one preceptor takes a large share of the year', () => {
    // Mary Fok works Mon/Tue/Thu at Santa Monica
    const dates: [string, GridRow['dow']][] = [['2099-03-02', 'mon'], ['2099-03-03', 'tue'], ['2099-03-05', 'thu'], ['2099-03-09', 'mon'], ['2099-03-10', 'tue'], ['2099-03-12', 'thu']];
    const heavy = dates.map(([d, w], i) => row(d, w, i < 3 ? 'Mary Fok' : 'Katie Hu', '', null));
    const t = texts(heavy, c);
    expect(t.some(x => x.includes('is with this rotator'))).toBe(false);
    expect(t).toContain('warn: Mary Fok has 3 of 6 sessions (50%). Spread the year across more preceptors.');
    const spread = dates.map(([d, w], i) => row(d, w, ['Mary Fok', 'Katie Hu', 'Edward Hui'][i % 3], '', null));
    expect(texts(spread, c).filter(x => x.includes('sessions ('))).toEqual([]);
    // Under 6 sessions the share isn't judged
    expect(texts(heavy.slice(0, 3), c).filter(x => x.includes('sessions ('))).toEqual([]);
  });
  it('blocks a provider who is not in clinic that weekday/half (e.g. after a move)', () => {
    expect(texts([row('2099-03-04', 'wed', 'Mary Fok', '', null)], c)).toContain("block: 3/4 AM: Mary Fok isn't in clinic Wednesday AM. Pick another provider or date.");
    expect(texts([row('2099-03-04', 'wed', 'Mary Fok', '', null)]).filter(x => x.includes("isn't in clinic"))).toEqual([]);
  });
  it('blocks a session date that is a holiday or a full-day block', () => {
    const hol = { ...row('2099-03-04', 'wed', '', '', null), type: 'holiday' as const };
    expect(texts([hol], c)).toContainEqual(expect.stringMatching(/^block: 3\/4: holiday, no clinic/));
  });
});

describe('exceptions', () => {
  const issues: Issue[] = [
    { level: 'block', text: "10/6 PM: Tracey Tan isn't in clinic Tuesday PM." },
    { level: 'block', text: '3/3 PM: Mary Fok is on leave.' },
    { level: 'warn', text: 'a warning' },
  ];
  it('allowed ⛔ items stop holding Approve; stale or non-block ones are dropped', () => {
    const allowed = ["10/6 PM: Tracey Tan isn't in clinic Tuesday PM.", 'gone', 'a warning'];
    expect(liveExceptions(issues, allowed)).toEqual(["10/6 PM: Tracey Tan isn't in clinic Tuesday PM."]);
    expect(openBlocks(issues, allowed).map(i => i.text)).toEqual(['3/3 PM: Mary Fok is on leave.']);
    expect(openBlocks(issues, [])).toHaveLength(2);
  });
});

describe('one preceptor all day', () => {
  const opt = (groups: ReturnType<typeof providerGroups>, name: string) => groups.flatMap(g => g.options).find(o => o.value === name);
  const c = ctx();
  it("isn't flagged as already assigned in the other half", () => {
    const rows = [row('2099-03-03', 'tue', 'Mary Fok', '', null)];
    expect(assignedFor(rows, 0, 'pm', new Map()).has('Mary Fok')).toBe(false);
    expect(opt(providerGroups(c, '2099-03-03', 'pm', '', assignedFor(rows, 0, 'pm', new Map()), 'Mary Fok'), 'Mary Fok')?.tone).not.toBe('warn');
    // another day that week still counts
    const two = [row('2099-03-02', 'mon', 'Mary Fok', '', 1), row('2099-03-03', 'tue', '', '', 1)];
    expect(assignedFor(two, 1, 'pm', new Map()).has('Mary Fok')).toBe(true);
  });
  it('the same acupuncturist both halves is one acupuncturist; a different one is still blocked', () => {
    const same = providerGroups(c, '2099-03-03', 'pm', '', new Set(), 'Ping Wang');
    expect(opt(same, 'Ping Wang')?.disabled).toBeFalsy();
    expect(opt(same, 'Anne Wang')?.disabled).toBe(true);
    expect(texts([row('2099-03-03', 'tue', 'Ping Wang', 'Ping Wang', null)]).filter(t => t.includes('two acupuncturists'))).toEqual([]);
  });
});

describe('same day with another rotator', () => {
  const history: SchedEntry[] = [
    { key: '1-2099-03-02', rotatorId: 1, rotatorName: 'A', approved: true, version: 1,
      resGrid: [{ date: '2099-03-03', am: 'Mary Fok', pm: 'Mary Fok' }, { date: '2099-03-05', am: 'Ka-Kit Hui', pm: '' }] },
    { key: '2-2099-03-02', rotatorId: 2, rotatorName: 'B', approved: false, resGrid: [{ date: '2099-03-03', am: '', pm: 'Katie Hu / Mary Fok' }] },
  ];
  const byDay = othersByDay(history, [{ id: 10, name: 'Sc', type: 'cherng' }], { '10:2099-03-03': { am: 'Edward Hui' } }, '9');
  it('counts other rotators per preceptor per day (a full day counts once)', () => {
    expect(Object.fromEntries(byDay.get('2099-03-03')!)).toEqual({ 'Mary Fok': 2, 'Katie Hu': 1, 'Edward Hui': 1 });
    expect(othersByDay(history, [], {}, '1').get('2099-03-03')?.get('Mary Fok')).toBe(1);
  });
  it('blocks a preceptor already with another rotator that day, either half', () => {
    const t = texts([row('2099-03-03', 'tue', '', 'Mary Fok', null)], ctx({ byDay }));
    expect(t).toContain('block: 3/3: Mary Fok is already with 2 other rotators that day.');
    expect(texts([row('2099-03-03', 'tue', 'Katie Hu', 'Katie Hu', null)], ctx({ byDay })).filter(x => x.includes('already with'))).toEqual(['block: 3/3: Katie Hu is already with another rotator that day.']);
  });
  it('greys them out in the dropdown, except Dr. Ka-Kit Hui and Dr. Ma', () => {
    const groups = providerGroups({ index, overrides: {}, leave: [], today: '2099-01-01', byDay }, '2099-03-03', 'am', '', new Set());
    expect(groups.find(g => g.label === 'Not available')?.options).toContainEqual(
      expect.objectContaining({ value: 'Mary Fok', disabled: true, label: expect.stringContaining('with another rotator this day') }));
    const saved = providerGroups({ index, overrides: {}, leave: [], today: '2099-01-01', byDay }, '2099-03-03', 'am', 'Mary Fok', new Set());
    expect(saved.find(g => g.label === 'Saved choice')?.options).toEqual([
      { value: 'Mary Fok', label: '⚠ Mary Fok · with another rotator this day', tone: 'warn' }]);
    const thu = othersByDay(history, [], {}, '9');
    expect(texts([row('2099-03-05', 'thu', 'Ka-Kit Hui', '', null)], ctx({ byDay: thu })).filter(x => x.includes('already with'))).toEqual([]);
  });
});
