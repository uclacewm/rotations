// Planner → Cherng Scholars: everything that is Cherng-only, in two tabs.
//  • Sessions: each program year's acupuncture workshops and case reviews (date, time, Zoom or
//    in person, title, syllabus topics, update note, cancelled). Saved to rot_docs
//    public/cherng_sessions, which the public #/cherngscholars page reads.
//  • Hours & Attendance: TrainingHoursPanel (including Academic Day & Case Conference attendance).
// The talks themselves are edited in their own panel (AcademicDayPanel), as they are open to everyone.
// Scholar records stay in Rotators and clinic days in Draft Schedule → Cherng Scholar (shared
// with every other rotator); this panel links there.
import { useMemo, useState } from 'react';
import '../styles/emails.css';
import '../styles/hours.css';
import * as api from '../lib/api';
import type { Cohort, CohortSession } from '../data/scholars';
import {
  cleanTitle, newSessionId, nextCohort, parseTopics, putSession, removeSession, sessionProblems, topicsText, type SessionKind,
} from '../lib/cherngSessions';
import { openPanel } from '../lib/plannerNav';
import { todayISO } from '../lib/rotators';
import { recordingTaskId, sessionKey, zoomDeletes } from '../lib/recordings';
import { monDay } from '../lib/tasks';
import { useBoxFolders } from '../lib/useBoxFolders';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { useTaskState } from '../lib/useTaskState';
import { BoxFolderLink } from './BoxFolderLink';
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
          <button className="btn-link" onClick={() => openPanel({ panel: 'schedule', tab: 'cherng' })}>Draft Schedule → Cherng Scholar</button>; talks in{' '}
          <button className="btn-link" onClick={() => openPanel({ panel: 'academic' })}>Academic Day &amp; Case Conferences</button>.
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
  const { state: ticks, error: tickErr, toggle } = useTaskState();
  const box = useBoxFolders();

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
        </div>
      </div>
      <div className="card-body">
        {error && <div className="alert alert-warn" role="alert">Could not load saved sessions: {error}</div>}
        {(err || tickErr) && <div className="alert alert-warn" role="alert">{err || tickErr}</div>}
        {loaded && !saved && !error && (
          <div className="alert alert-info">These are the dates built into the site. Your first save stores them in the shared database; from then on, edits here are what everyone sees.</div>
        )}
        {/* Left: references to open; right: adding to the table */}
        <div className="cs-toolbar">
          <a className="btn btn-ghost btn-sm" href={PUBLIC_URL} target="_blank" rel="noreferrer" title="The public page scholars see (no sign-in)">🌐 Training Calendar ↗</a>
          <BoxFolderLink kind="caseReviews" folders={box.folders} onSave={box.save} />
          <span className="cs-toolbar-gap" />
          <button className="btn btn-primary btn-sm" onClick={() => open('workshop')} disabled={busy}>+ Workshop</button>
          <button className="btn btn-primary btn-sm" onClick={() => open('case')} disabled={busy}>+ Case review</button>
        </div>
        {!rows.length ? <div className="empty">No sessions in {cohort.label} yet.</div> : (
          <div className="hrs-wrap">
            <table className="hrs-table cs-table" aria-label={`Sessions ${cohort.label}`}>
              <thead><tr><th>Date</th><th>Session</th><th>Time</th><th>Title</th><th title="Zoom recording uploaded to Box (Zoom deletes it after 90 days)">On Box</th><th aria-label="Edit" /></tr></thead>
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
                    <td data-label="On Box" className="cs-box">
                      {kind === 'case' && s.format === 'zoom' && !s.cancelled && s.date <= today && (() => {
                        const id = recordingTaskId(sessionKey(s, 'case'));
                        return <input type="checkbox" checked={!!ticks?.[id]} onChange={e => void toggle(id, e.target.checked)}
                          aria-label={`Recording uploaded to Box, case review ${n}`} title={`Zoom deletes it ${monDay(zoomDeletes(s.date))}`} />;
                      })()}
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
    </>
  );
}
