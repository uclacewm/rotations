// Checklist (panel id "planning"): coordinator tasks for the next two weeks, later ones and completed ones.
// Tasks are generated from rotator dates in src/lib/tasks.ts.
import { useMemo } from 'react';
import { todayISO } from '../lib/rotators';
import { recordingTasks } from '../lib/recordings';
import { bucketTasks, planningTasks, type TaskGroup } from '../lib/tasks';
import { useBoxFolders } from '../lib/useBoxFolders';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { useRotatorData } from '../lib/useRotatorData';
import { useTaskState } from '../lib/useTaskState';
import { TaskList } from './TaskList';

export function PlanningPanel() {
  const { rotators, error: loadErr } = useRotatorData();
  const { state, error: saveErr, toggle } = useTaskState();
  const today = todayISO();
  const { cohorts, loaded: sessionsLoaded } = useCherngCohorts();
  const { folders } = useBoxFolders();
  // Rotator tasks, plus uploading each Zoom recording to Box before Zoom deletes it (90 days)
  const tasks = useMemo(() => [...planningTasks(rotators ?? [], today), ...(sessionsLoaded ? recordingTasks(cohorts, today) : [])]
    .sort((a, b) => a.due.localeCompare(b.due)), [rotators, cohorts, sessionsLoaded, today]);
  const b = useMemo(() => bucketTasks(tasks, state ?? {}, today), [tasks, state, today]);
  const err = loadErr || saveErr;
  const onToggle = (id: string, done: boolean) => void toggle(id, done);

  if (rotators === null || state === null) return <div className="panel-body tasks"><div className="empty">Loading…</div></div>;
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
