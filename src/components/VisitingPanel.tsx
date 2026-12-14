// Visiting onboarding: one card per visiting rotator, folded to its next step; open it for the
// Box folder link, notes and every step of the onboarding procedure (src/data/visiting.ts) with
// its status (to do, waiting on someone else, done, not needed) and how to do it.
// Logic: src/lib/visiting.ts.
import { useEffect, useMemo, useState } from 'react';
import { openPanel } from '../lib/plannerNav';
import { todayISO } from '../lib/rotators';
import { fmtDate } from '../lib/rotatorList';
import { fmtDue, urgency, type Task, type TaskState } from '../lib/tasks';
import { useRotatorData } from '../lib/useRotatorData';
import { useTaskState } from '../lib/useTaskState';
import { useVisitingInfo } from '../lib/useVisitingInfo';
import { stepHow, stepStatus, visitingCards, type StepStatus, type VisitingCard, type VisitingInfo } from '../lib/visiting';

const STATUS_LABEL: Record<StepStatus, string> = { todo: 'To do', waiting: 'Waiting on others', done: 'Done', skipped: 'Not needed' };

export function VisitingPanel() {
  const { rotators, error: loadErr } = useRotatorData();
  const { state, error: saveErr, toggle } = useTaskState();
  const { info, error: infoErr, update } = useVisitingInfo();
  const today = todayISO();
  const cards = useMemo(() => (state && info ? visitingCards(rotators ?? [], state, info, today) : []), [rotators, state, info, today]);
  const err = loadErr || saveErr || infoErr;

  if (rotators === null || state === null || info === null) return <div className="panel-body tasks"><div className="empty">Loading…</div></div>;

  async function setStatus(id: string, s: StepStatus) {
    const mark = s === 'waiting' || s === 'skipped' ? s : undefined;
    if (info!.steps[id] !== mark) {
      await update(i => {
        const steps = { ...i.steps };
        if (mark) steps[id] = mark; else delete steps[id];
        return { ...i, steps };
      });
    }
    const done = s === 'done';
    if (!!state![id] !== done) await toggle(id, done);
  }

  return (
    <div className="panel-body tasks">
      {err && <div className="alert alert-warn" role="alert">{err}</div>}
      <p className="vis-intro">
        Each step follows the visiting rotator onboarding procedure; “Template N” is that procedure’s email template.
        Due dates count back from the start date. Mark a step <strong>Waiting on others</strong> while it’s with GME, the rotator or another
        office (it leaves Home’s To do), or <strong>Not needed</strong> if it doesn’t apply.
      </p>
      {!cards.length && (
        <div className="card"><div className="card-body"><div className="empty">
          No visiting rotators. Add one with type <strong>Visiting</strong> on the Rotators page.{' '}
          <button className="btn btn-ghost btn-sm" onClick={() => openPanel({ panel: 'rotators' })}>Open Rotators →</button>
        </div></div></div>
      )}
      {cards.map(c => <VisitorCard key={String(c.rotator.id)} c={c} state={state} info={info} today={today} onStatus={setStatus} onUpdate={update} />)}
    </div>
  );
}

function VisitorCard({ c, state, info, today, onStatus, onUpdate }: {
  c: VisitingCard; state: TaskState; info: VisitingInfo; today: string;
  onStatus: (id: string, s: StepStatus) => Promise<void>;
  onUpdate: (change: (i: VisitingInfo) => VisitingInfo) => Promise<boolean>;
}) {
  const r = c.rotator, id = String(r.id);
  const pct = c.total ? Math.round((c.done / c.total) * 100) : 0;
  const saved = info.rotators[id] ?? {};
  const [box, setBox] = useState(saved.box ?? '');
  const [notes, setNotes] = useState(saved.notes ?? '');
  const [boxErr, setBoxErr] = useState('');
  useEffect(() => { setBox(saved.box ?? ''); setNotes(saved.notes ?? ''); }, [saved.box, saved.notes]);
  const save = (field: 'box' | 'notes', value: string) => onUpdate(i => ({ ...i, rotators: { ...i.rotators, [id]: { ...i.rotators[id], [field]: value.trim() || undefined } } }));
  function saveBox() {
    const v = box.trim();
    if (v && !/^https:\/\//.test(v)) { setBoxErr('Use a link starting with https://'); return; }
    setBoxErr('');
    if (v !== (saved.box ?? '')) void save('box', v);
  }

  const summary = c.finished ? 'Rotation finished'
    : c.next ? <>Next: {c.next.label} · <span className={c.next.due < today ? 'vis-late' : ''}>due {fmtDue(c.next.due)}</span></>
      : c.waiting ? 'Only waiting on others' : 'All steps done';
  return (
    <details className="card task-section vis-card">
      <summary className="card-head"><span aria-hidden>🧑‍⚕️</span>
        <div className="vis-who">
          <div className="card-title">{r.name}{r.degree && <span className="rot-degree">, {r.degree}</span>}</div>
          <div className="card-sub">{fmtDate(r.start)}{r.end && ` → ${fmtDate(r.end)}`}{r.affil && ` · ${r.affil}`}</div>
          <div className="vis-next">{summary}
            {c.overdue > 0 && !c.finished && <span className="vis-chip late">{c.overdue} overdue</span>}
            {c.waiting > 0 && <span className="vis-chip">{c.waiting} waiting</span>}
          </div>
        </div>
        <div className="vis-progress">
          <div className={'vis-count' + (pct === 100 ? ' complete' : '')}>{c.done}/{c.total} done</div>
          <div className="vis-bar" role="progressbar" aria-label={`${r.name} onboarding`} aria-valuenow={c.done} aria-valuemin={0} aria-valuemax={c.total}>
            <div style={{ width: pct + '%' }} className={pct === 100 ? 'complete' : ''} />
          </div>
        </div>
      </summary>
      <div className="card-body vis-info">
        <label>
          <span>Box folder</span>
          <span className="vis-box">
            <input type="url" value={box} placeholder="https://…" onChange={e => setBox(e.target.value)} onBlur={saveBox}
              onKeyDown={e => { if (e.key === 'Enter') saveBox(); }} aria-label={`Box folder link: ${r.name}`} />
            {saved.box && <a href={saved.box} target="_blank" rel="noreferrer">📁 Open ↗</a>}
          </span>
          {boxErr && <span className="eval-warn">{boxErr}</span>}
        </label>
        <label>
          <span>Notes</span>
          <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. AA requested 3/2, waiting on the Dean’s Office"
            onBlur={() => { if (notes.trim() !== (saved.notes ?? '')) void save('notes', notes); }} aria-label={`Notes: ${r.name}`} />
        </label>
      </div>
      {c.phases.map(g => (
        <div key={g.label}>
          <div className="task-subhead">{g.label}</div>
          <ul className="task-list" aria-label={`${r.name}: ${g.label}`}>
            {g.tasks.map(t => <StepRow key={t.id} t={t} status={stepStatus(t.id, state, info)} how={stepHow(t.id, r.id)} today={today} onStatus={onStatus} />)}
          </ul>
        </div>
      ))}
    </details>
  );
}

function StepRow({ t, status, how, today, onStatus }: { t: Task; status: StepStatus; how: string; today: string; onStatus: (id: string, s: StepStatus) => Promise<void> }) {
  const closed = status === 'done' || status === 'skipped';
  const u = closed ? 'done' : urgency(t.due, false, today);
  return (
    <li className={`task-row vis-step u-${u} s-${status}`}>
      <input type="checkbox" id={'task-' + t.id} checked={closed} onChange={e => void onStatus(t.id, e.target.checked ? 'done' : 'todo')} />
      <div className="task-label">
        <label htmlFor={'task-' + t.id}>{u === 'overdue' && status !== 'waiting' && <span className="task-flag" aria-label="Overdue">⚠️ </span>}{t.label}</label>
        {how && <details className="vis-how"><summary>How</summary><p>{how}</p></details>}
      </div>
      <select value={status} onChange={e => void onStatus(t.id, e.target.value as StepStatus)} aria-label={`Status: ${t.label}`}>
        {(Object.keys(STATUS_LABEL) as StepStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <span className="task-due">{fmtDue(t.due)}</span>
    </li>
  );
}
