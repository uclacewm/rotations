import { describe, expect, it } from 'vitest';
import {
  evalDefaults, evalEmail, markEvalSent, ms4Defaults, ms4Email, resDateChoices, resDefaults, resEmail,
  resScenario, resSubject, resWithDate,
} from '../../src/lib/rotatorEmails';
import type { Rotator, SchedEntry } from '../../src/lib/rotators';

// Made-up rotators only: real names never go in the repo.
const ms4: Rotator = { id: 1, name: 'Ada Example', type: 'ms4', start: '2026-12-07', end: '2026-12-24' };
const block: Rotator = { id: 2, name: 'Ben Sample', type: 'resident', start: '2026-12-07', end: '2026-12-18', degree: 'MD', affil: 'UCLA', specialty: 'Internal Medicine', trainingYear: 'PGY-2' };
const scattered: Rotator = { id: 3, name: 'Cy Test', type: 'fellow', dateSessions: [{ date: '2026-12-10', session: 'pm' }, { date: '2026-12-03', session: 'pm' }] };

const hist = (r: Rotator, rows: { date: string; am?: string; pm?: string }[], startDate = rows[0]?.date): SchedEntry =>
  ({ key: `${r.id}-${startDate}`, rotatorId: r.id, rotatorName: r.name, startDate, resGrid: rows });

describe('MS4 welcome', () => {
  it('fills name and dates from the rotator', () => {
    expect(ms4Defaults(ms4)).toEqual({ first: 'Ada', last: 'Example', startDate: '2026-12-07', firstClinical: '2026-12-07' });
  });

  it('builds the email', () => {
    const text = ms4Email({ first: 'Ada', last: 'Example', startDate: '2026-12-07', firstClinical: '2026-12-08' });
    expect(text.split('\n')[0]).toBe('Subject: ME-ME207.01 Integrative East-West Medicine – Ada Example – December 7, 2026');
    expect(text).toContain('Dear Ada,');
    expect(text).toContain('First in-person clinical day: Tuesday, December 8, 2026');
    expect(text).toContain('bruinlearn.ucla.edu/enroll/X6LTJG');
  });

  it('shows placeholders for missing fields', () => {
    expect(ms4Email({ first: '', last: '', startDate: '', firstClinical: '' }))
      .toContain('– [First Name] [Last Name] – [start date]');
  });
});

describe('resident / fellow welcome', () => {
  it('block rotation: start date without a time or provider', () => {
    const f = resDefaults(block, []);
    expect(f).toEqual({ first: 'Ben', last: 'Sample', date: '2026-12-07', time: '', startPhrase: 'Monday, December 7, 2026', firstProvider: '' });
    expect(resScenario(block, [], f.date, '2026-12-01')).toBe('block');
    const text = resEmail(f, 'block', block);
    expect(text.split('\n')[0]).toBe('Subject: East-West Medicine Rotation – Ben Sample, MD, UCLA Internal Medicine PGY-2 – 12/7/26');
    expect(text).toContain('Dear Dr. Sample,');
    expect(text).toContain('beginning Monday, December 7, 2026.');
  });

  it('scattered sessions: first session from the rotator dates', () => {
    expect(resDateChoices(scattered)).toEqual(['2026-12-03', '2026-12-10']);
    const f = resDefaults(scattered, []);
    expect(f).toMatchObject({ date: '2026-12-03', time: '1:00 PM', startPhrase: 'Thursday, December 3, 2026 at 1:00 PM' });
    expect(resScenario(scattered, [], f.date, '2026-12-01')).toBe('scattered');
    expect(resEmail(f, 'scattered', scattered)).toContain('Your first session will be Thursday, December 3, 2026 at 1:00 PM.');
  });

  it('uses the saved schedule for the first session and provider', () => {
    const h = [hist(scattered, [{ date: '2026-12-10', am: 'Mary Fok' }, { date: '2026-12-03', am: '__out__', pm: 'Online Curriculum' }])];
    const f = resDefaults(scattered, h);
    expect(f).toMatchObject({ date: '2026-12-10', time: '8:00 AM', firstProvider: 'Dr. Mary Fok', startPhrase: 'Thursday, December 10, 2026 at 8:00 AM' });
    expect(resEmail(f, 'scattered', scattered)).toContain('at 8:00 AM with Dr. Mary Fok.');
  });

  it('changing the date looks up that day’s provider and time', () => {
    const h = [hist(scattered, [{ date: '2026-12-10', pm: 'Dr. Lee Park' }])];
    const f = resDefaults(scattered, []);
    expect(resWithDate(scattered, h, f, '2026-12-10', '8:00 AM'))
      .toMatchObject({ date: '2026-12-10', time: '1:00 PM', firstProvider: 'Dr. Lee Park', startPhrase: 'Thursday, December 10, 2026 at 1:00 PM' });
    expect(resWithDate(scattered, h, f, '2026-12-03', '8:00 AM'))
      .toMatchObject({ firstProvider: '', startPhrase: 'Thursday, December 3, 2026 at 8:00 AM' });
  });

  it('returning rotator: an earlier saved schedule exists', () => {
    const h = [hist(scattered, [{ date: '2026-11-05', am: 'Mary Fok' }])];
    expect(resScenario(scattered, h, '2026-12-03', '2026-12-01')).toBe('returning');
    expect(resScenario(scattered, h, '2026-11-05', '2026-12-01')).toBe('scattered');
    const text = resEmail({ ...resDefaults(scattered, []), firstProvider: 'Dr. Mary Fok' }, 'returning', scattered);
    expect(text).toContain('Welcome back to the East-West Medicine rotation! Your next session will be Thursday, December 3, 2026 at 1:00 PM with Dr. Mary Fok.');
    expect(text).toContain('bruinlearn.ucla.edu/enroll/C6X33N');
  });

  it('later sessions of a scattered rotator get the "Welcome back" email, not the welcome', () => {
    expect(resScenario(scattered, [], '2026-12-03', '2026-12-01')).toBe('scattered');
    expect(resScenario(scattered, [], '2026-12-10', '2026-12-01')).toBe('returning');
    const f = resWithDate(scattered, [], resDefaults(scattered, []), '2026-12-10', '8:00 AM');
    const text = resEmail(f, resScenario(scattered, [], f.date, '2026-12-01'), scattered);
    expect(text).toContain('Welcome back to the East-West Medicine rotation! Your next session will be Thursday, December 10, 2026 at 8:00 AM. This will be your last session with us. Afterward, we\'ll send you a short evaluation, and we would appreciate your feedback.');
    expect(text).not.toContain('Your first session');
    // Not the last session: no "last session" line
    expect(resEmail(resDefaults(scattered, []), 'returning', scattered)).not.toContain('last session');
  });

  it('picking a scattered rotator starts on their next session after today', () => {
    expect(resDefaults(scattered, [], '2026-12-05').date).toBe('2026-12-10');
    expect(resDefaults(scattered, [], '2026-12-01').date).toBe('2026-12-03');
    expect(resDefaults(scattered, [], '2026-12-20').date).toBe('2026-12-03'); // all past: the first one
  });

  it('subject falls back to placeholders', () => {
    expect(resSubject({ first: '', last: '', date: '', time: '', startPhrase: '', firstProvider: '' }, undefined))
      .toBe('East-West Medicine Rotation – [First] [Last] – [date]');
  });
});

describe('evaluation reminder', () => {
  it('uses Dr. except for MS4s, who are greeted by first name', () => {
    expect(evalDefaults(block)).toEqual({ salutation: 'Dr.', first: 'Ben', last: 'Sample' });
    expect(evalDefaults(ms4).salutation).toBe('');
    expect(evalEmail({ salutation: 'Ms.', first: 'Ada', last: 'Example' })).toMatch(/^Subject: UCLA East-West Medicine Rotation \| Evaluation \| Ada Example\n\nDear Ms\. Example,/);
    // Medical students have no title: greeted by first name, never "Dr."
    expect(evalEmail({ salutation: '', first: 'Ada', last: 'Example' })).toContain('\nDear Ada,');
    expect(evalEmail({ salutation: '', first: 'Ada', last: 'Example' })).not.toContain('Dr.');
    expect(evalEmail(evalDefaults({ ...block, type: 'ms4' }))).toContain('\nDear Ben,');
    expect(evalEmail(evalDefaults(block))).toContain('https://uclahs.az1.qualtrics.com/jfe/form/SV_bEEQoVtc2YAHmOa');
  });

  it('records the sent date without touching others', () => {
    expect(markEvalSent({ 1: '2026-11-01' }, '2', '2026-12-01')).toEqual({ 1: '2026-11-01', 2: '2026-12-01' });
  });
});
