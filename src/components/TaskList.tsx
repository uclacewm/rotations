// Task rows shared by the Home and Visiting Rotators panels.
import '../styles/tasks.css';
import { openPanel } from '../lib/plannerNav';
import type { BoxFolders } from '../lib/recordings';
import { fmtDue, urgency, type Task, type TaskState } from '../lib/tasks';

export function TaskList({ tasks, state, today, onToggle, label, showRotator = true, folders, open }: {
  tasks: Task[]; state: TaskState; today: string; onToggle: (id: string, done: boolean) => void; label: string; showRotator?: boolean;
  /** Box folder links for Zoom recording tasks */
  folders?: BoxFolders;
  /** Home: the page where each task gets done, shown as an "Open" button */
  open?: (t: Task) => { panel: string; label: string } | null;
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
            {t.folder && folders?.[t.folder] && <a className="task-box" href={folders[t.folder]} target="_blank" rel="noreferrer">📁 Box ↗</a>}
            {(() => { const o = open?.(t); return o && <button className="btn btn-ghost btn-sm task-open" onClick={() => openPanel({ panel: o.panel })}
              aria-label={`Open ${o.label}: ${t.label} · ${t.rotName}`}>{o.label} →</button>; })()}
            <span className="task-due">{fmtDue(t.due)}</span>
          </li>
        );
      })}
    </ul>
  );
}
