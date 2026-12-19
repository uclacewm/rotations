import { describe, expect, it } from 'vitest';
import type { Rotator } from '../../src/lib/rotators';
import { EVAL_URL } from '../../src/lib/rotatorEmails';
import {
  CONTACT_FIELDS, VISITING_TEMPLATES, emptyContacts, visitingDefaults, visitingEmail, visitingEvalEmail, type VisitingContacts,
} from '../../src/lib/visitingEmails';

// Made-up people and offices only.
const vis: Rotator = { id: 104, name: 'Vera Visit', type: 'visiting', start: '2099-03-02', end: '2099-03-27', degree: 'DO', affil: 'Example University', specialty: 'Family Medicine', trainingYear: 'PGY-3' };
const contacts: VisitingContacts = {
  siteDirector: 'Dr. Pat Director, Director of Resident Rotations', scheduleContacts: 'Sam One (one@example.org) and Lee Two (two@example.org)',
  gmeEmail: 'gme@example.org', educationCc: 'Kim Admin <kim@example.org>', acadCompEmail: 'comp@example.org', fundManager: 'Robin',
  divisionCode: 'XYZ', fund: 'Example Fund 12345', badgeDropOff: 'Example Office, Suite 1', badgeMailTo: 'Attn: Kim Admin\n1 Example St, Los Angeles, CA',
};
const f = visitingDefaults(vis, 'https://example.box.com/f/abc');

describe('visiting email templates', () => {
  it('has all 11 templates from the procedure, each with a subject', () => {
    expect(VISITING_TEMPLATES.map(t => t.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const t of VISITING_TEMPLATES) expect(visitingEmail(t.n, vis, f, contacts)).toMatch(/^(To: .*\nCc: .*\n)?Subject: /);
  });

  it('fills in the rotator, dates and Box link', () => {
    expect(f).toMatchObject({ first: 'Vera', last: 'Visit', medhubDue: '2099-02-02', ucpathDue: '2099-01-12', aa: 'active' });
    expect(visitingEmail(1, vis, f, contacts)).toContain('secure link: https://example.box.com/f/abc.');
    expect(visitingEmail(2, vis, f, contacts)).toContain('at least 14 weeks before your rotation start date (by November 24, 2098)');
    expect(visitingEmail(2, vis, f, contacts)).toContain('addressed to Dr. Pat Director, Director of Resident Rotations, UCLA Center');
    expect(visitingEmail(5, vis, f, contacts)).toContain('rotation start date (February 2, 2099)');
    expect(visitingEmail(6, vis, f, contacts)).toContain('Request Form by January 12, 2099.');
    const t10 = visitingEmail(10, vis, { ...f, badgeOffice: 'CHS' }, contacts);
    expect(t10.split('\n')[0]).toBe('Subject: East-West Medicine Rotation | Vera Visit, DO, Family Medicine PGY-3 | March 2, 2099–March 27, 2099');
    expect(t10).toContain('beginning Monday, March 2, 2099.');
    expect(t10).toContain('security office at CHS');
    expect(t10).toContain('first three days of service (March 2, 2099–March 4, 2099)');
    expect(t10).toContain('contact both Sam One (one@example.org) and Lee Two (two@example.org).');
  });

  it('office emails carry To and Cc from the saved contacts', () => {
    const t4 = visitingEmail(4, vis, f, contacts);
    expect(t4).toMatch(/^To: gme@example\.org\nCc: Kim Admin <kim@example\.org>\nSubject: Internal Medicine Visiting Trainee \| EW Medicine \| Dr\. Vera Visit \| March 2, 2099/);
    expect(t4).toContain('Dr. Vera Visit (PGY-3, Example University) is requesting a visiting rotation at the UCLA Center for East-West Medicine from March 2, 2099–March 27, 2099.');
    expect(visitingEmail(7, vis, f, contacts)).toContain('Subject: XYZ | New Visiting Rotator');
    expect(visitingEmail(8, vis, f, contacts)).toMatch(/^To: comp@example\.org/);
  });

  it('Template 4 says the AA is in progress when it is only initiated', () => {
    const t4 = visitingEmail(4, vis, { ...f, aa: 'pending' }, contacts);
    expect(t4).toContain('has been initiated with the Dean\'s Office and is in progress');
    expect(t4).not.toContain('fully executed, and UCLA has an active');
  });

  it('Template 11 uses the Qualtrics evaluation and the badge return address', () => {
    const t11 = visitingEvalEmail(vis, contacts);
    expect(t11).toContain(EVAL_URL);
    expect(t11).toContain('Before you leave on March 27, 2099');
    expect(t11).toContain('Mail it to: Attn: Kim Admin, 1 Example St, Los Angeles, CA');
  });

  it('missing contacts and rotator details stay as [placeholders]', () => {
    const text = visitingEmail(4, undefined, visitingDefaults({ id: 1, name: '' }), emptyContacts());
    expect(text).toContain('To: [GME office email]');
    expect(text).toContain('[start date]–[end date]');
    expect(visitingEmail(11, vis, f, emptyContacts())).toContain('Drop it off at [badge drop-off office]');
    expect(CONTACT_FIELDS).toHaveLength(Object.keys(emptyContacts()).length);
  });
});
