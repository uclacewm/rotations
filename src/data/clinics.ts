// Clinic names and addresses for calendar invitations, keyed by the template's location
// names (LOCATION_ORDER in src/lib/providers.ts). CSC Health has no address on file yet.
export interface Clinic { name: string; address: string; /** In email session lines */ short: string }

export const CLINICS: Record<string, Clinic> = {
  'Santa Monica': { short: 'Santa Monica clinic', name: 'UCLA Center for East-West Medicine – Santa Monica Clinic', address: '2336 Santa Monica Blvd., Suite 301, Santa Monica, CA 90404' },
  'Torrance': { short: 'Torrance clinic', name: 'UCLA Center for East-West Medicine – Torrance Clinic', address: '3500 Lomita Blvd, Suite 302, Torrance, CA 90505' },
  'Westlake Village': { short: 'Westlake Village clinic', name: 'UCLA Center for East-West Medicine – Westlake Village Clinic', address: '1250 La Venta Drive, Suite 101A, Westlake Village, CA 91361' },
  'WW Extensivist': { short: 'Westwood clinic (Extensivist)', name: 'UCLA Center for East-West Medicine Extensivist – Westwood Clinic', address: '200 Medical Plaza Driveway, Suite 660, Los Angeles, CA 90095' },
  'SMMC Inpatient': { short: 'Santa Monica Hospital (inpatient)', name: 'UCLA Santa Monica Hospital – East-West Inpatient Consultative Service', address: '1250 16th Street, Santa Monica, CA 90404' },
  'RRUMC Inpatient': { short: 'Ronald Reagan (inpatient)', name: 'Ronald Reagan UCLA Medical Center – East-West Inpatient Consultative Service', address: '757 Westwood Plaza, Los Angeles, CA 90095' },
};
