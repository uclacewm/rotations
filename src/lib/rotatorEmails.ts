// Rotator email templates (welcome emails and evaluation reminder) and the
// auto-fill rules for them. Pure; ported from public/legacy/js/planner-app.js
// (copyEmailDraft, emailRotatorSelChange, resDateChange).
import {
  fmtLong, fmtMedium, fmtShortNz, isRealProvider, isScattered, sessionDates, splitName,
  type ISODate, type Rotator, type SchedEntry, type SchedRow,
} from './rotators';

export const BRUIN_LEARN_MS4 = 'bruinlearn.ucla.edu/enroll/X6LTJG';
export const BRUIN_LEARN_RES = 'bruinlearn.ucla.edu/enroll/C6X33N';
export const EVAL_URL = 'https://uclahs.az1.qualtrics.com/jfe/form/SV_bEEQoVtc2YAHmOa';

export type SessionTime = '' | '8:00 AM' | '1:00 PM';

/** Resident/fellow emails go to these types. Cherng scholars use a different course. */
export const RES_TYPES = new Set(['fellow', 'hpm', 'resident', 'visiting']);

const sameId = (a: unknown, b: unknown) => String(a) === String(b);
const drName = (p: string) => (p.startsWith('Dr.') ? p : `Dr. ${p}`);
const withTime = (iso: ISODate, time: SessionTime) => (time ? `${fmtLong(iso)} at ${time}` : fmtLong(iso));

// ---------- MS4 welcome ----------
export interface Ms4Fields { first: string; last: string; startDate: ISODate; firstClinical: ISODate }

export function ms4Defaults(r: Rotator): Ms4Fields {
  const { first, last } = splitName(r.name);
  return { first, last, startDate: r.start ?? '', firstClinical: r.start ?? '' };
}

export function ms4Email(f: Ms4Fields): string {
  const first = f.first.trim() || '[First Name]';
  const last = f.last.trim() || '[Last Name]';
  const startDate = fmtMedium(f.startDate) || '[start date]';
  const firstClinical = fmtLong(f.firstClinical) || '[first clinical day]';
  return `Subject: ME-ME207.01 Integrative East-West Medicine – ${first} ${last} – ${startDate}

Dear ${first},

We are excited to have you partake in the fourth-year East-West Medicine medical student elective! The course will be a three-week rotation focused on teaching you a patient-centered integrative approach incorporating Traditional Chinese Medicine (TCM) and other complementary and alternative medicine (CAM) modalities for clinical problem-solving. The course will be a mix of direct clinical care across four different UCLA East-West Medicine sites, as well as self-directed learning through pre-recorded online modules.

This email should provide the basics prior to the start of the rotation. Please find attached the course syllabus and clinical schedule, which will have further details about the course, administrators of the course, and clinic site addresses.

Prior to the start of the course:
Please enroll in the Bruin Learn course using the Self-Enrollment Guide attached to this email. If you already have a Bruin Learn account, you can go directly to the enrollment link (${BRUIN_LEARN_MS4}) and click "Enroll in Course."

First in-person clinical day: ${firstClinical}
Please complete the first two online modules before the first clinical day as the material from the online course will be pertinent to learning at the clinic.

Attire: Professional with white coat and badge

Please do not hesitate to contact us if you have any questions or concerns prior to or during the rotation. We look forward to working with you!

Best,
[Your Name]`;
}

// ---------- resident / fellow welcome ----------
export interface ResFields {
  first: string;
  last: string;
  /** Selected session date ('' if none). */
  date: ISODate;
  time: SessionTime;
  /** e.g. "Tuesday, October 6, 2026 at 1:00 PM"; editable. */
  startPhrase: string;
  /** e.g. "Dr. Mary Fok"; blank for block rotations. */
  firstProvider: string;
}

export type ResScenario = 'returning' | 'scattered' | 'block';

/** Dates offered in the start-date picker. */
export function resDateChoices(r: Rotator): ISODate[] {
  return sessionDates(r) ?? (r.start ? [r.start] : []);
}

function historyFor(r: Rotator, history: SchedEntry[]) {
  return history.filter(h => sameId(h.rotatorId, r.id));
}

/** First day with a real provider in the rotator's first saved schedule. */
function firstScheduledRow(r: Rotator, history: SchedEntry[]): SchedRow | undefined {
  const entry = history.find(h => sameId(h.rotatorId, r.id) || h.rotatorName === r.name);
  const grid = entry ? (entry.ms4Grid || entry.resGrid || []) : [];
  return grid.filter(row => row.date && (isRealProvider(row.am) || isRealProvider(row.pm)))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** Provider and time for a given date, from the rotator's saved schedules. */
export function sessionOn(r: Rotator, history: SchedEntry[], date: ISODate): { provider: string; time: SessionTime } | null {
  for (const h of historyFor(r, history)) {
    const row = (h.resGrid || h.ms4Grid || []).find(x => x.date === date && (isRealProvider(x.am) || isRealProvider(x.pm)));
    if (row) {
      const am = isRealProvider(row.am);
      return { provider: drName((am ? row.am : row.pm)!), time: am ? '8:00 AM' : '1:00 PM' };
    }
  }
  return null;
}

/**
 * Fields filled in when a resident/fellow is picked. With `today`, a rotator with scattered
 * sessions starts on their next session (not their first one, which may be long past).
 */
export function resDefaults(r: Rotator, history: SchedEntry[], today?: ISODate): ResFields {
  const f = firstSessionDefaults(r, history);
  const next = today ? resDateChoices(r).find(d => d >= today) : undefined;
  return next && isScattered(r) && next > f.date ? resWithDate(r, history, f, next, f.time || '8:00 AM') : f;
}

function firstSessionDefaults(r: Rotator, history: SchedEntry[]): ResFields {
  const { first, last } = splitName(r.name);
  let date = '', time: SessionTime = '', startPhrase = '', firstProvider = '';

  const row = firstScheduledRow(r, history);
  if (row) {
    const am = isRealProvider(row.am);
    date = row.date;
    time = am ? '8:00 AM' : '1:00 PM';
    startPhrase = withTime(date, time);
    const p = am ? row.am : row.pm;
    if (isRealProvider(p)) firstProvider = drName(p);
  } else if (r.dateSessions?.length) {
    const s = [...r.dateSessions].sort((a, b) => a.date.localeCompare(b.date))[0];
    date = s.date; time = s.session === 'pm' ? '1:00 PM' : '8:00 AM';
    startPhrase = withTime(date, time);
  } else if (r.dates?.length) {
    date = [...r.dates].sort()[0]; time = '8:00 AM';
    startPhrase = withTime(date, time);
  } else if (r.start) {
    date = r.start;
    startPhrase = fmtLong(r.start); // block rotation: no time
  }
  const choices = resDateChoices(r);
  if (!choices.includes(date)) date = choices[0] ?? '';
  return { first, last, date, time, startPhrase, firstProvider };
}

/**
 * Picking a different date or time rewrites the start phrase, and fills the
 * provider (and time) from the saved schedule for that date.
 */
export function resWithDate(r: Rotator, history: SchedEntry[], f: ResFields, date: ISODate, time: SessionTime): ResFields {
  if (!date) return { ...f, date, time };
  const s = sessionOn(r, history, date);
  if (s) return { ...f, date, time: s.time, startPhrase: withTime(date, s.time), firstProvider: s.provider };
  return { ...f, date, time, startPhrase: withTime(date, time), firstProvider: '' };
}

/**
 * Returning: a later session of a scattered rotator (the selected date isn't their first), or a
 * saved schedule for this rotator starts before the selected date (or today). Only a rotator's
 * first session gets the welcome email.
 */
export function resScenario(r: Rotator | undefined, history: SchedEntry[], date: ISODate, today: ISODate): ResScenario {
  if (r) {
    const before = date || today;
    const first = sessionDates(r)?.[0];
    if (first && date && date > first) return 'returning';
    if (historyFor(r, history).some(h => h.startDate && h.startDate < before)) return 'returning';
    if (isScattered(r)) return 'scattered';
  }
  return 'block';
}

/** The selected date is a scattered rotator's last session. */
export function isLastSession(r: Rotator | undefined, date: ISODate): boolean {
  const d = r ? sessionDates(r) : null;
  return !!d && d.length > 1 && date === d[d.length - 1];
}

export function resSubject(f: ResFields, r: Rotator | undefined): string {
  const name = [f.first.trim() || '[First]', f.last.trim() || '[Last]'].join(' ');
  const date = f.date ? fmtShortNz(f.date) : r?.start ? fmtShortNz(r.start) : '[date]';
  const cred = r?.degree || '';
  const prog = [r?.affil, r?.specialty, r?.trainingYear].filter(Boolean).join(' ');
  return `East-West Medicine Rotation – ${name}${cred ? `, ${cred}` : ''}${prog ? `, ${prog}` : ''} – ${date}`;
}

const CURRICULUM = `Required Online Curriculum
[IMPORTANT]: During your rotation, please complete the following required modules on Bruin Learn. All other modules and lectures are optional and available for your interest.
  Module 1: Introduction to East-West Medicine (3.6 hours) – Complete all content
  Module 2: Acupuncture (2.85 hours) – Complete all content
  Module 3: Integrative Mental Health & Mindfulness – Complete "Introduction to Tai Chi and Qigong" only (1 hour)`;

const ABSENCE = `If you have an unexpected conflict or emergency, please contact the clinic where you are assigned and alert the manager, who will inform the clinical team. Additionally, please notify us and your program director/coordinator via email to obtain approval for the absence so your program is aware and has officially approved the time away.`;

export function resEmail(f: ResFields, scenario: ResScenario, r: Rotator | undefined): string {
  const last = f.last.trim() || '[Last]';
  const start = f.startPhrase.trim() || '[rotation start]';
  const prov = f.firstProvider.trim();
  const head = `Subject: ${resSubject(f, r)}\n\nDear Dr. ${last},\n\n`;

  if (scenario === 'returning') {
    const lastLine = isLastSession(r, f.date) ? " This will be your last session with us. Afterward, we'll send you a short evaluation, and we would appreciate your feedback." : '';
    return head + `Welcome back to the East-West Medicine rotation! Your next session will be ${prov ? `${start} with ${prov}` : start}.${lastLine}

As a reminder, please log in to the Bruin Learn course to review any updated materials. If you need to reactivate your access, you can re-enroll directly at ${BRUIN_LEARN_RES} and click "Enroll in Course."

${ABSENCE}

If you have any questions, please don't hesitate to reach out.

We look forward to working with you again!

Best,
[Your Name]`;
  }
  if (scenario === 'scattered') {
    return head + `Welcome to the East-West Medicine rotation! We're excited to have you join us. ${prov ? `Your first session will be ${start} with ${prov}.` : `Your first session will be ${start}.`}

Please enroll in the Bruin Learn course using the Self-Enrollment Guide attached to this email. If you already have a Bruin Learn account, you can go directly to the enrollment link (${BRUIN_LEARN_RES}) and click "Enroll in Course." The course site includes the rotation syllabus, which outlines the rotation objectives, clinic locations, and contact information, as well as the required online curriculum.

${CURRICULUM}

${ABSENCE}

We look forward to working with you!

Best,
[Your Name]`;
  }
  return head + `We look forward to welcoming you to your East-West Medicine rotation beginning ${start}.

Please review the attached rotation schedule and the Self-Enrollment Guide for instructions on accessing the Bruin Learn course. The course site includes the rotation syllabus, which outlines the rotation objectives, clinic locations, and contact information, as well as the required online curriculum.

Please note that the rotation schedule is subject to change based on clinic volume and attending availability. If you have any questions about your schedule before the rotation begins, please don't hesitate to reach out.

${CURRICULUM}

${ABSENCE}

We look forward to working with you and hope you have a rewarding rotation with us!

Best,
[Your Name]`;
}

// ---------- evaluation reminder ----------
export interface EvalFields { salutation: string; first: string; last: string }

export function evalDefaults(r: Rotator): EvalFields {
  const { first, last } = splitName(r.name);
  return { salutation: r.type === 'ms4' ? '' : 'Dr.', first, last };
}

export const EVAL_SUBJECT = 'UCLA East-West Medicine Rotation | Evaluation';

/** Blank title (medical students) → "Dear Jane,"; otherwise "Dear Dr. Smith,". */
export function evalEmail(f: EvalFields): string {
  const sal = f.salutation.trim();
  const greet = sal ? `${sal} ${f.last.trim() || '[Last]'}` : f.first.trim() || '[First]';
  const name = [f.first.trim(), f.last.trim()].filter(Boolean).join(' ');
  return `Subject: ${EVAL_SUBJECT}${name ? ` | ${name}` : ''}

Dear ${greet},

We hope you enjoyed and benefited from your rotation with us and would greatly appreciate if you could spend a few minutes to complete this brief evaluation:

${EVAL_URL}

Thank you for your time and for being part of our program!

Best,
[Your Name]`;
}

/** Evaluation-sent dates, keyed by rotator id (rot_docs kv/ewm_eval_sent). */
export type EvalSent = Record<string, ISODate>;

export function markEvalSent(sent: EvalSent, rotatorId: string, date: ISODate): EvalSent {
  return { ...sent, [String(rotatorId)]: date };
}
