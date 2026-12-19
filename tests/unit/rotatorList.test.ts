import { describe, expect, it } from 'vitest';
import type { Rotator } from '../../src/lib/rotators';
import {
  EMPTY_FORM, activeInMonth, activeOn, addDate, cherngTables, durationLabel, formErrors, formFromRotator, isCompleted, matchesSearch, monthGrid,
  pillLabel, preassignRows, programLabel, rotatorFromForm, seedEdit, setPreassign, typeKey, typeLabel,
} from '../../src/lib/rotatorList';

// Made-up rotators only.
const block: Rotator = { id: 1, name: 'Ada Example', type: 'ms4', start: '2099-03-02', end: '2099-03-20' };
const scattered: Rotator = { id: 2, name: 'Cy Q Test', type: 'hpm', start: '2099-03-05', end: '2099-03-12', dates: ['2099-03-05', '2099-03-12'] };

describe('labels', () => {
  it('builds the program label per type', () => {
    expect(programLabel(block)).toBe('UCLA MS4');
    expect(programLabel({ ...block, type: 'resident', affil: 'UCLA', specialty: 'IM', trainingYear: 'PGY2' })).toBe('UCLA IM PGY2');
    expect(programLabel({ ...block, type: 'fellow', specialty: 'HPM' })).toBe('UCLA HPM Fellow');
    expect(programLabel({ ...block, type: 'cherng' })).toBe('UCLA Cherng Scholar');
    // Fellows added in the planner are saved as 'hpm' whatever their program.
    expect(programLabel({ ...block, type: 'hpm', specialty: 'GI' })).toBe('UCLA GI Fellow');
    expect(programLabel({ ...block, type: 'hpm', specialty: 'GI Fellowship' })).toBe('UCLA GI Fellow');
  });
  it('names fellows by specialty, never HPM by default', () => {
    expect(typeLabel('hpm', 'GI')).toBe('GI Fellow');
    expect(typeLabel('hpm', 'Gastroenterology Fellow')).toBe('Gastroenterology Fellow');
    expect(typeLabel('hpm', 'HPM')).toBe('HPM Fellow');
    expect(typeLabel('hpm')).toBe('Fellow');
    expect(typeLabel('fellow', ' ')).toBe('Fellow');
    expect(typeLabel('ms4', 'IM')).toBe('Medical Student');
    expect(typeLabel('resident', 'IM')).toBe('Resident');
  });
  it('describes duration as session count, weeks or days', () => {
    expect(durationLabel(scattered)).toBe('2 session dates');
    expect(durationLabel(block)).toBe('3 week block');
    expect(durationLabel({ ...block, end: '2099-03-04' })).toBe('3 days');
  });
  it('maps types to calendar keys', () => {
    expect([typeKey('hpm'), typeKey('visiting'), typeKey('resident'), typeKey(undefined)]).toEqual(['fellow', 'visiting', 'resident', 'ms4']);
  });
  it('uses first name and last initial on pills', () => {
    expect(pillLabel(scattered)).toBe('Cy T');
    expect(pillLabel({ ...block, name: 'Solo' })).toBe('Solo');
  });
  it('marks a rotator completed after the end date', () => {
    expect(isCompleted(block, '2099-03-20')).toBe(false);
    expect(isCompleted(block, '2099-03-21')).toBe(true);
  });
});

describe('calendar', () => {
  it('uses specific dates before the start–end range', () => {
    expect(activeOn(scattered, '2099-03-05')).toBe(true);
    expect(activeOn(scattered, '2099-03-06')).toBe(false);
    expect(activeOn(block, '2099-03-06')).toBe(true);
    expect(activeOn({ ...block, dateRanges: [{ start: '2099-04-01', end: '2099-04-02' }] }, '2099-03-06')).toBe(false);
  });

  it('lays out a Sunday-first month with pills on weekdays only', () => {
    const cells = monthGrid(2099, 2, [block, scattered], 'all'); // March 2099 starts on a Sunday
    expect(cells[0]).toMatchObject({ iso: '2099-03-01', weekend: true, pills: [] });
    expect(cells.length % 7).toBe(0);
    const thu5 = cells.find(c => c.iso === '2099-03-05')!;
    expect(thu5.pills.map(p => p.label)).toEqual(['Ada E', 'Cy T']);
    expect(monthGrid(2099, 2, [block, scattered], 'fellow').find(c => c.iso === '2099-03-05')!.pills).toHaveLength(1);
  });

  it('hides full-day blocks and marks half-day blocks', () => {
    const r = { ...block, blockedDates: [{ date: '2099-03-03', session: '' }, { date: '2099-03-04', session: 'PM' }] };
    const cells = monthGrid(2099, 2, [r], 'all');
    expect(cells.find(c => c.iso === '2099-03-03')!.pills).toEqual([]);
    expect(cells.find(c => c.iso === '2099-03-04')!.pills[0].half).toBe('PM');
  });

  it('lists rotators active in the month', () => {
    expect(activeInMonth(2099, 3, [block, scattered])).toEqual([]);
    expect(activeInMonth(2099, 2, [block, scattered])).toHaveLength(2);
  });
});

describe('form', () => {
  it('requires a name and a valid date range', () => {
    expect(formErrors(EMPTY_FORM)).toHaveLength(2);
    expect(formErrors({ ...EMPTY_FORM, name: 'A', start: '2099-03-05', end: '2099-03-01' })).toEqual(['The end date is before the start date.']);
  });

  it('requires an email for everyone except MS4', () => {
    const ok = { ...EMPTY_FORM, name: 'A', start: '2099-03-02', end: '2099-03-06' };
    expect(formErrors(ok)).toEqual([]);
    expect(formErrors({ ...ok, type: 'resident' })).toEqual(['Enter an email (needed for the evaluation).']);
    expect(formErrors({ ...ok, type: 'resident', email: 'not-an-email' })).toEqual(['Enter a valid email.']);
    expect(formErrors({ ...ok, type: 'resident', email: 'a@example.org' })).toEqual([]);
  });

  it('keeps dates sorted and unique', () => {
    const l = addDate(addDate([], { date: '2099-03-09', session: '' }), { date: '2099-03-02', session: 'AM' });
    expect(addDate(l, { date: '2099-03-02', session: 'AM' })).toEqual(l);
    expect(l.map(x => x.date)).toEqual(['2099-03-02', '2099-03-09']);
  });

  it('builds a new rotator with session dates and drops fields its type does not use', () => {
    const r = rotatorFromForm({
      ...EMPTY_FORM, name: ' Dee New ', type: 'ms4', start: '2099-03-02', end: '2099-03-06', coordName: 'X', gmeStatus: 'ready',
      sessions: [{ date: '2099-03-03', session: 'AM' }],
    }, null, 42);
    expect(r).toMatchObject({ id: 42, name: 'Dee New', coordName: '', gmeStatus: '', dates: ['2099-03-03'], dateSessions: [{ date: '2099-03-03', session: 'AM' }] });
  });

  it('round-trips an existing rotator and keeps fields the form does not show', () => {
    const r: Rotator = { ...scattered, dateSessions: [{ date: '2099-03-05', session: 'pm' }], extra: 'kept' };
    const f = formFromRotator(r);
    expect(f.sessions).toEqual([{ date: '2099-03-05', session: 'PM' }]);
    const back = rotatorFromForm({ ...f, sessions: [] }, r, 0);
    expect(back).toMatchObject({ id: 2, extra: 'kept' });
    expect(back.dates).toBeUndefined();
  });

  it('saves only editable fields for master-list rotators', () => {
    const out = seedEdit({ ...formFromRotator(block), name: 'Changed', notes: 'n', blocked: [{ date: '2099-03-03', session: 'AM' }] }, block);
    expect(out).toEqual({ id: 1, name: 'Ada Example', email: '', notes: 'n', coordName: '', coordEmail: '', gmeStatus: '', blockedDates: [{ date: '2099-03-03', session: 'AM' }] });
  });
});

describe('Cherng pre-assignments', () => {
  const scholar: Rotator = {
    id: 9, name: 'Eve Scholar', type: 'cherng', email: 'eve@example.org', degree: 'MD', specialty: 'Hospitalist',
    start: '2099-08-24', end: '2099-11-30',
    preassigned: {
      '2099-09-08': { am: 'Mary Fok', pm: '' },
      '2099-08-24': { am: 'Mary Fok', pm: 'Mary Fok' },
      '2099-08-25': { am: 'Katie Hu / Alan Chu', pm: '' },
      '2099-10-06': { am: '', pm: '' },
    },
  };

  it('reads rows sorted by date, skipping empty ones', () => {
    expect(preassignRows(scholar).map(r => r.date)).toEqual(['2099-08-24', '2099-08-25', '2099-09-08']);
  });

  it('adds or replaces one row per date', () => {
    const rows = preassignRows(scholar);
    expect(setPreassign(rows, { date: '2099-09-08', am: '', pm: ' Alan Chu ' }).find(r => r.date === '2099-09-08')).toEqual({ date: '2099-09-08', am: '', pm: 'Alan Chu' });
    expect(setPreassign(rows, { date: '2099-08-01', am: '', pm: '' })).toBe(rows);
    expect(setPreassign(rows, { date: '2099-08-01', am: 'Mary Fok', pm: '' })[0].date).toBe('2099-08-01');
  });

  it('keeps sessions through the form (they are edited in Draft Schedule) and drops them for other types', () => {
    const f = formFromRotator(scholar);
    expect(rotatorFromForm(f, scholar, 0).preassigned).toEqual(scholar.preassigned);
    expect(rotatorFromForm({ ...f, type: 'resident' }, scholar, 0)).not.toHaveProperty('preassigned');
  });

  it('saves calendar initials and the hide switch for scholars only', () => {
    const f = { ...formFromRotator(scholar), calendarInitials: ' es ', hidePublic: true };
    expect(rotatorFromForm(f, scholar, 0)).toMatchObject({ calendarInitials: 'ES', hidePublic: true });
    const back = formFromRotator(rotatorFromForm(f, scholar, 0));
    expect(back).toMatchObject({ calendarInitials: 'ES', hidePublic: true });
    const cleared = rotatorFromForm({ ...back, calendarInitials: '', hidePublic: false }, scholar, 0);
    expect(cleared).not.toHaveProperty('calendarInitials');
    expect(cleared).not.toHaveProperty('hidePublic');
    const resident = rotatorFromForm({ ...f, type: 'resident' }, scholar, 0);
    expect(resident).not.toHaveProperty('calendarInitials');
    expect(resident).not.toHaveProperty('hidePublic');
  });

  it('checks calendar initials are 1–4 letters', () => {
    expect(formErrors({ ...formFromRotator(scholar), calendarInitials: 'G.L' })).toEqual(['Calendar initials: 1–4 letters, e.g. GL.']);
    expect(formErrors({ ...formFromRotator(scholar), calendarInitials: 'GLi' })).toEqual([]);
  });

  it('builds a months × providers table', () => {
    const [t] = cherngTables([scholar, { ...block, preassigned: { '2099-03-02': { am: 'Mary Fok' } } }]);
    expect(t).toMatchObject({ id: '9', name: 'Eve Scholar', sub: 'MD · Hospitalist · Aug 24, 2099 – Nov 30, 2099' });
    expect(t.providers).toEqual(['Mary Fok', 'Katie Hu', 'Alan Chu']);
    expect(t.rows).toEqual([
      { month: 'Aug', cells: [['8/24'], ['8/25 AM'], ['8/25 AM']] },
      { month: 'Sep', cells: [['9/8 AM'], [], []] },
    ]);
    expect(cherngTables([{ ...scholar, preassigned: {} }])).toEqual([]);
  });

  it('keeps empty months between sessions and crosses the year', () => {
    const [t] = cherngTables([{ ...scholar, preassigned: { '2099-11-03': { am: 'Mary Fok' }, '2100-01-05': { pm: 'Mary Fok' } } }]);
    expect(t.rows.map(r => [r.month, r.cells[0]])).toEqual([['Nov', ['11/3 AM']], ['Dec', []], ['Jan', ['1/5 PM']]]);
  });
});

describe('search', () => {
  it('matches every word against name, email, program and notes', () => {
    const r: Rotator = { ...block, type: 'resident', affil: 'UCLA', specialty: 'IM', email: 'ada@example.org', notes: 'Prefers afternoons' };
    expect(matchesSearch(r, '')).toBe(true);
    expect(matchesSearch(r, 'ada ucla')).toBe(true);
    expect(matchesSearch(r, 'EXAMPLE.ORG')).toBe(true);
    expect(matchesSearch(r, 'afternoons resident')).toBe(true);
    expect(matchesSearch(r, 'ada fellow')).toBe(false);
  });
});
