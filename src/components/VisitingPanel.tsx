// Visiting Rotators: GME onboarding checklist per visiting rotator (src/lib/tasks.ts).
import { useMemo } from 'react';
import { todayISO } from '../lib/rotators';
import { fmtDate } from '../lib/rotatorList';
import { visitingCards } from '../lib/tasks';
import { useRotatorData } from '../lib/useRotatorData';
import { useTaskState } from '../lib/useTaskState';
import { TaskList } from './TaskList';

export function VisitingPanel() {
  const { rotators, error: loadErr } = useRotatorData();
  const { state, error: saveErr, toggle } = useTaskState();
  const today = todayISO();
  const cards = useMemo(() => visitingCards(rotators ?? [], state ?? {}, today), [rotators, state, today]);
  const err = loadErr || saveErr;

  if (rotators === null || state === null) return <div className="panel-body tasks"><div className="empty">Loading…</div></div>;
  return (
    <div className="panel-body tasks">
      {err && <div className="alert alert-warn" role="alert">{err}</div>}
      {!cards.length && <div className="card"><div className="empty">No visiting rotators. Add a rotator with type <strong>Visiting</strong> on the Rotators page.</div></div>}
      {cards.map(c => {
        const r = c.rotator;
        const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
        return (
          <details key={String(r.id)} className="card task-section" open={!c.finished}>
            <summary className="card-head"><span aria-hidden>🏥</span>
              <div className="vis-who">
                <div className="card-title">{r.name}{r.degree && <span className="rot-degree">, {r.degree}</span>}</div>
                <div className="card-sub">{fmtDate(r.start)}{r.end && ` → ${fmtDate(r.end)}`}{r.affil && ` · ${r.affil}`}</div>
              </div>
              <div className="vis-progress">
                <div className={'vis-count' + (pct === 100 ? ' complete' : '')}>{c.done}/{c.total} done</div>
                <div className="vis-bar" role="progressbar" aria-label={`${r.name} onboarding`} aria-valuenow={c.done} aria-valuemin={0} aria-valuemax={c.total}>
                  <div style={{ width: pct + '%' }} className={pct === 100 ? 'complete' : ''} />
                </div>
              </div>
            </summary>
            {c.milestones.map(g => (
              <div key={g.label}>
                <div className="task-subhead">{g.label}{/week|month/.test(g.label) ? ' before start' : ''}</div>
                <TaskList tasks={g.tasks} state={state} today={today} onToggle={(id, d) => void toggle(id, d)} label={`${r.name}: ${g.label}`} showRotator={false} />
              </div>
            ))}
          </details>
        );
      })}
    </div>
  );
}
