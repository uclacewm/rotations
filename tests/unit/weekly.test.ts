import { describe, expect, it } from 'vitest';
import type { Rotator, SchedEntry } from '../../src/lib/rotators';
import {
  addDays, cellFor, chipFor, collectWeek, defaultWeek, doubleBooked, emailClipboardText, emailRotators, locAbbr,
  mondayOf, providerLoc, providersThisWeek, recipients, rotatorLabel, rotatorWeeks, weekDates, weekOptionLabel,
  weekRangeShort, weeklyEmail, NO_PROVIDERS_TO,
} from '../../src/lib/weekly';

// Made-up rotators only: real names never go in the repo. Providers are real
// faculty from the public template (src/data/providers.json).
const MON = '2026-12-07';
const ms4: Rotator = { id: 1, name: 'Ada Example', type: 'ms4', start: '2026-11-30', end: '2026-12-18' };
const res: Rotator = { id: 2, name: 'Ben Sample', type: 'resident', start: '2026-12-09', end: '2026-12-22', degree: 'MD', specialty: 'IM', trainingYear: 'PGY2' };
const fel: Rotator = { id: 3, name: 'Cy Test', type: 'fellow', dates: ['2026-12-10'], dateSessions: [{ date: '2026-12-10', session: 'pm' }], degree: 'DO', specialty: 'HPM' };
const cherng: Rotator = { id: 4, name: 'Dee Scholar', type: 'cherng', dates: ['2026-12-08'], degree: 'MD, MPP' };
const later: Rotator = { id: 5, name: 'Eve Later', type: 'ms4', start: '2027-01-04', end: '2027-01-22' };
const all = [ms4, res, fel, cherng, later];

const sched = (r: Rotator, rows: SchedEntry['resGrid'], over: Partial<SchedEntry> = {}): SchedEntry =>
  ({ key: `${r.id}`, rotatorId: r.id, rotatorName: r.name, resGrid: rows, savedAt: '2026-12-01', ...over });

describe('weeks', () => {
  it('does date arithmetic on local days', () => {
    expect(mondayOf('2026-12-13')).toBe(MON); // Sunday → previous Monday
    expect(mondayOf('2026-12-07')).toBe(MON);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekDates(MON)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(weekOptionLabel('2026-12-28')).toBe('Dec 28 – Jan 1, 2027');
    expect(weekRangeShort(MON)).toBe('12/7/26 – 12/11/26');
  });

  it('lists every week a rotator is on, and picks the current one', () => {
    const weeks = rotatorWeeks([ms4, fel, { id: 9, name: 'x', dateRanges: [{ start: '2027-02-05', end: '2027-02-08' }] }]);
    expect(weeks).toEqual(['2026-11-30', MON, '2026-12-14', '2027-02-01', '2027-02-08']);
    expect(defaultWeek(weeks, '2026-12-09')).toBe(MON);
    expect(defaultWeek(weeks, '2026-01-01')).toBe('2026-11-30');
  });
});

describe('calendar', () => {
  const history = [
    sched(ms4, [
      { date: '2026-12-07', dayType: 'clinical', am: 'Alan Chu', pm: 'Alan Chu' },
      { date: '2026-12-08', dayType: 'online', am: 'Online Curriculum', pm: 'Online Curriculum' },
      { date: '2026-12-09', dayType: 'clinical', am: 'Katie Hu', pm: '__out__' },
    ]),
    sched(res, [{ date: '2026-12-09', dayType: 'clinical', am: '', pm: 'Katie Hu' }]),
  ];
  const rows = collectWeek(MON, all, history, { '4:2026-12-08': { am: 'Mary Fok', pm: '' } });

  it('includes only rotators active that week', () => {
    expect(rows.map(r => r.rotName)).toEqual(['Ada Example', 'Ben Sample', 'Cy Test', 'Dee Scholar']);
  });

  it('fills days from saved schedules, Cherng pre-assignments, or TBD', () => {
    const [a, b, c, d] = rows;
    expect(a.days['2026-12-07']).toMatchObject({ dayType: 'clinical', am: 'Alan Chu', amLoc: 'Santa Monica' });
    expect(a.days['2026-12-10']).toEqual({ dayType: 'unbuilt', am: '', pm: '' });
    expect(b.days['2026-12-07']).toBeNull(); // before the resident starts
    expect(d.days['2026-12-08']).toMatchObject({ am: 'Mary Fok', pm: '' });
    // PM-only date: AM always shows as unavailable
    expect(c.days['2026-12-10']).toMatchObject({ dayType: 'unbuilt', am: '__locked__', pm: '' });
  });

  it('flags providers booked for two rotators in the week', () => {
    expect([...doubleBooked(rows)]).toEqual(['Katie Hu']);
  });

  it('turns days into cells', () => {
    const booked = doubleBooked(rows);
    expect(cellFor(rows[0].days['2026-12-07'], 'ms4', booked)).toMatchObject({ kind: 'clinical', both: { kind: 'provider', name: 'Alan Chu', cred: 'MD', loc: 'SM' } });
    expect(cellFor(rows[0].days['2026-12-08'], 'ms4', booked)).toEqual({ kind: 'online' });
    expect(cellFor(rows[0].days['2026-12-09'], 'ms4', booked)).toMatchObject({ both: null, am: { kind: 'provider', doubleBooked: true }, pm: { kind: 'dash' } });
    expect(cellFor(null, 'ms4', booked)).toEqual({ kind: 'none' });
    expect(chipFor('', 'ms4', '', booked)).toEqual({ kind: 'tbd' });
    expect(chipFor('', 'cherng', '', booked)).toEqual({ kind: 'dash' });
    expect(chipFor('__blocked__', 'ms4', '', booked)).toEqual({ kind: 'blocked' });
  });

  it('abbreviates locations', () => {
    expect(['Westlake Village', 'WW Extensivist', 'RRUMC Inpatient', 'Torrance', 'CSC Health', 'Santa Monica', ''].map(locAbbr))
      .toEqual(['WLV', 'WW', 'Inpt', 'Torrance', 'CSC', 'SM', '']);
    expect(providerLoc('Annie Law', '2026-12-07')).toBe('CSC Health'); // not in the template that day
    expect(providerLoc('__out__', '2026-12-07')).toBe('');
  });
});

describe('weekly email', () => {
  it('labels rotators by type', () => {
    expect([ms4, res, fel, cherng].map(rotatorLabel)).toEqual(['UCLA MS4', 'MD, IM PGY2', 'DO, UCLA HPM Fellow', 'MD, MPP, UCLA Cherng Scholar']);
    expect(rotatorLabel({ id: 9, name: 'x', type: 'visiting' })).toBe('Visiting');
  });

  it('lists rotators by dates or start–end overlap', () => {
    expect(emailRotators(all, MON).map(r => r.id)).toEqual([1, 2, 3, 4]);
  });

  it('collects providers from the best saved schedule and Cherng pre-assignments', () => {
    const history = [
      sched(ms4, [{ date: '2026-12-07', dayType: 'clinical', am: 'Alan Chu', pm: 'Online Curriculum' }], { key: 'draft', approved: false, savedAt: '2026-12-05' }),
      sched(ms4, [{ date: '2026-12-07', dayType: 'clinical', am: 'Katie Hu', pm: '__out__' }], { key: 'ok', approved: true, savedAt: '2026-12-01' }),
    ];
    expect(providersThisWeek(emailRotators(all, MON), MON, history, { '4:2026-12-08': { am: 'Mary Fok' } })).toEqual(['Katie Hu', 'Mary Fok']);
  });

  it('builds To and Cc: scheduled providers move out of Cc, and the sender is left off', () => {
    const { to, cc } = recipients(['Ed Hui', 'Katie Hu', 'Mary Fok'], 'Angela');
    expect(to.map(t => t.email)).toEqual(['EHui@mednet.ucla.edu', 'KHu@mednet.ucla.edu', 'MFok@mednet.ucla.edu']);
    expect(cc.map(c => c.name)).toEqual(['Annie Law', 'Linda Kemp', 'Marleni Gomez']);
    expect(recipients(['Ed Hui', 'Edward Hui'], '').to).toHaveLength(1);
  });

  it('builds the whole email and the clipboard text', () => {
    const e = weeklyEmail(MON, all, [], {}, '');
    expect(e.subject).toBe("Weekly Rotator's Schedule - 12/7/26 – 12/11/26");
    expect(e.to).toBe(NO_PROVIDERS_TO);
    expect(e.body).toContain('Rotators coming on the week of 12/7/26 – 12/11/26:\n• Ada Example, UCLA MS4\n• Ben Sample, MD, IM PGY2');
    expect(e.body.endsWith('Best regards,\n[Your Name]')).toBe(true);
    const clip = emailClipboardText(e).split('\n');
    expect(clip.slice(0, 5)).toEqual([`Subject: ${e.subject}`, `To: ${e.to}`, `Cc: ${e.cc}`, '', 'Hi everyone,']);
    expect(weeklyEmail('2027-03-01', all, [], {}, 'Pat').body).toContain('• [No rotators found for this week]');
  });
});
