// Draft Schedule: build a rotator's half-day schedule, save it as a draft, approve it,
// print it, and browse saved schedules. Logic lives in src/lib/schedule.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/schedule.css';
import * as api from '../lib/api';
import { APPROVERS } from '../data/scheduling';
import type { LeaveEntry } from '../lib/leave';
import { cherngTables, isCompleted, type CherngTable } from '../lib/rotatorList';
import { findRotator, todayISO, TYPE_LABELS, type ISODate, type Rotator, type SchedEntry, type SchedRow } from '../lib/rotators';
import {
  DAY_SHORT, EDITABLE_TYPES, FIXED_OPTIONS, MS4_TYPES, RES_TYPES, WHOLE_DAY_LABELS,
  approvedEntry, assignedFor, buildRows, cellLoc, dateOptions, defaultDateOption, didacticsFor, didacticsOn,
  draftEntry, emptyClinicalDates, entryToRestore, historyLabel, isMonday, locClass, locLabel, md,
  othersByWeek, providerGroups, restoreRows, scheduleStatus, selectionDates, setCell, setRowType, tabFor,
  weekGridDates, weeksFor, type DayType, type GridRow, type OptionContext, type SaveTarget, type Tab,
} from '../lib/schedule';
import { othersBySession, scheduleIssues, type Issue } from '../lib/scheduleRules';
import { esc, openPrintWindow, printFileTitle, printHtml } from '../lib/schedulePrint';
import { useAvailability } from '../lib/useAvailability';
import { dropLocalHistory, useRotatorData } from '../lib/useRotatorData';
import { collectWeek, holidayName, mondayOf, weekOptionLabel } from '../lib/weekly';
import { Dialog } from './Dialog';
import { Toast, useToast } from './Toast';
import { WeekCalendar } from './WeekCalendar';

const TABS: { id: Tab; label: string }[] = [
  { id: 'ms4', label: 'MS4' }, { id: 'res', label: 'Resident / Fellow' }, { id: 'cherng', label: 'Cherng Scholar' },
];
const TYPE_ICONS: Record<string, string> = { clinical: '🏥 Clinical', online: '📗 Online', jeopardy: '🔔 Jeopardy', sick: '🤒 Sick' };
const fmtLongDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '');

/** What the grid is built for: a rotator and a start date (or a res-tab date selection). */
interface Build { tab: Tab; rotId: string; start: string }

export function DraftSchedulePanel() {
  const data = useRotatorData();
  const { rotators, history, cherngMap, cherngCardsHtml, consolidated, draftSchedules, reload } = data;
  const avail = useAvailability();
  const [leave, setLeave] = useState<LeaveEntry[]>([]);
  useEffect(() => { api.loadFacultyLeave().then(setLeave).catch(() => setLeave([])); }, []);
  const today = todayISO();
  const list = useMemo(() => rotators ?? [], [rotators]);
  const toast = useToast();

  const [tab, setTab] = useState<Tab>('ms4');
  const [build, setBuild] = useState<Build | null>(null);
  const [rows, setRows] = useState<GridRow[] | null>(null);
  const [viewKey, setViewKey] = useState('');
  const [approveOpen, setApproveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const rot = build ? findRotator(list, build.rotId) : undefined;
  const key = build && build.start ? `${build.rotId}-${build.start}` : '';
  const target: SaveTarget | null = rot && build && key && build.tab !== 'cherng' ? { key, rotator: rot, startDate: build.start, tab: build.tab } : null;
  const status = scheduleStatus(history, key);
  const viewing = viewKey ? history.find(h => h.key === viewKey) : undefined;

  /** Builds the grid for a rotator + start, restoring the given entry or the newest saved one. */
  function load(b: Build | null, from?: SchedEntry) {
    setBuild(b);
    setViewKey('');
    if (!b || !b.rotId || !b.start || b.tab === 'cherng') { setRows(null); return; }
    const r = findRotator(list, b.rotId);
    if (!r) { setRows(null); return; }
    let dates: { date: ISODate; week: number | null }[];
    if (b.tab === 'ms4') dates = isMonday(b.start) ? weekGridDates(b.start, 3, r.end) : [];
    else if (dateOptions(r, today)) dates = selectionDates(b.start).map(date => ({ date, week: null }));
    else dates = weekGridDates(b.start, weeksFor(r), r.end);
    const fresh = buildRows(r, dates, { ms4: b.tab === 'ms4' && dateOptions(r, today) === null, draft: draftSchedules[String(r.id)] });
    setRows(restoreRows(fresh, from ?? entryToRestore(history, String(r.id), `${b.rotId}-${b.start}`), b.tab));
  }

  function pickRotator(t: Tab, id: string) {
    const r = findRotator(list, id);
    if (!r) { load(id ? null : { tab: t, rotId: '', start: '' }); return; }
    const opts = t === 'res' ? dateOptions(r, today) : null;
    load({ tab: t, rotId: id, start: opts ? defaultDateOption(opts) : r.start || '' });
  }

  function editEntry(h: SchedEntry) {
    const r = h.rotatorId != null ? findRotator(list, String(h.rotatorId)) : undefined;
    const t = tabFor(r, h);
    if (!r || t === 'cherng') { toast.show('That rotator is no longer on the list, so this schedule can only be viewed.', 'error'); return; }
    setTab(t);
    load({ tab: t, rotId: String(r.id), start: h.startDate || r.start || '' }, h);
    toast.show(`Loaded ${h.rotatorName}'s schedule for editing.`, 'success');
  }

  async function saveDraft() {
    if (!target || !rows) return;
    setBusy(true);
    try {
      await api.saveSchedule(draftEntry(target, rows, new Date()) as SchedEntry & { key: string });
      dropLocalHistory(target.key);
      await reload();
      toast.show(`Draft saved for ${target.rotator.name} — visible to all coordinators.`, 'success');
    } catch (e) { toast.show('Could not save the draft: ' + (e as Error).message, 'error'); }
    finally { setBusy(false); }
  }

  async function approve(by: string, reason: string) {
    if (!target || !rows) return;
    setBusy(true);
    try {
      const entry = approvedEntry(target, rows, history, by, reason, new Date());
      await api.saveSchedule(entry as SchedEntry & { key: string });
      dropLocalHistory(entry.key!);
      await reload();
      setApproveOpen(false);
      toast.show(entry.version === 1 ? `Approved by ${by} — saved to saved schedules.` : `Saved as v${entry.version} — ${by}`, 'success');
    } catch (e) { toast.show('Could not approve: ' + (e as Error).message, 'error'); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!viewing?.key) return;
    setBusy(true);
    try {
      await api.deleteSchedule(viewing.key);
      dropLocalHistory(viewing.key);
      await reload();
      setDeleteOpen(false);
      setViewKey('');
      toast.show(`Schedule for ${viewing.rotatorName} deleted.`, 'success');
    } catch (e) { toast.show('Could not delete: ' + (e as Error).message, 'error'); }
    finally { setBusy(false); }
  }

  function print(name: string, rotType: string, grid: SchedRow[], approvedBy?: string, approvedAt?: string) {
    const r = list.find(x => x.name === name);
    const title = name + (r?.degree ? ', ' + r.degree : '');
    const sub = approvedAt ? `Schedule approved on: ${fmtLongDate(approvedAt)}${approvedBy ? ' · Approved by: ' + approvedBy : ''}` : 'Draft — not yet approved';
    const html = printHtml({
      title, sub, rotatorType: rotType, rows: grid, didactics: didacticsFor(grid.map(g => g.date)),
      fileTitle: printFileTitle(name, grid), printDate: fmtLongDate(new Date().toISOString()),
    });
    if (!openPrintWindow(html)) toast.show('Pop-up blocked — allow pop-ups for this site, then try again.', 'error');
  }

  if (rotators === null) return <div className="panel-body sched"><div className="empty">Loading…</div></div>;

  return (
    <div className="panel-body sched">
      {(data.error || avail.loadError) && <div className="alert alert-warn" role="alert">{data.error || 'Could not load availability: ' + avail.loadError}</div>}

      <div className="sched-bar">
        <div className="seg" role="tablist" aria-label="Rotator type">
          {TABS.map(t => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={'seg-btn' + (tab === t.id ? ' on' : '')}
              onClick={() => { setTab(t.id); setViewKey(''); }}>{t.label}</button>
          ))}
        </div>
        <div className="sched-history">
          <label htmlFor="sched-hist">Saved schedules</label>
          <select id="sched-hist" value={viewKey} onChange={e => setViewKey(e.target.value)}>
            <option value="">— select —</option>
            {history.map(h => <option key={h.key} value={h.key}>{historyLabel(h, list, today)}</option>)}
          </select>
        </div>
      </div>

      {viewing ? (
        <SavedView entry={viewing} rotators={list} onClose={() => setViewKey('')} onEdit={() => editEntry(viewing)}
          onPrint={() => print(viewing.rotatorName || '', viewing.rotatorType || findRotator(list, String(viewing.rotatorId))?.type || '',
            (viewing.ms4Grid || viewing.resGrid || []), (viewing as { approvedBy?: string }).approvedBy, viewing.approved ? (viewing as { approvedAt?: string }).approvedAt || viewing.savedAt : undefined)}
          onDelete={() => setDeleteOpen(true)} />
      ) : tab === 'cherng' ? (
        <CherngTab html={cherngCardsHtml} tables={consolidated ? cherngTables(list) : null} onPrintBlocked={() => toast.show('Pop-up blocked — allow pop-ups for this site, then try again.', 'error')} />
      ) : (
        <>
          <Setup tab={tab} rotators={list} today={today} build={build?.tab === tab ? build : null}
            onRotator={id => pickRotator(tab, id)} onStart={start => build && load({ ...build, start })} />
          {build?.tab === tab && rot && rows && (
            <GridCard rot={rot} build={build} rows={rows} setRows={setRows} status={status} busy={busy}
              ctx={{ index: avail.index, overrides: avail.overrides, leave, today }}
              issues={scheduleIssues(rows, { index: avail.index, overrides: avail.overrides, leave, today, tab: build.tab,
                sessions: othersBySession(history, list, cherngMap, String(rot.id)) })}
              others={othersByWeek(history, list, cherngMap, String(rot.id))}
              onSave={() => void saveDraft()} onApprove={() => setApproveOpen(true)}
              onPrint={() => {
                const fam = history.find(h => h.key === key || (h.key ?? '').startsWith(key + '-v'));
                const appr = fam?.approved ? fam as SchedEntry & { approvedBy?: string; approvedAt?: string } : undefined;
                print(rot.name, rot.type || '', draftEntry(target!, rows, new Date()).ms4Grid || draftEntry(target!, rows, new Date()).resGrid || [], appr?.approvedBy, appr?.approvedAt);
              }} />
          )}
          {build?.tab === tab && rot && rows && target && (
            <WeekOverview rows={rows} rotators={list} history={[draftEntry(target, rows, new Date(8.64e15)), ...history]} cherngMap={cherngMap} />
          )}
        </>
      )}

      <ApproveDialog open={approveOpen} isUpdate={status.approved} nextVersion={status.version + 1} busy={busy}
        emptyDates={rows ? emptyClinicalDates(rows) : []} onClose={() => setApproveOpen(false)} onConfirm={(by, reason) => void approve(by, reason)} />
      <Dialog open={deleteOpen} title="Delete schedule?" onClose={() => setDeleteOpen(false)}
        actions={<>
          <button className="btn btn-ghost btn-sm" onClick={() => setDeleteOpen(false)}>Cancel</button>
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => void remove()}>Delete</button>
        </>}>
        <p>This permanently deletes the saved schedule for <strong>{viewing?.rotatorName}</strong>
          {viewing?.startDate ? ` (${viewing.startDate})` : ''}{viewing?.version && viewing.version > 1 ? ` v${viewing.version}` : ''}. This cannot be undone.</p>
      </Dialog>
      <Toast {...toast.state} />
    </div>
  );
}

// ---------- setup: rotator + start date ----------
function Setup({ tab, rotators, today, build, onRotator, onStart }: {
  tab: 'ms4' | 'res'; rotators: Rotator[]; today: ISODate; build: Build | null;
  onRotator: (id: string) => void; onStart: (start: string) => void;
}) {
  const types = tab === 'ms4' ? MS4_TYPES : RES_TYPES;
  const byStart = (a: Rotator, b: Rotator) => (a.start || '').localeCompare(b.start || '');
  const mine = rotators.filter(r => types.includes(r.type || ''));
  const active = mine.filter(r => !isCompleted(r, today)).sort(byStart);
  const done = mine.filter(r => isCompleted(r, today)).sort(byStart);
  const rot = build?.rotId ? findRotator(rotators, build.rotId) : undefined;
  const opts = tab === 'res' && rot ? dateOptions(rot, today) : null;
  const id = `sched-${tab}`;
  return (
    <section className="card" aria-label="Schedule setup">
      <div className="card-body sched-setup">
        <div className="field">
          <label htmlFor={`${id}-rot`}>Rotator</label>
          <select id={`${id}-rot`} value={build?.rotId ?? ''} onChange={e => onRotator(e.target.value)}>
            <option value="">— select rotator —</option>
            {active.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}
            {done.length > 0 && <optgroup label="Completed">{done.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name} ✓</option>)}</optgroup>}
          </select>
        </div>
        {rot && (opts ? (
          <div className="field">
            <label htmlFor={`${id}-date`}>Dates</label>
            <select id={`${id}-date`} value={build?.start ?? ''} onChange={e => onStart(e.target.value)}>
              <option value="">— select date —</option>
              {opts.map(o => <option key={o.value} value={o.value}>{o.label}{o.past ? ' ✓' : ''}</option>)}
            </select>
          </div>
        ) : (
          <div className="field">
            <label htmlFor={`${id}-start`}>Start date</label>
            <input id={`${id}-start`} type="date" value={build?.start ?? ''} onChange={e => onStart(e.target.value)} />
          </div>
        ))}
        {!mine.length && <p className="muted">No {tab === 'ms4' ? 'MS4' : 'resident or fellow'} rotators yet. Add them on the Rotators page.</p>}
      </div>
    </section>
  );
}

// ---------- the editable grid ----------
function GridCard({ rot, build, rows, setRows, status, busy, ctx, others, issues, onSave, onApprove, onPrint }: {
  rot: Rotator; build: Build; rows: GridRow[]; setRows: (r: GridRow[]) => void; status: { approved: boolean; version: number };
  busy: boolean; ctx: OptionContext; others: Map<ISODate, Set<string>>; issues: Issue[]; onSave: () => void; onApprove: () => void; onPrint: () => void;
}) {
  if (build.tab === 'ms4' && !isMonday(build.start)) {
    return <div className="alert alert-warn" role="alert">Pick a Monday as the start date (week 1 begins on Monday).</div>;
  }
  if (!rows.length) return <div className="card"><div className="empty">No weekdays in this selection.</div></div>;
  const first = rows[0].date, last = rows[rows.length - 1].date;
  const clinical = rows.filter(r => r.type === 'clinical').length;
  const conflicts = rows.filter(r => r.type === 'blocked' || r.conflict).length;
  const weeks = new Set(rows.map(r => r.week).filter(Boolean)).size;
  const blocks = issues.filter(x => x.level === 'block').length;
  return (
    <section className="card" aria-labelledby="sched-grid-h">
      <div className="card-head"><span aria-hidden>📅</span><div>
        <div className="card-title" id="sched-grid-h">{rot.name} · {fmtShort(first)} – {fmtShort(last)}</div>
        <div className="card-sub">
          {weeks ? `${clinical} clinical days · ${weeks}-week rotation` : `${rows.length} scheduled session${rows.length > 1 ? 's' : ''}`}
          {conflicts > 0 && ` · ⛔ ${conflicts} conflict${conflicts > 1 ? 's' : ''}`}
        </div></div>
        {status.approved && <span className="badge-ok">✓ Approved · v{status.version}</span>}
      </div>
      <div className="sched-legend" aria-label="Dropdown key">
        <span>★ preferred time</span><span className="muted">no star: available, not preferred</span>
        <span className="warn">⚠ assigned this week or with another rotator</span><span>🚫 blocked</span>
      </div>
      <div className="table-wrap">
        <table className="sched-grid" aria-label="Schedule grid">
          <thead><tr>
            <th scope="col">Date</th><th scope="col">Day</th><th scope="col">Type</th>
            <th scope="col" className="am">AM provider</th><th scope="col">AM location</th>
            <th scope="col" className="pm">PM provider</th><th scope="col">PM location</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <GridRowView key={r.date} row={r} i={i} rows={rows} setRows={setRows} ctx={ctx} others={others}
                weekEnd={r.week != null && rows[i + 1]?.week != null && rows[i + 1].week !== r.week} />
            ))}
          </tbody>
        </table>
      </div>
      <RuleChecks issues={issues} />
      <div className="card-actions">
        <button className="btn btn-ghost btn-sm" onClick={onSave} disabled={busy || status.approved}
          title={status.approved ? 'Approved — use Update to save changes as a new version' : undefined}>💾 Save draft</button>
        <button className="btn btn-primary btn-sm" onClick={onApprove} disabled={busy || blocks > 0}
          title={blocks ? 'Fix the ⛔ items above before approving' : undefined}>{status.approved ? '✏️ Update' : '✅ Approve'}</button>
        <button className="btn btn-ghost btn-sm" onClick={onPrint}>🖨 Print</button>
      </div>
    </section>
  );
}

/** Scheduling rules for this grid: ⛔ items block approval, ⚠ items are advice. */
function RuleChecks({ issues }: { issues: Issue[] }) {
  const blocks = issues.filter(x => x.level === 'block');
  const warns = issues.filter(x => x.level === 'warn');
  return (
    <div className={'rule-checks' + (blocks.length ? ' has-block' : warns.length ? ' has-warn' : ' ok')} role="region" aria-label="Rule checks">
      {!issues.length ? <div className="rc-ok">✓ No rule problems found.</div> : (
        <>
          <div className="rc-head">
            {blocks.length > 0 && <strong>⛔ {blocks.length} to fix before approving</strong>}
            {blocks.length > 0 && warns.length > 0 && ' · '}
            {warns.length > 0 && <span>⚠ {warns.length} warning{warns.length > 1 ? 's' : ''}</span>}
          </div>
          <ul>
            {blocks.map((x, i) => <li key={'b' + i} className="rc-block">⛔ {x.text}</li>)}
            {warns.map((x, i) => <li key={'w' + i} className="rc-warn">⚠ {x.text}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

const fmtShort = (iso: ISODate) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function GridRowView({ row: r, i, rows, setRows, ctx, others, weekEnd }: {
  row: GridRow; i: number; rows: GridRow[]; setRows: (r: GridRow[]) => void; ctx: OptionContext; others: Map<ISODate, Set<string>>; weekEnd: boolean;
}) {
  const dateCell = (
    <th scope="row" className="sg-date">{md(r.date)}
      {r.conflict && <span className="sg-flag conflict">⛔ {r.conflict}</span>}
      {r.siteClosed && <span className="sg-flag closed">🚫 {r.siteClosed}</span>}
    </th>
  );
  const cls = `sg-row t-${r.type}${weekEnd ? ' week-end' : ''}${r.conflict ? ' has-conflict' : ''}`;
  if (r.type === 'holiday' || r.type === 'blocked') {
    return (
      <tr className={cls}>{dateCell}<td className="sg-day">{DAY_SHORT[r.dow]}</td>
        <td colSpan={5} className="sg-note">{r.type === 'holiday' ? `🏫 No session — ${holidayName(r.date)}` : '⛔ Not available — rotator conflict'}</td></tr>
    );
  }
  const dl = didacticsOn(r.date);
  return (
    <>
      <tr className={cls}>
        {dateCell}
        <td className="sg-day">{DAY_SHORT[r.dow]}</td>
        <td>
          <select className="sg-type" aria-label={`${md(r.date)} day type`} value={r.type}
            onChange={e => setRows(setRowType(rows, i, e.target.value as DayType))}>
            {EDITABLE_TYPES.map(t => <option key={t} value={t}>{TYPE_ICONS[t]}</option>)}
          </select>
        </td>
        {r.type !== 'clinical' ? <td colSpan={4} className="sg-note">{WHOLE_DAY_LABELS[r.type]}</td> : (
          <>
            <HalfCell row={r} i={i} half="am" rows={rows} setRows={setRows} ctx={ctx} others={others} />
            <HalfCell row={r} i={i} half="pm" rows={rows} setRows={setRows} ctx={ctx} others={others} />
          </>
        )}
      </tr>
      {r.type === 'clinical' && r.am === 'Xiuling Ma' && dl && (
        <tr className="sg-didactics"><td colSpan={7}>
          <div className="dl-head">★ Thursday TCM didactics · Dr. Xiuling Ma · 9:00 AM – 12:00 PM · Santa Monica conference room</div>
          <dl className="dl-grid">
            <dt>Topics</dt><dd>{dl.topics}</dd>
            <dt>Objectives</dt><dd>{dl.objectives}</dd>
            <dt>Reading</dt><dd><em>{dl.reading}</em></dd>
          </dl>
          <div className="dl-foot">{dl.label} of 33 · <a href="http://acupunctureworld.org/interview-with-dr-ma/" target="_blank" rel="noreferrer">About Dr. Ma</a></div>
        </td></tr>
      )}
    </>
  );
}

function HalfCell({ row: r, i, half, rows, setRows, ctx, others }: {
  row: GridRow; i: number; half: 'am' | 'pm'; rows: GridRow[]; setRows: (r: GridRow[]) => void; ctx: OptionContext; others: Map<ISODate, Set<string>>;
}) {
  const locked = half === 'am' ? r.lockAM : r.lockPM;
  if (locked) return <><td className="sg-locked" aria-label={`${md(r.date)} ${half.toUpperCase()}: not coming`}>—</td><td className="sg-locked" /></>;
  const value = r[half];
  const other = half === 'am' ? (r.lockPM ? '' : r.pm) : (r.lockAM ? '' : r.am);
  const groups = providerGroups(ctx, r.date, half, value, assignedFor(rows, i, half, others), other);
  const loc = cellLoc(value, r.date);
  return (
    <>
      <td className={half}>
        <select className="sg-prov" aria-label={`${md(r.date)} ${half.toUpperCase()} provider`} value={value}
          onChange={e => setRows(setCell(rows, i, half, e.target.value))}>
          {FIXED_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          {groups.map(g => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map(o => <option key={o.value + o.label} value={o.value} disabled={o.disabled} className={o.tone ? 'opt-' + o.tone : undefined}>{o.label}</option>)}
            </optgroup>
          ))}
        </select>
      </td>
      <td>{loc ? <span className={'loc-badge ' + locClass(loc)}>{locLabel(loc)}</span> : <span className="muted">—</span>}</td>
    </>
  );
}

// ---------- week overview ----------
function WeekOverview({ rows, rotators, history, cherngMap }: { rows: GridRow[]; rotators: Rotator[]; history: SchedEntry[]; cherngMap: Record<string, { am?: string; pm?: string }> }) {
  const weeks = useMemo(() => [...new Set(rows.map(r => mondayOf(r.date)))].sort(), [rows]);
  const [picked, setPicked] = useState('');
  const week = weeks.includes(picked) ? picked : weeks[0];
  const idx = weeks.indexOf(week);
  const weekRows = useMemo(() => (week ? collectWeek(week, rotators, history, cherngMap) : []), [week, rotators, history, cherngMap]);
  if (!week) return null;
  return (
    <section className="card" aria-labelledby="sched-week-h">
      <div className="card-head"><span aria-hidden>🗓</span><div>
        <div className="card-title" id="sched-week-h">Week overview</div>
        <div className="card-sub">All rotators that week, with this draft's unsaved changes</div></div>
        {weeks.length > 1 && (
          <div className="card-head-actions week-nav">
            <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx - 1])} disabled={idx <= 0} aria-label="Previous week">‹ Prev</button>
            <span className="week-label">{weekOptionLabel(week)}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx + 1])} disabled={idx >= weeks.length - 1} aria-label="Next week">Next ›</button>
          </div>
        )}
      </div>
      <div className="card-body"><WeekCalendar week={week} rows={weekRows} /></div>
    </section>
  );
}

// ---------- saved schedule, read-only ----------
function SavedView({ entry, rotators, onClose, onEdit, onPrint, onDelete }: {
  entry: SchedEntry; rotators: Rotator[]; onClose: () => void; onEdit: () => void; onPrint: () => void; onDelete: () => void;
}) {
  const grid = entry.ms4Grid || entry.resGrid || [];
  const r = entry.rotatorId != null ? findRotator(rotators, String(entry.rotatorId)) : undefined;
  const canEdit = !!r && tabFor(r, entry) !== 'cherng';
  const out = (v?: string) => (v === '__out__' || v === '__locked__' || v === '__conflict__' ? '— Out' : v || '—');
  return (
    <section className="card" aria-labelledby="sched-saved-h">
      <div className="card-head"><span aria-hidden>📄</span><div>
        <div className="card-title" id="sched-saved-h">{entry.rotatorName}{entry.approved ? ' ✓' : ' (draft)'}</div>
        <div className="card-sub">{entry.approved ? `Approved · v${entry.version || 1}` : 'Draft'} · saved {fmtLongDate(entry.savedAt)}
          {(entry as { approvedBy?: string }).approvedBy ? ` · by ${(entry as { approvedBy?: string }).approvedBy}` : ''}
          {r?.type ? ` · ${TYPE_LABELS[r.type] ?? r.type}` : ''}</div></div>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close saved schedule">✕</button>
      </div>
      {(entry as { updateReason?: string }).updateReason && <p className="sched-reason">Reason for update: {(entry as { updateReason?: string }).updateReason}</p>}
      <div className="table-wrap">
        <table className="sched-grid readonly" aria-label="Saved schedule">
          <thead><tr><th scope="col">Date</th><th scope="col">Day</th><th scope="col">Type</th><th scope="col" className="am">AM</th><th scope="col" className="pm">PM</th></tr></thead>
          <tbody>
            {grid.map((g, i) => {
              const t = g.dayType || 'clinical';
              const day = g.date ? new Date(g.date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' }) : g.dow || '';
              const head = <><th scope="row" className="sg-date">{g.date ? md(g.date) : '—'}</th><td className="sg-day">{day}</td></>;
              if (t === 'holiday' || t === 'blocked') return <tr key={i} className={`sg-row t-${t}`}>{head}<td colSpan={3} className="sg-note">{t === 'holiday' ? `🏫 ${holidayName(g.date) ?? 'Holiday'}` : '⛔ Not available'}</td></tr>;
              if (t !== 'clinical') return <tr key={i} className={`sg-row t-${t}`}>{head}<td>{TYPE_ICONS[t] ?? t}</td><td colSpan={2} className="sg-note">{WHOLE_DAY_LABELS[t] ?? ''}</td></tr>;
              return <tr key={i} className="sg-row">{head}<td>🏥</td><td>{out(g.am)}</td><td>{out(g.pm)}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="card-actions">
        {canEdit && <button className="btn btn-primary btn-sm" onClick={onEdit}>✏️ Edit schedule</button>}
        <button className="btn btn-ghost btn-sm" onClick={onPrint}>🖨 Print</button>
        <button className="btn btn-danger btn-sm" onClick={onDelete}>🗑 Delete</button>
      </div>
    </section>
  );
}

// ---------- approve / update ----------
function ApproveDialog({ open, isUpdate, nextVersion, emptyDates, busy, onClose, onConfirm }: {
  open: boolean; isUpdate: boolean; nextVersion: number; emptyDates: ISODate[]; busy: boolean;
  onClose: () => void; onConfirm: (by: string, reason: string) => void;
}) {
  const [by, setBy] = useState('');
  const [reason, setReason] = useState('');
  const [warn, setWarn] = useState(false);
  useEffect(() => { if (open) { setBy(''); setReason(''); setWarn(false); } }, [open]);
  const confirm = () => {
    if (!isUpdate && emptyDates.length && !warn) { setWarn(true); return; }
    onConfirm(by, reason);
  };
  return (
    <Dialog open={open} title={isUpdate ? 'Update approved schedule' : 'Approve schedule'} onClose={onClose}
      actions={<>
        <button className="btn btn-ghost btn-sm" onClick={warn ? () => setWarn(false) : onClose}>{warn ? 'Go back' : 'Cancel'}</button>
        <button className="btn btn-primary btn-sm" disabled={!by || busy} onClick={confirm}>
          {warn ? 'Approve anyway' : isUpdate ? `Save as v${nextVersion}` : 'Approve'}</button>
      </>}>
      {warn ? (
        <div className="alert alert-warn" role="alert">These clinical days have no provider for a half-day: <strong>{emptyDates.map(md).join(', ')}</strong>. Approve anyway?</div>
      ) : (
        <>
          <p className="muted">{isUpdate ? `Saves as v${nextVersion}; earlier versions stay in saved schedules.` : 'Select the approver to confirm.'}</p>
          {isUpdate && (
            <div className="field">
              <label htmlFor="appr-reason">Reason for update (optional)</label>
              <textarea id="appr-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. 10/28 — provider swap" />
            </div>
          )}
          <fieldset className="approvers">
            <legend>{isUpdate ? 'Confirmed by' : 'Approver'}</legend>
            {APPROVERS.map(n => (
              <label key={n} className={'approver' + (by === n ? ' on' : '')}>
                <input type="radio" name="approver" value={n} checked={by === n} onChange={() => setBy(n)} /> {n}
              </label>
            ))}
          </fieldset>
        </>
      )}
    </Dialog>
  );
}

// ---------- Cherng Scholar tables ----------
// Built from each scholar's pre-assignments once rotators are planner records;
// before that, the pre-built HTML kept in rot_docs private/seed.
function CherngTab({ html, tables, onPrintBlocked }: { html: string; tables: CherngTable[] | null; onPrintBlocked: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  function print() {
    const cards = [...(ref.current?.querySelectorAll('.card') ?? [])];
    const body = cards.map(c => {
      const table = c.querySelector('table');
      if (!table) return '';
      const title = c.querySelector('.card-title')?.textContent?.trim() ?? '';
      const sub = c.querySelector('.card-sub')?.textContent?.trim() ?? '';
      const tbl = table.outerHTML
        .replace(/var\(--accent[^)]*\)/g, '#2774AE').replace(/var\(--ok[^)]*\)/g, '#007339')
        .replace(/var\(--fg-3[^)]*\)/g, '#888').replace(/var\(--fg-2[^)]*\)/g, '#444').replace(/var\(--fg[^)]*\)/g, '#1a1a1a')
        .replace(/var\(--surface-2[^)]*\)/g, '#f5f5f5').replace(/var\(--surface[^)]*\)/g, '#fff').replace(/var\(--border[^)]*\)/g, '#ddd');
      return `<div class="card"><div class="t">${esc(title)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}${tbl}</div>`;
    }).join('');
    const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Cherng Scholar Schedules</title><style>
@page { size: letter landscape; margin: 14mm; } body { font-family: Arial, sans-serif; font-size: 10.5px; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1 { font-size: 16px; border-bottom: 3px solid #2774AE; padding-bottom: 8px; margin: 0 0 14px; } .card { margin-bottom: 18px; page-break-inside: avoid; }
.t { font-size: 12px; font-weight: 700; } .s { font-size: 9.5px; color: #666; margin-bottom: 6px; }
table { width: 100%; border-collapse: collapse; font-size: 10px; } th { padding: 5px 8px; font-size: 9px; background: #f5f5f5; border-bottom: 2px solid #ddd; text-align: center; }
td { padding: 5px 8px; border-bottom: 1px solid #eee; text-align: center; } th:first-child, td:first-child { text-align: left; }
</style></head><body><h1>Cherng Scholar Schedules</h1>${body}</body></html>`;
    if (!openPrintWindow(page)) onPrintBlocked();
  }
  return (
    <section className="cherng" aria-label="Cherng Scholar schedules">
      <div className="cherng-head">
        <p className="muted">Each scholar's sessions for the year, one column per provider (confirmed dates only).</p>
        {(tables ? tables.length > 0 : !!html) && <button className="btn btn-ghost btn-sm" onClick={print}>🖨 Print</button>}
      </div>
      {tables ? (
        tables.length ? <div ref={ref} className="cherng-cards">{tables.map(t => <CherngCard key={t.id} t={t} />)}</div>
          : <div className="card"><div className="empty">No pre-assigned sessions yet. Add them on a Cherng scholar in Rotators (Edit → Pre-assigned providers).</div></div>
      ) : html ? <div ref={ref} className="cherng-cards" dangerouslySetInnerHTML={{ __html: html }} />
        : <div className="card"><div className="empty">No Cherng Scholar tables saved yet.</div></div>}
    </section>
  );
}

function CherngCard({ t }: { t: CherngTable }) {
  return (
    <div className="card">
      <div className="card-head"><div><div className="card-title">{t.name}</div>{t.sub && <div className="card-sub">{t.sub}</div>}</div></div>
      <div className="card-body cherng-body">
        <table className="cherng-table" aria-label={`${t.name}: pre-assigned sessions`}>
          <thead><tr><th scope="col">Month</th>{t.providers.map(p => <th key={p} scope="col">{p}</th>)}</tr></thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i}><th scope="row">{r.month}</th>{r.cells.map((c, j) => <td key={j} className={c.length ? '' : 'muted'}>{c.length ? c.join(', ') : '—'}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
