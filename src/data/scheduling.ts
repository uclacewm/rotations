// Scheduling rules data for the Draft Schedule (copied from public/legacy/js/planner-app.js).
// Edit here when dates change; src/lib/schedule.ts applies them.
import type { ISODate } from '../lib/rotators';

/** Dr. Ma teaches 9–12 on these Thursdays; she is only offered on these dates. */
export const MA_FELLOWSHIP_DATES = new Set<ISODate>([
  '2026-07-16', '2026-07-23', '2026-08-06', '2026-08-13', '2026-08-20', '2026-08-27',
  '2026-09-03', '2026-09-24', '2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22',
  '2026-11-05', '2026-11-12', '2026-11-19', '2026-12-03', '2026-12-10', '2026-12-17',
  '2027-01-21', '2027-01-28', '2027-02-04', '2027-02-11', '2027-02-18', '2027-02-25',
  '2027-03-04', '2027-03-11', '2027-03-18', '2027-04-01', '2027-04-08', '2027-04-15',
  '2027-04-22', '2027-04-29', '2027-05-06',
]);

/** Providers who may take more than one rotator in a session (no "already assigned" warning). */
export const MULTI_OK = new Set(['Ka-Kit Hui', 'Xiuling Ma']);

export interface DateConflict { name: string; from: ISODate; to: ISODate; half: 'am' | 'pm' | 'both'; icon: string; label: string; note: string }

/** Known date-specific provider conflicts (inclusive). Shown under "Not available" in the dropdowns. */
export const PROVIDER_DATE_CONFLICTS: DateConflict[] = [
  // Annie Zhang — inpatient weeks (Jade/Calvin covers WLV AM)
  { name: 'Annie Zhang', from: '2026-11-03', to: '2026-11-06', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — Jade/Calvin covers WLV AM' },
  { name: 'Annie Zhang', from: '2027-02-09', to: '2027-02-12', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — Jade/Calvin covers WLV AM' },
  { name: 'Annie Zhang', from: '2027-04-13', to: '2027-04-16', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — Jade/Calvin covers WLV AM' },
  { name: 'Annie Zhang', from: '2027-06-01', to: '2027-06-04', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — Jade/Calvin covers WLV AM' },
  // Payam Bokhoor — inpatient weeks (not available for WWX Mon AM)
  { name: 'Payam Bokhoor', from: '2026-11-23', to: '2026-11-25', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — WWX unavailable' },
  { name: 'Payam Bokhoor', from: '2027-03-22', to: '2027-03-26', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — WWX unavailable' },
  { name: 'Payam Bokhoor', from: '2027-04-26', to: '2027-04-30', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — WWX unavailable' },
  { name: 'Payam Bokhoor', from: '2027-06-14', to: '2027-06-18', half: 'both', icon: '🏥', label: 'SMMC Inpatient', note: 'Inpatient week — WWX unavailable' },
  // Calvin Fong — out Fri 11/20
  { name: 'Calvin Fong', from: '2026-11-20', to: '2026-11-20', half: 'both', icon: '🏖️', label: 'Out', note: 'Out' },
];

export interface SiteBlock { date: ISODate; half: 'am' | 'pm' | 'both'; loc: string; label: string }

/** Clinic closures on specific half-days. Providers at that site are shown as unavailable. */
export const SITE_BLOCKS: SiteBlock[] = [
  { date: '2026-12-10', half: 'pm', loc: 'Santa Monica', label: '🎉 Holiday celebration — SM clinic PM closed' },
];

/** People who can approve a schedule. */
export const APPROVERS = ['Angela Ling', 'Annie Law'];
