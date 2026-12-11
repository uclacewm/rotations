// Planner → Cherng Scholars: everything that is Cherng-only, in two tabs.
//  • Sessions: each program year's acupuncture workshops and case reviews (date, time, Zoom or
//    in person, title, syllabus topics, update note, cancelled). Saved to rot_docs
//    public/cherng_sessions, which the public #/cherngscholars page reads.
//  • Hours & Attendance: TrainingHoursPanel.
// Scholar records stay in Rotators and clinic days in Draft Schedule → Cherng Scholar (shared
// with every other rotator); this panel links there.
import { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/emails.css';
import '../styles/hours.css';
import * as api from '../lib/api';
import { ACADEMIC_DAY, TALK_LABEL, type Cohort, type CohortSession, type TalkType } from '../data/scholars';
import {
  cleanTitle, newSessionId, nextCohort, parseTopics, putSession, removeSession, sessionProblems, topicsText, type SessionKind,
} from '../lib/cherngSessions';
import { openPanel } from '../lib/plannerNav';
import { todayISO } from '../lib/rotators';
import { academicSessions } from '../lib/scholars';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { Dialog } from './Dialog';
import { TrainingHoursPanel } from './TrainingHoursPanel';

type Tab = 'sessions' | 'hours';
const TAB_KEY = 'cherng-panel-tab';
const PUBLIC_URL = '#/cherngscholars';

export function CherngScholarsPanel() {
  const [tab, setTab] = useState<Tab>(() => { try { return localStorage.getItem(TAB_KEY) === 'hours' ? 'hours' : 'sessions'; } catch { return 'sessions'; } });
  const pick = (t: Tab) => { setTab(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* private mode */ } };
  const data = useCherngCohorts();
  return (
    <div className="panel-body cherng">
      <div className="cherng-bar">
        <div className="seg" role="tablist" aria-label="Cherng Scholars">
          <button role="tab" aria-selected={tab === 'sessions'} className={'seg-btn' + (tab === 'sessions' ? ' on' : '')} onClick={() => pick('sessions')}>🗓️ Sessions</button>
          <button role="tab" aria-selected={tab === 'hours'} className={'seg-btn' + (tab === 'hours' ? ' on' : '')} onClick={() => pick('hours')}>⏱️ Hours &amp; Attendance</button>
        </div>
        <span className="cherng-links">
          Scholars are added in <button className="btn-link" onClick={() => openPanel({ panel: 'rotators' })}>Rotators</button>; clinic days are scheduled in{' '}
          <button className="btn-link" onClick={() => openPanel({ panel: 'schedule', tab: 'cherng' })}>Draft Schedule → Cherng Scholar</button>.
        </span>
      </div>
      {tab === 'sessions' ? <SessionsTab {...data} /> : <TrainingHoursPanel cohorts={data.cohorts} />}
    </div>
  );
}

// ---------- Sessions ----------
interface Draft { id: string; isNew: boolean; kind: SessionKind; date: string; time: string; format: 'in-person' | 'zoom'; title: string; topics: string; note: string; cancelled: boolean }

const DEFAULTS: Record<SessionKind, Pick<Draft, 'time' | 'format' | 'title'>> = {
  workshop: { time: '5:30–9:00 PM', format: 'in-person', title: '' },
  case: { time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' },
};
const dateLabel = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
/** Same date one year later (Feb 29 → Feb 28). */
const plusYear = (iso: string) => { const y = +iso.slice(0, 4) + 1; const md = iso.slice(5) === '02-29' ? '02-28' : iso.slice(5); return `${y}-${md}`; };

function SessionsTab({ cohorts, saved, loaded, error, set }: ReturnType<typeof useCherngCohorts>) {
  const today = todayISO();
  const [picked, setPicked] = useState('');
  const cohort = cohorts.find(c => c.label === picked) ?? cohorts.find(c => today >= c.start && today <= c.end) ?? cohorts[0];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newYear, setNewYear] = useState<{ copy: boolean } | null>(null);

  const rows = useMemo(() => {
    if (!cohort) return [];
    const tag = (l: CohortSession[], kind: SessionKind) => l.map((s, i) => ({ s, kind, n: i + 1 }));
    return [...tag(cohort.workshops, 'workshop'), ...tag(cohort.caseReviews, 'case')].sort((a, b) => a.s.date.localeCompare(b.s.date));
  }, [cohort]);

  async function save(next: Cohort, label = next.label) {
    setBusy(true); setErr('');
    try { set(await api.saveCherngCohort(next, cohorts)); setPicked(label); return true; }
    catch (e) { setErr('Could not save: ' + (e as Error).message); return false; }
    finally { setBusy(false); }
  }

  function open(kind: SessionKind, s?: CohortSession) {
    setProblems([]); setConfirmDelete(false);
    setDraft(s
      ? { id: s.id!, isNew: false, kind, date: s.date, time: s.time, format: s.format, title: kind === 'workshop' ? cleanTitle(s.title) : s.title, topics: topicsText(s.topics), note: s.note ?? '', cancelled: !!s.cancelled }
      : { id: newSessionId(), isNew: true, kind, date: '', ...DEFAULTS[kind], topics: '', note: '', cancelled: false });
  }

  async function submit() {
    if (!draft || !cohort) return;
    const s: CohortSession = {
      id: draft.id, date: draft.date, time: draft.time.trim(), format: draft.format, title: draft.title.trim(),
      ...(parseTopics(draft.topics)?.length ? { topics: parseTopics(draft.topics) } : {}),
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
      ...(draft.cancelled ? { cancelled: true } : {}),
    };
    const p = sessionProblems(s, cohort);
    setProblems(p);
    if (p.length) return;
    if (await save(putSession(cohort, draft.kind, s))) setDraft(null);
  }

  async function remove() {
    if (!draft || !cohort) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    if (await save(removeSession(cohort, draft.id))) setDraft(null);
  }

  async function addYear() {
    if (!newYear) return;
    const base = nextCohort(cohorts, today);
    const prev = cohorts[0];
    const copy = (l: CohortSession[]) => l.map(s => ({ ...s, id: newSessionId() + s.date.slice(5), date: plusYear(s.date), cancelled: undefined, note: undefined }))
      .filter(s => s.date >= base.start && s.date <= base.end);
    const next = newYear.copy && prev ? { ...base, workshops: copy(prev.workshops), caseReviews: copy(prev.caseReviews) } : base;
    if (await save(next)) setNewYear(null);
  }

  if (!cohort) return <div className="empty">Loading…</div>;
  const set$ = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d));

  return (
    <>
    <section className="card" aria-labelledby="cs-h">
      <div className="card-head"><span aria-hidden>🗓️</span><div>
        <div className="card-title" id="cs-h">Workshops &amp; Case Reviews</div>
        <div className="card-sub">What the public Training Calendar shows; changes appear there as soon as you save</div></div>
        <div className="card-head-actions">
          <label className="sr-only" htmlFor="cs-year">Program year</label>
          <select id="cs-year" value={cohort.label} onChange={e => setPicked(e.target.value)}>
            {cohorts.map(c => <option key={c.label} value={c.label}>{c.label}</option>)}
          </select>
          <button className="btn btn-ghost btn-sm" onClick={() => setNewYear({ copy: true })} disabled={busy}>+ New year</button>
          <a className="btn btn-ghost btn-sm" href={PUBLIC_URL} target="_blank" rel="noreferrer" title="The public page scholars see (no sign-in)">🌐 Training Calendar ↗</a>
        </div>
      </div>
      <div className="card-body">
        {error && <div className="alert alert-warn" role="alert">Could not load saved sessions: {error}</div>}
        {err && <div className="alert alert-warn" role="alert">{err}</div>}
        {loaded && !saved && !error && (
          <div className="alert alert-info">These are the dates built into the site. Your first save stores them in the shared database; from then on, edits here are what everyone sees.</div>
        )}
        <div className="cs-add">
          <button className="btn btn-primary btn-sm" onClick={() => open('workshop')} disabled={busy}>+ Workshop</button>
          <button className="btn btn-primary btn-sm" onClick={() => open('case')} disabled={busy}>+ Case review</button>
        </div>
        {!rows.length ? <div className="empty">No sessions in {cohort.label} yet.</div> : (
          <div className="hrs-wrap">
            <table className="hrs-table cs-table" aria-label={`Sessions ${cohort.label}`}>
              <thead><tr><th>Date</th><th>Session</th><th>Time</th><th>Title</th><th aria-label="Edit" /></tr></thead>
              <tbody>
                {rows.map(({ s, kind, n }) => (
                  <tr key={s.id} className={(s.cancelled ? 'cancelled' : '') + (s.date < today ? ' past' : '')}>
                    <td className="cs-date">{dateLabel(s.date)}</td>
                    <td><span className={`hrs-kind k-${kind}`}>{kind === 'workshop' ? `Workshop ${n}` : `Case review ${n}`}</span></td>
                    <td className="cs-time">{s.time} · {s.format === 'zoom' ? '💻 Zoom' : '📍 In person'}</td>
                    <td>
                      <span className="cs-title">{kind === 'workshop' ? cleanTitle(s.title) : s.title}</span>
                      {s.cancelled && <span className="hrs-tag">Cancelled</span>}
                      {!!s.topics?.length && <span className="cs-meta"> · {s.topics.length} topic{s.topics.length > 1 ? 's' : ''}</span>}
                      {s.note && <div className="cs-note">📌 {s.note}</div>}
                    </td>
                    <td><button className="btn btn-ghost btn-sm" onClick={() => open(kind, s)} aria-label={`Edit ${kind === 'workshop' ? 'workshop' : 'case review'} ${n}`}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={!!draft} wide title={draft?.isNew ? `New ${draft.kind === 'workshop' ? 'workshop' : 'case review'} · ${cohort.label}` : 'Edit session'}
        onClose={() => setDraft(null)}
        actions={<>
          {draft && !draft.isNew && (
            <button className={'btn btn-sm ' + (confirmDelete ? 'btn-danger' : 'btn-ghost')} onClick={() => void remove()} disabled={busy} style={{ marginRight: 'auto' }}>
              {confirmDelete ? 'Delete for good?' : 'Delete'}
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={() => void submit()} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>}>
        {draft && <>
          {problems.length > 0 && <div className="alert alert-warn" role="alert">{problems.join(' ')}</div>}
          <div className="fields three cs-fields">
            <div className="field">
              <label htmlFor="cs-kind">Type</label>
              <select id="cs-kind" value={draft.kind} onChange={e => set$({ kind: e.target.value as SessionKind })}>
                <option value="workshop">Workshop</option>
                <option value="case">Case review</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cs-date">Date</label>
              <input id="cs-date" type="date" value={draft.date} min={cohort.start} max={cohort.end} onChange={e => set$({ date: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cs-where">Where</label>
              <select id="cs-where" value={draft.format} onChange={e => set$({ format: e.target.value as Draft['format'] })}>
                <option value="in-person">📍 In person</option>
                <option value="zoom">💻 Zoom</option>
              </select>
            </div>
          </div>
          <div className="fields two">
            <div className="field">
              <label htmlFor="cs-time">Time</label>
              <input id="cs-time" value={draft.time} placeholder="5:30–9:00 PM" onChange={e => set$({ time: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cs-title">Title</label>
              <input id="cs-title" value={draft.title} placeholder={draft.kind === 'workshop' ? 'e.g. cupping, moxa and ear acupuncture' : 'Case review discussion'} onChange={e => set$({ title: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="cs-topics">Syllabus topics <span className="cs-hint">one per line; start a line with “- ” for a sub-point</span></label>
            <textarea id="cs-topics" rows={6} value={draft.topics} onChange={e => set$({ topics: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="cs-note">Update note <span className="cs-hint">shown highlighted on the public page (room change, speaker…)</span></label>
            <textarea id="cs-note" rows={2} value={draft.note} onChange={e => set$({ note: e.target.value })} />
          </div>
          <label className="cs-check"><input type="checkbox" checked={draft.cancelled} onChange={e => set$({ cancelled: e.target.checked })} /> Mark as cancelled <span className="muted">— stays on the calendar marked “Cancelled”, and counts toward no one's hours</span></label>
        </>}
      </Dialog>

      <Dialog open={!!newYear} title={`Add ${nextCohort(cohorts, today).label}`} onClose={() => setNewYear(null)}
        actions={<>
          <button className="btn btn-ghost btn-sm" onClick={() => setNewYear(null)}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={() => void addYear()} disabled={busy}>{busy ? 'Saving…' : 'Add year'}</button>
        </>}>
        <p>A new program year, July 1 – June 30. The public page switches to it on its first day; earlier years stay in its Year menu.</p>
        <label className="cs-check"><input type="checkbox" checked={!!newYear?.copy} onChange={e => setNewYear({ copy: e.target.checked })} /> Start from {cohorts[0]?.label}'s sessions <span className="muted">— same titles and topics, dates moved one year later; check each date</span></label>
      </Dialog>
    </section>
    <AcademicCard cohort={cohort} today={today} busy={busy} onSave={next => save(next)} />
    </>
  );
}

// Academic Day & Case Conferences: Zoom talks, usually the 1st and 2nd Thursdays but not always.
// Until a schedule is saved, the 1st and 2nd Thursdays stand in as placeholders. Edit the rows,
// add or remove dates, then Save; attendance is ticked in Hours & Attendance. A talk that won't
// happen is removed (no Cancelled box: optional talks just drop off the calendar).
interface AdRow { id: string; date: string; time: string; talk: TalkType; title: string; speaker: string }
const toRows = (c: Cohort): AdRow[] => academicSessions(c).filter(s => !s.cancelled)
  .map(s => ({ id: s.id!, date: s.date, time: s.time, talk: s.talk ?? 'academic', title: s.title, speaker: s.speaker ?? '' }));

function AcademicCard({ cohort, today, busy, onSave }: { cohort: Cohort; today: string; busy: boolean; onSave: (c: Cohort) => Promise<boolean> }) {
  const [rows, setRows] = useState<AdRow[]>(() => toRows(cohort));
  const [problems, setProblems] = useState<string[]>([]);
  useEffect(() => { setRows(toRows(cohort)); setProblems([]); }, [cohort]);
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
    else if (rows.some(r => r.date < cohort.start || r.date > cohort.end)) p.push(`Dates must be within ${cohort.label} (${cohort.start} to ${cohort.end}).`);
    if (rows.some(r => !r.time.trim())) p.push('Every row needs a time.');
    setProblems(p);
    if (p.length) return;
    const academic: CohortSession[] = [...rows].sort((a, b) => a.date.localeCompare(b.date)).map(r => ({
      id: r.id, date: r.date, time: r.time.trim(), format: 'zoom', talk: r.talk, title: r.title.trim(), ...(r.speaker.trim() ? { speaker: r.speaker.trim() } : {}),
    }));
    await onSave({ ...cohort, academic });
  }

  return (
    <section className="card" aria-labelledby="ad-h">
      <div className="card-head"><span aria-hidden>🎤</span><div>
        <div className="card-title" id="ad-h">{ACADEMIC_DAY.title}</div>
        <div className="card-sub">Zoom talks · optional each time, at least {ACADEMIC_DAY.minimum} during the year · attendance is ticked in Hours &amp; Attendance</div></div>
        <div className="card-head-actions">
          <button className="btn btn-ghost btn-sm" onClick={add} disabled={busy}>+ Add date</button>
        </div>
      </div>
      <div className="card-body">
        {placeholder && <div className="alert alert-info">Placeholder dates: the 1st and 2nd Thursdays. Change them to the real schedule, add dates, or remove any with × (a talk that won't happen), then Save. Pick Academic Day or Case Conference for each; talk title and speaker can be filled in later.</div>}
        {problems.length > 0 && <div className="alert alert-warn" role="alert">{problems.join(' ')}</div>}
        <div className="hrs-wrap">
          <table className="hrs-table ad-table" aria-label={`Academic Day talks ${cohort.label}`}>
            <thead><tr><th>Date</th><th>Time</th><th>Type</th><th>Talk title</th><th>Speaker</th><th aria-label="Remove" /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={r.date && r.date < today ? 'past' : ''}>
                  <td data-label="Date"><input type="date" id={`ad-date-${r.id}`} aria-label={`Date, row ${i + 1}`} value={r.date} min={cohort.start} max={cohort.end} onChange={e => put(r.id, { date: e.target.value })} /></td>
                  <td data-label="Time"><input aria-label={`Time, row ${i + 1}`} value={r.time} onChange={e => put(r.id, { time: e.target.value })} /></td>
                  <td data-label="Type">
                    <select aria-label={`Type, row ${i + 1}`} value={r.talk} onChange={e => put(r.id, { talk: e.target.value as TalkType })}>
                      {(Object.keys(TALK_LABEL) as TalkType[]).map(t => <option key={t} value={t}>{TALK_LABEL[t]}</option>)}
                    </select>
                  </td>
                  <td data-label="Talk title"><input aria-label={`Talk title, row ${i + 1}`} value={r.title} placeholder="Talk title" onChange={e => put(r.id, { title: e.target.value })} /></td>
                  <td data-label="Speaker"><input aria-label={`Speaker, row ${i + 1}`} value={r.speaker} placeholder="Speaker" onChange={e => put(r.id, { speaker: e.target.value })} /></td>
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
