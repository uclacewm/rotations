// Checklist rows shared by the Planning and Visiting Rotators panels.
import '../styles/tasks.css';
import { fmtDue, urgency, type Task, type TaskState } from '../lib/tasks';

export function TaskList({ tasks, state, today, onToggle, label, showRotator = true }: {
  tasks: Task[]; state: TaskState; today: string; onToggle: (id: string, done: boolean) => void; label: string; showRotator?: boolean;
}) {
  return (
    <ul className="task-list" aria-label={label}>
      {tasks.map(t => {
        const done = !!state[t.id];
        const u = urgency(t.due, done, today);
        return (
          <li key={t.id} className={'task-row u-' + u}>
            <input type="checkbox" id={'task-' + t.id} checked={done} onChange={e => onToggle(t.id, e.target.checked)} />
            <label htmlFor={'task-' + t.id} className="task-label">
              {u === 'overdue' && <span className="task-flag" aria-label="Overdue">⚠️ </span>}
              {t.label}{showRotator && <span className="task-rot"> · {t.rotName}</span>}
            </label>
            <span className="task-due">{fmtDue(t.due)}</span>
          </li>
        );
      })}
    </ul>
  );
}
