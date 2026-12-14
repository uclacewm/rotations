// Visiting rotator onboarding steps, from the CEWM Visiting Rotator Onboarding Procedure
// (reviewed by the DOM education director). "Template N" is the email template of that number
// in the procedure. Offices are named by role only: no staff names, emails or Box links here
// (the repo is public).
//
// Task ids are vis-<key>-<rotator id>. Keys kept from the first version (inquiry, aa, docs, gme,
// ucpath, ucpath-sub, medhub, bruincard, cc, firstday, badge, eval, badge-ret) keep saved checkmarks.

export const VISITING_PHASES = [
  '6+ months · Inquiry and approval',
  'By 12 weeks · GME intake',
  '8–4 weeks · MedHub and UCPath',
  '4–1 weeks · Access, training and badge',
  'Day 1 – last day · Arrival and completion',
] as const;

/** When a step is due: weeks before the start, days after the start, the last week, or the last day. */
export type StepDue = { weeksBefore: number } | { daysAfterStart: number } | 'lastWeek' | 'lastDay';

export interface VisitingStep {
  key: string;
  label: string;
  /** Index into VISITING_PHASES */
  phase: number;
  due: StepDue;
  /** What to send, where and to whom */
  how: string;
}

export const VISITING_STEPS: VisitingStep[] = [
  { key: 'inquiry', phase: 0, due: { weeksBefore: 26 },
    label: 'Request CV, statement of purpose and dates; set up a Box folder and upload link',
    how: 'Template 1. Processing takes at least 4 months. No rotations in July–August (fellowship onboarding) or holiday seasons.' },
  { key: 'confirm', phase: 0, due: { weeksBefore: 26 },
    label: 'Confirm home institution, program, PGY level, dates and licensure',
    how: 'The rotator must be from an ACGME- or RCPSC-accredited program; from Canada, they must already be in the US on a clinical J status. Out of state without a California license: up to 90 days, licensed in their home state. From another California program: a PTL or full medical license.' },
  { key: 'pd', phase: 0, due: { weeksBefore: 25 },
    label: 'Get Program Director approval of the CV and dates',
    how: 'Once approved, send Template 2 (acceptance and document request) with the PLA template and rotator form attached.' },
  { key: 'aa', phase: 0, due: { weeksBefore: 24 },
    label: 'Check the Affiliation Agreement with the Dean’s Office',
    how: 'Check the current AA list on Box and confirm with the Dean’s Office (AAs are not handled by GME). No AA: send Template 3 and submit the AA Request Form. Allow at least 90 days; it can take 6 months or more.' },
  { key: 'pla', phase: 0, due: { weeksBefore: 24 },
    label: 'Send the PLA template to the home Program Coordinator',
    how: 'The home program prepares the PLA; our Site Director signs it. It can’t be signed until the AA is in place.' },

  { key: 'docs', phase: 1, due: { weeksBefore: 14 },
    label: 'Collect PTL or license, LRA, rotator form and the signed PLA',
    how: 'PTL or license, LRA and rotator form from the rotator; signed PLA from the home Program Coordinator. Through the Box upload link, not email.' },
  { key: 'lra', phase: 1, due: { weeksBefore: 14 },
    label: 'Check the LRA has everything GME needs',
    how: 'Good standing; dates and educational purpose; criminal background check (Live Scan in California); home institution covers salary, benefits and liability insurance; health clearance including TB testing and vaccinations.' },
  { key: 'gme', phase: 1, due: { weeksBefore: 12 },
    label: 'Submit the Rotator Request Form, PLA and LRA to GME',
    how: 'Template 4, to the GME office. Processed under the Internal Medicine Residency Program in MedHub. GME grants no exceptions: if the AA or documents aren’t ready by 12 weeks, reschedule the rotation. GME approves the rotation only once the onboarding package, AA and PLA are all finalized.' },

  { key: 'ucpath', phase: 2, due: { weeksBefore: 8 },
    label: 'Send the DOM UCPath Action Request Form to the rotator',
    how: 'Template 6, with a Box upload link for the completed form. If the rotator has had a UCLA UID before, check with DOM Academic Compensation before the form goes into UCPath.' },
  { key: 'fau', phase: 2, due: { weeksBefore: 7 },
    label: 'Get FAU and badge fee approval from the fund manager',
    how: 'Template 7. Complete the rest of the UCPath form (Patent Date only if they rotated at UCLA before). Badge fee $7.50.' },
  { key: 'ucpath-sub', phase: 2, due: { weeksBefore: 6 },
    label: 'Submit the UCPath form to DOM Academic Compensation',
    how: 'Template 8. The UID/UCPath ID usually comes within a few days.' },
  { key: 'medhub', phase: 2, due: { weeksBefore: 6 },
    label: 'Confirm the MedHub profile; remind the rotator MedHub is due 4 weeks before',
    how: 'Template 5. GME creates the MedHub profile and onboarding package; the DOM Education Office tracks completion (we don’t have MedHub access) and collects and uploads the DOM HR packet. Follow up with them as needed.' },

  { key: 'bruincard', phase: 3, due: { weeksBefore: 4 },
    label: 'Submit the BruinCard Affiliate request (once the UID is issued)',
    how: 'Use the division FAU ($7.50 badge fee). Allow at least 3 business days, longer during the winter closure.' },
  { key: 'uid', phase: 3, due: { weeksBefore: 4 },
    label: 'Send the UID/UCPath ID to GME for system access',
    how: 'GME then requests Mednet AD, CareConnect and MD Staff access.' },
  { key: 'ad', phase: 3, due: { weeksBefore: 3 },
    label: 'Forward the AD activation notice with the training steps',
    how: 'Template 9 (Duo enrollment, password change, HIPAA, CareConnect and Boundaries training). The notice has a temporary password: forward it securely.' },
  { key: 'cc', phase: 3, due: { weeksBefore: 1 },
    label: 'Confirm CareConnect and Boundaries training are done',
    how: 'CareConnect: ELIP490 and ELOP490 in Cornerstone, at least 1 week before the start; access can take 72 business hours after. The Boundaries certificate goes in MedHub within 3 days of the start.' },
  { key: 'firstday', phase: 3, due: { weeksBefore: 1 },
    label: 'Send first-day information, the Patent Acknowledgment and a calendar invite',
    how: 'Template 10, with the preliminary schedule, the Photo ID Application Form and the UC Patent Acknowledgment (UPAY-585). The DOM Education Office signs the badge form; follow up with them if it isn’t back.' },

  { key: 'badge', phase: 4, due: { daysAfterStart: 0 },
    label: 'Confirm badge pickup and Mednet and CareConnect access',
    how: 'Badge from the security office (Santa Monica or CHS) with photo ID and the signed badge form, before clinical activities begin. The badging office is closed Friday afternoons, weekends and holidays.' },
  { key: 'patent', phase: 4, due: { daysAfterStart: 3 },
    label: 'Forward the signed Patent Acknowledgment to DOM Academic Compensation',
    how: 'Signed within the first 3 days of service, not before the start date.' },
  { key: 'eval', phase: 4, due: 'lastWeek',
    label: 'Send the evaluation and badge return reminder',
    how: 'Template 11. Sending the evaluation from Home or Rotator Emails ticks this.' },
  { key: 'badge-ret', phase: 4, due: 'lastDay',
    label: 'Confirm the badge was returned',
    how: 'To the UCLA Chiefs’ Office, or by mail to DOM Education.' },
];
