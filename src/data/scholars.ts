// Cherng Scholar cohort sessions shown on the public #/scholars page: acupuncture
// workshops and case review discussions, all taught by Dr. Xiuling Ma. Cleared for
// public use; no scholar names here (their clinic days come from Supabase, as initials).
// These are the built-in dates: once a coordinator saves in Planner → Cherng Scholars → Sessions,
// the saved copy (rot_docs public/cherng_sessions) is used instead and this list is only a fallback.

export interface CohortSession {
  date: string; // YYYY-MM-DD
  /** "5:30–9:00 PM" */
  time: string;
  /** How scholars attend */
  format: 'in-person' | 'zoom';
  title: string;
  /** Syllabus topics; each may have sub-points */
  topics?: { text: string; points?: string[] }[];
  /** Stable id (kept when the date moves); set by the planner's session editor */
  id?: string;
  /** Shown as cancelled on the public page; not counted in training hours */
  cancelled?: boolean;
  /** Update note shown highlighted on the session (room change, speaker, etc.) */
  note?: string;
  /** Speaker (Academic Day & Case Conferences talks) */
  speaker?: string;
  /** Academic Day & Case Conferences: which of the two this talk is (missing: Academic Day) */
  talk?: TalkType;
}

export type TalkType = 'academic' | 'case';
/** Labels for the two kinds of optional talk, shown like "Workshop 3" / "Case review 2" */
export const TALK_LABEL: Record<TalkType, string> = { academic: 'Academic Day', case: 'Case Conference' };

export interface Cohort {
  /** "2026–2027" */
  label: string;
  start: string;
  end: string;
  workshops: CohortSession[];
  caseReviews: CohortSession[];
  /** Academic Day & Case Conferences talks, as entered in the planner. Missing: placeholders on the
   *  1st and 2nd Thursdays (see academicSessions), until the real schedule is saved. */
  academic?: CohortSession[];
}

/** Academic Day & Case Conferences: Zoom talks, usually 1st and 2nd Thursdays; optional each time, at least 6 a year (syllabus). */
export const ACADEMIC_DAY = { title: 'Academic Day & Case Conferences', time: '12:10–1:00 PM', format: 'zoom' as const, minimum: 6 };

export const INSTRUCTOR = { name: 'Dr. Xiuling Ma', credit: 'Xiuling Ma, PhD, OMD, LAc', url: 'http://acupunctureworld.org/interview-with-dr-ma/' };
export const BRUIN_LEARN_URL = 'https://bruinlearn.ucla.edu/courses/196496';

const CASE = 'Case review discussion';

export const COHORTS: Cohort[] = [
  {
    label: '2026–2027', start: '2026-07-01', end: '2027-06-30',
    workshops: [
      {
        date: '2026-09-08', time: '5:00–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 1: channels, point location and needling',
        topics: [
          { text: 'The theory of the channels and collaterals' },
          { text: 'Methods of locating acupoints', points: ['Proportional measurements', 'Anatomical landmarks (fixed or moving)', 'Finger measurement'] },
          { text: 'Standards for proportional measurement' },
          { text: 'Preparation prior to acupuncture treatment' },
          { text: 'Needling methods (filiform needle)' },
          { text: 'Fundamental manipulation techniques', points: ['Lifting and thrusting', 'Twirling or rotating'] },
          { text: 'Cautions and contraindications of needling' },
          { text: 'Location and indications of commonly used acupoints' },
          { text: 'Four Gates', points: ['LI4, Liv3', 'LI4, St36', 'PC6, Liv3'] },
          { text: 'Six command points: St36, UB40, Lu7, LI4, PC6, Du26' },
          { text: 'Four doors: Ren6, Ren12, St25' },
        ],
      },
      {
        date: '2026-11-19', time: '5:30–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 2: obtaining Qi and point combinations',
        topics: [
          { text: 'Quiz: proportional measurements' },
          { text: 'Review: Four Gates, six command points, four doors' },
          { text: 'Waiting for Qi' },
          { text: 'Promoting Qi techniques', points: ['Pressing', 'Flicking', 'Scraping', 'Shaking', 'Flying'] },
          { text: 'Five back-shu points: UB13, UB15, UB18, UB20, UB23' },
          { text: "Eight extra meridians' confluent points", points: ['SJ5, GB41, PC6, SP4', 'Lu7, Kid6, SI3, UB62'] },
          { text: 'Other point combinations', points: ['St36, Sp6', 'St36, LI10', 'St36, GB34', 'LI4, LI11', 'SJ5, Sp10', 'Ren6, Ren17', 'GB20, GB21', 'GB34, Sp9, Sp10, St34, Xi Yan'] },
          { text: 'Calm spirit points: Du20, Si Shen Cong, Yin Tang, GB13, Du24' },
        ],
      },
      {
        date: '2026-12-03', time: '5:30–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 3: cupping, moxa and ear acupuncture',
        topics: [
          { text: 'Quiz: points studied at workshop 2' },
          { text: 'Local points and distal points' },
          { text: 'Cupping and moxa' },
          { text: 'Ear points: Shen Men, liver, spleen, stomach, lung, heart, kidney, lumbar' },
          { text: 'Battlefield acupuncture; NADA ear acupuncture protocol' },
          { text: 'Points: Lu7, LI4, LI11, LI20, St25, St36, St40, SP4, SP6, Sp9, Sp10, SI3, UB13, 15, 18, 20, 23, 40, 62' },
        ],
      },
      {
        date: '2027-02-22', time: '5:30–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 4: symptoms and points; electroacupuncture',
        topics: [
          { text: 'Quiz: points studied at workshop 3' },
          { text: 'Symptoms and points' },
          { text: 'Points: Kid3, 6, PC6, SJ5, GB20, 21, GB31, GB34, 37, 41, Liv3, Du20, 24, Ren6, 12, 17, Si Shen Cong, Yin Tang, Xi Yan, Ba Feng, Ba Xie' },
          { text: 'Electroacupuncture' },
        ],
      },
      {
        date: '2027-04-19', time: '5:30–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 5: specific point usage',
        topics: [{ text: 'Quiz: points studied at workshop 4' }, { text: 'Specific points usage' }, { text: '85 points, part 1' }],
      },
      {
        date: '2027-06-26', time: '8:00 AM–12:00 PM', format: 'in-person', title: 'Acupuncture workshop 6: 85 points and assessment',
        topics: [{ text: '85 points, part 2' }, { text: 'Acupuncture assessment: 40 points' }],
      },
    ],
    caseReviews: [
      { date: '2026-09-22', time: '5:30–7:30 PM', format: 'zoom', title: CASE },
      { date: '2026-12-15', time: '5:30–7:30 PM', format: 'zoom', title: CASE },
      { date: '2027-03-30', time: '5:30–7:30 PM', format: 'zoom', title: CASE },
      { date: '2027-06-15', time: '5:30–7:30 PM', format: 'zoom', title: CASE },
    ],
  },
];
