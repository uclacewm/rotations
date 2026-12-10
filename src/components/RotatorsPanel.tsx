// Rotators: month calendar, add/edit/remove rotators. Logic lives in src/lib/rotatorList.ts.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import '../styles/emails.css';
import '../styles/rotators.css';
import * as api from '../lib/api';
import { cherngDefaultEnd, scholarInitials } from '../lib/cherngSchedule';
import { preceptorsFor } from '../lib/evaluations';
import { openPanel } from '../lib/plannerNav';
import type { EvalSent } from '../lib/rotatorEmails';
import { todayISO, type Rotator, type SchedEntry } from '../lib/rotators';
import {
  CAL_FILTERS, EMPTY_FORM, GME_STATUS, TYPE_OPTIONS, activeInMonth, addDate, blockedDates, durationLabel, fmtDate,
  fmtMonthDay, formErrors, formFromRotator, hasCoordinator, isCompleted, isVisiting, matchesSearch, monthGrid, preassignRows, programLabel,
  rotatorFromForm, seedEdit, typeKey, typeLabel, type BlockedDate, type CalFilter, type RotatorForm,
  type SessionDate,
} from '../lib/rotatorList';
import { useRotatorData } from '../lib/useRotatorData';
import { Dialog } from './Dialog';
import { EvaluationsCard } from './EvaluationsCard';
import { Toast, useToast } from './Toast';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RotatorsPanel() {
  const { rotators, seedIds, consolidated, toConsolidate, history: msHistory, cherngHistory, error, reload } = useRotatorData();
  const history = useMemo(() => [...msHistory, ...cherngHistory], [msHistory, cherngHistory]);
  const list = useMemo(() => rotators ?? [], [rotators]);
  const toast = useToast();
  const [evalSent, setEvalSent] = useState<EvalSent>({});
  const [editing, setEditing] = useState<Rotator | null>(null);
  const [removing, setRemoving] = useState<Rotator | null>(null);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [query, setQuery] = useState('');
  const [viewing, setViewing] = useState<Rotator | null>(null);

  useEffect(() => { api.loadEvalSent().then(setEvalSent).catch(() => { /* shown as not sent */ }); }, []);

  async function run(work: () => Promise<void>, ok: string) {
    setBusy(true);
    try { await work(); await reload(); toast.show(ok, 'success'); return true; }
    catch (e) { toast.show('Could not save: ' + (e as Error).message, 'error'); return false; }
    finally { setBusy(false); }
  }

  const add = (f: RotatorForm) => run(async () => { await api.saveRotator(rotatorFromForm(f, null, Date.now())); await api.refreshScholarCalendarQuietly(); }, `✓ ${f.name.trim()} added`);
  async function saveEdit(f: RotatorForm) {
    if (!editing) return;
    const r = seedIds.has(String(editing.id)) ? seedEdit(f, editing) : rotatorFromForm(f, editing, 0);
    if (await run(async () => { await api.saveRotator(r); await api.refreshScholarCalendarQuietly(); }, `✓ ${editing.name} saved`)) setEditing(null);
  }
  async function remove() {
    if (!removing) return;
    if (await run(async () => { await api.deleteRotator(removing.id); await api.refreshScholarCalendarQuietly(); }, `${removing.name} removed`)) setRemoving(null);
  }
  async function consolidate() {
    if (await run(async () => { await api.saveConsolidatedRotators(toConsolidate); await api.refreshScholarCalendarQuietly(); }, `✓ ${toConsolidate.length} rotators saved as planner records`)) setMoving(false);
  }
  async function clearEval(id: string) {
    try { setEvalSent(await api.clearEvalSentRemote(id)); }
    catch (e) { toast.show('Could not save: ' + (e as Error).message, 'error'); }
  }

  const today = todayISO();
  const byStart = (a: Rotator, b: Rotator) => (a.start || '').localeCompare(b.start || '');
  const shown = list.filter(r => matchesSearch(r, query));
  const active = shown.filter(r => !isCompleted(r, today)).sort(byStart);
  // Most recent first: the completed list is mostly searched for someone who just finished.
  const done = shown.filter(r => isCompleted(r, today)).sort((a, b) => byStart(b, a));
  const rowProps = (r: Rotator) => ({
    r, today, evalDate: evalSent[String(r.id)], onOpen: () => setViewing(r),
    onEdit: () => setEditing(r), onRemove: () => setRemoving(r), onClearEval: () => void clearEval(String(r.id)),
  });

  return (
    <div className="panel-body rotators">
      {error && <div className="alert alert-warn" role="alert">{error}</div>}
      {rotators !== null && !consolidated && !error && (
        <div className="alert alert-info consolidate" role="status">
          <div><strong>Some rotators still come from the master list,</strong> so their name, type and dates can't be edited here.
            Save them all as planner records once, and every field becomes editable.</div>
          <button className="btn btn-primary btn-sm" onClick={() => setMoving(true)} disabled={busy}>Save as planner records…</button>
        </div>
      )}
      {/* Folded cards first, so the top stays short; "Add a rotator" sits right above the list it adds to. */}
      <MonthCalendar rotators={list} today={today} />
      <EvaluationsCard rotators={list} history={history} today={today} />
      <AddRotator onAdd={add} busy={busy} />

      <section className="card" aria-labelledby="rot-list-h">
        <div className="card-head"><span aria-hidden>📋</span><div>
          <div className="card-title" id="rot-list-h">Rotators</div>
          <div className="card-sub">{rotators === null ? 'Loading…' : `${active.length} current or upcoming · ${done.length} completed`}</div></div>
          <div className="card-head-actions">
            <input type="search" className="rot-search" aria-label="Search rotators" placeholder="Search name, email, program…"
              value={query} onChange={e => setQuery(e.target.value)} />
          </div>
        </div>
        <div className="card-body">
          {rotators !== null && !list.length && <div className="empty">No rotators yet. Use “Add a rotator” above.</div>}
          {list.length > 0 && !shown.length && <div className="empty">No rotators match “{query}”.</div>}
          {(active.length > 0 || !query) && (
            <ul className="rot-list" aria-label="Active rotators">
              {active.map(r => <RotatorRow key={String(r.id)} {...rowProps(r)} />)}
            </ul>
          )}
          {done.length > 0 && (
            <details className="rot-done" open={!!query}>
              <summary>Completed ({done.length})</summary>
              <ul className="rot-list" aria-label="Completed rotators">
                {done.map(r => <RotatorRow key={String(r.id)} {...rowProps(r)} />)}
              </ul>
            </details>
          )}
        </div>
      </section>

      {viewing && (
        <RotatorDetails r={viewing} history={history} today={today} evalDate={evalSent[String(viewing.id)]}
          onEdit={() => { setEditing(viewing); setViewing(null); }} onClose={() => setViewing(null)} />
      )}
      {editing && (
        <EditRotator key={String(editing.id)} rotator={editing} fromSeed={seedIds.has(String(editing.id))} busy={busy}
          onSave={f => void saveEdit(f)} onClose={() => setEditing(null)} />
      )}
      <Dialog open={!!removing} title="Remove rotator?" onClose={() => setRemoving(null)}
        actions={<>
          <button className="btn btn-ghost btn-sm" onClick={() => setRemoving(null)}>Cancel</button>
          <button className="btn btn-danger btn-sm" onClick={() => void remove()} disabled={busy}>Remove</button>
        </>}>
        <p>Remove <strong>{removing?.name}</strong> from the rotator list for everyone?</p>
        <p className="muted">Saved schedules for this rotator are kept.</p>
      </Dialog>
      <Dialog open={moving} title="Save rotators as planner records?" onClose={() => setMoving(false)}
        actions={<>
          <button className="btn btn-ghost btn-sm" onClick={() => setMoving(false)}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={() => void consolidate()} disabled={busy}>Save {toConsolidate.length} rotators</button>
        </>}>
        <p>This saves all <strong>{toConsolidate.length}</strong> rotators shown here, including Cherng pre-assignments, as planner records for everyone. Nothing on screen changes.</p>
        <p className="muted">After this the planner stops reading the master list, and every field can be edited. The master list itself is kept unchanged.</p>
      </Dialog>
      <Toast {...toast.state} />
    </div>
  );
}

function RotatorRow({ r, today, evalDate, onOpen, onEdit, onRemove, onClearEval }: {
  r: Rotator; today: string; evalDate?: string; onOpen: () => void; onEdit: () => void; onRemove: () => void; onClearEval: () => void;
}) {
  const done = isCompleted(r, today);
  const blocks = blockedDates(r).length;
  const parts = [`${fmtDate(r.start)} → ${fmtDate(r.end)}`, programLabel(r), durationLabel(r)].filter(Boolean);
  return (
    <li className={'rot-row' + (done ? ' done' : '')}>
      <div className="rot-main">
        <div className="rot-name-line">
          <span className={`rot-tag t-${done ? 'done' : typeKey(r.type)}`}>{done ? 'Done' : typeLabel(r.type)}</span>
          <button className="rot-name rot-open" onClick={onOpen} aria-label={`Details for ${r.name}`}>
            {r.name}{r.degree && <span className="rot-degree">, {r.degree}</span>}
          </button>
        </div>
        <div className="rot-meta">
          {parts.join(' · ')}
          {blocks > 0 && <span className="rot-conflicts"> · ⛔ {blocks} conflict{blocks > 1 ? 's' : ''}</span>}
          {evalDate && (
            <button className="eval-chip" onClick={onClearEval} title="Evaluation email recorded as sent. Click to clear."
              aria-label={`Evaluation sent ${fmtDate(evalDate)}. Clear`}>✉ Eval sent {fmtDate(evalDate)} ×</button>
          )}
        </div>
      </div>
      <div className="rot-actions">
        <button className="btn btn-ghost btn-sm" onClick={onEdit} aria-label={`Edit ${r.name}`}>Edit</button>
        <button className="btn btn-ghost btn-sm" onClick={onRemove} aria-label={`Remove ${r.name}`}>Remove</button>
      </div>
    </li>
  );
}

function MonthCalendar({ rotators, today }: { rotators: Rotator[]; today: string }) {
  const [ym, setYm] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [filter, setFilter] = useState<CalFilter>('all');
  const nav = (dir: number) => setYm(({ y, m }) => { const n = m + dir; return { y: y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 }; });
  const cells = useMemo(() => monthGrid(ym.y, ym.m, rotators, filter), [ym, rotators, filter]);
  const legend = useMemo(() => activeInMonth(ym.y, ym.m, rotators), [ym, rotators]);
  const label = `${MONTH_NAMES[ym.m]} ${ym.y}`;
  const [open, setOpen] = useState(false);
  return (
    <section className="card" aria-labelledby="rot-cal-h">
      <div className="card-head">
        <button className="card-toggle-inline" aria-expanded={open} aria-controls="rot-cal-body" onClick={() => setOpen(o => !o)}>
          <span aria-hidden>📅</span>
          <div><div className="card-title" id="rot-cal-h">Monthly calendar</div>
            <div className="card-sub">Who is rotating each weekday</div></div>
          <span className="toggle-arrow" aria-hidden>{open ? '▾' : '▸'}</span>
        </button>
        {open && <div className="card-head-actions month-nav">
          <button className="btn btn-ghost btn-sm" onClick={() => nav(-1)} aria-label="Previous month">‹</button>
          <span className="month-label" aria-live="polite">{label}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => nav(1)} aria-label="Next month">›</button>
        </div>}
      </div>
      {open && <div id="rot-cal-body">
      <div className="cal-filters" role="group" aria-label="Show rotator type">
        {CAL_FILTERS.map(f => (
          <button key={f.id} className={'btn btn-sm ' + (filter === f.id ? 'btn-primary' : 'btn-ghost')}
            aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>
      <div className="table-wrap">
        <div className="month-grid" role="grid" aria-label={`Rotators, ${label}`}>
          {DOW.map(d => <div key={d} role="columnheader" className="mg-head">{d}</div>)}
          {cells.map((c, i) => c.iso === null ? <div key={i} className="mg-cell mg-out" aria-hidden /> : (
            <div key={c.iso} role="gridcell" aria-label={`${fmtMonthDay(c.iso)}${c.pills.length ? ': ' + c.pills.map(p => p.label).join(', ') : ''}`}
              className={'mg-cell' + (c.weekend ? ' mg-weekend' : '') + (c.iso === today ? ' mg-today' : '')}>
              <div className="mg-day">{c.day}</div>
              {c.weekend ? <div className="mg-closed">closed</div> : c.pills.map(p => (
                <div key={p.id} className={`mg-pill t-${p.type}`} title={p.title}>{p.label}{p.half && ` ⛔${p.half}`}</div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mg-legend">
        {legend.length === 0 ? <span className="muted">No rotators this month</span> : legend.map(r => (
          <span key={String(r.id)} className={`mg-legend-item t-${typeKey(r.type)}`}>
            <span className="mg-swatch" aria-hidden /> <strong>{r.name}</strong> {typeLabel(r.type)}
          </span>
        ))}
      </div>
      </div>}
    </section>
  );
}

function AddRotator({ onAdd, busy }: { onAdd: (f: RotatorForm) => Promise<boolean>; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<RotatorForm>(EMPTY_FORM);
  const [errs, setErrs] = useState<string[]>([]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er = formErrors(form);
    setErrs(er);
    if (er.length) return;
    if (await onAdd(form)) setForm(EMPTY_FORM);
  }
  return (
    <section className="card" aria-labelledby="rot-add-h">
      <button className="card-head card-toggle" aria-expanded={open} aria-controls="rot-add-body" onClick={() => setOpen(o => !o)}>
        <span aria-hidden>➕</span>
        <div><div className="card-title" id="rot-add-h">Add a rotator</div>
          <div className="card-sub">Enter a new rotator by hand</div></div>
        <span className="toggle-arrow" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <form id="rot-add-body" className="card-body" onSubmit={e => void submit(e)} aria-label="Add a rotator" noValidate>
          <RotatorFields form={form} setForm={setForm} idPrefix="add" />
          {errs.length > 0 && <div className="form-errors" role="alert">{errs.join(' ')}</div>}
          <div className="form-actions">
            <button className="btn btn-primary" disabled={busy}>Add rotator</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setForm(EMPTY_FORM); setErrs([]); }}>Clear</button>
          </div>
        </form>
      )}
    </section>
  );
}

function EditRotator({ rotator, fromSeed, busy, onSave, onClose }: {
  rotator: Rotator; fromSeed: boolean; busy: boolean; onSave: (f: RotatorForm) => void; onClose: () => void;
}) {
  const [form, setForm] = useState<RotatorForm>(() => formFromRotator(rotator));
  const [errs, setErrs] = useState<string[]>([]);
  function save() {
    const er = formErrors(form);
    setErrs(er);
    if (!er.length) onSave(form);
  }
  return (
    <Dialog open title={`Edit ${rotator.name}`} onClose={onClose} wide
      actions={<>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={busy}>Save</button>
      </>}>
      {fromSeed && <div className="seed-note">From the master list: name, type, dates and training details unlock once rotators are saved as planner records (button at the top of this page).</div>}
      <RotatorFields form={form} setForm={setForm} idPrefix="edit" locked={fromSeed} rotId={String(rotator.id)} />
      {errs.length > 0 && <div className="form-errors" role="alert">{errs.join(' ')}</div>}
    </Dialog>
  );
}

function RotatorFields({ form, setForm, idPrefix, locked, rotId }: {
  form: RotatorForm; setForm: (f: RotatorForm) => void; idPrefix: string; locked?: boolean;
  /** Set when editing a saved rotator (enables "Edit sessions in Schedule") */
  rotId?: string;
}) {
  const set = <K extends keyof RotatorForm>(k: K, v: RotatorForm[K]) => setForm(withCherngEnd(form, { ...form, [k]: v }));
  const id = (k: string) => `${idPrefix}-${k}`;
  const text = (k: 'name' | 'email' | 'degree' | 'trainingYear' | 'specialty' | 'affil' | 'coordName' | 'coordEmail', label: string,
    opts: { placeholder?: string; type?: string; seed?: boolean; wide?: boolean } = {}) => (
    <div className={'field' + (opts.wide ? ' span-2' : '')}>
      <label htmlFor={id(k)}>{label}</label>
      <input id={id(k)} type={opts.type ?? 'text'} value={form[k]} placeholder={opts.placeholder}
        disabled={locked && opts.seed} onChange={e => set(k, e.target.value)} />
    </div>
  );
  return (
    <div className="rot-fields">
      <div className="fields two">
        {text('name', 'Name', { placeholder: 'e.g. Jane Smith', seed: true })}
        <div className="field">
          <label htmlFor={id('type')}>Type</label>
          <select id={id('type')} value={form.type} disabled={locked} onChange={e => set('type', e.target.value)}>
            {TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            {!TYPE_OPTIONS.some(o => o.value === form.type) && <option value={form.type}>{typeLabel(form.type)}</option>}
          </select>
        </div>
        <div className="field">
          <label htmlFor={id('start')}>Start date</label>
          <input id={id('start')} type="date" required value={form.start} disabled={locked} onChange={e => set('start', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={id('end')}>End date</label>
          <input id={id('end')} type="date" required value={form.end} min={form.start || undefined} disabled={locked} onChange={e => set('end', e.target.value)} />
        </div>
        {text('email', 'Email', { type: 'email', placeholder: 'e.g. jsmith@mednet.ucla.edu', wide: true })}
        {text('degree', 'Credential(s)', { placeholder: 'e.g. MD, DO', seed: true })}
        {text('trainingYear', 'Year of training', { placeholder: 'e.g. MS4, PGY-2', seed: true })}
        {text('specialty', 'Specialty / program', { placeholder: 'e.g. Family Medicine', seed: true })}
        {text('affil', 'Affiliation', { placeholder: 'e.g. UCLA, UCSF', seed: true })}
      </div>

      <DateChips<SessionDate> title="Session dates" hint="Only for focus sessions or scattered clinic days. Leave empty for a continuous block from start to end."
        idPrefix={id('sess')} list={form.sessions} disabled={locked}
        sessionLabels={{ '': 'All day', AM: 'AM only', PM: 'PM only' }} addLabel="Add date"
        onChange={v => set('sessions', v)} />
      <DateChips<BlockedDate> title="Blocked dates" hint="Days the rotator can't come (conflicts). A full-day block removes the day from the schedule."
        idPrefix={id('block')} list={form.blocked} warn
        sessionLabels={{ '': 'All day', AM: 'AM blocked', PM: 'PM blocked' }} addLabel="Add block"
        onChange={v => set('blocked', v)} />

      {form.type === 'cherng' && !locked && <CherngFields form={form} set={set} id={id} rotId={rotId} />}

      {hasCoordinator(form.type) && (
        <div className="fields two">
          {text('coordName', 'Program coordinator', { placeholder: 'e.g. Angela Yim' })}
          {text('coordEmail', 'Coordinator email', { type: 'email', placeholder: 'e.g. ayim@mednet.ucla.edu' })}
        </div>
      )}
      {isVisiting(form.type) && (
        <div className="field">
          <label htmlFor={id('gme')}>GME onboarding status</label>
          <select id={id('gme')} value={form.gmeStatus} onChange={e => set('gmeStatus', e.target.value)}>
            {GME_STATUS.filter(s => !s.group).slice(0, 1).map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            {[...new Set(GME_STATUS.filter(s => s.group).map(s => s.group!))].map(g => (
              <optgroup key={g} label={g}>
                {GME_STATUS.filter(s => s.group === g).map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </optgroup>
            ))}
            {GME_STATUS.filter(s => !s.group).slice(1).map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor={id('notes')}>Notes <span className="hint">— constraints, preferences, reminders</span></label>
        <textarea id={id('notes')} rows={3} value={form.notes} onChange={e => set('notes', e.target.value)}
          placeholder="e.g. spring break 3/17–3/21, no Fridays, prefers afternoons" />
      </div>
    </div>
  );
}

function DateChips<T extends { date: string; session: '' | 'AM' | 'PM' }>({ title, hint, idPrefix, list, onChange, sessionLabels, addLabel, warn, disabled }: {
  title: string; hint: string; idPrefix: string; list: T[]; onChange: (v: T[]) => void;
  sessionLabels: Record<'' | 'AM' | 'PM', string>; addLabel: string; warn?: boolean; disabled?: boolean;
}) {
  const [date, setDate] = useState('');
  const [session, setSession] = useState<'' | 'AM' | 'PM'>('');
  const add = () => { if (!date) return; onChange(addDate(list, { date, session } as T)); setDate(''); };
  return (
    <fieldset className={'date-chips' + (warn ? ' warn' : '')} disabled={disabled}>
      <legend>{title}</legend>
      <div className="chip-add">
        <input type="date" aria-label={`${title}: date`} id={idPrefix + '-date'} value={date} onChange={e => setDate(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <select aria-label={`${title}: half-day`} value={session} onChange={e => setSession(e.target.value as '' | 'AM' | 'PM')}>
          {(['', 'AM', 'PM'] as const).map(s => <option key={s} value={s}>{sessionLabels[s]}</option>)}
        </select>
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={!date}>{addLabel}</button>
      </div>
      <ul className="chips" aria-label={title}>
        {list.length === 0 && <li className="muted">None</li>}
        {list.map((x, i) => (
          <li key={x.date + x.session} className="date-chip">
            {warn && '⛔ '}{fmtMonthDay(x.date)} {x.date.slice(0, 4)}{x.session && ' ' + x.session}
            {!disabled && <button type="button" aria-label={`Remove ${fmtMonthDay(x.date)}${x.session ? ' ' + x.session : ''}`}
              onClick={() => onChange(list.filter((_, j) => j !== i))}>×</button>}
          </li>
        ))}
      </ul>
      <div className="hint">{hint}</div>
    </fieldset>
  );
}

/**
 * Cherng scholars run July–June: picking a start fills the last day with June 30 when
 * it is empty or still the old default. A later last day (an extension) is kept.
 */
function withCherngEnd(prev: RotatorForm, next: RotatorForm): RotatorForm {
  if (next.type !== 'cherng' || !next.start) return next;
  const oldDefault = prev.type === 'cherng' ? cherngDefaultEnd(prev.start) : '';
  if (next.end && next.end !== oldDefault) return next;
  return { ...next, end: cherngDefaultEnd(next.start) };
}

/** Cherng scholars: public calendar initials and visibility; sessions are edited in Draft Schedule. */
function CherngFields({ form, set, id, rotId }: {
  form: RotatorForm; set: <K extends keyof RotatorForm>(k: K, v: RotatorForm[K]) => void; id: (k: string) => string; rotId?: string;
}) {
  const auto = scholarInitials(form.name);
  return (
    <fieldset className="date-chips cherng-fields">
      <legend>Cherng Scholar</legend>
      <div className="fields two">
        <div className="field">
          <label htmlFor={id('initials')}>Calendar initials</label>
          <input id={id('initials')} value={form.calendarInitials} maxLength={4} placeholder={auto ? `${auto} (from the name)` : 'e.g. GL'}
            onChange={e => set('calendarInitials', e.target.value)} />
        </div>
        <label className="check-field" htmlFor={id('hide')}>
          <input id={id('hide')} type="checkbox" checked={form.hidePublic} onChange={e => set('hidePublic', e.target.checked)} />
          Hide from public calendar
        </label>
      </div>
      <div className="hint">
        Initials stand in for the name on the public scholars calendar; leave blank to use {auto || 'the first and last initial'}.
        Hiding keeps this scholar's clinic days off that page; their schedule and emails are unchanged.
      </div>
      <div className="chip-add">
        {rotId
          ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => openPanel({ panel: 'schedule', tab: 'cherng', rotId })}>📅 Edit sessions in Schedule</button>
          : <span className="hint">Add the scholar first, then build their sessions in Draft Schedule → Cherng Scholar.</span>}
      </div>
    </fieldset>
  );
}

/** One rotator at a glance: who, when, schedule and evaluation status. */
function RotatorDetails({ r, history, today, evalDate, onEdit, onClose }: {
  r: Rotator; history: SchedEntry[]; today: string; evalDate?: string; onEdit: () => void; onClose: () => void;
}) {
  const mine = history.filter(h => String(h.rotatorId) === String(r.id));
  const approved = mine.filter(h => h.approved);
  const { preceptors } = preceptorsFor(r, history);
  const blocks = blockedDates(r);
  const pre = preassignRows(r);
  const sched = approved.length ? `Approved (v${Math.max(...approved.map(h => h.version || 1))})` : mine.length ? 'Draft saved, not approved' : 'Not built yet';
  const rows: [string, ReactNode][] = [
    ['Program', programLabel(r) || typeLabel(r.type)],
    ['Dates', `${fmtDate(r.start)} → ${fmtDate(r.end)}${durationLabel(r) ? ' · ' + durationLabel(r) : ''}${isCompleted(r, today) ? ' · completed' : ''}`],
    ['Email', r.email ? <a href={`mailto:${String(r.email)}`}>{String(r.email)}</a> : <span className="eval-warn">None</span>],
  ];
  if (hasCoordinator(r.type) && (r.coordName || r.coordEmail)) rows.push(['Program coordinator', [r.coordName, r.coordEmail].filter(Boolean).join(' · ')]);
  if (isVisiting(r.type)) rows.push(['GME onboarding', GME_STATUS.find(g => g.value === (r.gmeStatus ?? ''))?.label ?? String(r.gmeStatus)]);
  rows.push(['Schedule', sched]);
  if (preceptors.length) rows.push(['Preceptors', preceptors.join(', ')]);
  if (pre.length) rows.push(['Approved sessions', `${pre.length} (${fmtMonthDay(pre[0].date)} – ${fmtMonthDay(pre[pre.length - 1].date)})`]);
  if (blocks.length) rows.push(['Blocked dates', blocks.map(b => fmtMonthDay(b.date) + (b.session ? ' ' + b.session : '')).join(', ')]);
  if (r.type !== 'ms4') rows.push(['Evaluation', evalDate ? `Sent ${fmtDate(evalDate)}` : 'Not sent']);
  if (r.notes) rows.push(['Notes', String(r.notes)]);
  return (
    <Dialog open title={r.name} onClose={onClose}
      actions={<>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
        <button className="btn btn-primary btn-sm" onClick={onEdit}>Edit</button>
      </>}>
      <dl className="rot-details">
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    </Dialog>
  );
}
