import { describe, expect, it } from 'vitest';
import type { Rotator, SchedEntry } from '../../src/lib/rotators';
import {
  addDays, cellFor, chipFor, calendarText, cellLines, collectWeek, defaultWeek, doubleBooked, emailHtml, emailMailto, emailRotators, legend, locAbbr,
  doubleBookedDays, mondayOf, providerLoc, providersThisWeek, recipients, rotatorLabel, rotatorOn, rotatorWeeks, weekChecks, weekDates,
  weekOptionLabel, weekRangeShort, weeklyEmail, NO_PROVIDERS_TO,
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
  ({ key: `${r.id}`, rotatorId: r.id, rotatorName: r.name, resGrid: rows, savedAt: '2026-12-01', approved: true, ...over });

describe('weeks', () => {
  it('does date arithmetic on local days', () => {
    expect(mondayOf('2026-12-13')).toBe(MON); // Sunday → previous Monday
    expect(mondayOf('2026-12-07')).toBe(MON);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekDates(MON)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(weekOptionLabel('2026-12-28')).toBe('Dec 28 – Jan 1, 2027');
    expect(weekRangeShort(MON)).toBe('12/7/26 – 12/11/26');
  });

  it('lists every week a rotator is on, and opens on next week (the email goes out before the week)', () => {
    const weeks = rotatorWeeks([ms4, fel, { id: 9, name: 'x', dateRanges: [{ start: '2027-02-05', end: '2027-02-08' }] }]);
    expect(weeks).toEqual(['2026-11-30', MON, '2026-12-14', '2027-02-01', '2027-02-08']);
    expect(defaultWeek(weeks, '2026-12-03')).toBe(MON);           // Thursday → next week
    expect(defaultWeek(weeks, '2026-12-11')).toBe('2026-12-14');  // Friday → next week
    expect(defaultWeek(weeks, '2026-12-18')).toBe('2027-02-01');  // no rotators next week: the next week that has some
    expect(defaultWeek(weeks, '2026-01-01')).toBe('2026-11-30');
    expect(defaultWeek(weeks, '2027-06-01')).toBe('2027-02-08');  // all past: the last week
  });

  it('a scattered rotator is on only their own dates, even with a start–end around them', () => {
    const r: Rotator = { id: 8, name: 'x', type: 'fellow', start: '2026-12-10', end: '2026-12-17', dateSessions: [{ date: '2026-12-10' }, { date: '2026-12-17' }] };
    expect(rotatorOn(r, '2026-12-11')).toBe(false);
    expect(rotatorOn(r, '2026-12-17')).toBe(true);
    expect(rotatorWeeks([r])).toEqual([MON, '2026-12-14']);
    // A two-block rotator isn't listed in the gap between blocks
    const two: Rotator = { id: 9, name: 'y', type: 'ms4', start: '2026-11-30', end: '2026-12-18', dateRanges: [{ start: '2026-11-30', end: '2026-12-04' }, { start: '2026-12-14', end: '2026-12-18' }] };
    expect(emailRotators([two], MON)).toEqual([]);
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

  it('flags preceptors with two rotators the same day (Dr. Ka-Kit Hui excepted), not the same week', () => {
    expect([...doubleBooked(rows)]).toEqual(['Katie Hu']); // 12/9: Ada AM, Ben PM
    const r2 = collectWeek(MON, [ms4, res], [
      sched(ms4, [{ date: '2026-12-09', dayType: 'clinical', am: 'Mary Fok', pm: 'Ka-Kit Hui' }]),
      sched(res, [{ date: '2026-12-10', dayType: 'clinical', am: 'Mary Fok', pm: 'Ka-Kit Hui' }, { date: '2026-12-09', dayType: 'clinical', am: '', pm: 'Ka-Kit Hui' }]),
    ], {});
    expect([...doubleBookedDays(r2)]).toEqual([]);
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
    expect(['Westlake Village', 'WW Extensivist', 'RRUMC Inpatient', 'SMMC Inpatient', 'Torrance', 'CSC Health', 'Santa Monica', ''].map(locAbbr))
      .toEqual(['WLV', 'WW', 'RRUMC', 'SMMC', 'Torrance', 'CSC', 'SM', '']);
    expect(providerLoc('Annie Law', '2026-12-07')).toBe('CSC Health'); // not in the template that day
    expect(providerLoc('__out__', '2026-12-07')).toBe('');
  });
});

describe('weekly email', () => {
  it('labels rotators by type', () => {
    expect([ms4, res, fel, cherng].map(rotatorLabel)).toEqual(['UCLA MS4', 'MD, IM PGY2', 'DO, UCLA HPM Fellow', 'MD, MPP, UCLA Cherng Scholar']);
    expect(rotatorLabel({ ...fel, type: 'hpm', specialty: 'GI' })).toBe('DO, UCLA GI Fellow');
    expect(rotatorLabel({ id: 9, name: 'x', type: 'visiting' })).toBe('Visiting');
  });

  it('lists rotators by dates or start–end overlap', () => {
    expect(emailRotators(all, MON).map(r => r.id)).toEqual([1, 2, 3, 4]);
  });

  it('uses approved schedules only: the calendar and the To line always agree, never a newer draft', () => {
    const history = [
      sched(ms4, [{ date: '2026-12-07', dayType: 'clinical', am: 'Alan Chu', pm: 'Online Curriculum' }], { key: 'draft', approved: false, savedAt: '2026-12-05' }),
      sched(ms4, [{ date: '2026-12-07', dayType: 'clinical', am: 'Katie Hu', pm: '__out__' }], { key: 'ok', approved: true, savedAt: '2026-12-01' }),
    ];
    const e = weeklyEmail(MON, all, history, { '4:2026-12-08': { am: 'Mary Fok', pm: '' } }, '');
    expect(providersThisWeek(e.rows)).toEqual(['Katie Hu', 'Mary Fok']);
    expect(e.rows[0].days['2026-12-07']).toMatchObject({ am: 'Katie Hu' });
    expect(e.toEmails).toEqual(['KHu@mednet.ucla.edu', 'MFok@mednet.ucla.edu']);
    expect(e.body).not.toContain('Alan Chu');
  });

  it('lists what to check before sending', () => {
    const history = [
      sched(ms4, [
        { date: '2026-12-07', dayType: 'clinical', am: 'Katie Hu', pm: '' },
        { date: '2026-12-08', dayType: 'clinical', am: 'Tracey Tan', pm: 'Nova Newdoc' },
        { date: '2026-12-09', dayType: 'clinical', am: 'Mary Fok', pm: 'Mary Fok' },
        { date: '2026-12-10', dayType: 'online' }, { date: '2026-12-11', dayType: 'online' },
      ]),
      sched(res, [{ date: '2026-12-09', dayType: 'clinical', am: 'Mary Fok', pm: '' }, { date: '2026-12-10', dayType: 'online' }]),
      sched(res, [{ date: '2026-12-11', dayType: 'clinical', am: 'Alan Chu', pm: '' }], { key: 'd', approved: false }),
    ];
    const e = weeklyEmail(MON, [ms4, res], history, {}, '');
    expect(e.toEmails).toContain('QTan@mednet.ucla.edu');
    expect(weekChecks(e, history).map(c => c.text)).toEqual([
      'Ben Sample: no approved schedule for Fri 12/11 (a draft is saved; approve it in Draft Schedule)',
      'Half-days still TBD: Ada Example (1), Ben Sample (1)',
      'Mary Fok has two rotators on Wed 12/9',
      'No email address on file for Nova Newdoc: add them to the To line by hand',
    ]);
    const ok = weeklyEmail(MON, [ms4], [sched(ms4, weekDates(MON).map(date => ({ date, dayType: 'online' })))], {}, '');
    expect(weekChecks(ok, [])).toEqual([]);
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
    expect(e.body).not.toContain('screenshot');
    expect(weeklyEmail('2027-03-01', all, [], {}, 'Pat').body).toContain('• [No rotators found for this week]');
  });
});

describe('calendar in the email', () => {
  const B = new Set<string>();
  it('merges a full day only when both halves are the same provider at the same site', () => {
    const same = cellFor({ dayType: 'clinical', am: 'Katie Hu', pm: 'Katie Hu', amLoc: 'Santa Monica', pmLoc: 'Santa Monica' }, 'ms4', B);
    expect(cellLines(same)).toEqual(['Full day: Katie Hu, MD (SM)']);
    const moved = cellFor({ dayType: 'clinical', am: 'Katie Hu', pm: 'Katie Hu', amLoc: 'Santa Monica', pmLoc: 'SMMC Inpatient' }, 'ms4', B);
    expect(cellLines(moved)).toEqual(['AM: Katie Hu, MD (SM)', 'PM: Katie Hu, MD (SMMC)']);
    expect(cellLines(cellFor({ dayType: 'clinical', am: '', pm: '__locked__' }, 'ms4', B))).toEqual(['AM: TBD']);
    expect(cellLines(cellFor({ dayType: 'online', am: '', pm: '' }, 'ms4', B))).toEqual(['Online curriculum']);
    expect(cellLines(cellFor(null, 'ms4', B))).toEqual([]);
  });

  it('lists Cherng scholars only in weeks with a session', () => {
    expect(emailRotators([cherng], '2026-12-14')).toEqual([]);
    expect(emailRotators([cherng], '2026-12-14', { '4:2026-12-15': { am: 'Mary Fok' } }).map(r => r.id)).toEqual([4]);
  });

  it('writes the schedule into the email, as text and as a table', () => {
    const history = [sched(ms4, [
      { date: '2026-12-07', dayType: 'clinical', am: 'Katie Hu', pm: 'Katie Hu', amLoc: 'Santa Monica', pmLoc: 'Santa Monica' },
      { date: '2026-12-08', dayType: 'clinical', am: 'Mary Fok', pm: '', amLoc: 'SMMC Inpatient' },
    ])];
    const e = weeklyEmail(MON, [ms4], history, {}, 'Pat');
    const text = calendarText(MON, e.rows);
    expect(text.slice(0, 4)).toEqual(['Mon 12/7', '  • Ada Example: Full day: Katie Hu, MD (SM)', 'Tue 12/8', '  • Ada Example: AM: Mary Fok, MD (SMMC); PM: TBD']);
    expect(e.body).toContain('Schedule:\nMon 12/7');
    expect(e.body.endsWith('Best regards,\nPat')).toBe(true);
    expect(legend(e.rows)).toBe('SM = Santa Monica · SMMC = Santa Monica Medical Center (inpatient)');

    const html = emailHtml(e, MON);
    expect(html).toContain('<table');
    // Labels, preceptors and sites are separate cells with their own background, which survive pasting
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cell = (text: string) => [...doc.querySelectorAll('td')].find(c => c.textContent?.replace(/\u00a0/g, ' ') === text);
    expect(cell('AM+PM')).toBeTruthy();
    expect(cell('Katie Hu, MD')?.getAttribute('bgcolor')).toBe('#d1fae5');
    expect(cell('SM')?.getAttribute('bgcolor')).toBeTruthy();
    expect(cell('MS4')?.getAttribute('bgcolor')).toBe('#dbeafe');
    expect(html).toContain('Rotators coming on the week of 12/7/26 – 12/11/26:<br>• Ada Example, UCLA MS4');
    expect(html).toContain('Best regards,<br>Pat');
    expect(html).not.toMatch(/class=/); // inline styles only, so the look survives pasting

    expect(emailMailto(e)).toBe(`mailto:KHu%40mednet.ucla.edu,MFok%40mednet.ucla.edu?subject=${encodeURIComponent(e.subject)}&cc=${encodeURIComponent(e.ccEmails.join(','))}`);
  });

  it('escapes names in the HTML and shows holidays', () => {
    const odd: Rotator = { id: 7, name: 'A <b>&</b>', type: 'ms4', start: '2026-12-21', end: '2026-12-25' };
    const e = weeklyEmail('2026-12-21', [odd], [], {}, '');
    const html = emailHtml(e, '2026-12-21');
    expect(html).toContain('A &lt;b&gt;&amp;&lt;/b&gt;');
    expect(html).not.toContain('<b>&</b>');
    expect(calendarText('2026-12-21', e.rows).join('\n')).toMatch(/Thu 12\/24: .+ \(holiday\)/);
  });
});
