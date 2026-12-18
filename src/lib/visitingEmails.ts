// Visiting rotators: the 11 email templates from the approved Visiting Rotator Onboarding
// Procedure, filled in from the rotator's record. Office contacts (names, emails, the badge
// mailing address, the fund) are not in this public repo: they come from VisitingContacts,
// saved for coordinators in rot_docs kv/visiting_contacts. Anything missing stays as a
// [bracketed] placeholder to fill in before sending. Pure; no Supabase.
import { EVAL_URL } from './rotatorEmails';
import { fmtLong, fmtMedium, splitName, type ISODate, type Rotator } from './rotators';
import { addDays } from './weekly';

/** Office contacts used by the templates (coordinators only; never in the repo). */
export interface VisitingContacts {
  /** "Dr. …, Director of Resident Rotations" (the LRA is addressed to them; Template 2) */
  siteDirector: string;
  /** Who rotators contact about their schedule: "Name (email) and Name (email)" (Template 10) */
  scheduleContacts: string;
  /** GME office email (Templates 4 and 9) */
  gmeEmail: string;
  /** DOM Education administrator, copied on GME and UCPath emails: "Name <email>" (Templates 4 and 8) */
  educationCc: string;
  /** DOM Academic Compensation email (Template 8) */
  acadCompEmail: string;
  /** Fund manager's name (Template 7) */
  fundManager: string;
  /** Division code for the Template 7 subject */
  divisionCode: string;
  /** "Fund name and number" (Template 7) */
  fund: string;
  /** Where to drop off the badge on the last day (Template 11) */
  badgeDropOff: string;
  /** Mailing address for returning the badge, "Attn: …" (Template 11) */
  badgeMailTo: string;
}

export const CONTACT_FIELDS: { key: keyof VisitingContacts; label: string; placeholder: string; multiline?: boolean }[] = [
  { key: 'siteDirector', label: 'Site director (the LRA is addressed to them)', placeholder: 'Dr. First Last, Director of Resident Rotations' },
  { key: 'scheduleContacts', label: 'Schedule questions go to', placeholder: 'Name (email) and Name (email)' },
  { key: 'gmeEmail', label: 'GME office email', placeholder: 'office@…' },
  { key: 'educationCc', label: 'DOM Education administrator (Cc)', placeholder: 'Name <email>' },
  { key: 'acadCompEmail', label: 'DOM Academic Compensation email', placeholder: 'office@…' },
  { key: 'fundManager', label: 'Fund manager', placeholder: 'First name' },
  { key: 'divisionCode', label: 'Division code', placeholder: 'e.g. ABC' },
  { key: 'fund', label: 'Fund name and number', placeholder: 'Fund name, number' },
  { key: 'badgeDropOff', label: 'Badge drop-off', placeholder: 'Office, building, suite' },
  { key: 'badgeMailTo', label: 'Badge mailing address', placeholder: 'Attn: Name, title, department, street, city', multiline: true },
];

export const emptyContacts = (): VisitingContacts =>
  Object.fromEntries(CONTACT_FIELDS.map(f => [f.key, ''])) as unknown as VisitingContacts;

export type AaStatus = 'active' | 'pending';
export type BadgeOffice = '' | 'Santa Monica' | 'CHS';

/** What the coordinator can adjust per email; the rest comes from the rotator. */
export interface VisitingFields {
  first: string;
  last: string;
  /** Box file request link for this rotator (from Visiting Onboarding) */
  box: string;
  /** Template 4: is the Affiliation Agreement already in place? */
  aa: AaStatus;
  /** Template 10: where the rotator picks up the badge */
  badgeOffice: BadgeOffice;
  /** Template 5: MedHub documents due (4 weeks before the start) */
  medhubDue: ISODate;
  /** Template 6: UCPath form due back from the rotator (about 7 weeks before the start) */
  ucpathDue: ISODate;
}

export interface VisitingTemplate {
  n: number;
  title: string;
  /** Who it goes to and when, as in the procedure */
  when: string;
  /** Files to attach */
  attach?: string;
}

export const VISITING_TEMPLATES: VisitingTemplate[] = [
  { n: 1, title: 'Inquiry response', when: 'To the rotator, on inquiry' },
  { n: 2, title: 'Acceptance and document request', when: 'To the rotator, after site director approval', attach: 'PLA template + Resident Rotator Form' },
  { n: 3, title: 'Affiliation Agreement information request', when: 'To the rotator, if no AA is in place' },
  { n: 4, title: 'New visiting trainee to GME', when: 'To GME, by 12 weeks before the start', attach: 'Rotator Request Form + PLA + LRA' },
  { n: 5, title: 'MedHub reminder', when: 'To the rotator, about 6 weeks before the start' },
  { n: 6, title: 'UCPath setup', when: 'To the rotator, about 8 weeks before the start', attach: 'DOM UCPath Action Request Form' },
  { n: 7, title: 'FAU and badge fee approval', when: 'To the fund manager, about 7 weeks before the start', attach: 'DOM UCPath Action Request Form' },
  { n: 8, title: 'UCPath request to DOM Academic Compensation', when: 'To DOM Academic Compensation, by 6 weeks before the start', attach: 'Completed DOM UCPath Action Request Form' },
  { n: 9, title: 'Mednet account and required training', when: 'To the rotator, forwarding the AD activation notice (it has a temporary password: send securely)' },
  { n: 10, title: 'First-day information', when: 'To the rotator, about 1 week before the start (with a calendar invite for the rotation dates)', attach: 'Self-Enrollment Guide + Photo ID Application Form + UC Patent Acknowledgment (UPAY-585) + Rotation Schedule PDF (print from Draft Schedule)' },
  { n: 11, title: 'Evaluation and last day', when: 'To the rotator, in their last week' },
];

/** Defaults when a rotator is picked. */
export function visitingDefaults(r: Rotator, box = ''): VisitingFields {
  const { first, last } = splitName(r.name);
  const start = r.start || '';
  return {
    first, last, box, aa: 'active', badgeOffice: '',
    medhubDue: start ? addDays(start, -28) : '',
    ucpathDue: start ? addDays(start, -49) : '',
  };
}

const or = (v: string | undefined, placeholder: string) => (v ?? '').trim() || `[${placeholder}]`;
const date = (iso: ISODate | undefined, placeholder = 'date') => (iso ? fmtMedium(iso) : `[${placeholder}]`);

/** "Dr. Jane Doe" */
function drFull(f: VisitingFields) {
  const n = [f.first.trim(), f.last.trim()].filter(Boolean).join(' ');
  return n ? `Dr. ${n}` : 'Dr. [Name]';
}
const dear = (f: VisitingFields) => `Dear Dr. ${or(f.last, 'Last name')},`;
const sign = (closing = 'Best regards,') => `${closing}\n[Your Name]`;

/** The full email (Subject, and To/Cc for office emails, then the body) for template `n`. */
export function visitingEmail(n: number, r: Rotator | undefined, f: VisitingFields, c: VisitingContacts): string {
  const name = [f.first.trim(), f.last.trim()].filter(Boolean).join(' ') || '[Name]';
  const start = r?.start, end = r?.end;
  const startD = date(start, 'start date'), endD = date(end, 'end date');
  const range = `${startD}–${endD}`;
  const pgy = or(r?.trainingYear, 'PGY level');
  const inst = or(r?.affil, 'home institution');
  const spec = or(r?.specialty, 'specialty');
  const box = or(f.box, 'Box upload link');
  const trainee = `${drFull(f)} (${pgy}, ${inst})`;

  switch (n) {
    case 1: return `Subject: UCLA Visiting Resident Rotation | Inquiry | ${name}

${dear(f)}

Thank you for your interest in rotating with the UCLA Center for East-West Medicine. Please note that the visiting rotation process requires at least four months of advance planning.

If you remain interested, please provide the following materials for review by our Director of Resident Rotations:
  • Curriculum vitae (CV) or resume
  • Brief statement of purpose describing your interest in East-West medicine and what you hope to gain from the rotation
  • Preferred rotation dates*, including any flexibility in your schedule.
*We are unable to accommodate visiting rotators in July and August due to fellowship onboarding or during holiday seasons.

Please upload your materials through the following secure link: ${box}. Once you have uploaded them, kindly reply to this email to confirm, and we will review your request and follow up with guidance on the next steps.

${sign()}`;

    case 2: return `Subject: UCLA Visiting Resident Rotation | Required Documentation | ${name}

${dear(f)}

We are pleased to welcome you for a visiting resident rotation with the UCLA Center for East-West Medicine.

I will confirm with the Dean's Office whether UCLA has an active affiliation agreement with your institution. In the meantime, please submit the following documents at least 14 weeks before your rotation start date${start ? ` (by ${fmtMedium(addDays(start, -98))})` : ''} to avoid delays:

1. Medical license: A copy of your postgraduate training license (PTL) or full and unrestricted medical license pocket card.
2. Letter of Rotation Approval (LRA): A letter from your Program Director addressed to ${or(c.siteDirector, 'Site director, Director of Resident Rotations')}, UCLA Center for East-West Medicine, confirming the following:
   - You are in good standing with your residency program.
   - The start and end dates of your rotation.
   - The purpose of your rotation, such as "To become familiar with the UCLA Center for East-West Medicine's clinical model and gain an understanding of integrative East-West medicine."
   - You have completed a criminal background check (Live Scan in California).
   - Your home institution will cover your salary, benefits, and liability insurance.
   - You meet all institutional health clearance requirements, including TB testing and required vaccinations.
3. Program Letter of Agreement (PLA): Please ask your Program Coordinator to prepare the PLA using the attached template.
4. Resident Rotator Form: A completed copy of the attached form.

Please upload your documents through the following secure link rather than sending them by email: ${box}. Once all documents have been uploaded, kindly reply to this email to confirm, and we will review them and follow up with the next steps.

${sign()}`;

    case 3: return `Subject: UCLA Visiting Resident Rotation | Affiliation Agreement | ${name}

${dear(f)}

The Dean's Office has confirmed that UCLA does not currently have an active Affiliation Agreement (AA) with your institution, so we will need to establish a new one.

To initiate the AA request, please provide the following information:
  • Approximate rotation start and end dates to help determine the urgency and priority of the request
  • Educational impact/rationale for establishing an AA with your institution
  • Legal business name of your institution (please confirm the exact name, as it will be used in the agreement)
  • Facility type (inpatient hospital or outpatient clinic)
  • Affiliate location (city and state)
  • Affiliate contact name (administrator or contracts manager)
  • Affiliate contact email address

Please note that AA requests should be submitted at least 90 days before the proposed start date, and processing may take six months or longer in some cases.

In the meantime, we can proceed with preparing the Program Letter of Agreement (PLA) while the AA is being established. However, the PLA cannot be signed until the AA is fully executed.

${sign()}`;

    case 4: {
      // The procedure's text assumes the AA is in place; at 12 weeks it may only be initiated.
      const agreements = f.aa === 'active'
        ? `The Program Letter of Agreement (PLA) with ${inst} has been fully executed, and UCLA has an active Affiliation Agreement (AA) on file with the institution.`
        : `A new Affiliation Agreement (AA) with ${inst} has been initiated with the Dean's Office and is in progress. The Program Letter of Agreement (PLA) has been prepared and will be signed once the AA is fully executed.`;
      return `To: ${or(c.gmeEmail, 'GME office email')}
Cc: ${or(c.educationCc, 'DOM Education administrator')}
Subject: Internal Medicine Visiting Trainee | EW Medicine | ${drFull(f)} | ${startD}

Dear GME office,

${trainee} is requesting a visiting rotation at the UCLA Center for East-West Medicine from ${range}. The rotation will be through the Internal Medicine Residency Program.

${agreements}

Please find the supporting documents attached for your review. Let me know if any additional information is needed.

${sign('Thank you,')}`;
    }

    case 5: return `Subject: UCLA Visiting Resident Rotation | MedHub Onboarding | ${name}

${dear(f)}

Our GME office has created your profile in MedHub and generated your onboarding package, which should have been sent to you directly through MedHub.

Please note that all required documents must be submitted at least four weeks before your rotation start date (${date(f.medhubDue)}). Late submissions may delay your system access and could result in cancellation of your rotation.

Please let me know if you have any questions or need assistance with the onboarding process.

${sign()}`;

    case 6: return `Subject: UCLA Visiting Resident Rotation | UCPath Setup | ${name}

${dear(f)}

To initiate your UCLA UID and UCPath setup as a contingent worker for your rotation, please complete the personal information section at the top of the attached DOM UCPath Action Request Form by ${date(f.ucpathDue)}. I will complete the remaining sections.

Please upload the completed form through the following secure link: ${box}. Once uploaded, kindly reply to this email to confirm, and I will submit the form to continue your onboarding. Please let me know if you have any questions.

${sign()}`;

    case 7: {
      const who = `${drFull(f)} (${inst}, ${spec} ${pgy})`;
      return `Subject: ${or(c.divisionCode, 'Division code')} | New Visiting Rotator UID/UCPath Form & BruinCard | ${name} | ${range}

Dear ${or(c.fundManager, 'Fund manager')},

I am coordinating onboarding for our incoming visiting resident, ${who}, who will rotate with EW Medicine from ${range}.

GME has asked us to complete the attached DOM UCPath Action Request Form to initiate the trainee's UID/UCPath setup. The appointment will be set up as a contingent worker without salary. I have completed the form as far as possible. May we get your approval to charge the badge fee below and complete the FAU line (account, cost center, fund, project code and percent) on the UCPath form?

  • Business justification: Affiliate BruinCard badging fee for visiting resident, ${who}, who will rotate with EW Medicine from ${range}. The appointment will be a contingent worker without salary.
  • Estimated total: $7.50
  • Fund: ${or(c.fund, 'Fund name and number')}

Once the UID/UCPath ID is issued, I will submit the BruinCard Affiliate request so the trainee can pick up the badge on the first day of the rotation.

${sign('Thank you,')}`;
    }

    case 8: return `To: ${or(c.acadCompEmail, 'DOM Academic Compensation email')}
Cc: ${or(c.educationCc, 'DOM Education administrator')}
Subject: Internal Medicine Visiting Trainee | EW Medicine | ${drFull(f)} | ${startD}

Hello DOM Academic Compensation Team,

Could you please enter the following visiting resident appointment into UCPath and provide the UID/UCPath ID once available? The trainee has been confirmed.

  • Trainee: ${drFull(f)}, ${pgy}, ${inst}
  • Rotation: UCLA Center for East-West Medicine, ${range}, through the Internal Medicine Residency Program
  • Appointment: Contingent worker without salary

The completed DOM UCPath Action Request Form is attached.

${sign('Thank you,')}`;

    case 9: return `Subject: UCLA Visiting Resident Rotation | Mednet Account Setup and Required Training | ${name}

${dear(f)}

We look forward to your upcoming rotation on ${startD}. To continue the onboarding process, please see the forwarded email below for instructions on setting up your UCLA Health Mednet account. Once your account is activated, please complete the following required training as soon as possible:

1. CareConnect Training
CareConnect is UCLA Health's electronic health record system (Epic). Please log in to Cornerstone using your Mednet credentials and search for courses ELIP490 and ELOP490.
CareConnect training is required even if you have prior Epic experience and must be completed at least one week before your rotation start date${start ? ` (by ${fmtMedium(addDays(start, -7))})` : ''}. Please let me know once you have completed both courses. It may take up to 72 business hours for CareConnect access to be activated after training is completed.

2. Boundaries Training
Please follow these steps to complete the required Boundaries training:
  1. Log in to Cornerstone using your Mednet credentials.
  2. Select "My Learning."
  3. Enter "Boundaries" in the search bar.
  4. Select the training from the dropdown menu.
  5. Click "Launch" in the upper-right corner to begin the training.
  6. Once completed, download your certificate of completion and upload it to the appropriate section of your MedHub onboarding package within three days of your rotation start date.

If you have questions about uploading your certificate to MedHub, please contact the GME office at ${or(c.gmeEmail, 'GME office email')}.

Additional information about your rotation will be shared as your start date approaches. Please let me know if you have any questions or need assistance.

${sign()}

[Paste the original UCLA Health IT email below, unchanged]`;

    case 10: {
      const prog = [r?.specialty, r?.trainingYear].filter(Boolean).join(' ') || '[program] [PGY level]';
      const deg = r?.degree ? `, ${r.degree}` : '';
      return `Subject: East-West Medicine Rotation | ${name}${deg}, ${prog} | ${range}

${dear(f)}

We look forward to welcoming you to your East-West Medicine rotation beginning ${start ? fmtLong(start) : '[day], [date]'}.

Before your first day, please enroll in our Bruin Learn course using the attached self-enrollment guide and review the rotation syllabus on the course site. The syllabus includes clinic locations and check-in times, attire, parking, key contacts, and what to do in case of an absence or emergency.

Preliminary Rotation Schedule
[Paste the schedule from Draft Schedule]

Please note that the schedule is subject to change based on clinic volume and attending availability. For example, an attending physician may ask you to see a new patient with them when you are otherwise scheduled with a fellow or acupuncturist. If you have any questions about your schedule, please contact both ${or(c.scheduleContacts, 'schedule contacts')}.

First Day
  • Badge: Your BruinCard request has been submitted. Please bring a valid photo ID (driver's license or passport) and the attached Photo ID Application Form to the security office at ${f.badgeOffice || '[Santa Monica or CHS]'} to pick up your badge.
  • System access: Please confirm before your first day that you can log in to Mednet and CareConnect, and let us know right away if you have any issues.
  • Patent Acknowledgment: Please sign and date the attached UC Patent Acknowledgment (UPAY-585) during your first three days of service (${startD}–${start ? fmtMedium(addDays(start, 2)) : '[date]'}), not before your start date, and upload it through your secure Box link (${box}).

Required Online Curriculum
During your rotation, please complete the following modules on Bruin Learn. All other modules and lectures are optional.
  • Module 1: Introduction to East-West Medicine (3.6 hours) – complete all content
  • Module 2: Acupuncture (2.85 hours) – complete all content
  • Module 3: Integrative Mental Health & Mindfulness – complete "Introduction to Tai Chi and Qigong" only (1 hour)

If you have any questions or experience any issues accessing the course, please do not hesitate to reach out. We look forward to working with you and hope you have a rewarding rotation with us.

${sign()}`;
    }

    case 11: return `Subject: UCLA Visiting Resident Rotation | Thank You and Final Day | ${name}

${dear(f)}

It has been a pleasure having you rotate with us at the UCLA Center for East-West Medicine. We hope the experience has been valuable to your training.

Before you leave on ${endD}, please complete the following:
  • Rotation evaluation: Please share your feedback through this brief evaluation: ${EVAL_URL}
    Your insights help us continue to improve the rotation for future residents.
  • Badge return: On your last day, please return your badge using one of the following options:
    - Drop it off at ${or(c.badgeDropOff, 'badge drop-off office')}, or
    - Mail it to: ${or(c.badgeMailTo, 'badge mailing address').replace(/\n/g, ', ')}

We wish you all the best in your training and hope to stay in touch.

${sign('Warm regards,')}`;

    default: return '';
  }
}

/** Template 11 for a visiting rotator, as Home's "Copy email" uses it. */
export function visitingEvalEmail(r: Rotator, contacts: VisitingContacts, box = ''): string {
  return visitingEmail(11, r, visitingDefaults(r, box), contacts);
}
