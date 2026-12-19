// All Supabase access for the React app. Row Level Security (supabase/migrations)
// decides what each visitor can read or write; the anon key is public by design.
import { createClient, type Session } from '@supabase/supabase-js';
import type { CustomProvider, OverrideMap, OverrideRow } from './availability';
import { recordRotators, withVisitingType, type CherngMap, type Rotator, type SchedEntry } from './rotators';
import { sameCalendar, scholarCalendar, withCherngDays, type PublicScholarCalendar } from './scholars';
import { markEvalSent, type EvalSent } from './rotatorEmails';
import type { LeaveEntry } from './leave';
import type { DraftSchedules } from './schedule';
import type { MissedMap } from './trainingHours';
import type { VisitingInfo } from './visiting';
import { emptyContacts, type VisitingContacts } from './visitingEmails';
import type { BoxFolderKind, BoxFolders } from './recordings';
import { currentName, overridesByCurrentName, withCurrentNames } from './providerNames';
import { serialQueue } from './serial';
import type { Cohort } from '../data/scholars';
import { normalizeCohorts, putCohort, type CherngSessionsDoc } from './cherngSessions';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://ujinmvuodyvgatzdnvjz.supabase.co';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
  ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqaW5tdnVvZHl2Z2F0emRudmp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMzI2MjksImV4cCI6MjExMDcwODYyOX0.lPOiuRpkk4sHzq1wNuggWtaNHi73rKPoG45mrPfwVuk';

// Same storage key as the legacy planner panels, so one sign-in covers both.
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, storageKey: 'cewm-rotations-auth' },
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// ---------- availability overrides (shared with preceptors) ----------
export async function loadOverrides(): Promise<OverrideMap> {
  const rows = check(await supabase.from('overrides').select('key,avail,pref,updated_by,updated_at')) as OverrideRow[];
  return overridesByCurrentName(rows ?? []);
}

export async function saveOverrides(rows: OverrideRow[]): Promise<void> {
  if (!rows.length) return;
  check(await supabase.from('overrides').upsert(rows));
}

export async function recentOverrides(limit = 50): Promise<OverrideRow[]> {
  return check(await supabase.from('overrides').select('key,avail,pref,updated_by,updated_at')
    .order('updated_at', { ascending: false }).limit(limit)) as OverrideRow[];
}

// ---------- preceptor "still correct" stamps ----------
/** name → confirmed_at (ms). */
export async function loadConfirmations(): Promise<Record<string, number>> {
  const rows = check(await supabase.from('rot_preceptor_confirmations').select('name,confirmed_at')) as { name: string; confirmed_at: number }[];
  const out: Record<string, number> = {};
  for (const r of rows ?? []) { const n = currentName(r.name); out[n] = Math.max(out[n] ?? 0, Number(r.confirmed_at)); }
  return out;
}

export async function confirmAvailability(name: string, at: number = Date.now()): Promise<void> {
  check(await supabase.from('rot_preceptor_confirmations').upsert({ name, confirmed_at: at }));
}

// ---------- preceptor notes ----------
export interface Note { id: number; name: string; note: string; submitted_at: number }

export async function submitNote(name: string, note: string): Promise<void> {
  const now = Date.now();
  check(await supabase.from('notes').insert({ id: now, name, note, submitted_at: now }));
}

export async function loadNotes(): Promise<Note[]> {
  const rows = check(await supabase.from('notes').select('id,name,note,submitted_at')
    .order('submitted_at', { ascending: false }).limit(100)) as Note[];
  return (rows ?? []).map(n => ({ ...n, name: currentName(n.name) }));
}

export async function deleteNote(id: number): Promise<void> {
  check(await supabase.from('notes').delete().eq('id', id));
}

// ---------- coordinator-added providers (public list in rot_docs) ----------
export async function loadCustomProviders(): Promise<CustomProvider[]> {
  const res = await supabase.from('rot_docs').select('data')
    .eq('collection', 'kv').eq('id', 'ewm_custom_providers').maybeSingle();
  if (res.error) return []; // table not created yet → just no custom providers
  const list = (res.data?.data as { value?: unknown } | undefined)?.value;
  return Array.isArray(list) ? (list as CustomProvider[]) : [];
}

// ---------- planner documents (rot_docs; coordinators only unless is_public) ----------
async function listDocs<T>(collection: string): Promise<T[]> {
  const rows = check(await supabase.from('rot_docs').select('id,data').eq('collection', collection)) as { id: string; data: T }[];
  return (rows ?? []).map(r => withCurrentNames(r.data));
}
async function getDoc<T>(collection: string, id: string): Promise<T | null> {
  const row = check(await supabase.from('rot_docs').select('data').eq('collection', collection).eq('id', id).maybeSingle()) as { data: T } | null;
  return row ? withCurrentNames(row.data) : null;
}

/** Everything needed to build the planner's rotator list and schedule history. */
export interface RotatorData {
  seed: Rotator[];
  saved: Rotator[];
  tombstones: string[];
  approvedSchedules: SchedEntry[];
  cherngMap: CherngMap;
  cherngCardsHtml: string;
  /** Seeded draft rows by rotator id */
  draftSchedules: DraftSchedules;
  /** True once rotators were moved to planner records (kv/rotators_consolidated); the seed is then ignored. */
  consolidated: boolean;
}
export async function loadRotatorData(): Promise<RotatorData> {
  const [priv, saved, tomb, approvedSchedules, marker] = await Promise.all([
    getDoc<{ seed_rotators?: Rotator[]; cherng_provider_map?: CherngMap; cherng_cards_html?: string; draft_schedules?: DraftSchedules }>('private', 'seed'),
    listDocs<Rotator>('rotators'),
    listDocs<{ id?: string }>('rotator_tombstones'),
    listDocs<SchedEntry>('approved_schedules'),
    getDoc<{ value?: { at?: string } }>('kv', CONSOLIDATED_ID),
  ]);
  return {
    // "external" (older records) is read as "visiting" from here on.
    seed: (priv?.seed_rotators ?? []).map(withVisitingType),
    saved: saved.filter(Boolean).map(withVisitingType),
    tombstones: tomb.map(t => String(t?.id ?? '')).filter(Boolean),
    approvedSchedules: approvedSchedules.filter(Boolean).map(withVisitingType),
    cherngMap: priv?.cherng_provider_map ?? {},
    cherngCardsHtml: priv?.cherng_cards_html ?? '',
    draftSchedules: priv?.draft_schedules ?? {},
    consolidated: !!marker?.value?.at,
  };
}

async function setDoc(collection: string, id: string, data: unknown, isPublic = false): Promise<void> {
  check(await supabase.from('rot_docs').upsert({ collection, id, data, is_public: isPublic }));
}
async function deleteDoc(collection: string, id: string): Promise<void> {
  check(await supabase.from('rot_docs').delete().eq('collection', collection).eq('id', id));
}

/** Saves a rotator added or edited in the planner (rot_docs rotators/<id>). */
export async function saveRotator(r: Rotator): Promise<void> {
  await setDoc('rotators', String(r.id), r);
}
const CONSOLIDATED_ID = 'rotators_consolidated';

/**
 * One-time move to a single source: saves every rotator as a full planner record,
 * then sets the marker that makes the planner ignore the seed. Safe to repeat: if a
 * write fails the marker isn't set and the planner keeps merging as before.
 */
export async function saveConsolidatedRotators(records: Rotator[]): Promise<void> {
  const by = (await supabase.auth.getSession()).data.session?.user.email ?? '';
  if (records.length) {
    check(await supabase.from('rot_docs').upsert(records.map(r => ({ collection: 'rotators', id: String(r.id), data: r, is_public: false }))));
  }
  await setDoc('kv', CONSOLIDATED_ID, { value: { at: new Date().toISOString(), by, count: records.length } });
}

/** Removes a rotator for everyone; the tombstone stops a master-list rotator from coming back. */
export async function deleteRotator(id: string | number): Promise<void> {
  await deleteDoc('rotators', String(id));
  await setDoc('rotator_tombstones', String(id), { id: String(id), deletedAt: new Date().toISOString() });
}

/** Saves a draft or approved schedule for everyone (rot_docs approved_schedules/<key>). */
export async function saveSchedule(entry: SchedEntry & { key: string }): Promise<void> {
  await setDoc('approved_schedules', entry.key, entry);
}
/** Deletes a saved schedule; the tombstone stops an old browser copy from re-uploading it. */
export async function deleteSchedule(key: string): Promise<void> {
  await deleteDoc('approved_schedules', key);
  await setDoc('schedule_tombstones', key, { key, deletedAt: new Date().toISOString() });
}

/** Planning / onboarding checkmarks: rot_docs task_state/<taskId> = { done }. */
export async function loadTaskState(): Promise<Record<string, boolean>> {
  const rows = check(await supabase.from('rot_docs').select('id,data').eq('collection', 'task_state')) as { id: string; data: { done?: boolean } }[];
  return Object.fromEntries((rows ?? []).map(r => [r.id, r.data?.done === true]));
}
export async function setTaskDone(taskId: string, done: boolean): Promise<void> {
  await setDoc('task_state', taskId, { done });
}

export async function clearEvalSentRemote(rotatorId: string): Promise<EvalSent> {
  const next = { ...(await loadEvalSent()) };
  delete next[rotatorId];
  await setDoc('kv', 'ewm_eval_sent', { value: next });
  return next;
}

export async function loadEvalSent(): Promise<EvalSent> {
  const doc = await getDoc<{ value?: EvalSent }>('kv', 'ewm_eval_sent');
  return doc?.value && typeof doc.value === 'object' ? doc.value : {};
}
/** Records that the evaluation email went to a rotator (re-reads first so other entries are kept). */
export async function markEvalSentRemote(rotatorId: string, date: string): Promise<EvalSent> {
  const next = markEvalSent(await loadEvalSent(), rotatorId, date);
  check(await supabase.from('rot_docs').upsert({ collection: 'kv', id: 'ewm_eval_sent', data: { value: next }, is_public: false }));
  return next;
}

// ---------- visiting onboarding (rot_docs kv/visiting_onboarding, coordinators only) ----------
export async function loadVisitingInfo(): Promise<VisitingInfo> {
  const doc = await getDoc<{ value?: Partial<VisitingInfo> }>('kv', 'visiting_onboarding');
  return { steps: doc?.value?.steps ?? {}, rotators: doc?.value?.rotators ?? {} };
}
const visitingSaves = serialQueue();
/**
 * Applies a change to the latest saved info (re-read first so other edits are kept).
 * Saves run one at a time, so two quick changes can't both read the old info.
 */
export function updateVisitingInfo(change: (info: VisitingInfo) => VisitingInfo): Promise<VisitingInfo> {
  return visitingSaves(async () => {
    const next = change(await loadVisitingInfo());
    await setDoc('kv', 'visiting_onboarding', { value: next });
    return next;
  });
}

// ---------- visiting email contacts (rot_docs kv/visiting_contacts, coordinators only, never public) ----------
export async function loadVisitingContacts(): Promise<VisitingContacts> {
  const doc = await getDoc<{ value?: Partial<VisitingContacts> }>('kv', 'visiting_contacts');
  return { ...emptyContacts(), ...(doc?.value && typeof doc.value === 'object' ? doc.value : {}) };
}
export async function saveVisitingContacts(value: VisitingContacts): Promise<void> {
  await setDoc('kv', 'visiting_contacts', { value }, false);
}

// ---------- faculty leave (rot_docs kv/ewm_faculty_leave, coordinators only) ----------
export async function loadFacultyLeave(): Promise<LeaveEntry[]> {
  const doc = await getDoc<{ value?: unknown }>('kv', 'ewm_faculty_leave');
  return Array.isArray(doc?.value) ? (doc.value as LeaveEntry[]).filter(e => e && e.name && e.date) : [];
}
/** Applies a change to the latest saved list (re-read first so other edits are kept). */
export async function updateFacultyLeave(change: (list: LeaveEntry[]) => LeaveEntry[]): Promise<LeaveEntry[]> {
  const next = change(await loadFacultyLeave());
  check(await supabase.from('rot_docs').upsert({ collection: 'kv', id: 'ewm_faculty_leave', data: { value: next }, is_public: false }));
  return next;
}

// ---------- coordinator sign-in ----------
export async function getSession(): Promise<Session | null> {
  return (await supabase.auth.getSession()).data.session;
}
export function onAuthChange(cb: (s: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(s));
  return () => data.subscription.unsubscribe();
}
export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}
export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
/** Sets a new password for whoever is signed in. */
export async function changePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}
/** Server-side check (function rot_is_coordinator) — the UI never decides this alone. */
export async function isCoordinator(): Promise<boolean> {
  const { data, error } = await supabase.rpc('rot_is_coordinator');
  if (error) throw new Error(error.message);
  return data === true;
}

// ---------- public Cherng Scholar calendar (rot_docs public/scholar_calendar, readable by anyone) ----------
/** Initials and approved clinic dates for #/cherngscholars; null when nothing is published yet. */
export async function loadScholarCalendar(): Promise<PublicScholarCalendar | null> {
  const res = await supabase.from('rot_docs').select('data').eq('collection', 'public').eq('id', 'scholar_calendar').maybeSingle();
  if (res.error) throw new Error(res.error.message);
  const d = res.data?.data as PublicScholarCalendar | undefined;
  return d && Array.isArray(d.scholars) ? d : null;
}

/**
 * Rebuilds the public scholar calendar from the current scholar records (coordinators only).
 * Called after a Cherng schedule is approved and after a rotator is saved or deleted.
 * Does nothing until rotators are planner records.
 */
export async function refreshScholarCalendar(): Promise<void> {
  const [saved, tomb, marker] = await Promise.all([
    listDocs<Rotator>('rotators'),
    listDocs<{ id?: string }>('rotator_tombstones'),
    getDoc<{ value?: { at?: string } }>('kv', CONSOLIDATED_ID),
  ]);
  if (!marker?.value?.at) return;
  const rotators = recordRotators(saved.filter(Boolean), tomb.map(t => String(t?.id ?? '')).filter(Boolean));
  await setDoc('public', 'scholar_calendar', scholarCalendar(rotators, new Date()), true);
}

/** Refreshes the public scholar calendar after a change, without failing that change if it can't. */
export async function refreshScholarCalendarQuietly(): Promise<void> {
  try { await refreshScholarCalendar(); } catch (e) { console.warn('Could not update the public scholar calendar:', (e as Error).message); }
}

/**
 * Brings the public scholar calendar in line with what the planner has loaded (coordinators only).
 * Runs each time the planner loads rotators, so sessions approved before publishing existed show up too.
 * Writes only when something changed.
 */
export async function syncScholarCalendar(rotators: Rotator[], cherngMap: CherngMap): Promise<void> {
  try {
    const next = scholarCalendar(withCherngDays(rotators, cherngMap), new Date());
    if (sameCalendar(await loadScholarCalendar(), next)) return;
    await setDoc('public', 'scholar_calendar', next, true);
  } catch (e) { console.warn('Could not update the public scholar calendar:', (e as Error).message); }
}

// ---------- inpatient consult pagers (rot_docs kv/clinic_pagers; coordinators only, never public) ----------
/** Pager numbers by site key, e.g. { 'SMMC Inpatient': 'p12345' }. */
export async function loadClinicPagers(): Promise<Record<string, string>> {
  const d = await getDoc<{ value?: Record<string, string> }>('kv', 'clinic_pagers');
  return d?.value && typeof d.value === 'object' ? d.value : {};
}
export async function saveClinicPagers(value: Record<string, string>): Promise<void> {
  await setDoc('kv', 'clinic_pagers', { value }, false);
}

// ---------- Box folders for Zoom recordings (rot_docs kv/box_folders; coordinators only, never public) ----------
export async function loadBoxFolders(): Promise<BoxFolders> {
  const doc = await getDoc<{ value?: BoxFolders }>('kv', 'box_folders');
  return doc?.value && typeof doc.value === 'object' ? doc.value : {};
}
/** Sets one folder link (re-reads first so the other is kept); an empty link removes it. */
export async function saveBoxFolder(kind: BoxFolderKind, url: string): Promise<BoxFolders> {
  const next: BoxFolders = { ...(await loadBoxFolders()) };
  if (url.trim()) next[kind] = url.trim(); else delete next[kind];
  await setDoc('kv', 'box_folders', { value: next });
  return next;
}

// ---------- Cherng Scholar attendance (rot_docs kv/cherng_missed; coordinators only, never public) ----------
/** Sessions marked missed: rotator id → item key ("2026-12-08:am", "ws:2026-12-03", "cr:…") → true. */
export async function loadCherngMissed(): Promise<MissedMap> {
  const d = await getDoc<{ value?: MissedMap }>('kv', 'cherng_missed');
  return d?.value && typeof d.value === 'object' ? d.value : {};
}
/** Marks one session missed or attended, on top of the latest saved copy (other edits are kept). */
export async function setCherngMissed(rotatorId: string, key: string, missed: boolean): Promise<MissedMap> {
  const all = await loadCherngMissed();
  const mine = { ...(all[rotatorId] ?? {}) };
  if (missed) mine[key] = true; else delete mine[key];
  const next = { ...all, [rotatorId]: mine };
  if (!Object.keys(mine).length) delete next[rotatorId];
  await setDoc('kv', 'cherng_missed', { value: next }, false);
  return next;
}

// ---------- Cherng Scholar workshops and case reviews (rot_docs public/cherng_sessions; public read, coordinators write) ----------
/** The saved program years, or null before the first save (the built-in list is used then). */
export async function loadCherngSessions(): Promise<Cohort[] | null> {
  const d = await getDoc<CherngSessionsDoc>('public', 'cherng_sessions');
  return d && Array.isArray(d.cohorts) && d.cohorts.length ? normalizeCohorts(d.cohorts) : null;
}
/** Saves one program year on top of the latest saved copy (other years are kept). */
export const saveCherngCohort = (c: Cohort, fallback: Cohort[]) => saveCherngCohorts([c], fallback);
/** Saves several program years at once (a session moved into another year changes two). */
export async function saveCherngCohorts(cs: Cohort[], fallback: Cohort[]): Promise<Cohort[]> {
  const next = cs.reduce(putCohort, (await loadCherngSessions()) ?? fallback);
  await setDoc('public', 'cherng_sessions', { updatedAt: new Date().toISOString(), cohorts: next } satisfies CherngSessionsDoc, true);
  return next;
}
