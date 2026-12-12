// Planner → Academic Day & Case Conferences: the center's Zoom talks, open to everyone (not
// only Cherng Scholars). One schedule per program year (July–June). Still saved with the program
// year in rot_docs public/cherng_sessions (cohort.academic), which the public #/cherngscholars page
// reads; scholars' attendance is ticked in Cherng Scholars → Hours & Attendance.
import { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/hours.css';
import * as api from '../lib/api';
import { ACADEMIC_DAY, TALK_LABEL, type Cohort, type CohortSession, type TalkType } from '../data/scholars';
import { menuRange, newSessionId, placeTalks, yearMenu, yearOf, yearOptionLabel } from '../lib/cherngSessions';
import { todayISO } from '../lib/rotators';
import { academicSessions } from '../lib/scholars';
import { recordingTaskId, zoomDeletes, type BoxFolderKind, type BoxFolders } from '../lib/recordings';
import { monDay, type TaskState } from '../lib/tasks';
import { useBoxFolders } from '../lib/useBoxFolders';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { useTaskState } from '../lib/useTaskState';
import { BoxFolderLink } from './BoxFolderLink';

export function AcademicDayPanel() {
  const { cohorts, loaded, error, set } = useCherngCohorts();
  const today = todayISO();
  const [picked, setPicked] = useState('');
  // Saved years plus this year and the next one ("not started" until a talk is saved in it)
  const menu = useMemo(() => yearMenu(cohorts, today), [cohorts, today]);
  const cohort = menu.find(c => c.label === picked) ?? menu.find(c => today >= c.start && today <= c.end) ?? menu[0];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { state: ticks, error: tickErr, toggle } = useTaskState();
  const box = useBoxFolders();

  async function save(next: Cohort[]) {
    setBusy(true); setErr('');
    try { set(await api.saveCherngCohorts(next, cohorts)); setPicked(next[0].label); return true; }
    catch (e) { setErr('Could not save: ' + (e as Error).message); return false; }
    finally { setBusy(false); }
  }

  return (
    <div className="panel-body cherng">
      {error && <div className="alert alert-warn" role="alert">Could not load saved talks: {error}</div>}
      {(err || tickErr) && <div className="alert alert-warn" role="alert">{err || tickErr}</div>}
      {!loaded || !cohort ? <div className="empty">Loading…</div> : (
        <AcademicCard cohort={cohort} cohorts={cohorts} menu={menu} onPick={setPicked} today={today} busy={busy} onSave={save}
          ticks={ticks ?? {}} onTick={(id, done) => void toggle(id, done)} folders={box.folders} onFolder={box.save} />
      )}
    </div>
  );
}

// Academic Day & Case Conferences: Zoom talks, usually the 1st and 2nd Thursdays but not always.
// Until a schedule is saved, the 1st and 2nd Thursdays stand in as placeholders. Edit the rows,
// add or remove dates, then Save; attendance is ticked in Hours & Attendance. A talk that won't
// happen is removed (no Cancelled box: optional talks just drop off the calendar).
interface AdRow { id: string; date: string; time: string; talk: TalkType; title: string; speaker: string }
const toRows = (c: Cohort): AdRow[] => academicSessions(c).filter(s => !s.cancelled)
  .map(s => ({ id: s.id!, date: s.date, time: s.time, talk: s.talk ?? 'academic', title: s.title, speaker: s.speaker ?? '' }));

function AcademicCard({ cohort, cohorts, menu, onPick, today, busy, onSave, ticks, onTick, folders, onFolder }: {
  /** cohorts: the saved years; menu: those plus this year and the next one */
  cohort: Cohort; cohorts: Cohort[]; menu: Cohort[]; onPick: (label: string) => void; today: string; busy: boolean; onSave: (c: Cohort[]) => Promise<boolean>;
  /** Zoom recording uploaded to Box (Checklist checkmarks rec-<talk id>) */
  ticks: TaskState; onTick: (taskId: string, done: boolean) => void;
  folders: BoxFolders; onFolder: (kind: BoxFolderKind, url: string) => Promise<void>;
}) {
  const [rows, setRows] = useState<AdRow[]>(() => toRows(cohort));
  const [problems, setProblems] = useState<string[]>([]);
  const [moved, setMoved] = useState('');
  useEffect(() => { setRows(toRows(cohort)); setProblems([]); }, [cohort]);
  const range = menuRange(menu);
  // Attendance already ticked, to warn before a past talk with attendance is removed
  const [attended, setAttended] = useState<Set<string>>(new Set());
  useEffect(() => {
    api.loadCherngMissed().then(m => setAttended(new Set(Object.values(m).flatMap(o => Object.keys(o)))))
      .catch(() => { /* no warning without it */ });
  }, []);
  const remove = (r: AdRow) => {
    if (r.date && r.date < today && attended.has(`ad:${r.id}`)
      && !confirm(`Remove the ${r.date} talk? Scholars are marked as attending it, and those ticks will stop counting.`)) return;
    setRows(rs => rs.filter(x => x.id !== r.id));
  };
  const placeholder = !cohort.academic;
  // Box ticks only for saved talks that have happened (placeholders and unsaved rows have no recording yet)
  const savedIds = new Set((cohort.academic ?? []).map(s => s.id));
  const dirty = JSON.stringify(rows) !== JSON.stringify(toRows(cohort));
  const put = (id: string, patch: Partial<AdRow>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));
  // Add date sits at the top; the new row goes at the bottom, so bring it into view and focus its date
  const focusId = useRef<string | null>(null);
  const add = () => {
    const id = newSessionId();
    focusId.current = id;
    setRows(rs => [...rs, { id, date: '', time: ACADEMIC_DAY.time, talk: 'academic', title: '', speaker: '' }]);
  };
  useEffect(() => {
    if (!focusId.current) return;
    const el = document.getElementById(`ad-date-${focusId.current}`);
    focusId.current = null;
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus();
  }, [rows]);

  async function submit() {
    const p: string[] = [];
    if (rows.some(r => !/^\d{4}-\d{2}-\d{2}$/.test(r.date))) p.push('Every row needs a date.');
    else if (rows.some(r => !yearOf(menu, r.date))) p.push(`Pick dates from ${range.min} to ${range.max}.`);
    if (rows.some(r => !r.time.trim())) p.push('Every row needs a time.');
    setProblems(p); setMoved('');
    if (p.length) return;
    const academic: CohortSession[] = [...rows].sort((a, b) => a.date.localeCompare(b.date)).map(r => ({
      id: r.id, date: r.date, time: r.time.trim(), format: 'zoom', talk: r.talk, title: r.title.trim(), ...(r.speaker.trim() ? { speaker: r.speaker.trim() } : {}),
    }));
    // A talk dated in another year is saved into that year's schedule (creating the year if needed)
    const { changed, moved: m } = placeTalks(menu, cohort, academic);
    if (await onSave(changed) && Object.keys(m).length)
      setMoved(Object.entries(m).map(([y, n]) => `${n === 1 ? '1 talk' : `${n} talks`} moved to ${y} (dated in that year).`).join(' '));
  }

  return (
    <section className="card" aria-labelledby="ad-h">
      <div className="card-head"><span aria-hidden>🎤</span><div>
        <div className="card-title" id="ad-h">Talk schedule</div>
        <div className="card-sub">A talk shows on the public calendar once its speaker is entered</div></div>
        <div className="card-head-actions">
          <label className="sr-only" htmlFor="ad-year">Program year</label>
          <select id="ad-year" value={cohort.label} onChange={e => { onPick(e.target.value); setMoved(''); }} disabled={dirty}
            title={dirty ? 'Save or discard changes before switching years' : undefined}>
            {menu.map(c => <option key={c.label} value={c.label}>{yearOptionLabel(cohorts, c)}</option>)}
          </select>
        </div>
      </div>
      <div className="card-body">
        {/* Left: references to open; right: adding to the table */}
        <div className="cs-toolbar">
          <BoxFolderLink kind="talks" folders={folders} onSave={onFolder} />
          <span className="cs-toolbar-gap" />
          <button className="btn btn-primary btn-sm" onClick={add} disabled={busy}>+ Add date</button>
        </div>
        {placeholder && <div className="alert alert-info">Placeholder dates: the 1st and 2nd Thursdays. Change them to the real schedule, add dates, or remove any with × (a talk that won't happen), then Save. Pick Academic Day or Case Conference for each; talk title and speaker can be filled in later (a talk shows publicly once its speaker is entered).</div>}
        {problems.length > 0 && <div className="alert alert-warn" role="alert">{problems.join(' ')}</div>}
        {moved && <div className="alert alert-info" role="status">{moved}</div>}
        <div className="hrs-wrap ad-wrap">
          <table className="hrs-table ad-table" aria-label={`Academic Day talks ${cohort.label}`}>
            <thead><tr><th>Date</th><th>Time</th><th>Type</th><th>Talk title</th><th>Speaker</th><th title="Zoom recording uploaded to Box (Zoom deletes it after 90 days)">On Box</th><th aria-label="Remove" /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={r.date && r.date < today ? 'past' : ''}>
                  <td data-label="Date"><input type="date" id={`ad-date-${r.id}`} aria-label={`Date, row ${i + 1}`} value={r.date} min={range.min} max={range.max} onChange={e => put(r.id, { date: e.target.value })} /></td>
                  <td data-label="Time"><input aria-label={`Time, row ${i + 1}`} value={r.time} onChange={e => put(r.id, { time: e.target.value })} /></td>
                  <td data-label="Type">
                    <select aria-label={`Type, row ${i + 1}`} value={r.talk} onChange={e => put(r.id, { talk: e.target.value as TalkType })}>
                      {(Object.keys(TALK_LABEL) as TalkType[]).map(t => <option key={t} value={t}>{TALK_LABEL[t]}</option>)}
                    </select>
                  </td>
                  <td data-label="Talk title"><input aria-label={`Talk title, row ${i + 1}`} value={r.title} placeholder="Talk title" onChange={e => put(r.id, { title: e.target.value })} /></td>
                  <td data-label="Speaker"><input aria-label={`Speaker, row ${i + 1}`} value={r.speaker} placeholder="Speaker" onChange={e => put(r.id, { speaker: e.target.value })} /></td>
                  <td data-label="On Box" className="ad-box">
                    {savedIds.has(r.id) && r.date <= today && (
                      <input type="checkbox" checked={!!ticks[recordingTaskId(r.id)]} onChange={e => onTick(recordingTaskId(r.id), e.target.checked)}
                        aria-label={`Recording uploaded to Box, row ${i + 1}`} title={`Zoom deletes it ${monDay(zoomDeletes(r.date))}`} />
                    )}
                  </td>
                  <td><button className="btn btn-ghost btn-sm" aria-label={`Remove row ${i + 1}`} onClick={() => remove(r)}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ad-actions">
          <span className="ad-spacer" />
          {dirty && <button className="btn btn-ghost btn-sm" onClick={() => { setRows(toRows(cohort)); setProblems([]); }} disabled={busy}>Discard changes</button>}
          <button className="btn btn-primary btn-sm" onClick={() => void submit()} disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </section>
  );
}
