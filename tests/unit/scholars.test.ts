import { describe, expect, it } from 'vitest';
import { COHORTS } from '../../src/data/scholars';
import type { Rotator } from '../../src/lib/rotators';
import { withCherngDays, sameCalendar, clinicByDate, cohortEvents, cohortInitials, cohortLabel, cohortMonths, defaultDay, scholarCalendar } from '../../src/lib/scholars';

// Made-up scholars.
const sch = (id: number, name: string, start: string, days: string[], extra: Partial<Rotator> = {}): Rotator => ({
  id, name, type: 'cherng', start, end: '2100-06-30', email: `${id}@example.org`,
  preassigned: Object.fromEntries(days.map(d => [d, { am: 'Mary Fok', pm: '' }])), ...extra,
});

describe('public scholar calendar', () => {
  it('puts dates in July–June program years', () => {
    expect(cohortLabel('2026-07-01')).toBe('2026–2027');
    expect(cohortLabel('2027-06-30')).toBe('2026–2027');
    expect(cohortLabel('2027-07-01')).toBe('2027–2028');
  });

  it('makes initials, telling matching ones apart; typed initials win', () => {
    expect(cohortInitials([{ name: 'Grace Liu' }, { name: 'Eva Gold' }])).toEqual(['GL', 'EG']);
    expect(cohortInitials([{ name: 'Grace Liu' }, { name: 'Gina Lee' }])).toEqual(['GLi', 'GLe']);
    expect(cohortInitials([{ name: 'Grace Lin' }, { name: 'Gina Lin' }])).toEqual(['GL1', 'GL2']);
    expect(cohortInitials([{ name: 'Grace Liu', calendarInitials: 'gl' }, { name: 'Gina Lee' }])).toEqual(['GL', 'GLe']);
  });

  it('publishes only initials, colour slot and approved clinic dates; hidden scholars and other types are left out', () => {
    const cal = scholarCalendar([
      sch(2, 'Eva Gold', '2099-07-01', ['2099-09-08', '2099-08-24']),
      sch(1, 'Ann Ash', '2099-07-01', ['2099-08-25']),
      sch(3, 'Hid Den', '2099-07-01', ['2099-08-26'], { hidePublic: true }),
      sch(4, 'Next Year', '2100-07-01', ['2100-08-02']),
      { id: 5, name: 'Res Ident', type: 'resident', start: '2099-08-01' },
    ], new Date('2099-06-01T00:00:00Z'));
    expect(cal.scholars).toEqual([
      { initials: 'AA', cohort: '2099–2100', color: 0, days: ['2099-08-25'] },
      { initials: 'EG', cohort: '2099–2100', color: 1, days: ['2099-08-24', '2099-09-08'] },
      { initials: 'NY', cohort: '2100–2101', color: 0, days: ['2100-08-02'] },
    ]);
    expect(JSON.stringify(cal)).not.toMatch(/Gold|Ash|Mary Fok|example\.org|Hid|"am"|"pm"/);
  });

  it("publishes from the planner's session map too (seed scholars), and spots no-change", () => {
    const rs = withCherngDays([sch(1, 'Ann Ash', '2099-07-01', []), { id: 5, name: 'Res Ident', type: 'resident' }],
      { '1:2099-08-25': { am: 'Mary Fok', pm: '' }, '1:2099-08-26': { am: '', pm: 'Katie Hu' } });
    const cal = scholarCalendar(rs, new Date());
    expect(cal.scholars).toEqual([{ initials: 'AA', cohort: '2099–2100', color: 0, days: ['2099-08-25', '2099-08-26'] }]);
    expect(sameCalendar({ ...cal, updatedAt: 'x' }, cal)).toBe(true);
    expect(sameCalendar(null, cal)).toBe(false);
  });

  it('marks workshops in person and case reviews on Zoom', () => {
    expect(COHORTS[0].workshops.every(w => w.format === 'in-person')).toBe(true);
    expect(COHORTS[0].caseReviews.every(w => w.format === 'zoom')).toBe(true);
  });

  it('lists the cohort sessions, months (stretched for extensions) and the default day', () => {
    const c = COHORTS[0];
    const ev = cohortEvents(c);
    expect(ev).toHaveLength(10);
    expect(ev[0]).toMatchObject({ date: '2026-09-08', kind: 'workshop', n: 1 });
    expect(ev[1]).toMatchObject({ date: '2026-09-22', kind: 'case', n: 1 });
    expect(ev.filter(e => e.kind === 'workshop').every(e => e.topics?.length)).toBe(true);
    expect(cohortMonths(c, [])).toHaveLength(12);
    expect(cohortMonths(c, [{ initials: 'X', cohort: c.label, color: 0, days: ['2027-08-03'] }]).slice(-1)).toEqual(['2027-08']);
    const clinic = clinicByDate([{ initials: 'A', cohort: c.label, color: 0, days: ['2026-12-08'] }, { initials: 'B', cohort: c.label, color: 1, days: ['2026-12-08'] }]);
    expect(clinic.get('2026-12-08')?.map(s => s.initials)).toEqual(['A', 'B']);
    expect(defaultDay(['2026-12-03', '2026-12-15'], '2026-12-09')).toBe('2026-12-15');
    expect(defaultDay(['2026-12-03'], '2027-12-01')).toBe('2026-12-03');
  });
});
