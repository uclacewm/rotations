// Clinic details for calendar invitations, keyed by the template's location names
// (LOCATION_ORDER in src/lib/providers.ts). This file is public: the inpatient consult
// pager numbers are NOT kept here; coordinators enter them in the planner and they're
// stored in Supabase (rot_docs kv/clinic_pagers, coordinators only).
export interface Clinic {
  name: string;
  address: string;
  /** In email session lines */
  short: string;
  phone?: string;
  parking?: string[];
  /** Check-in and other instructions */
  notes?: string[];
  /** Inpatient consult service: scholars page the consult pager the day before (number from Supabase) */
  pager?: boolean;
}

/** Inpatient instructions, with the pager number when the planner has it. */
export const pagerNote = (pager?: string) =>
  `Please contact the East-West consult pager${pager ? ` at ${pager}` : ''} during business hours on the day before your scheduled inpatient rotation to confirm the attending you will be working with and obtain instructions regarding the meeting time and location. Please do NOT page the consult service after hours for routine rotation coordination.`;

export const CLINICS: Record<string, Clinic> = {
  'Santa Monica': {
    name: 'UCLA Center for East-West Medicine – Santa Monica Clinic', short: 'Santa Monica clinic',
    address: '2336 Santa Monica Blvd, Suite 301, Santa Monica, CA 90404', phone: '310-998-9118',
    parking: [
      'Parking garage available. Parking fee: $18/day',
      'Park at the Santa Monica Hospital if you have a pass and walk over',
      'Metered parking on Park Dr and Broadway',
      'Public transportation encouraged: Big Blue Bus 1 stops in front of the clinic; bike parking available in the covered parking lot',
    ],
    notes: [
      'Check in at the morning huddle at 8:00 am and then meet with one of the fellows for a quick orientation. If you arrive in the afternoon, please check in with one of the fellows. Thursday didactics, unless noted otherwise, begin at 9:00 am.',
      'Unfortunately, we are unable to validate parking. Please make parking arrangements prior to your training.',
    ],
  },
  'Torrance': {
    name: 'UCLA Center for East-West Medicine – Torrance Clinic', short: 'Torrance clinic',
    address: '3500 Lomita Blvd, Suite 302, Torrance, CA 90505', phone: '310-257-0129',
    parking: ['On-site free parking at the building'],
    notes: ['Check in with your instructor at 8:00 am.'],
  },
  'Westlake Village': {
    name: 'UCLA Center for East-West Medicine – Westlake Village Clinic', short: 'Westlake Village clinic',
    address: '1250 La Venta Drive, Suite 101A, Westlake Village, CA 91361', phone: '805-379-6650',
    parking: ['On-site free parking'],
    notes: ['Check in with your instructor at 8:00 am.'],
  },
  'WW Extensivist': {
    name: 'UCLA Center for East-West Medicine Extensivist – Westwood Clinic', short: 'Westwood clinic (Extensivist)',
    address: '200 Medical Plaza Driveway, Suite 660, Los Angeles, CA 90095',
    notes: ['Check in with your instructor at 8:00 am.'],
  },
  'SMMC Inpatient': {
    name: 'UCLA Santa Monica Medical Center – East-West Inpatient Consultative Service', short: 'Santa Monica Medical Center (inpatient)',
    address: '1250 16th Street, Santa Monica, CA 90404',
    pager: true,
  },
  'RRUMC Inpatient': {
    name: 'Ronald Reagan UCLA Medical Center – East-West Inpatient Consultative Service', short: 'Ronald Reagan (inpatient)',
    address: '757 Westwood Plaza, Los Angeles, CA 90095',
    pager: true,
  },
  'CSC Health': {
    name: 'Chinatown Service Center – Community Health Clinic', short: 'Chinatown Service Center',
    address: '767 N Hill St, M38 (4th floor), Los Angeles, CA 90012',
  },
};

/** Sites whose invitations need a consult pager number. */
export const PAGER_SITES = Object.keys(CLINICS).filter(k => CLINICS[k].pager);

/** The clinic's details as plain-text lines (address, phone, parking, instructions). */
export function clinicLines(c: Clinic, pager?: string): string[] {
  return [
    `Address: ${c.address}`,
    ...(c.phone ? [`Phone: ${c.phone}`] : []),
    ...(c.parking?.length ? ['Parking:', ...c.parking.map(p => `  - ${p}`)] : []),
    ...(c.notes ?? []),
    ...(c.pager ? [pagerNote(pager)] : []),
  ];
}
