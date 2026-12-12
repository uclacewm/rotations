import { describe, expect, it } from 'vitest';
import type { Cohort } from '../../src/data/scholars';
import {
  cleanTitle, copyYear, normalizeCohorts, parseTopics, placeSession, placeTalks, programYear, putCohort, putSession, removeSession,
  sessionProblems, topicsText, yearMenu, yearOptionLabel,
} from '../../src/lib/cherngSessions';

const Y: Cohort = {
  label: '2098–2099', start: '2098-07-01', end: '2099-06-30',
  workshops: [
    { date: '2098-11-19', time: '5:30–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 2: points' },
    { date: '2098-09-08', time: '5:00–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 1: channels' },
  ],
  caseReviews: [{ date: '2098-09-22', time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' }],
};

describe('Cherng sessions', () => {
  it('gives built-in sessions stable ids by year and order, sorted by date, newest year first', () => {
    const [c] = normalizeCohorts([Y]);
    expect(c.workshops.map(s => [s.id, s.date])).toEqual([['2098-w1', '2098-09-08'], ['2098-w2', '2098-11-19']]);
    expect(c.caseReviews[0].id).toBe('2098-c1');
    // A saved id is kept even when the date moves
    const moved = normalizeCohorts([{ ...c, workshops: [{ ...c.workshops[0], date: '2098-12-01' }, c.workshops[1]] }])[0];
    expect(moved.workshops.map(s => s.id)).toEqual(['2098-w2', '2098-w1']);
    expect(normalizeCohorts([Y, { ...Y, label: '2099–2100', start: '2099-07-01', end: '2100-06-30' }]).map(c => c.label)).toEqual(['2099–2100', '2098–2099']);
  });

  it('adds, switches kind, removes, and replaces a year', () => {
    const [c] = normalizeCohorts([Y]);
    const added = putSession(c, 'case', { id: 'x', date: '2098-08-01', time: '5:30–7:30 PM', format: 'zoom', title: 'Extra' });
    expect(added.caseReviews.map(s => s.id)).toEqual(['x', '2098-c1']);
    const switched = putSession(added, 'workshop', { ...added.caseReviews[0] });
    expect(switched.caseReviews.map(s => s.id)).toEqual(['2098-c1']);
    expect(switched.workshops.map(s => s.id)).toEqual(['x', '2098-w1', '2098-w2']);
    expect(removeSession(switched, 'x').workshops).toHaveLength(2);
    const other: Cohort = { ...Y, label: '2097–2098', start: '2097-07-01', end: '2098-06-30', workshops: [], caseReviews: [] };
    expect(putCohort([c, other], { ...c, caseReviews: [] }).map(x => [x.label, x.caseReviews.length])).toEqual([['2098–2099', 0], ['2097–2098', 0]]);
  });

  it('the year menu always lists this year and the next one; new ones are "not started"', () => {
    expect(programYear('2099-03-01')).toEqual({ label: '2098–2099', start: '2098-07-01', end: '2099-06-30', workshops: [], caseReviews: [] });
    expect(programYear('2099-07-01').label).toBe('2099–2100');
    const saved = normalizeCohorts([Y]);
    const menu = yearMenu(saved, '2099-03-01');
    expect(menu.map(c => c.label)).toEqual(['2099–2100', '2098–2099']);
    expect(menu.map(c => yearOptionLabel(saved, c))).toEqual(['2099–2100 · not started', '2098–2099']);
    // Once the next year is saved, the menu still shows just this year and next (no year after that)
    expect(yearMenu([...menu], '2099-03-01').map(c => yearOptionLabel(menu, c))).toEqual(['2099–2100', '2098–2099']);
    // In July the new year is "this year", and the one after is listed
    expect(yearMenu(saved, '2099-07-01').map(c => c.label)).toEqual(['2100–2101', '2099–2100', '2098–2099']);
  });

  it('a session dated in the next year is saved there (created if needed), moved out of the year it was in', () => {
    const [c] = normalizeCohorts([Y]);
    const menu = yearMenu([c], '2099-03-01');
    const s = { id: 'n', date: '2099-09-07', time: '5:30–9:00 PM', format: 'in-person' as const, title: 'New' };
    const added = placeSession(menu, c, 'workshop', s);
    expect(added.map(x => [x.label, x.workshops.map(w => w.id)])).toEqual([['2099–2100', ['n']]]);
    const movedOut = placeSession(menu, c, 'workshop', { ...c.workshops[0], date: '2099-09-08' });
    expect(movedOut.map(x => [x.label, x.workshops.map(w => w.id)])).toEqual([['2098–2099', ['2098-w2']], ['2099–2100', ['2098-w1']]]);
    expect(placeSession(menu, c, 'case', { ...c.caseReviews[0], title: 'Renamed' })).toHaveLength(1);
  });

  it('a new year can start from the year before: same titles and topics, dates a year later, no notes or cancellations', () => {
    const [c] = normalizeCohorts([{ ...Y, workshops: [{ ...Y.workshops[0], note: 'Room 2', cancelled: true, topics: [{ text: 'Points' }] }, Y.workshops[1]] }]);
    const next = copyYear(c, programYear('2099-09-01'));
    expect(next.label).toBe('2099–2100');
    expect(next.workshops.map(w => [w.date, w.title, w.note, w.cancelled])).toEqual([
      ['2099-09-08', 'Acupuncture workshop 1: channels', undefined, undefined], ['2099-11-19', 'Acupuncture workshop 2: points', undefined, undefined],
    ]);
    expect(next.workshops[1].topics).toEqual([{ text: 'Points' }]);
    expect(next.caseReviews.map(r => r.date)).toEqual(['2099-09-22']);
    expect(new Set([...c.workshops, ...next.workshops].map(w => w.id)).size).toBe(4);
  });

  it('Academic Day talks dated in another year move into that year', () => {
    const menu = yearMenu(normalizeCohorts([Y]), '2099-03-01');
    const c = menu[1];
    const t = (id: string, date: string) => ({ id, date, time: '12:10–1:00 PM', format: 'zoom' as const, title: '' });
    const { changed, moved } = placeTalks(menu, c, [t('a', '2099-08-05'), t('b', '2098-10-01'), t('c', '2099-07-01')]);
    expect(changed.map(x => [x.label, x.academic!.map(a => a.id)])).toEqual([['2098–2099', ['b']], ['2099–2100', ['c', 'a']]]);
    expect(moved).toEqual({ '2099–2100': 2 });
    expect(placeTalks(menu, c, [t('b', '2098-10-01')]).moved).toEqual({});
  });

  it('topics round-trip as text, with "- " sub-points', () => {
    const topics = [{ text: 'Four Gates', points: ['LI4, Liv3', 'LI4, St36'] }, { text: 'Cupping' }];
    expect(topicsText(topics)).toBe('Four Gates\n- LI4, Liv3\n- LI4, St36\nCupping');
    expect(parseTopics('Four Gates\n- LI4, Liv3\n  • LI4, St36\n\nCupping\n')).toEqual(topics);
    expect(parseTopics('- lone sub-point')).toEqual([{ text: 'lone sub-point' }]);
  });

  it('cleans titles and checks a session before saving', () => {
    expect(cleanTitle('Acupuncture workshop 3: cupping, moxa')).toBe('cupping, moxa');
    const menu = yearMenu(normalizeCohorts([Y]), '2099-03-01');
    expect(sessionProblems({ date: '2100-07-02', time: '', format: 'zoom', title: '' }, menu)).toEqual([
      'Pick a date from 2098-07-01 to 2100-06-30.', 'Add the time, e.g. 5:30–9:00 PM.', 'Add a title.',
    ]);
    expect(sessionProblems({ ...Y.workshops[0], date: '2099-07-02' }, menu)).toEqual([]); // next year: fine
    expect(sessionProblems(Y.workshops[0], menu)).toEqual([]);
  });
});
