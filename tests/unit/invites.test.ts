import { describe, expect, it } from 'vitest';
import { icsFile, icsFileName, inviteChanges, inviteEmail, missingPagers, sessionEvents } from '../../src/lib/invites';
import type { SchedRow } from '../../src/lib/rotators';

// Made-up scholar and sessions.
const grid: SchedRow[] = [
  { date: '2099-03-12', am: 'Mary Fok', pm: '', amLoc: 'SMMC Inpatient', dayType: 'clinical' },
  { date: '2099-03-10', am: 'Katie Hu', pm: 'Katie Hu', amLoc: 'Santa Monica', pmLoc: 'Santa Monica', dayType: 'clinical' },
  { date: '2099-03-17', am: 'Katie Hu', pm: 'Mary Fok', amLoc: 'Santa Monica', pmLoc: 'Santa Monica', dayType: 'clinical' },
  { date: '2099-03-24', am: '__out__', pm: 'Online Curriculum', dayType: 'clinical' },
  { date: '2099-03-31', dayType: 'holiday' },
];

describe('calendar invitations', () => {
  it('makes one event per session, and one for a full day with the same preceptor and place', () => {
    const ev = sessionEvents(grid, 104);
    expect(ev.map(e => [e.date, e.half, e.start, e.end, e.provider, e.loc])).toEqual([
      ['2099-03-10', 'day', '08:00', '17:00', 'Katie Hu', 'Santa Monica'],
      ['2099-03-12', 'am', '08:00', '12:00', 'Mary Fok', 'SMMC Inpatient'],
      ['2099-03-17', 'am', '08:00', '12:00', 'Katie Hu', 'Santa Monica'],
      ['2099-03-17', 'pm', '13:00', '17:00', 'Mary Fok', 'Santa Monica'],
    ]);
    expect(ev[0].uid).toBe('cherng-104-2099-03-10-day@uclacewm.github.io');
  });

  it('finds what changed since the last version (upcoming only)', () => {
    const prev = sessionEvents(grid, 1);
    const next = sessionEvents([
      { date: '2099-03-10', am: 'Katie Hu', pm: 'Katie Hu', amLoc: 'Santa Monica', pmLoc: 'Santa Monica' },
      { date: '2099-03-12', am: 'Mary Fok', amLoc: 'RRUMC Inpatient' },
      { date: '2099-04-02', pm: 'Edward Hui', pmLoc: 'Santa Monica' },
      { date: '2099-01-05', am: 'Edward Hui' },
    ], 1);
    const c = inviteChanges(prev, next, '2099-03-01');
    expect(c.added.map(e => e.date)).toEqual(['2099-04-02']);
    expect(c.changed.map(e => [e.date, e.loc])).toEqual([['2099-03-12', 'RRUMC Inpatient']]);
    expect(c.removed.map(e => `${e.date} ${e.half}`)).toEqual(['2099-03-17 am', '2099-03-17 pm']);
    expect(inviteChanges(null, next, '2099-03-01').added).toHaveLength(3);
  });

  it('writes a valid calendar file in Pacific time, with removed sessions cancelled', () => {
    const ev = sessionEvents(grid, 104);
    const ics = icsFile({ events: ev, removed: [{ ...ev[2], uid: 'gone@x', date: '2099-04-01' }], sequence: 3, now: new Date('2099-02-01T12:00:00Z'), today: '2099-03-11', pagers: { 'SMMC Inpatient': 'p00001' } });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('METHOD:PUBLISH');
    expect(ics).toContain('BEGIN:VTIMEZONE\r\nTZID:America/Los_Angeles');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4); // 3/10 is past; 3 upcoming + 1 cancelled
    expect(ics).toContain('DTSTART;TZID=America/Los_Angeles:20990312T080000');
    expect(ics.replace(/\r\n /g, '')).toContain('LOCATION:UCLA Santa Monica Medical Center – East-West Inpatient Consultative Service\\, 1250 16th Street\\, Santa Monica\\, CA 90404');
    // Details in the event: pager instructions for inpatient, parking for the clinic
    expect(ics.replace(/\r\n /g, '')).toContain('consult pager at p00001');
    expect(ics.replace(/\r\n /g, '')).toContain('Phone: 310-998-9118');
    expect(ics).toContain('SUMMARY:Cherng clinical training with Dr. Mary Fok');
    expect(ics).toContain('SEQUENCE:3');
    expect(ics).toContain('UID:gone@x');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('DTSTAMP:20990201T120000Z');
    expect(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(icsFileName('Ada Example, MD', 2)).toBe('cherng-sessions-example-v2.ics');
  });

  it('drafts the email: full list first time, changes first on updates', () => {
    const ev = sessionEvents(grid, 104);
    const one = inviteEmail({ name: 'Ada (Addy) Example, MD', events: ev, changes: inviteChanges(null, ev, '2099-03-01'), version: 1, today: '2099-03-01', from: '' });
    const noPager = one.body;
    expect(noPager).toContain('Please contact the East-West consult pager during business hours');
    expect(one.subject).toBe('Your Cherng Scholar clinical training schedule');
    expect(one.body).toMatch(/^Dear Ada,/);
    expect(one.body).toContain('Upcoming sessions (4):');
    expect(one.body).toContain('8:00 AM–5:00 PM: Dr. Katie Hu, Santa Monica clinic');
    expect(one.body).toContain('Locations:\n\nUCLA Center for East-West Medicine – Santa Monica Clinic\nAddress: 2336 Santa Monica Blvd, Suite 301, Santa Monica, CA 90404\nPhone: 310-998-9118\nParking:\n  - Parking garage available. Parking fee: $18/day');
    expect(one.body).toContain('UCLA Santa Monica Medical Center – East-West Inpatient Consultative Service\nAddress: 1250 16th Street, Santa Monica, CA 90404\nPlease contact the East-West consult pager during business hours');
    expect(inviteEmail({ name: 'Ada', events: ev, changes: inviteChanges(null, ev, '2099-03-01'), version: 1, today: '2099-03-01', from: '', pagers: { 'SMMC Inpatient': 'p00001' } }).body)
      .toContain('consult pager at p00001 during business hours');
    expect(missingPagers(ev, {}, '2099-03-01')).toEqual(['SMMC Inpatient']);
    expect(missingPagers(ev, { 'SMMC Inpatient': 'p00001' }, '2099-03-01')).toEqual([]);
    expect(one.body).toContain('https://uclacewm.github.io/rotations/#/cherngscholars');
    expect(one.body.trim().endsWith('[Your Name]')).toBe(true);
    const two = inviteEmail({ name: 'Ada Example', events: ev, changes: { added: [], changed: [ev[1]], removed: [] }, version: 2, today: '2099-03-01', from: 'Pat' });
    expect(two.subject).toBe('Updated Cherng Scholar clinical training schedule');
    expect(two.body).toContain('Changed:\n• ');
    expect(two.body.trim().endsWith('Pat')).toBe(true);
  });
});
