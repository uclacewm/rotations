// Home (panel id "planning", formerly Checklist and This Week): the Planner's first page.
// Top to bottom, in time order: a one-line summary of the week; To do (open tasks due by Sunday,
// overdue first, each with a button to the page where it's done, then evaluations to send);
// Happening (rotators from approved schedules and talks, any week); then the folded task lists:
// Coming up (after this week) and Done. Tasks come from src/lib/tasks.ts; the rest from src/lib/home.ts.
import { useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api';
import { evaluationsDue, homeSummary, homeTasks, taskPanel, weekEvents, weekHeading, withEvalSent, type WeekEvent } from '../lib/home';
import { openPanel } from '../lib/plannerNav';
import { recordingTasks } from '../lib/recordings';
import type { EvalSent } from '../lib/rotatorEmails';
import { todayISO } from '../lib/rotators';
import { fmtDue, monDay, planningTasks } from '../lib/tasks';
import { useBoxFolders } from '../lib/useBoxFolders';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { useRotatorData } from '../lib/useRotatorData';
import { useTaskState } from '../lib/useTaskState';
import { useVisitingInfo } from '../lib/useVisitingInfo';
import { waitingIds, withSkipped } from '../lib/visiting';
import { addDays, approvedOnly, collectWeek, mondayOf } from '../lib/weekly';
import { EvaluationsList } from './EvaluationsList';
import { TaskList } from './TaskList';
import { WeekCalendar } from './WeekCalendar';

const INTRO_KEY = 'rot-home-intro-hidden';

export function HomePanel() {
  const { rotators, history, cherngMap, error: loadErr } = useRotatorData();
  const { state: saved, error: saveErr, toggle } = useTaskState();
  const today = todayISO();
  const monday = mondayOf(today);
  const [week, setWeek] = useState(monday);
  const { cohorts, loaded: sessionsLoaded } = useCherngCohorts();
  const { folders } = useBoxFolders();
  const { info: visiting } = useVisitingInfo();
  const [evalSent, setEvalSent] = useState<EvalSent | null>(null);
  const [evalErr, setEvalErr] = useState('');
  const [intro, setIntro] = useState(() => { try { return !localStorage.getItem(INTRO_KEY); } catch { return true; } });
  useEffect(() => {
    let live = true;
    api.loadEvalSent().then(s => { if (live) setEvalSent(s); }).catch(() => { if (live) setEvalSent({}); });
    return () => { live = false; };
  }, []);

  // Rotator tasks, plus uploading each Zoom recording to Box before Zoom deletes it (90 days)
  const tasks = useMemo(() => [...planningTasks(rotators ?? [], today), ...(sessionsLoaded ? recordingTasks(cohorts, today) : [])]
    .sort((a, b) => a.due.localeCompare(b.due)), [rotators, cohorts, sessionsLoaded, today]);
  // A sent evaluation (recorded here or on Rotator Emails) completes its reminder tasks.
  // Visiting steps marked not needed count as done; those waiting on someone else stay off To do.
  const state = useMemo(() => (saved && evalSent && visiting ? withSkipped(withEvalSent(saved, evalSent), visiting) : null), [saved, evalSent, visiting]);
  const waiting = useMemo(() => (saved && visiting ? waitingIds(saved, visiting) : new Set<string>()), [saved, visiting]);
  const evals = useMemo(() => evaluationsDue(rotators ?? [], history, evalSent ?? {}, today), [rotators, history, evalSent, today]);
  const h = useMemo(() => homeTasks(tasks.filter(t => !waiting.has(t.id)), state ?? {}, evals, today), [tasks, waiting, state, evals, today]);
  const rows = useMemo(() => collectWeek(week, rotators ?? [], approvedOnly(history), cherngMap), [week, rotators, history, cherngMap]);
  const events = useMemo(() => weekEvents(cohorts, week), [cohorts, week]);
  // The summary is always about this week, whichever week Happening shows.
  const nowCount = useMemo(() => ({
    rotators: collectWeek(monday, rotators ?? [], approvedOnly(history), cherngMap).length,
    events: weekEvents(cohorts, monday).filter(e => !e.cancelled).length,
  }), [monday, rotators, history, cherngMap, cohorts]);
  const err = loadErr || saveErr || evalErr;
  const onToggle = (id: string, done: boolean) => void toggle(id, done);
  const evalsToSend = evals.filter(r => !r.sent).length;
  const overdue = h.needs.filter(t => t.due < today).length;

  if (rotators === null || state === null || evalSent === null) return <div className="panel-body tasks"><div className="empty">Loading…</div></div>;
  const needsSub = [
    overdue && `${overdue} overdue`,
    h.needs.length - overdue && `${h.needs.length - overdue} due by Sunday`,
    evalsToSend && `${evalsToSend} evaluation${evalsToSend > 1 ? 's' : ''} to send`,
  ].filter(Boolean).join(' · ') || 'Nothing due this week';
  const hideIntro = () => { setIntro(false); try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* private mode */ } };

  return (
    <div className="panel-body tasks">
      <div className="home-head">
        <h2 className="home-week">Week of {monDay(monday)} – {monDay(addDays(monday, 4))}</h2>
        <div className="home-summary" aria-label="This week at a glance">{homeSummary(h.needs.length + evalsToSend, nowCount.rotators, nowCount.events)}</div>
      </div>
      {intro && (
        <div className="home-intro" role="note">
          <span><strong>New here?</strong> Tasks are worked out from each rotator’s dates; tick them off as you go. Each task’s button opens the page where it’s done.</span>
          <button className="btn btn-ghost btn-sm" onClick={() => openPanel({ panel: 'rules' })}>Open the Guide</button>
          <button className="btn btn-ghost btn-sm" onClick={hideIntro} aria-label="Hide this tip">✕</button>
        </div>
      )}
      {err && <div className="alert alert-warn" role="alert">{err}</div>}

      <section className="card task-section" aria-labelledby="home-todo-h">
        <div className="card-head"><span aria-hidden>📌</span><div>
          <div className="card-title" id="home-todo-h">To do</div>
          <div className="card-sub">{needsSub}</div></div></div>
        {h.needs.length > 0 && <TaskList tasks={h.needs} state={state} today={today} onToggle={onToggle} folders={folders} label="Tasks due" open={taskPanel} />}
        {!h.needs.length && !evals.length && (
          <div className="card-body"><div className="empty">{tasks.length
            ? '✓ All caught up. Nothing due by Sunday.'
            : 'No upcoming rotators. Add rotators on the Rotators page to see tasks here.'}</div></div>
        )}
        <EvaluationsList rows={evals} today={today} onSent={s => { setEvalSent(s); setEvalErr(''); }} onError={setEvalErr} />
      </section>

      <section className="card" aria-labelledby="home-happening-h">
        <div className="card-head"><span aria-hidden>👥</span><div>
          <div className="card-title" id="home-happening-h">Happening</div>
          <div className="card-sub">{weekHeading(week, today)}</div></div>
          <div className="card-head-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">‹</button>
            {week !== monday && <button className="btn btn-ghost btn-sm" onClick={() => setWeek(monday)}>This week</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week">›</button>
          </div></div>
        <div className="task-subhead">Rotators · from approved schedules</div>
        <WeekCalendar week={week} rows={rows} />
        <div className="task-subhead">Talks & sessions</div>
        <div className="card-body">
          {events.length === 0 ? <div className="empty">No talks or sessions {week === monday ? 'this' : 'that'} week.</div>
            : <ul className="tw-events" aria-label="Talks and sessions">{events.map(e => <EventRow key={e.date + e.kind} e={e} />)}</ul>}
        </div>
      </section>

      {h.comingUpCount > 0 && (
        <details className="card task-section">
          <summary className="card-head"><span aria-hidden>🗓</span><div>
            <div className="card-title">Coming up ({h.comingUpCount})</div>
            <div className="card-sub">Tasks after this week, by week</div></div></summary>
          {h.comingUp.map(g => (
            <div key={g.label}>
              <div className="task-subhead">{g.label}</div>
              <TaskList tasks={g.tasks} state={state} today={today} onToggle={onToggle} folders={folders} label={g.label} open={taskPanel} />
            </div>
          ))}
        </details>
      )}

      {h.done.length > 0 && (
        <details className="card task-section">
          <summary className="card-head"><span aria-hidden>✅</span><div>
            <div className="card-title">Done ({h.done.length})</div>
            <div className="card-sub">Untick one to put it back</div></div></summary>
          <TaskList tasks={h.done} state={state} today={today} onToggle={onToggle} folders={folders} label="Done" />
        </details>
      )}
    </div>
  );
}

function EventRow({ e }: { e: WeekEvent }) {
  const what = e.title ? `${e.kind}: ${e.title}` : `${e.kind} (no talk entered yet)`;
  return (
    <li>
      <span className="tw-when">{fmtDue(e.date)} · {e.time}</span>
      <span className={e.cancelled ? 'tw-cancelled' : ''}>
        {what}{e.speaker ? ` · ${e.speaker}` : ''}{e.format === 'zoom' ? ' · Zoom' : ' · In person'}
      </span>
      {e.cancelled && <span className="muted">Cancelled</span>}
      <button className="btn btn-ghost btn-sm" onClick={() => openPanel({ panel: e.panel })}>Open</button>
    </li>
  );
}
