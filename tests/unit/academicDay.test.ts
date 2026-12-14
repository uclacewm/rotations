import { describe, expect, it } from 'vitest';
import type { Cohort } from '../../src/data/scholars';
import type { Rotator } from '../../src/lib/rotators';
import { normalizeCohorts } from '../../src/lib/cherngSessions';
import { academicDates, academicPlaceholders, academicSessions, publicTalks } from '../../src/lib/scholars';
import { hoursReport, hoursRows } from '../../src/lib/trainingHours';

// Made-up people only.
const Y: Cohort = { label: '2026–2027', start: '2026-07-01', end: '2027-06-30', workshops: [], caseReviews: [] };

describe('Academic Day & Case Conferences', () => {
  it('uses the 1st and 2nd Thursdays as placeholders until a schedule is saved', () => {
    const p = academicPlaceholders(Y);
    expect(p).toHaveLength(24);
    expect(p.slice(0, 3).map(s => [s.id, s.date, s.time, s.format])).toEqual([
      ['2026-a1', '2026-07-02', '12:10–1:00 PM', 'zoom'], ['2026-a2', '2026-07-09', '12:10–1:00 PM', 'zoom'], ['2026-a3', '2026-08-06', '12:10–1:00 PM', 'zoom'],
    ]);
    expect(p.every(s => new Date(s.date + 'T00:00:00').getDay() === 4)).toBe(true);
    expect(academicSessions(Y)).toEqual(p);
  });

  it('a saved schedule replaces the placeholders; cancelled talks drop out', () => {
    const saved: Cohort = { ...Y, academic: [
      { date: '2026-09-10', time: '12:10–1:00 PM', format: 'zoom', title: 'Talk B' },
      { id: 'x', date: '2026-07-09', time: '12:10–1:00 PM', format: 'zoom', title: 'Talk A' },
      { id: 'y', date: '2026-08-13', time: '12:10–1:00 PM', format: 'zoom', title: '', cancelled: true },
    ] };
    const [n] = normalizeCohorts([saved]);
    expect(n.academic!.map(s => s.id)).toEqual(['x', 'y', '2026-a3']);
    expect(academicDates(n)).toEqual(['2026-07-09', '2026-09-10']);
  });

  it("counts only ticked talks, from the scholar's start, and never as hours", () => {
    const eve: Rotator = { id: 'e1', name: 'Eve Example', type: 'cherng', start: '2026-10-01' };
    const marks = { e1: { 'ad:2026-a7': true as const, 'ad:2026-a10': true as const, 'ad:2026-a6': true as const } };
    const [row] = hoursRows([eve], {}, marks, '2026-12-10', '2026–2027', [Y]);
    expect(row.academic.held.map(a => a.date)).toEqual(['2026-10-01', '2026-10-08', '2026-11-05', '2026-11-12', '2026-12-03']);
    expect(row.academic.attended).toBe(2); // a6 (Sep 10) is before her start
    expect(row.academic.ahead).toBe(13);   // Dec 10 – Jun 10
    expect(row.total.planned).toBe(0);
    expect(row.missed).toBe(0);
    const { text, html } = hoursReport([row], '2026–2027', '2026-12-10');
    expect(text).toContain('Academic Day 2 attended, at least 6 expected');
    expect(html).toContain('>Academic Day</th>');
  });

  it('the public calendar lists only saved talks with a speaker; never the placeholder dates', () => {
    expect(publicTalks(Y).size).toBe(0);
    const saved: Cohort = { ...Y, academic: [
      { id: 'a', date: '2026-07-09', time: '12:10–1:00 PM', format: 'zoom', title: 'Talk A', speaker: 'Dr. Sample Speaker' },
      { id: 'b', date: '2026-08-13', time: '12:10–1:00 PM', format: 'zoom', title: 'Talk B' },
      { id: 'c', date: '2026-09-10', time: '12:10–1:00 PM', format: 'zoom', title: '', speaker: '  ' },
      { id: 'd', date: '2026-10-08', time: '12:10–1:00 PM', format: 'zoom', title: '', speaker: 'Dr. Example Presenter', cancelled: true },
    ] };
    expect([...publicTalks(saved).keys()]).toEqual(['2026-07-09']);
  });
});
