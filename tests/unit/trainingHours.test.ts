import { describe, expect, it } from 'vitest';
import type { Cohort } from '../../src/data/scholars';
import type { CherngMap, Rotator } from '../../src/lib/rotators';
import { hoursReport, hoursRows, hoursYears, programYear, scholarItems, sessionHours } from '../../src/lib/trainingHours';

// Made-up people and dates only.
const COHORT: Cohort = {
  label: '2098–2099', start: '2098-07-01', end: '2099-06-30',
  workshops: [
    { date: '2098-09-08', time: '5:00–9:00 PM', format: 'in-person', title: 'W1' },
    { date: '2098-12-03', time: '5:30–9:00 PM', format: 'in-person', title: 'W2' },
    { date: '2099-06-26', time: '8:00 AM–12:00 PM', format: 'in-person', title: 'W3' },
  ],
  caseReviews: [{ date: '2098-12-15', time: '5:30–7:30 PM', format: 'zoom', title: 'CR' }],
};
const ada: Rotator = { id: 'a1', name: 'Ada Example', type: 'cherng', start: '2098-08-03' };
const ben: Rotator = { id: 'b2', name: 'Ben Sample', type: 'cherng', start: '2098-10-01', end: '2099-08-31' };
const map: CherngMap = {
  'a1:2098-08-04': { am: 'Dr One', pm: 'Dr Two' },
  'a1:2098-12-08': { am: 'Dr One', pm: '' },
  'a1:2098-12-20': { am: '__out__', pm: 'Online Curriculum' },
  'a1:2099-02-01': { am: '', pm: 'TBD' },
  'a1:2099-07-15': { am: 'Dr One', pm: '' }, // after Ada's June 30: not counted
  'b2:2099-07-15': { am: 'Dr One', pm: '' }, // Ben's last day is later
};

describe('training hours', () => {
  it('reads session lengths', () => {
    expect(sessionHours('5:30–9:00 PM')).toBe(3.5);
    expect(sessionHours('5:00–9:00 PM')).toBe(4);
    expect(sessionHours('8:00 AM–12:00 PM')).toBe(4);
    expect(sessionHours('11:00–1:00 PM')).toBe(2);
    expect(sessionHours('5:30 - 7:30 PM')).toBe(2);
    expect(sessionHours('evening')).toBe(0);
  });

  it('counts July 1 to June 30 of the start year, unless a last day is set', () => {
    expect(programYear(ada)).toEqual({ label: '2098–2099', from: '2098-07-01', to: '2099-06-30' });
    expect(programYear(ben)).toEqual({ label: '2098–2099', from: '2098-07-01', to: '2099-08-31' });
    expect(programYear({ ...ada, start: '2099-03-01' })?.from).toBe('2098-07-01');
    expect(programYear({ ...ada, start: undefined })).toBeNull();
  });

  it('lists clinic half-days with a preceptor, plus workshops and case reviews from the start date on', () => {
    const items = scholarItems(ada, map, [COHORT]);
    expect(items.map(i => `${i.key} ${i.hours}`)).toEqual([
      '2098-08-04:am 4', '2098-08-04:pm 4', 'ws:2098-w1 4', 'ws:2098-w2 3.5', '2098-12-08:am 4', 'cr:2098-c1 2', '2099-02-01:pm 4', 'ws:2098-w3 4',
    ]);
    // Ben starts in October: the September workshop isn't his
    expect(scholarItems(ben, map, [COHORT]).map(i => i.key)).toEqual(['ws:2098-w2', 'cr:2098-c1', 'ws:2098-w3', '2099-07-15:am']);
  });

  it('completed = past and not missed; scheduled = the year without missed sessions', () => {
    const rows = hoursRows([ben, ada, { id: 'x', name: 'Mo MS4', type: 'ms4', start: '2098-08-01' }], map, { a1: { 'ws:2098-w1': true } }, '2098-12-10', '2098–2099', [COHORT]);
    expect(rows.map(r => r.name)).toEqual(['Ada Example', 'Ben Sample']);
    const [a] = rows;
    expect(a.clinic).toEqual({ done: 12, planned: 16 });
    expect(a.workshop).toEqual({ done: 3.5, planned: 7.5 });
    expect(a.case).toEqual({ done: 0, planned: 2 });
    expect(a.total).toEqual({ done: 15.5, planned: 25.5 });
    expect(a.missed).toBe(1);
    // A future session marked missed is ignored until its date passes
    expect(hoursRows([ada], map, { a1: { 'cr:2098-c1': true } }, '2098-12-10', '2098–2099', [COHORT])[0].missed).toBe(0);
  });

  it('cancelled sessions count for no one, and a moved session keeps its missed mark', () => {
    const moved: Cohort = { ...COHORT, workshops: COHORT.workshops.map((w, i) => (i === 1 ? { ...w, id: '2098-w2', date: '2098-12-04', cancelled: true } : { ...w, id: `2098-w${i + 1}` })) };
    expect(scholarItems(ada, map, [moved]).map(i => i.key)).not.toContain('ws:2098-w2');
    const kept: Cohort = { ...COHORT, workshops: COHORT.workshops.map((w, i) => ({ ...w, id: `2098-w${i + 1}`, ...(i === 0 ? { date: '2098-09-09' } : {}) })) };
    expect(hoursRows([ada], map, { a1: { 'ws:2098-w1': true } }, '2098-12-10', '2098–2099', [kept])[0].missed).toBe(1);
  });

  it('years and the copyable report', () => {
    expect(hoursYears([ada, { ...ben, start: '2099-07-06' }, { id: 'x', name: 'Mo', type: 'ms4', start: '2100-01-01' }])).toEqual(['2099–2100', '2098–2099']);
    const rows = hoursRows([ada], map, {}, '2098-12-10', '2098–2099', [COHORT]);
    const { text, html } = hoursReport(rows, '2098–2099', '2098-12-10');
    expect(text).toContain('Cherng Scholar training hours, 2098–2099 (completed as of December 10, 2098');
    expect(text).toContain('Ada Example: 19.5 of 29.5 h (clinic 12 of 16 h, 72 h required; workshops 7.5 of 11.5 h; case reviews 0 of 2 h)');
    expect(html).toContain('<th style="');
    expect(html).toContain('>19.5 of 29.5 h</td>');
    expect(hoursReport([{ ...rows[0], name: 'A <b>' }], 'y', '2098-12-10').html).toContain('A &lt;b&gt;');
  });
});
