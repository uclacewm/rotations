// This Week (panel id "planning", formerly Checklist): the Planner's home page.
// Coordinator tasks for the next two weeks, who to send evaluations to, this week's rotators
// (approved schedules) and this week's talks and sessions; later and completed tasks fold below.
// Tasks come from src/lib/tasks.ts; the rest from src/lib/thisWeek.ts.
import { useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api';
import { openPanel } from '../lib/plannerNav';
import { recordingTasks } from '../lib/recordings';
import type { EvalSent } from '../lib/rotatorEmails';
import { todayISO } from '../lib/rotators';
import { bucketTasks, fmtDue, planningTasks, type TaskGroup } from '../lib/tasks';
import { evaluationsDue, weekEvents, withEvalSent, type WeekEvent } from '../lib/thisWeek';
import { useBoxFolders } from '../lib/useBoxFolders';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { useRotatorData } from '../lib/useRotatorData';
import { useTaskState } from '../lib/useTaskState';
import { approvedOnly, collectWeek, mondayOf, weekOptionLabel } from '../lib/weekly';
import { EvaluationsCard } from './EvaluationsCard';
import { TaskList } from './TaskList';
import { WeekCalendar } from './WeekCalendar';

export function PlanningPanel() {
  const { rotators, history, cherngMap, error: loadErr } = useRotatorData();
  const { state: saved, error: saveErr, toggle } = useTaskState();
  const today = todayISO();
  const monday = mondayOf(today);
  const { cohorts, loaded: sessionsLoaded } = useCherngCohorts();
  const { folders } = useBoxFolders();
  const [evalSent, setEvalSent] = useState<EvalSent | null>(null);
  const [evalErr, setEvalErr] = useState('');
  useEffect(() => {
    let live = true;
    api.loadEvalSent().then(s => { if (live) setEvalSent(s); }).catch(() => { if (live) setEvalSent({}); });
    return () => { live = false; };
  }, []);

  // Rotator tasks, plus uploading each Zoom recording to Box before Zoom deletes it (90 days)
  const tasks = useMemo(() => [...planningTasks(rotators ?? [], today), ...(sessionsLoaded ? recordingTasks(cohorts, today) : [])]
    .sort((a, b) => a.due.localeCompare(b.due)), [rotators, cohorts, sessionsLoaded, today]);
  // A sent evaluation (recorded here or on Rotator Emails) completes its reminder tasks.
  const state = useMemo(() => (saved && evalSent ? withEvalSent(saved, evalSent) : saved), [saved, evalSent]);
  const b = useMemo(() => bucketTasks(tasks, state ?? {}, today), [tasks, state, today]);
  const evals = useMemo(() => evaluationsDue(rotators ?? [], history, evalSent ?? {}, today), [rotators, history, evalSent, today]);
  const rows = useMemo(() => collectWeek(monday, rotators ?? [], approvedOnly(history), cherngMap), [monday, rotators, history, cherngMap]);
  const events = useMemo(() => weekEvents(cohorts, monday), [cohorts, monday]);
  const err = loadErr || saveErr || evalErr;
  const onToggle = (id: string, done: boolean) => void toggle(id, done);

  if (rotators === null || state === null || evalSent === null) return <div className="panel-body tasks"><div className="empty">Loading…</div></div>;
  return (
    <div className="panel-body tasks">
      {err && <div className="alert alert-warn" role="alert">{err}</div>}
      {!tasks.length && <div className="card"><div className="empty">No upcoming rotators. Add rotators on the Rotators page to see tasks here.</div></div>}
      {tasks.length > 0 && !b.upcoming.length && (
        <div className="card"><div className="empty">✓ Nothing due in the next two weeks.</div></div>
      )}
      {b.upcoming.map(g => g.label === 'Overdue'
        ? <Section key={g.label} group={g} icon="⚠️" overdue>{<TaskList tasks={g.tasks} state={state} today={today} onToggle={onToggle} folders={folders} label={g.label} />}</Section>
        : <Section key={g.label} group={g} icon="📅" open>{<TaskList tasks={g.tasks} state={state} today={today} onToggle={onToggle} folders={folders} label={g.label} />}</Section>)}

      <EvaluationsCard rows={evals} today={today} onSent={s => { setEvalSent(s); setEvalErr(''); }} onError={setEvalErr} />

      <section className="card" aria-labelledby="tw-rot-h">
        <div className="card-head"><span aria-hidden>👥</span><div>
          <div className="card-title" id="tw-rot-h">Rotators this week</div>
          <div className="card-sub">{weekOptionLabel(monday)} · from approved schedules</div></div>
          <div className="card-head-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => openPanel({ panel: 'weekly' })}>Next week’s email →</button>
          </div></div>
        <WeekCalendar week={monday} rows={rows} />
      </section>

      <section className="card" aria-labelledby="tw-talks-h">
        <div className="card-head"><span aria-hidden>🎤</span><div>
          <div className="card-title" id="tw-talks-h">Talks & sessions this week</div>
          <div className="card-sub">Academic Day, case conferences and Cherng Scholar sessions</div></div></div>
        <div className="card-body">
          {events.length === 0 ? <div className="empty">No talks or sessions this week.</div>
            : <ul className="tw-events" aria-label="Talks and sessions this week">{events.map(e => <EventRow key={e.date + e.kind} e={e} />)}</ul>}
        </div>
      </section>

      {b.laterCount > 0 && (
        <details className="card task-section">
          <summary className="card-head"><span aria-hidden>🗓</span><div>
            <div className="card-title">Later ({b.laterCount} tasks)</div>
            <div className="card-sub">Beyond the next 2 weeks</div></div></summary>
          {b.later.map(g => (
            <div key={g.label}>
              <div className="task-subhead">{g.label}</div>
              <TaskList tasks={g.tasks} state={state} today={today} onToggle={onToggle} folders={folders} label={g.label} />
            </div>
          ))}
        </details>
      )}
      {b.done.length > 0 && (
        <details className="card task-section">
          <summary className="card-head"><span aria-hidden>✅</span><div><div className="card-title">Completed ({b.done.length})</div></div></summary>
          <TaskList tasks={b.done} state={state} today={today} onToggle={onToggle} folders={folders} label="Completed" />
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

function Section({ group, icon, overdue, open, children }: { group: TaskGroup; icon: string; overdue?: boolean; open?: boolean; children: React.ReactNode }) {
  const sub = `${group.tasks.length} task${group.tasks.length > 1 ? 's' : ''}`;
  if (open) {
    return (
      <section className="card task-section" aria-label={group.label}>
        <div className="card-head"><span aria-hidden>{icon}</span><div>
          <div className="card-title">{group.label}</div><div className="card-sub">{sub}</div></div></div>
        {children}
      </section>
    );
  }
  return (
    <details className={'card task-section' + (overdue ? ' overdue' : '')}>
      <summary className="card-head"><span aria-hidden>{icon}</span><div>
        <div className="card-title">{group.label}</div><div className="card-sub">{sub}</div></div></summary>
      {children}
    </details>
  );
}
