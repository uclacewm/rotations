// Rotators page: who finishes in a week and the CSV to import into Qualtrics.
// Logic lives in src/lib/evaluations.ts.
import { useMemo, useState } from 'react';
import { evaluationCsv, finishingInWeek } from '../lib/evaluations';
import { fmtDate } from '../lib/rotatorList';
import type { Rotator, SchedEntry } from '../lib/rotators';
import { addDays, mondayOf, weekOptionLabel } from '../lib/weekly';

export function EvaluationsCard({ rotators, history, today }: { rotators: Rotator[]; history: SchedEntry[]; today: string }) {
  const [monday, setMonday] = useState(() => mondayOf(today));
  const rows = useMemo(() => finishingInWeek(monday, rotators, history), [monday, rotators, history]);
  const ready = rows.filter(r => r.email);
  const label = weekOptionLabel(monday);
  // Folded unless someone finishes this week (the weekly action), so it stays out of the way.
  // null until the coordinator toggles it: then it follows whether anyone finishes this week (once rotators load).
  const [toggled, setToggled] = useState<boolean | null>(null);
  const thisWeek = useMemo(() => finishingInWeek(mondayOf(today), rotators, history).length, [today, rotators, history]);
  const open = toggled ?? thisWeek > 0;
  const summary = rows.length ? `${rows.length} finishing ${monday === mondayOf(today) ? 'this week' : label}` : 'Nobody finishing this week';

  function download() {
    const blob = new Blob([evaluationCsv(ready)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `evaluations-${monday}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <section className="card" aria-labelledby="rot-eval-h">
      <div className="card-head">
        <button className="card-toggle-inline" aria-expanded={open} aria-controls="rot-eval-body" onClick={() => setToggled(!open)}>
          <span aria-hidden>📋</span>
          <div><div className="card-title" id="rot-eval-h">Evaluations</div>
            <div className="card-sub">{summary} · CSV for the Qualtrics mailing list</div></div>
          <span className="toggle-arrow" aria-hidden>{open ? '▾' : '▸'}</span>
        </button>
        {open && <div className="card-head-actions month-nav">
          <button className="btn btn-ghost btn-sm" onClick={() => setMonday(addDays(monday, -7))} aria-label="Previous week">‹</button>
          <span className="month-label" aria-live="polite">{label}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonday(addDays(monday, 7))} aria-label="Next week">›</button>
        </div>}
      </div>
      {open && <div className="card-body" id="rot-eval-body">
        {rows.length === 0 ? <div className="empty">Nobody finishes this week.</div> : (
          <ul className="eval-list" aria-label="Finishing this week">
            {rows.map(r => (
              <li key={String(r.rotator.id)}>
                <div><strong>{r.rotator.name}</strong> <span className="muted">· {r.type} · last day {fmtDate(r.end)}</span></div>
                <div className="eval-preceptors">
                  {r.preceptors.length ? r.preceptors.join(', ') : <span className="muted">No preceptors yet</span>}
                  {r.source === 'draft' && <span className="eval-warn"> · from a draft schedule (not approved)</span>}
                  {r.source === 'none' && <span className="eval-warn"> · no saved schedule</span>}
                </div>
                {!r.email && <div className="eval-warn">⚠ No email, so left out of the file. Add one with Edit.</div>}
              </li>
            ))}
          </ul>
        )}
        <div className="eval-actions">
          <button className="btn btn-primary btn-sm" onClick={download} disabled={!ready.length}>
            Download CSV{ready.length ? ` (${ready.length})` : ''}
          </button>
          <span className="hint">Import into Qualtrics: Contacts → “EWM rotator evaluations” → Import contacts. Then send with an individual link on the last clinical day.</span>
        </div>
      </div>}
    </section>
  );
}
