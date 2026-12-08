// Availability page, leave section: upload the monthly faculty calendar (PDF, agenda view)
// or add leave by hand. Leave hides providers in the Draft Schedule dropdowns and shows on
// the week view. The page loads and saves the list; logic lives in src/lib/leave.ts.
import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import '../styles/emails.css';
import '../styles/leave.css';
import { allProviderNames, buildProviderIndex } from '../lib/availability';
import { SCHEDULE } from '../lib/providers';
import { addLeave, leaveRange, parseLeaveText, removeLeave, splitLeave, type LeaveEntry, type LeaveHalf } from '../lib/leave';
import { todayISO } from '../lib/rotators';
import { pdfText } from '../lib/pdfText';

const HALF_LABEL: Record<LeaveHalf, string> = { both: 'All day', am: 'AM', pm: 'PM' };
const fmt = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

type Status = { kind: '' | 'busy' | 'ok' | 'warn'; text: string };

/** Saves a change to the shared leave list and returns the new list (throws on failure). */
export type LeaveSave = (change: (l: LeaveEntry[]) => LeaveEntry[]) => Promise<LeaveEntry[]>;

export function LeaveSection({ list, loadError, onSave }: { list: LeaveEntry[] | null; loadError: string; onSave: LeaveSave }) {
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });
  const [drag, setDrag] = useState(false);
  const names = useMemo(() => allProviderNames(buildProviderIndex(SCHEDULE)), []);

  async function save(change: (l: LeaveEntry[]) => LeaveEntry[], done?: (next: LeaveEntry[]) => void) {
    try {
      const next = await onSave(change);
      done?.(next);
    } catch (e) {
      setStatus({ kind: 'warn', text: 'Could not save leave: ' + (e as Error).message });
    }
  }

  async function readPdf(file: File | undefined) {
    if (!file) return;
    setStatus({ kind: 'busy', text: 'Reading PDF…' });
    try {
      const entries = parseLeaveText(await pdfText(file));
      if (!entries.length) {
        setStatus({ kind: 'warn', text: 'No leave entries found. Print the calendar in agenda view, or add leave by hand below.' });
        return;
      }
      let added = 0;
      await save(l => { const r = addLeave(l, entries); added = r.added; return r.list; },
        () => setStatus({ kind: 'ok', text: `✓ Read ${file.name}: ${added} new leave ${added === 1 ? 'entry' : 'entries'} added (${entries.length - added} already listed).` }));
    } catch (e) {
      setStatus({ kind: 'warn', text: (e as Error).message || 'Could not read the PDF.' });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDrag(false);
    void readPdf(e.dataTransfer.files[0]);
  }

  const today = todayISO();
  const { upcoming, past } = useMemo(() => splitLeave(list ?? [], today), [list, today]);

  return (
    <section className="card leave" aria-labelledby="lv-up-h">
      <div className="card-head"><span aria-hidden>🏖️</span><div>
        <div className="card-title" id="lv-up-h">Faculty leave</div>
        <div className="card-sub">Upload the monthly calendar PDF, or enter dates yourself. Providers on leave are hidden from the Draft Schedule dropdowns for that half-day.</div></div></div>
      <div className="card-body lv-body">
        {loadError && <div className="leave-status warn lv-wide" role="status">Could not load leave: {loadError}</div>}
        <div className="lv-add">
          <label className={'drop-zone' + (drag ? ' over' : '')}
            onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
            <input type="file" accept=".pdf,application/pdf" aria-label="Upload leave calendar PDF"
              onChange={e => { void readPdf(e.target.files?.[0]); e.target.value = ''; }} />
            <span className="drop-icon" aria-hidden>📋</span>
            <span className="drop-text">
              <span className="drop-label">Drop the monthly calendar PDF here, or click to choose it</span>
              <span className="drop-sub">Print it in <strong>detailed agenda view</strong>; “Name - Out” entries are read automatically.</span>
            </span>
          </label>
          {status.text && <div className={'leave-status ' + status.kind} role="status">{status.text}</div>}
          <ManualAdd names={names} onAdd={entries => save(l => addLeave(l, entries).list)} />
        </div>
        <div className="lv-upcoming" aria-labelledby="lv-list-h">
          <div className="lv-upcoming-head">
            <span id="lv-list-h">Upcoming leave</span>
            <span className="muted">{list === null ? 'Loading…' : `${upcoming.length} upcoming · ${past.length} past`}</span>
          </div>
          {list !== null && !upcoming.length && <div className="muted lv-none">No upcoming leave.</div>}
          <LeaveList entries={upcoming} first={5} onRemove={e => save(l => removeLeave(l, e))} />
          {past.length > 0 && (
            <details className="leave-past">
              <summary>Past leave ({past.length})</summary>
              <LeaveList entries={past} onRemove={e => save(l => removeLeave(l, e))} />
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

function LeaveList({ entries, onRemove, first }: { entries: LeaveEntry[]; onRemove: (e: LeaveEntry) => void; first?: number }) {
  const [all, setAll] = useState(false);
  if (!entries.length) return null;
  const shown = all || !first ? entries : entries.slice(0, first);
  return (
    <>
      <ul className="leave-list" aria-label="Leave entries">
        {shown.map(e => (
          <li key={`${e.name}|${e.date}|${e.half}`}>
            <span className="lv-date">{fmt(e.date)}</span>
            <span className="lv-name">{e.name}</span>
            <span className={'lv-half h-' + e.half}>{HALF_LABEL[e.half]}</span>
            <button className="icon-btn" onClick={() => onRemove(e)} aria-label={`Remove ${e.name} ${fmt(e.date)} ${HALF_LABEL[e.half]}`}>✕</button>
          </li>
        ))}
      </ul>
      {first && entries.length > first && (
        <button type="button" className="show-more" aria-expanded={all} onClick={() => setAll(a => !a)}>
          {all ? 'Show fewer' : `Show all ${entries.length} upcoming`}
        </button>
      )}
    </>
  );
}

function ManualAdd({ names, onAdd }: { names: string[]; onAdd: (e: LeaveEntry[]) => Promise<void> }) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [half, setHalf] = useState<LeaveHalf>('both');
  const [err, setErr] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (to && to < from) { setErr('“To” is before “From”.'); return; }
    const entries = leaveRange(name, from, to, half);
    if (!entries.length) { setErr('Pick a provider and a date.'); return; }
    setErr('');
    await onAdd(entries);
    setFrom(''); setTo('');
  }
  return (
    <details className="leave-manual">
      <summary>Add leave by hand</summary>
      <form onSubmit={e => void submit(e)} aria-label="Add leave">
        <div className="fields leave-fields">
          <div className="field">
            <label htmlFor="lv-name">Provider</label>
            <select id="lv-name" required value={name} onChange={e => setName(e.target.value)}>
              <option value="">— select —</option>
              {names.map(n => <option key={n}>{n}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="lv-from">From</label>
            <input id="lv-from" type="date" required value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="lv-to">To <span className="hint">(optional)</span></label>
            <input id="lv-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="lv-half">Half-day</label>
            <select id="lv-half" value={half} onChange={e => setHalf(e.target.value as LeaveHalf)}>
              <option value="both">All day</option>
              <option value="am">AM only</option>
              <option value="pm">PM only</option>
            </select>
          </div>
          <button className="btn btn-primary btn-sm">Add leave</button>
        </div>
        {err && <div className="leave-status warn" role="alert">{err}</div>}
      </form>
    </details>
  );
}
