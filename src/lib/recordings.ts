// Zoom recordings → Box. Zoom keeps cloud recordings for 90 days, so every Zoom session the
// coordinator records (Academic Day & Case Conference talks, Cherng case reviews) gets a Checklist
// task to upload it to Box, due a week after the session. The tick is a normal Checklist
// checkmark (rot_docs task_state/rec-<session id>, coordinators only) and is shared with the
// "Box" checkboxes on the Academic Day and Cherng Scholars pages. Pure.
import { TALK_LABEL, type Cohort, type CohortSession } from '../data/scholars';
import type { ISODate } from './rotators';
import { monDay, type Task } from './tasks';
import { addDays } from './weekly';

/** Days Zoom keeps a cloud recording. */
export const ZOOM_KEEP_DAYS = 90;
/** The upload task is due this many days after the session. */
export const RECORDING_DUE_DAYS = 7;

/** Which Box folder a recording goes to. */
export type BoxFolderKind = 'talks' | 'caseReviews';
export type BoxFolders = Partial<Record<BoxFolderKind, string>>;
export const BOX_FOLDER_LABEL: Record<BoxFolderKind, string> = {
  talks: 'Academic Day & Case Conferences',
  caseReviews: 'Cherng case review discussions',
};

export const recordingTaskId = (sessionId: string) => `rec-${sessionId}`;
/** A session's id; built-in sessions without one fall back to kind + date. */
export const sessionKey = (s: CohortSession, kind: string) => s.id ?? `${kind}-${s.date}`;
/** The day Zoom deletes the recording of a session on this date. */
export const zoomDeletes = (date: ISODate) => addDays(date, ZOOM_KEEP_DAYS);

export interface Recording { id: string; date: ISODate; name: string; folder: BoxFolderKind }

/** Recorded Zoom sessions: saved talks (not the placeholder dates) and Zoom case reviews, not cancelled. */
export function zoomRecordings(cohorts: Cohort[]): Recording[] {
  const out: Recording[] = [];
  for (const c of cohorts) {
    for (const s of c.academic ?? []) {
      if (s.cancelled) continue;
      out.push({ id: sessionKey(s, 'talk'), date: s.date, name: `${TALK_LABEL[s.talk ?? 'academic']} ${monDay(s.date)}`, folder: 'talks' });
    }
    c.caseReviews.forEach((s, i) => {
      if (s.cancelled || s.format !== 'zoom') return;
      out.push({ id: sessionKey(s, 'case'), date: s.date, name: `Cherng case review ${i + 1} (${monDay(s.date)})`, folder: 'caseReviews' });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Upload tasks for recordings still in Zoom (session within the last 90 days) or still to come.
 * Older ones are left out: Zoom has already deleted them, so a reminder can't help.
 */
export function recordingTasks(cohorts: Cohort[], today: ISODate): Task[] {
  return zoomRecordings(cohorts)
    .filter(r => zoomDeletes(r.date) > today)
    .map(r => ({
      id: recordingTaskId(r.id),
      label: `Upload Zoom recording to Box (Zoom deletes it ${monDay(zoomDeletes(r.date))})`,
      due: addDays(r.date, RECORDING_DUE_DAYS),
      rotName: r.name,
      category: 'recording' as const,
      folder: r.folder,
    }));
}

/** A Box folder link must be an https link. */
export const validBoxLink = (url: string) => /^https:\/\/\S+$/.test(url.trim());
