// Rotators panel: list labels, month calendar and the add/edit form. Pure functions;
// ported from public/legacy/js/planner-app.js (renderRotators, renderCalendar, addRotator, saveEditModal).
import { SEED_EDITABLE, TYPE_LABELS, type ISODate, type Rotator } from './rotators';

export interface BlockedDate { date: ISODate; session: '' | 'AM' | 'PM' }
export interface SessionDate { date: ISODate; session: '' | 'AM' | 'PM' }

/** Types offered in the add/edit form ('fellow' and 'external' still appear in older data). */
export const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'ms4', label: 'Medical student — ME 207.01 elective' },
  { value: 'hpm', label: 'Fellow (HPM, Extensivist, Clinical Nutrition, etc.)' },
  { value: 'resident', label: 'Resident (PGY1–4, any specialty)' },
  { value: 'visiting', label: 'Visiting (non-UCLA — GME onboarding required)' },
  { value: 'cherng', label: 'Cherng Scholar' },
];

export const GME_STATUS: { group?: string; value: string; label: string }[] = [
  { value: '', label: '— Not started —' },
  { group: 'Application & approval', value: 'inquiry', label: 'Inquiry received' },
  { group: 'Application & approval', value: 'aa_pla', label: 'AA verified · PLA initiated' },
  { group: 'Application & approval', value: 'docs_complete', label: 'Documents collected (PTL/license, LRA, signed PLA)' },
  { group: 'GME intake (by 12 weeks)', value: 'gme_submitted', label: 'Submitted to GME · MedHub profile pending' },
  { group: 'GME intake (by 12 weeks)', value: 'medhub_package', label: 'MedHub onboarding package assigned' },
  { group: 'GME intake (by 12 weeks)', value: 'medhub_complete', label: 'MedHub onboarding package completed' },
  { group: 'UCPath & access (8–1 weeks)', value: 'ucpath_submitted', label: 'UCPath & Patent forms submitted to DOM' },
  { group: 'UCPath & access (8–1 weeks)', value: 'uid_issued', label: 'UID issued · BruinCard & access requests sent' },
  { group: 'UCPath & access (8–1 weeks)', value: 'training_complete', label: 'CareConnect & Boundaries training complete' },
  { value: 'ready', label: '✅ Ready — badge & system access confirmed' },
];

export const isVisiting = (t?: string) => t === 'visiting' || t === 'external';
export const isFellow = (t?: string) => t === 'fellow' || t === 'hpm';
/** Coordinator contact applies to fellows, residents and visiting rotators. */
export const hasCoordinator = (t?: string) => isFellow(t) || t === 'resident' || isVisiting(t);

/** Calendar/list type key used for colours and filters. */
export function typeKey(t?: string): 'ms4' | 'fellow' | 'resident' | 'cherng' | 'visiting' {
  if (isFellow(t)) return 'fellow';
  if (isVisiting(t)) return 'visiting';
  if (t === 'resident' || t === 'cherng') return t;
  return 'ms4';
}
export const typeLabel = (t?: string) => (t === 'ms4' ? 'Medical Student' : TYPE_LABELS[t ?? ''] ?? t ?? '');

export function isCompleted(r: Rotator, today: ISODate): boolean {
  return !!r.end && r.end < today;
}

/** "UCLA IM PGY2", "UCLA MS4", "UCLA HPM Fellow", "UCLA Cherng Scholar" */
export function programLabel(r: Rotator): string {
  const t = (r.type || '').toLowerCase();
  const affil = r.affil || '', spec = r.specialty || '', year = r.trainingYear || '';
  if (t === 'ms4') return 'UCLA MS4';
  if (t === 'cherng') return 'UCLA Cherng Scholar';
  if (t === 'resident' || isVisiting(t)) return [affil, spec, year].filter(Boolean).join(' ');
  if (t === 'fellow') return [affil || 'UCLA', spec, 'Fellow'].filter(Boolean).join(' ');
  return [affil || 'UCLA', spec, year].filter(Boolean).join(' ');
}

/** "3 session dates", "3 week block", "4 days" */
export function durationLabel(r: Rotator): string {
  if (r.dates?.length) return `${r.dates.length} session date${r.dates.length !== 1 ? 's' : ''}`;
  if (!r.start || !r.end) return '';
  const days = Math.round((+new Date(r.end + 'T00:00:00') - +new Date(r.start + 'T00:00:00')) / 86_400_000) + 1;
  const weeks = Math.round(days / 7);
  return weeks >= 2 ? `${weeks} week block` : `${days} day${days !== 1 ? 's' : ''}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2099-03-02 → Mar 2, 2099 */
export function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${MONTHS[+m - 1]} ${+d}, ${y}`;
}
/** 2099-03-02 → Mar 2 */
export function fmtMonthDay(iso: ISODate): string {
  const [, m, d] = iso.split('-');
  return `${MONTHS[+m - 1]} ${+d}`;
}

export function blockedDates(r: Rotator): BlockedDate[] {
  const raw = (r.blockedDates as unknown[] | undefined) ?? [];
  return raw.map(b => (typeof b === 'string' ? { date: b, session: '' as const } : b as BlockedDate)).filter(b => b?.date);
}

const inRange = (iso: ISODate, start?: string, end?: string) => !!start && iso >= start && (!end || iso <= end);

/** Whether the rotator is with us on a date (specific dates, then ranges, then start–end). */
export function activeOn(r: Rotator, iso: ISODate): boolean {
  if (r.dates?.length) return r.dates.includes(iso) || !!r.dateRanges?.some(x => inRange(iso, x.start, x.end));
  if (r.dateRanges?.length) return r.dateRanges.some(x => inRange(iso, x.start, x.end));
  return inRange(iso, r.start, r.end);
}

export type CalFilter = 'all' | 'ms4' | 'resident' | 'fellow' | 'cherng' | 'visiting';
export const CAL_FILTERS: { id: CalFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'ms4', label: 'Medical Students' }, { id: 'resident', label: 'Residents' },
  { id: 'fellow', label: 'Fellows' }, { id: 'cherng', label: 'Cherng Scholars' }, { id: 'visiting', label: 'Visiting' },
];
export const matchesFilter = (r: Rotator, f: CalFilter) => f === 'all' || typeKey(r.type) === f;

/** "Jane S." style label for calendar pills: first name + last initial. */
export function pillLabel(r: Rotator): string {
  const parts = r.name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}` : parts[0];
}

export interface CalPill { id: string; label: string; type: string; half: '' | 'AM' | 'PM'; title: string }
export interface CalDay { iso: ISODate | null; day: number; weekend: boolean; pills: CalPill[] }

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Sunday-first month grid. Weekdays list the rotators there that day; a full-day
 * block hides the rotator, a half-day block marks the pill with ⛔ AM/PM.
 */
export function monthGrid(year: number, month: number, rotators: Rotator[], filter: CalFilter): CalDay[] {
  const first = new Date(year, month, 1).getDay();
  const n = new Date(year, month + 1, 0).getDate();
  const cells: CalDay[] = [];
  const total = Math.ceil((first + n) / 7) * 7;
  for (let i = 0; i < total; i++) {
    const day = i - first + 1;
    if (day < 1 || day > n) { cells.push({ iso: null, day: 0, weekend: false, pills: [] }); continue; }
    const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
    const dow = i % 7;
    const weekend = dow === 0 || dow === 6;
    const pills: CalPill[] = weekend ? [] : rotators.filter(r => matchesFilter(r, filter) && activeOn(r, iso)).flatMap(r => {
      const block = blockedDates(r).find(b => b.date === iso);
      if (block && !block.session) return [];
      return [{
        id: String(r.id), label: pillLabel(r), type: typeKey(r.type), half: block?.session ?? '',
        title: `${r.name} (${typeLabel(r.type)})\n${fmtDate(r.start)} – ${fmtDate(r.end)}${r.notes ? '\n' + r.notes : ''}${block ? '\n⛔ conflict ' + block.session : ''}`,
      }];
    });
    cells.push({ iso, day, weekend, pills });
  }
  return cells;
}

/** Rotators that appear anywhere in the month (for the legend). */
export function activeInMonth(year: number, month: number, rotators: Rotator[]): Rotator[] {
  const n = new Date(year, month + 1, 0).getDate();
  return rotators.filter(r => {
    for (let d = 1; d <= n; d++) if (activeOn(r, `${year}-${pad(month + 1)}-${pad(d)}`)) return true;
    return false;
  });
}

// ---------- add / edit form ----------
export interface RotatorForm {
  name: string; type: string; start: ISODate; end: ISODate; email: string;
  degree: string; trainingYear: string; specialty: string; affil: string;
  sessions: SessionDate[]; blocked: BlockedDate[];
  coordName: string; coordEmail: string; gmeStatus: string; notes: string;
}

export const EMPTY_FORM: RotatorForm = {
  name: '', type: 'ms4', start: '', end: '', email: '', degree: '', trainingYear: '', specialty: '', affil: '',
  sessions: [], blocked: [], coordName: '', coordEmail: '', gmeStatus: '', notes: '',
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function formFromRotator(r: Rotator): RotatorForm {
  const sessions: SessionDate[] = r.dateSessions?.length
    ? r.dateSessions.map(s => ({ date: s.date, session: (s.session || '').toUpperCase() as SessionDate['session'] }))
    : (r.dates ?? []).map(date => ({ date, session: '' }));
  return {
    name: r.name, type: r.type || 'ms4', start: r.start || '', end: r.end || '', email: str(r.email),
    degree: r.degree || '', trainingYear: r.trainingYear || '', specialty: r.specialty || '', affil: r.affil || '',
    sessions, blocked: blockedDates(r), coordName: str(r.coordName), coordEmail: str(r.coordEmail),
    gmeStatus: str(r.gmeStatus), notes: str(r.notes),
  };
}

export function formErrors(f: RotatorForm): string[] {
  const errs: string[] = [];
  if (!f.name.trim()) errs.push('Enter a name.');
  if (!f.start || !f.end) errs.push('Enter a start and end date.');
  else if (f.end < f.start) errs.push('The end date is before the start date.');
  // The evaluation goes out by email to everyone except MS4 (they use MyCourses).
  if (f.type !== 'ms4' && !f.email.trim()) errs.push('Enter an email (needed for the evaluation).');
  else if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) errs.push('Enter a valid email.');
  return errs;
}

/** Adds a date (no duplicates, kept sorted). */
export function addDate<T extends { date: ISODate; session: string }>(list: T[], item: T): T[] {
  if (!item.date || list.some(x => x.date === item.date && x.session === item.session)) return list;
  return [...list, item].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The rotator to save. Keeps fields the form doesn't show (ids, schedule data);
 * coordinator and GME fields are cleared when the type doesn't use them.
 */
export function rotatorFromForm(f: RotatorForm, existing: Rotator | null, newId: number): Rotator {
  const t = f.type;
  const out: Rotator = {
    ...(existing ?? {}),
    id: existing?.id ?? newId,
    name: f.name.trim(), type: t, start: f.start, end: f.end, email: f.email.trim(),
    degree: f.degree.trim(), trainingYear: f.trainingYear.trim(), specialty: f.specialty.trim(), affil: f.affil.trim(),
    blockedDates: f.blocked,
    coordName: hasCoordinator(t) ? f.coordName.trim() : '',
    coordEmail: hasCoordinator(t) ? f.coordEmail.trim() : '',
    gmeStatus: isVisiting(t) ? f.gmeStatus : '',
    notes: f.notes.trim(),
  };
  if (f.sessions.length) {
    out.dates = [...new Set(f.sessions.map(s => s.date))];
    out.dateSessions = f.sessions.map(s => ({ date: s.date, session: s.session }));
  } else {
    delete out.dates;
    delete out.dateSessions;
  }
  return out;
}

/**
 * For a rotator from the master list (rot_docs private/seed), only SEED_EDITABLE fields
 * are saved; the form locks the rest. Returns just those fields plus the id.
 */
export function seedEdit(f: RotatorForm, existing: Rotator): Rotator {
  const full = rotatorFromForm(f, existing, 0);
  const out: Rotator = { id: existing.id, name: existing.name };
  for (const k of SEED_EDITABLE) if (full[k] !== undefined) out[k] = full[k];
  return out;
}
