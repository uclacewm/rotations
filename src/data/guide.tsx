// Content of the Rules & Guide panel, ported from the legacy planner
// (public/legacy/planner.html, #panel-rules). Edit the text here.
import type { ReactNode } from 'react';

export type GuideStep = {
  title: string;
  /** Planner panel id (see PANELS) the step happens in; shown as an "Open" button. */
  panel?: string;
  body: ReactNode;
};

export const GUIDE_STEPS: GuideStep[] = [
  {
    title: 'Sync faculty leave',
    panel: 'availability',
    body: <>Go to Availability → under Faculty leave calendar, print the monthly faculty calendar to PDF (detailed agenda view) and upload it. Confirm leave dates are parsed correctly, and use manual entry to add or correct anything the auto-parser missed.</>,
  },
  {
    title: 'Add or verify rotators',
    panel: 'rotators',
    body: <>Go to Rotators → confirm this week's MS4, fellows, residents, and Cherng Scholars are listed with correct dates, specialty/program, and notes.</>,
  },
  {
    title: 'Build the Draft Schedule',
    panel: 'schedule',
    body: <>Go to Draft Schedule → select each rotator and assign providers for each session → click 💾 Save Draft. Use Availability to check who is out that week, and its Usual week tab to adjust availability as needed.</>,
  },
  {
    title: 'Approve and print schedules',
    panel: 'schedule',
    body: <>Resolve any conflicts or TBD assignments → update and re-save the draft as needed. When finalized, click ✅ Approve — the schedule is added to Approved Schedules. Then select it from the Approved Schedules dropdown and click 🖨 to download the PDF — you'll need it for the rotator emails.</>,
  },
  {
    title: 'Send emails to rotators starting this week',
    panel: 'emails',
    body: <>Go to Rotator Emails → select each rotator starting this week → generate and copy their email. <strong>MS4:</strong> attach the Course Syllabus PDF, Self-Enrollment Guide, and the rotation schedule (print from Draft Schedule). <strong>Resident / Fellow:</strong> attach the Self-Enrollment Guide and rotation schedule (print from Draft Schedule).</>,
  },
  {
    title: 'Send the weekly preceptor email',
    panel: 'weekly',
    body: <>Go to Weekly Email → review the schedule shown → copy the generated email draft → send to all preceptors scheduled that week.</>,
  },
  {
    title: 'Send evaluation reminders',
    panel: 'emails',
    body: <>Go to Rotator Emails → Evaluation Reminder tab → select rotators finishing this week → copy and send the eval link. For rotators with scattered sessions, send it on the day of their last session. The rotator's card will show a date stamp once sent.</>,
  },
];

export const PLANNING_TIPS: ReactNode[] = [
  <><strong>The Planner opens on Home.</strong> The line at the top sums up the week: things to do, rotators on site, talks and sessions</>,
  <><strong>To do:</strong> tasks due by Sunday, overdue first. Tasks are <strong>worked out from each rotator’s dates</strong> (no manual entry); each has a button to the page where it’s done. Tick it when it’s done</>,
  <><strong>Evaluations to send</strong> (in To do): everyone finishing this week, plus anyone finished in the last 4 weeks who hasn’t been sent one. Copy the email or download the CSV for the Qualtrics mailer; sending records the date and completes the reminder task</>,
  <><strong>Happening:</strong> rotators from approved schedules and the talks and sessions, for this week. Use ‹ › to look at other weeks</>,
  <><strong>Coming up</strong> folds the tasks after this week, by week. Open it on Thursday to see next week</>,
  <><strong>Done</strong> keeps ticked tasks; untick one to put it back</>,
];

export const HARD_RULES: ReactNode[] = [
  <><strong>Avoid scheduling the same preceptor more than 1 session per week</strong> per rotator — across all half-days that week</>,
  <><strong>Avoid scheduling the same preceptor with the same rotator more than once during their rotation.</strong> If unavoidable, use <em>fellows first</em> and avoid consecutive weeks</>,
  <><strong>Never 2 acupuncturists on the same day</strong> for the same rotator. Combos must be MD/LAc (preferred) or MD/MD only (the same acupuncturist for a full day counts as one)</>,
  <><strong>One rotator per preceptor per day.</strong> A preceptor already with another rotator that day is blocked. Exception: <strong>Dr. Ka-Kit Hui</strong> and <strong>Dr. Ma</strong> (didactics). An arrangement agreed in advance can be allowed as an exception, which the approver confirms</>,
  <><strong>Max 2 rotators at the same location in the same session</strong>, each with a different preceptor. Exception: <strong>Dr. Ma</strong> and <strong>Dr. Ka-Kit Hui</strong> may each take up to 2 rotators per session (3 max total including residents, fellows, and Cherng scholars)</>,
  <><strong>Target 2–3 acupuncturist sessions per week</strong> when LAcs are available. Not required if no LAc is available that day</>,
];

export type RotatorTag = 'ms4' | 'cherng' | 'resident' | 'fellow' | 'visiting';
export type RotatorRules = { id: string; icon: string; tag: RotatorTag; tagLabel: string; title: string; rules: ReactNode[] };

/** Per-rotator-type rules, split into the two columns the legacy panel used. */
export const ROTATOR_RULES: RotatorRules[][] = [
  [
    {
      id: 'ms4', icon: '🎓', tag: 'ms4', tagLabel: 'MS4', title: 'ME 207.01',
      rules: [
        <>1 student every 3 weeks (except spring break in March)</>,
        <><strong>~7 clinical days</strong> out of 15 weekdays</>,
        <>All other days → Bruin Learn online curriculum (except observed holidays)</>,
        <>Target off-site exposure <strong>if available</strong>: 1 Friday at Torrance or Westlake Village + 1 Westwood Extensivist half-day + 1 inpatient half-day</>,
        <><strong>Course chairs:</strong> schedule <strong>Alan Chu</strong> for 1 half-day within the first 2 clinical days (he usually starts the rotation). Schedule <strong>Payam Bokhoor</strong> at Westwood Extensivist on a Mon AM when available — reservation required</>,
        <><strong>First clinical session</strong> must be at <strong>Santa Monica Clinic</strong> — no off-site (RRUMC, Westwood, WLV) on day 1</>,
        <><strong>Thu didactics (with Dr. Ma)</strong>: if Dr. Ma has a clinical session that Thu AM, schedule her first. Thu PM is open for any provider including a fellow</>,
      ],
    },
    {
      id: 'cherng', icon: '⭐', tag: 'cherng', tagLabel: 'Cherng', title: 'Scholars',
      rules: [
        <>Each scholar has unique schedule — contact individually</>,
        <>Confirm scholar availability first</>,
        <>Then align with preceptor availability</>,
        <>Clinical sessions block providers for other rotators</>,
      ],
    },
  ],
  [
    {
      id: 'residents', icon: '🏥', tag: 'resident', tagLabel: 'Resident', title: 'Residents',
      rules: [
        <>2–3 week elective OR half-day EW Focus Sessions depending on program</>,
        <>Full schedule except known conflicts noted upfront</>,
        <>If no preceptor capacity → online curriculum</>,
      ],
    },
    {
      id: 'fellows', icon: '🩺', tag: 'fellow', tagLabel: 'Fellow', title: 'Fellows',
      rules: [
        <>Includes HPM, Extensivist, Clinical Nutrition, and other program fellows</>,
        <><strong>HPM fellows:</strong> typically 2-week block; never Fridays (continuity clinic AM + lectures PM)</>,
        <><strong>Extensivist fellows:</strong> typically 1-week block</>,
      ],
    },
    {
      id: 'visiting', icon: '🌐', tag: 'visiting', tagLabel: 'Visiting', title: 'Visiting Rotators',
      rules: [
        <>Non-UCLA residents requiring GME onboarding — start the process <strong>6+ months</strong> in advance (at least 4 months)</>,
        <>No visiting rotations in <strong>July–August</strong> (fellowship onboarding) or holiday seasons</>,
        <><strong>GME deadline: 12 weeks</strong> before the start, with no exceptions. If the Affiliation Agreement or documents aren’t ready, reschedule</>,
        <>See <strong>Visiting Onboarding</strong> for each rotator’s steps, how to do each one, and what’s waiting on others</>,
      ],
    },
  ],
];
