// Draft Schedule: build a rotator's half-day schedule, save it as a draft, approve it,
// print it, and browse saved schedules. Logic lives in src/lib/schedule.ts.
import { useEffect, useMemo, useRef, useState, type FocusEvent, type SyntheticEvent } from 'react';
import '../styles/schedule.css';
import * as api from '../lib/api';
import { APPROVERS } from '../data/scheduling';
import type { LeaveEntry } from '../lib/leave';
import {
  addCherngDate, byMonth, cherngKeyIn, cherngRows, sameSessions, sessionsFromRows, DATE_PROBLEM_TEXT, emptyCherngDates, moveCherngDate, preassignedFromRows, removeCherngDate,
} from '../lib/cherngSchedule';
import { CLINICS, PAGER_SITES } from '../data/clinics';
import { icsFile, icsFileName, inviteChanges, inviteEmail, missingPagers, sessionEvents } from '../lib/invites';
import { takeIntent } from '../lib/plannerNav';
import { cherngTables, isCompleted, type CherngTable } from '../lib/rotatorList';
import { findRotator, isRealProvider, todayISO, TYPE_LABELS, type ISODate, type Rotator, type SchedEntry, type SchedRow } from '../lib/rotators';
import {
  DAY_SHORT, EDITABLE_TYPES, FIXED_OPTIONS, MS4_TYPES, RES_TYPES, WHOLE_DAY_LABELS,
  approvedEntry, assignedFor, buildRows, cellLoc, rowLoc, setLoc, dateOptions, defaultDateOption, didacticsFor, didacticsOn,
  draftEntry, emptyClinicalDates, entryToRestore, familyEntries, historyLabel, isMonday, locClass, locLabel, md,
  othersByWeek, providerGroups, restoreRows, scheduleStatus, selectionDates, setCell, setRowType, tabFor,
  weekGridDates, weeksFor, type DayType, type GridRow, type OptionContext, type SaveTarget, type Tab,
} from '../lib/schedule';
import { liveExceptions, openBlocks, othersByDay, othersBySession, scheduleIssues, type Issue } from '../lib/scheduleRules';
import { esc, openPrintWindow, printFileTitle, printHtml } from '../lib/schedulePrint';
import { LOCATION_ORDER } from '../lib/providers';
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
  const { rotators, history: msHistory, cherngHistory, cherngMap, cherngCardsHtml, consolidated, draftSchedules, reload } = data;
  /** Every saved schedule (all tabs), newest first; msHistory alone feeds other rotators' checks. */
  const history = useMemo(() => [...msHistory, ...cherngHistory].sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || '')), [msHistory, cherngHistory]);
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
  const [focusDate, setFocusDate] = useState('');
  /** ⛔ items allowed as exceptions for the grid being edited (their text) */
  const [allowed, setAllowed] = useState<string[]>([]);
  const [cherngView, setCherngView] = useState<'edit' | 'year'>('edit');

  const rot = build ? findRotator(list, build.rotId) : undefined;
  const key = build?.tab === 'cherng' ? (rot ? cherngKeyIn(history, rot) : '') : build && build.start ? `${build.rotId}-${build.start}` : '';
  const target: SaveTarget | null = rot && build && key ? { key, rotator: rot, startDate: build.tab === 'cherng' ? rot.start || '' : build.start, tab: build.tab } : null;
  const status = scheduleStatus(history, key);
  const viewing = viewKey ? history.find(h => h.key === viewKey) : undefined;

  /** Builds the grid for a rotator + start, restoring the given entry or the newest saved one. */
  function load(b: Build | null, from?: SchedEntry) {
    setBuild(b);
    setViewKey('');
    setFocusDate('');
    setAllowed([]);
    if (b?.tab === 'cherng') {
      const r = b.rotId ? findRotator(list, b.rotId) : undefined;
      const entry = r ? from ?? familyEntries(history, cherngKeyIn(history, r))[0] : undefined;
      setRows(r ? cherngRows(r, entry) : null);
      setAllowed(entry?.exceptions ?? []);
      return;
    }
    if (!b || !b.rotId || !b.start) { setRows(null); return; }
    const r = findRotator(list, b.rotId);
    if (!r) { setRows(null); return; }
    let dates: { date: ISODate; week: number | null }[];
    if (b.tab === 'ms4') dates = isMonday(b.start) ? weekGridDates(b.start, 3, r.end) : [];
    else if (dateOptions(r, today)) dates = selectionDates(b.start).map(date => ({ date, week: null }));
    else dates = weekGridDates(b.start, weeksFor(r), r.end);
    const fresh = buildRows(r, dates, { ms4: b.tab === 'ms4' && dateOptions(r, today) === null, draft: draftSchedules[String(r.id)] });
    const entry = from ?? entryToRestore(history, String(r.id), `${b.rotId}-${b.start}`);
    setRows(restoreRows(fresh, entry, b.tab));
    setAllowed(entry?.exceptions ?? []);
  }

  function pickRotator(t: Tab, id: string) {
    const r = findRotator(list, id);
    if (t === 'cherng') { load({ tab: t, rotId: r ? id : '', start: '' }); return; }
    if (!r) { load(id ? null : { tab: t, rotId: '', start: '' }); return; }
    const opts = t === 'res' ? dateOptions(r, today) : null;
    load({ tab: t, rotId: id, start: opts ? defaultDateOption(opts) : r.start || '' });
  }

  function editEntry(h: SchedEntry) {
    const r = h.rotatorId != null ? findRotator(list, String(h.rotatorId)) : undefined;
    const t = tabFor(r, h);
    if (!r) { toast.show('That rotator is no longer on the list, so this schedule can only be viewed.', 'error'); return; }
    if (t === 'cherng' && !consolidated) { toast.show('Cherng schedules can be edited once rotators are saved as planner records (Rotators page).', 'error'); return; }
    setTab(t);
    if (t === 'cherng') setCherngView('edit');
    load({ tab: t, rotId: String(r.id), start: t === 'cherng' ? '' : h.startDate || r.start || '' }, h);
    toast.show(`Loaded ${h.rotatorName}'s schedule for editing.`, 'success');
  }

  async function saveDraft() {
    if (!target || !rows) return;
    setBusy(true);
    try {
      await api.saveSchedule(draftEntry(target, rows, new Date(), exceptions) as SchedEntry & { key: string });
      // The Rotators page's Session dates follow the scholar's grid
      if (target.tab === 'cherng') {
        const sessions = sessionsFromRows(rows);
        if (!sameSessions(target.rotator, sessions)) await api.saveRotator(withSessions(target.rotator, sessions));
      }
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
      const entry = approvedEntry(target, rows, history, by, reason, new Date(), exceptions);
      await api.saveSchedule(entry as SchedEntry & { key: string });
      // The scholar's record carries the approved sessions for the weekly email and other rotators' checks.
      if (target.tab === 'cherng') {
        await api.saveRotator({ ...withSessions(target.rotator, sessionsFromRows(rows)), preassigned: preassignedFromRows(rows) });
        await api.refreshScholarCalendarQuietly(); // the public #/cherngscholars page shows approved clinic days
      }
      dropLocalHistory(entry.key!);
      await reload();
      setApproveOpen(false);
      if (target.tab === 'cherng') setViewKey(entry.key!); // shows the calendar invitation to send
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

  // Opened from Rotators → "Edit sessions in Schedule"
  useEffect(() => {
    if (rotators === null) return;
    const intent = takeIntent('schedule');
    if (!intent?.tab) return;
    setTab(intent.tab);
    if (intent.tab === 'cherng') setCherngView('edit');
    if (intent.rotId) pickRotator(intent.tab, intent.rotId);
  }, [rotators === null]);

  if (rotators === null) return <div className="panel-body sched"><div className="empty">Loading…</div></div>;

  const othersWeek = rot ? othersByWeek(msHistory, list, cherngMap, String(rot.id)) : new Map<ISODate, Set<string>>();
  const byDay = rot ? othersByDay(msHistory, list, cherngMap, String(rot.id)) : undefined;
  const optCtx = { index: avail.index, overrides: avail.overrides, leave, today, byDay };
  const issues = build?.tab === tab && rot && rows ? scheduleIssues(rows, {
    ...optCtx, tab: build.tab, sessions: othersBySession(msHistory, list, cherngMap, String(rot.id)),
  }) : [];
  const exceptions = liveExceptions(issues, allowed);
  const rulesProps: RulesProps = {
    issues, exceptions,
    onException: (text, on) => setAllowed(a => (on ? [...a.filter(x => x !== text), text] : a.filter(x => x !== text))),
  };
  const weekCard = build?.tab === tab && rot && rows && target && rows.length > 0 && (
    <WeekOverview rows={rows} focusDate={focusDate} rotId={String(rot.id)} rotators={list}
      history={[draftEntry(target, rows, new Date(8.64e15)), ...msHistory]} cherngMap={cherngMap} />
  );
  const printDraft = () => {
    if (!rot || !rows || !target) return;
    const fam = familyEntries(history, key).find(h => h.approved) as (SchedEntry & { approvedBy?: string; approvedAt?: string }) | undefined;
    const d = draftEntry(target, rows, new Date());
    print(rot.name, rot.type || '', d.ms4Grid || d.resGrid || [], fam?.approvedBy, fam?.approvedAt);
  };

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
        <SavedView entry={viewing} rotators={list} history={history} today={today} onClose={() => setViewKey('')} onEdit={() => editEntry(viewing)}
          onPrint={() => print(viewing.rotatorName || '', viewing.rotatorType || findRotator(list, String(viewing.rotatorId))?.type || '',
            (viewing.ms4Grid || viewing.resGrid || []), (viewing as { approvedBy?: string }).approvedBy, viewing.approved ? (viewing as { approvedAt?: string }).approvedAt || viewing.savedAt : undefined)}
          onDelete={() => setDeleteOpen(true)} />
      ) : tab === 'cherng' ? (
        <>
          <CherngSetup rotators={list} today={today} rotId={build?.tab === 'cherng' ? build.rotId : ''} view={cherngView}
            editable={consolidated} onView={setCherngView} onRotator={id => pickRotator('cherng', id)} />
          {cherngView === 'year' || !consolidated ? (
            <CherngTab html={cherngCardsHtml} tables={consolidated ? cherngTables(list) : null} onPrintBlocked={() => toast.show('Pop-up blocked — allow pop-ups for this site, then try again.', 'error')} />
          ) : build?.tab === 'cherng' && rot && rows && (
            <>
              {weekCard}
              <CherngGrid rot={rot} rows={rows} setRows={setRows} status={status} busy={busy} rules={rulesProps} others={othersWeek}
                ctx={optCtx} onFocusDate={setFocusDate}
                onProblem={t => toast.show(t, 'error')}
                onSave={() => void saveDraft()} onApprove={() => setApproveOpen(true)} onPrint={printDraft} />
            </>
          )}
        </>
      ) : (
        <>
          <Setup tab={tab} rotators={list} today={today} build={build?.tab === tab ? build : null}
            onRotator={id => pickRotator(tab, id)} onStart={start => build && load({ ...build, start })} />
          {weekCard}
          {build?.tab === tab && rot && rows && (
            <GridCard rot={rot} build={build} rows={rows} setRows={setRows} status={status} busy={busy}
              ctx={optCtx} rules={rulesProps} others={othersWeek}
              onFocusDate={setFocusDate} onSave={() => void saveDraft()} onApprove={() => setApproveOpen(true)} onPrint={printDraft} />
          )}
        </>
      )}

      <ApproveDialog open={approveOpen} isUpdate={status.approved} nextVersion={status.version + 1} busy={busy} exceptions={exceptions}
        emptyDates={rows ? (build?.tab === 'cherng' ? emptyCherngDates(rows) : emptyClinicalDates(rows)) : []} onClose={() => setApproveOpen(false)} onConfirm={(by, reason) => void approve(by, reason)} />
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
function GridCard({ rot, build, rows, setRows, status, busy, ctx, others, rules, onFocusDate, onSave, onApprove, onPrint }: {
  rot: Rotator; build: Build; rows: GridRow[]; setRows: (r: GridRow[]) => void; status: { approved: boolean; version: number };
  busy: boolean; ctx: OptionContext; others: Map<ISODate, Set<string>>; rules: RulesProps;
  onFocusDate: (d: ISODate) => void; onSave: () => void; onApprove: () => void; onPrint: () => void;
}) {
  const [split, setSplit] = useState<Set<ISODate>>(new Set());
  if (build.tab === 'ms4' && !isMonday(build.start)) {
    return <div className="alert alert-warn" role="alert">Pick a Monday as the start date (week 1 begins on Monday).</div>;
  }
  if (!rows.length) return <div className="card"><div className="empty">No weekdays in this selection.</div></div>;
  const first = rows[0].date, last = rows[rows.length - 1].date;
  const clinical = rows.filter(r => r.type === 'clinical').length;
  const conflicts = rows.filter(r => r.type === 'blocked' || r.conflict).length;
  const weeks = new Set(rows.map(r => r.week).filter(Boolean)).size;
  const blocks = openBlocks(rules.issues, rules.exceptions).length;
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
        <table className="sched-grid" aria-label="Schedule grid" onFocusCapture={e => focusRow(e, onFocusDate)}>
          <thead><tr>
            <th scope="col">Date</th><th scope="col">Day</th><th scope="col">Type</th>
            <th scope="col" className="am">AM provider</th><th scope="col">AM location</th>
            <th scope="col" className="pm">PM provider</th><th scope="col">PM location</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <GridRowView key={r.date} row={r} i={i} rows={rows} setRows={setRows} ctx={ctx} others={others}
                split={split} onSplit={(d, on) => setSplit(toggleSet(split, d, on))}
                weekEnd={r.week != null && rows[i + 1]?.week != null && rows[i + 1].week !== r.week} />
            ))}
          </tbody>
        </table>
      </div>
      <RuleChecks {...rules} />
      <GridActions status={status} busy={busy} blocks={blocks} onSave={onSave} onApprove={onApprove} onPrint={onPrint} />
    </section>
  );
}

function GridActions({ status, busy, blocks, onSave, onApprove, onPrint }: {
  status: { approved: boolean; version: number }; busy: boolean; blocks: number; onSave: () => void; onApprove: () => void; onPrint: () => void;
}) {
  return (
    <div className="card-actions">
      <button className="btn btn-ghost btn-sm" onClick={onSave} disabled={busy || status.approved}
        title={status.approved ? 'Approved — use Update to save changes as a new version' : undefined}>💾 Save draft</button>
      <button className="btn btn-primary btn-sm" onClick={onApprove} disabled={busy || blocks > 0}
        title={blocks ? 'Fix the ⛔ items above, or allow them as exceptions, before approving' : undefined}>{status.approved ? '✏️ Update' : '✅ Approve'}</button>
      <button className="btn btn-ghost btn-sm" onClick={onPrint}>🖨 Print</button>
    </div>
  );
}

/** Reports the date of the row a dropdown or button inside the grid was focused in. */
function focusRow(e: FocusEvent, onFocusDate: (d: ISODate) => void) {
  const d = (e.target as HTMLElement).closest<HTMLElement>('[data-date]')?.dataset.date;
  if (d) onFocusDate(d);
}

interface RulesProps {
  issues: Issue[];
  /** ⛔ items allowed as exceptions (their text) */
  exceptions: string[];
  onException: (text: string, allow: boolean) => void;
}

/**
 * Scheduling rules for this grid: ⛔ items hold approval unless allowed as an exception
 * (e.g. an arrangement agreed by email); ⚠ items are advice. Exceptions are saved with
 * the schedule and listed for the approver to confirm.
 */
function RuleChecks({ issues, exceptions, onException }: RulesProps) {
  const ok = new Set(exceptions);
  const blocks = issues.filter(x => x.level === 'block' && !ok.has(x.text));
  const allowed = issues.filter(x => x.level === 'block' && ok.has(x.text));
  const warns = issues.filter(x => x.level === 'warn');
  return (
    <div className={'rule-checks' + (blocks.length ? ' has-block' : warns.length || allowed.length ? ' has-warn' : ' ok')} role="region" aria-label="Rule checks">
      {!issues.length ? <div className="rc-ok">✓ No rule problems found.</div> : (
        <>
          <div className="rc-head">
            {[
              blocks.length > 0 && <strong key="b">⛔ {blocks.length} to fix before approving</strong>,
              allowed.length > 0 && <span key="x">✓ {allowed.length} exception{allowed.length > 1 ? 's' : ''} allowed</span>,
              warns.length > 0 && <span key="w">⚠ {warns.length} warning{warns.length > 1 ? 's' : ''}</span>,
            ].filter(Boolean).flatMap((el, i) => (i ? [' · ', el] : [el]))}
          </div>
          <ul>
            {blocks.map((x, i) => (
              <li key={'b' + i} className="rc-block">⛔ {x.text}
                <button type="button" className="rc-allow" onClick={() => onException(x.text, true)}
                  title="For an arrangement already agreed (e.g. by email). The approver confirms it when approving.">Allow exception</button>
              </li>
            ))}
            {allowed.map((x, i) => (
              <li key={'x' + i} className="rc-exception">✓ Exception: {x.text}
                <button type="button" className="rc-allow" onClick={() => onException(x.text, false)}>Undo</button>
              </li>
            ))}
            {warns.map((x, i) => <li key={'w' + i} className="rc-warn">⚠ {x.text}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

const fmtShort = (iso: ISODate) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function GridRowView({ row: r, i, rows, setRows, ctx, others, weekEnd, split, onSplit }: {
  row: GridRow; i: number; rows: GridRow[]; setRows: (r: GridRow[]) => void; ctx: OptionContext; others: Map<ISODate, Set<string>>; weekEnd: boolean;
  split: Set<ISODate>; onSplit: (date: ISODate, on: boolean) => void;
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
      <tr className={cls} data-date={r.date}>{dateCell}<td className="sg-day">{DAY_SHORT[r.dow]}</td>
        <td colSpan={5} className="sg-note">{r.type === 'holiday' ? `🏫 No session — ${holidayName(r.date)}` : '⛔ Not available — rotator conflict'}</td></tr>
    );
  }
  const dl = didacticsOn(r.date);
  return (
    <>
      <tr className={cls} data-date={r.date}>
        {dateCell}
        <td className="sg-day">{DAY_SHORT[r.dow]}</td>
        <td>
          <select className="sg-type" aria-label={`${md(r.date)} day type`} value={r.type}
            onChange={e => setRows(setRowType(rows, i, e.target.value as DayType))}>
            {EDITABLE_TYPES.map(t => <option key={t} value={t}>{TYPE_ICONS[t]}</option>)}
          </select>
        </td>
        {r.type !== 'clinical' ? <td colSpan={4} className="sg-note">{WHOLE_DAY_LABELS[r.type]}</td> : (
          <DayCells row={r} i={i} rows={rows} setRows={setRows} ctx={ctx} others={others}
            split={split.has(r.date)} onSplit={on => onSplit(r.date, on)} />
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

const toggleSet = (set: Set<ISODate>, d: ISODate, on: boolean) => { const n = new Set(set); if (on) n.add(d); else n.delete(d); return n; };

/** Same real preceptor in both halves (and neither half locked): shown as one full-day cell. */
function isFullDay(r: GridRow): boolean {
  return !r.lockAM && !r.lockPM && !!r.am && r.am === r.pm && isRealProvider(r.am) && !r.am.startsWith('__') && rowLoc(r, 'am') === rowLoc(r, 'pm');
}

/**
 * AM and PM cells for a clinical row. A full day with one preceptor is merged into a
 * single provider + location cell (changing it changes both halves); "Split" shows the
 * two halves again to give the afternoon to someone else.
 */
function DayCells({ row: r, i, rows, setRows, ctx, others, split, onSplit }: {
  row: GridRow; i: number; rows: GridRow[]; setRows: (r: GridRow[]) => void; ctx: OptionContext; others: Map<ISODate, Set<string>>;
  split: boolean; onSplit: (on: boolean) => void;
}) {
  if (!isFullDay(r) || split) {
    return (
      <>
        <HalfCell row={r} i={i} half="am" rows={rows} setRows={setRows} ctx={ctx} others={others} />
        <HalfCell row={r} i={i} half="pm" rows={rows} setRows={setRows} ctx={ctx} others={others} />
      </>
    );
  }
  const value = r.am;
  const am = providerGroups(ctx, r.date, 'am', value, assignedFor(rows, i, 'am', others), '');
  const pm = providerGroups(ctx, r.date, 'pm', value, assignedFor(rows, i, 'pm', others), '');
  const pmOk = new Set(pm.flatMap(g => g.options.filter(o => !o.disabled).map(o => o.value)));
  // Full-day choices: providers free both halves; AM-only ones are listed but can't be picked here.
  const groups = am.map(g => ({
    ...g,
    options: g.options.map(o => (o.disabled || pmOk.has(o.value) || o.value === value ? o : { ...o, label: `${o.label} · AM only`, disabled: true })),
  }));
  const setBoth = (v: string) => setRows(setCell(setCell(rows, i, 'am', v), i, 'pm', v));
  return (
    <>
      <td colSpan={3} className="fullday">
        <div className="fullday-cell">
          <span className="fullday-tag">Full day</span>
          <select className="sg-prov" aria-label={`${md(r.date)} full-day provider`} value={value} onChange={e => setBoth(e.target.value)}>
            {FIXED_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            {groups.map(g => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map(o => <option key={o.value + o.label} value={o.value} disabled={o.disabled} className={o.tone ? 'opt-' + o.tone : undefined}>{o.label}</option>)}
              </optgroup>
            ))}
          </select>
          <button type="button" className="split-btn" onClick={() => onSplit(true)} aria-label={`Split ${md(r.date)} into AM and PM`}>Split AM/PM</button>
        </div>
      </td>
      <LocCell row={r} i={i} halves={['am', 'pm']} rows={rows} setRows={setRows} className="fullday" />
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
  // AM chosen, PM still open and that preceptor free in the afternoon: one click makes it a full day.
  const fullDay = half === 'am' && !r.lockPM && !r.pm && isRealProvider(value) && !value.startsWith('__')
    && providerGroups(ctx, r.date, 'pm', '', assignedFor(rows, i, 'pm', others), value).some(g => g.options.some(o => o.value === value && !o.disabled));
  return (
    <>
      <td className={half}>
        <div className="half-cell">
          <select className="sg-prov" aria-label={`${md(r.date)} ${half.toUpperCase()} provider`} value={value}
            onChange={e => setRows(setCell(rows, i, half, e.target.value))}>
            {FIXED_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            {groups.map(g => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map(o => <option key={o.value + o.label} value={o.value} disabled={o.disabled} className={o.tone ? 'opt-' + o.tone : undefined}>{o.label}</option>)}
              </optgroup>
            ))}
          </select>
          {fullDay && <button type="button" className="split-btn" onClick={() => setRows(setLoc(setCell(rows, i, 'pm', value), i, 'pm', r.amLoc || ''))}
            aria-label={`Make ${md(r.date)} a full day with ${value}`} title={`${value} for the afternoon too`}>Full day</button>}
        </div>
      </td>
      <LocCell row={r} i={i} halves={[half]} rows={rows} setRows={setRows} />
    </>
  );
}

/**
 * The location of a half (or of a merged full day): the provider's template location,
 * or another one chosen for this session, e.g. Santa Monica Medical Center instead of RRUMC.
 */
function LocCell({ row: r, i, halves, rows, setRows, className }: {
  row: GridRow; i: number; halves: ('am' | 'pm')[]; rows: GridRow[]; setRows: (r: GridRow[]) => void; className?: string;
}) {
  const h = halves[0];
  const value = r[h];
  if (!value || value.startsWith('__') || value === 'Online Curriculum') {
    const loc = cellLoc(value, r.date);
    return <td className={className}>{loc ? <span className={'loc-badge ' + locClass(loc)}>{locLabel(loc)}</span> : <span className="muted">—</span>}</td>;
  }
  const auto = cellLoc(value, r.date);
  const loc = rowLoc(r, h);
  const set = (v: string) => setRows(halves.reduce((acc, x) => setLoc(acc, i, x, v), rows));
  return (
    <td className={className}>
      <select className={'loc-select loc-badge ' + locClass(loc) + (loc !== auto ? ' chosen' : '')} value={loc === auto ? '' : loc}
        aria-label={`${md(r.date)} ${halves.length > 1 ? 'full-day' : h.toUpperCase()} location`} onChange={e => set(e.target.value)}
        title={loc !== auto ? `Changed from ${auto}` : 'Usual location for this provider; pick another if this session is elsewhere'}>
        <option value="">{locLabel(auto)}</option>
        {LOCATION_ORDER.filter(l => l !== auto).map(l => <option key={l} value={l}>{locLabel(l)}</option>)}
      </select>
    </td>
  );
}

// ---------- week overview ----------
const WEEK_OPEN_KEY = 'sched-week-open';
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches;
function readWeekOpen(): boolean {
  if (isPhone()) return false; // always starts folded on a phone
  try { return localStorage.getItem(WEEK_OPEN_KEY) === '1'; } catch { return false; }
}

/**
 * Who else is in clinic in the week being edited, folded to one line above the grid.
 * It follows the row last focused in the grid; Prev/Next browse the schedule's weeks.
 */
function WeekOverview({ rows, focusDate, rotId, rotators, history, cherngMap }: {
  rows: GridRow[]; focusDate: ISODate; rotId: string; rotators: Rotator[]; history: SchedEntry[]; cherngMap: Record<string, { am?: string; pm?: string }>;
}) {
  const weeks = useMemo(() => [...new Set(rows.map(r => mondayOf(r.date)))].sort(), [rows]);
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(readWeekOpen);
  useEffect(() => { if (focusDate) setPicked(mondayOf(focusDate)); }, [focusDate]);
  const week = weeks.includes(picked) ? picked : weeks[0];
  const idx = weeks.indexOf(week);
  const weekRows = useMemo(() => (week ? collectWeek(week, rotators, history, cherngMap) : []), [week, rotators, history, cherngMap]);
  if (!week) return null;
  const others = weekRows.filter(w => w.rotId !== rotId && Object.values(w.days).some(d => d && d.dayType === 'clinical' && (isRealProvider(d.am) || isRealProvider(d.pm)))).length;
  const toggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const next = e.currentTarget.open;
    setOpen(next);
    if (!isPhone()) try { localStorage.setItem(WEEK_OPEN_KEY, next ? '1' : '0'); } catch { /* private mode */ }
  };
  return (
    <details className="card week-fold" open={open} onToggle={toggle}>
      <summary className="week-fold-sum">
        <span aria-hidden>🗓</span>
        <span className="week-fold-title">Week of {md(week)}: {others ? `${others} other rotator${others > 1 ? 's' : ''} in clinic` : 'no other rotators in clinic'}</span>
        <span className="toggle-arrow" aria-hidden>{open ? '▾' : '▸'}</span>
      </summary>
      <div className="card-body">
        <div className="week-fold-bar">
          <span className="muted">All rotators that week, with this draft's unsaved changes</span>
          {weeks.length > 1 && (
            <div className="week-nav">
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx - 1])} disabled={idx <= 0} aria-label="Previous week">‹ Prev</button>
              <span className="week-label">{weekOptionLabel(week)}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx + 1])} disabled={idx >= weeks.length - 1} aria-label="Next week">Next ›</button>
            </div>
          )}
        </div>
        <WeekCalendar week={week} rows={weekRows} />
      </div>
    </details>
  );
}

// ---------- Cherng Scholar: scholar picker and session grid ----------
function CherngSetup({ rotators, today, rotId, view, editable, onView, onRotator }: {
  rotators: Rotator[]; today: ISODate; rotId: string; view: 'edit' | 'year'; editable: boolean;
  onView: (v: 'edit' | 'year') => void; onRotator: (id: string) => void;
}) {
  const byStart = (a: Rotator, b: Rotator) => (a.start || '').localeCompare(b.start || '');
  const mine = rotators.filter(r => r.type === 'cherng');
  const active = mine.filter(r => !isCompleted(r, today)).sort(byStart);
  const done = mine.filter(r => isCompleted(r, today)).sort(byStart);
  return (
    <section className="card" aria-label="Cherng Scholar setup">
      <div className="card-body sched-setup">
        {editable && view === 'edit' && (
          <div className="field">
            <label htmlFor="sched-cherng-rot">Scholar</label>
            <select id="sched-cherng-rot" value={rotId} onChange={e => onRotator(e.target.value)}>
              <option value="">— select scholar —</option>
              {active.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name}</option>)}
              {done.length > 0 && <optgroup label="Completed">{done.map(r => <option key={String(r.id)} value={String(r.id)}>{r.name} ✓</option>)}</optgroup>}
            </select>
          </div>
        )}
        {editable && (
          <div className="seg seg-sm" role="group" aria-label="Cherng view">
            <button className={'seg-btn' + (view === 'edit' ? ' on' : '')} aria-pressed={view === 'edit'} onClick={() => onView('edit')}>Sessions</button>
            <button className={'seg-btn' + (view === 'year' ? ' on' : '')} aria-pressed={view === 'year'} onClick={() => onView('year')}>Year view</button>
          </div>
        )}
        <a className="btn btn-ghost btn-sm cherng-public" href="#/cherngscholars" target="_blank" rel="noreferrer"
          title="Scholars' page: workshops, case reviews and clinic days (initials only); no sign-in">Scholar Curriculum &amp; Calendar ↗</a>
        {!editable && <p className="muted">Cherng sessions can be edited here once rotators are saved as planner records (button on the Rotators page).</p>}
        {editable && !mine.length && <p className="muted">No Cherng scholars yet. Add them on the Rotators page.</p>}
      </div>
    </section>
  );
}

function CherngGrid({ rot, rows, setRows, status, busy, ctx, others, rules, onFocusDate, onProblem, onSave, onApprove, onPrint }: {
  rot: Rotator; rows: GridRow[]; setRows: (r: GridRow[]) => void; status: { approved: boolean; version: number };
  busy: boolean; ctx: OptionContext; others: Map<ISODate, Set<string>>; rules: RulesProps;
  onFocusDate: (d: ISODate) => void; onProblem: (text: string) => void; onSave: () => void; onApprove: () => void; onPrint: () => void;
}) {
  const [addDate, setAddDate] = useState('');
  const [moving, setMoving] = useState(-1);
  const [split, setSplit] = useState<Set<ISODate>>(new Set());
  const blocks = openBlocks(rules.issues, rules.exceptions).length;
  const sessions = rows.filter(r => r.type === 'clinical').length;
  const add = () => {
    const res = addCherngDate(rows, rot, addDate);
    if (res.problem) { onProblem(DATE_PROBLEM_TEXT[res.problem]); return; }
    setRows(res.rows);
    setAddDate('');
    onFocusDate(addDate);
  };
  const move = (i: number, date: string) => {
    if (!date) return;
    const res = moveCherngDate(rows, i, rot, date);
    if (res.problem) { onProblem(DATE_PROBLEM_TEXT[res.problem]); return; }
    setRows(res.rows);
    setMoving(-1);
    onFocusDate(date);
  };
  return (
    <section className="card" aria-labelledby="sched-cherng-h">
      <div className="card-head"><span aria-hidden>📅</span><div>
        <div className="card-title" id="sched-cherng-h">{rot.name} · {rot.start ? fmtShort(rot.start) : '?'} – {rot.end ? fmtShort(rot.end) : '?'}</div>
        <div className="card-sub">{sessions} session{sessions === 1 ? '' : 's'} · grouped by month</div></div>
        {status.approved && <span className="badge-ok">✓ Approved · v{status.version}</span>}
      </div>
      <div className="sched-legend" aria-label="Dropdown key">
        <span>★ preferred time</span><span className="muted">no star: available, not preferred</span>
        <span className="warn">⚠ assigned this week or with another rotator</span><span>🚫 blocked</span>
      </div>
      <div className="cherng-add chip-add">
        <label htmlFor="cherng-add-date">Add a date</label>
        <input id="cherng-add-date" type="date" value={addDate} min={rot.start} max={rot.end}
          onChange={e => setAddDate(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button className="btn btn-ghost btn-sm" onClick={add} disabled={!addDate}>➕ Add a date</button>
      </div>
      {!rows.length ? <div className="empty">No sessions yet. Add the first date above.</div> : (
        <div className="table-wrap">
          <table className="sched-grid cherng-grid" aria-label="Cherng session grid" onFocusCapture={e => focusRow(e, onFocusDate)}>
            <thead><tr>
              <th scope="col">Date</th><th scope="col">Day</th>
              <th scope="col" className="am">AM provider</th><th scope="col">AM location</th>
              <th scope="col" className="pm">PM provider</th><th scope="col">PM location</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            {byMonth(rows).map(g => (
              <tbody key={g.ym}>
                <tr className="sg-month"><th colSpan={7} scope="rowgroup">{g.label} · {g.items.length} session{g.items.length === 1 ? '' : 's'}</th></tr>
                {g.items.map(({ row: r, i }) => (
                  <tr key={r.date} className={`sg-row t-${r.type}${r.conflict ? ' has-conflict' : ''}`} data-date={r.date}>
                    <th scope="row" className="sg-date">
                      {moving === i ? (
                        <input type="date" className="sg-move" aria-label={`Move ${md(r.date)} to`} defaultValue={r.date} min={rot.start} max={rot.end}
                          autoFocus onChange={e => move(i, e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setMoving(-1); }} />
                      ) : md(r.date)}
                      {r.conflict && <span className="sg-flag conflict">⛔ {r.conflict}</span>}
                      {r.siteClosed && <span className="sg-flag closed">🚫 {r.siteClosed}</span>}
                    </th>
                    <td className="sg-day">{DAY_SHORT[r.dow]}</td>
                    {r.type === 'clinical' ? (
                      <DayCells row={r} i={i} rows={rows} setRows={setRows} ctx={ctx} others={others}
                        split={split.has(r.date)} onSplit={on => setSplit(toggleSet(split, r.date, on))} />
                    ) : (
                      <td colSpan={4} className="sg-note">{r.type === 'holiday' ? `🏫 No session — ${holidayName(r.date)}. Move or remove this date.` : '⛔ Scholar not available — move or remove this date.'}</td>
                    )}
                    <td className="sg-actions">
                      {moving === i
                        ? <button className="btn btn-ghost btn-sm" onClick={() => setMoving(-1)}>Cancel</button>
                        : <button className="btn btn-ghost btn-sm" onClick={() => setMoving(i)} aria-label={`Move ${md(r.date)}`}>Move</button>}
                      <button className="btn btn-ghost btn-sm" onClick={() => { setRows(removeCherngDate(rows, i)); setMoving(-1); }} aria-label={`Remove ${md(r.date)}`}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <RuleChecks {...rules} />
      <GridActions status={status} busy={busy} blocks={blocks} onSave={onSave} onApprove={onApprove} onPrint={onPrint} />
    </section>
  );
}

// ---------- saved schedule, read-only ----------
function SavedView({ entry, rotators, history, today, onClose, onEdit, onPrint, onDelete }: {
  entry: SchedEntry; rotators: Rotator[]; history: SchedEntry[]; today: ISODate; onClose: () => void; onEdit: () => void; onPrint: () => void; onDelete: () => void;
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
      {!!entry.exceptions?.length && <p className="sched-reason">Exceptions {entry.approved ? 'approved' : 'allowed'}: {entry.exceptions.join(' · ')}</p>}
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
              if (g.am && g.am === g.pm && isRealProvider(g.am) && !g.am.startsWith('__')) return <tr key={i} className="sg-row">{head}<td>🏥</td><td colSpan={2}>Full day · {g.am}</td></tr>;
              return <tr key={i} className="sg-row">{head}<td>🏥</td><td>{out(g.am)}</td><td>{out(g.pm)}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      {r && entry.approved && tabFor(r, entry) === 'cherng' && <InviteCard entry={entry} rotator={r} history={history} today={today} />}
      <div className="card-actions">
        {canEdit && <button className="btn btn-primary btn-sm" onClick={onEdit}>✏️ Edit schedule</button>}
        <button className="btn btn-ghost btn-sm" onClick={onPrint}>🖨 Print</button>
        <button className="btn btn-danger btn-sm" onClick={onDelete}>🗑 Delete</button>
      </div>
    </section>
  );
}

// ---------- approve / update ----------
function ApproveDialog({ open, isUpdate, nextVersion, emptyDates, exceptions, busy, onClose, onConfirm }: {
  open: boolean; isUpdate: boolean; nextVersion: number; emptyDates: ISODate[]; exceptions: string[]; busy: boolean;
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
        <div className="alert alert-warn" role="alert">These days are missing a provider: <strong>{emptyDates.map(md).join(', ')}</strong>. Approve anyway?</div>
      ) : (
        <>
          <p className="muted">{isUpdate ? `Saves as v${nextVersion}; earlier versions stay in saved schedules.` : 'Select the approver to confirm.'}</p>
          {exceptions.length > 0 && (
            <div className="alert alert-warn appr-exceptions" role="note">
              <strong>Approving also confirms {exceptions.length === 1 ? 'this exception' : `these ${exceptions.length} exceptions`}:</strong>
              <ul>{exceptions.map(x => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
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
        <p className="muted">Each scholar's approved sessions for the year, one column per provider. For printing.</p>
        {(tables ? tables.length > 0 : !!html) && <button className="btn btn-ghost btn-sm" onClick={print}>🖨 Print</button>}
      </div>
      {tables ? (
        tables.length ? <div ref={ref} className="cherng-cards">{tables.map(t => <CherngCard key={t.id} t={t} />)}</div>
          : <div className="card"><div className="empty">No approved sessions yet. Build a scholar's sessions under Sessions, then approve them.</div></div>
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

/**
 * Calendar invitation for an approved Cherng schedule: an .ics file of the scholar's upcoming
 * sessions (sessions removed since the previous version go out as cancelled) and an email to send it with.
 */
function InviteCard({ entry, rotator, history, today }: { entry: SchedEntry; rotator: Rotator; history: SchedEntry[]; today: ISODate }) {
  const version = entry.version || 1;
  const base = (entry.key ?? '').replace(/-v\d+$/, '');
  const prev = useMemo(() => familyEntries(history, base)
    .filter(h => h.approved && (h.version || 1) < version)
    .sort((a, b) => (b.version || 1) - (a.version || 1))[0], [history, base, version]);
  const events = useMemo(() => sessionEvents(entry.resGrid || entry.ms4Grid || [], rotator.id), [entry, rotator.id]);
  const changes = useMemo(() => inviteChanges(prev ? sessionEvents(prev.resGrid || prev.ms4Grid || [], rotator.id) : null, events, today), [prev, events, rotator.id, today]);
  const [from, setFrom] = useState(() => { try { return localStorage.getItem('invite-from') || ''; } catch { return ''; } });
  const [status, setStatus] = useState('');
  // Inpatient consult pager numbers live in Supabase (coordinators only), not in the public code
  const [pagers, setPagers] = useState<Record<string, string>>({});
  const [pagerEdit, setPagerEdit] = useState<Record<string, string>>({});
  const [pagerMsg, setPagerMsg] = useState('');
  useEffect(() => {
    let live = true;
    api.loadClinicPagers().then(p => { if (live) { setPagers(p); setPagerEdit(p); } }).catch(() => { if (live) setPagerMsg('Could not load the consult pagers.'); });
    return () => { live = false; };
  }, []);
  const missing = missingPagers(events, pagers, today);
  async function savePagers() {
    const clean = Object.fromEntries(Object.entries(pagerEdit).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    try { await api.saveClinicPagers(clean); setPagers(clean); setPagerMsg('✓ Saved for all coordinators'); }
    catch (e) { setPagerMsg('Could not save: ' + (e as Error).message); }
  }
  const mail = inviteEmail({ name: rotator.name, events, changes, version, today, from, pagers });
  const upcoming = events.filter(e => e.date >= today).length;
  const email = typeof rotator.email === 'string' ? rotator.email : '';

  function download() {
    const blob = new Blob([icsFile({ events, removed: changes.removed, sequence: version, now: new Date(), today, pagers })], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = icsFileName(rotator.name, version);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(mail.body); setStatus('✓ Email copied'); }
    catch { setStatus('Could not copy: select the text and copy it'); }
  }
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(mail.subject)}`;
  const summary = [
    `${upcoming} upcoming session${upcoming === 1 ? '' : 's'}`,
    prev ? `since v${prev.version || 1}: ${changes.added.length} added, ${changes.changed.length} changed, ${changes.removed.length} removed` : '',
  ].filter(Boolean).join(' · ');

  return (
    <section className="invite-card" aria-labelledby="invite-h">
      <h3 id="invite-h">📅 Send the calendar invitation</h3>
      <p className="muted">{summary}. Download the file and send it with the email below{email ? ` to ${email}` : ''}.</p>
      <ol className="invite-steps">
        <li><button className="btn btn-primary btn-sm" onClick={download} disabled={!upcoming && !changes.removed.length}>⬇ Download calendar file (.ics)</button></li>
        <li>
          <a className="btn btn-ghost btn-sm" href={mailto}>✉ Start email{email ? '' : ' (no email on file)'}</a>{' '}
          <button className="btn btn-ghost btn-sm" onClick={() => void copy()}>📋 Copy email text</button>
          <span className="copy-status" role="status">{status}</span>
        </li>
        <li className="muted">Then attach the downloaded file to the email and send it.</li>
      </ol>
      {missing.length > 0 && (
        <p className="invite-warn" role="alert">⚠ No consult pager number for {missing.map(l => CLINICS[l].short).join(' and ')} yet: the invitation will say to page the consult service without the number. Add it below.</p>
      )}
      <details className="invite-pagers" open={missing.length > 0}>
        <summary>Inpatient consult pagers (coordinators only)</summary>
        <p className="muted">Kept in the planner's database, not on the public site. Used in invitations for inpatient sessions.</p>
        <div className="invite-pager-fields">
          {PAGER_SITES.map(k => (
            <label key={k}>{CLINICS[k].short}
              <input value={pagerEdit[k] ?? ''} placeholder="e.g. p12345" onChange={e => setPagerEdit(p => ({ ...p, [k]: e.target.value }))} />
            </label>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={() => void savePagers()}>Save pagers</button>
          <span className="copy-status" role="status">{pagerMsg}</span>
        </div>
      </details>
      <label className="invite-from">Sign as
        <input value={from} placeholder="Your name" onChange={e => { setFrom(e.target.value); try { localStorage.setItem('invite-from', e.target.value); } catch { /* private mode */ } }} />
      </label>
      <details className="invite-preview">
        <summary>Preview: {mail.subject}</summary>
        <pre>{mail.body}</pre>
      </details>
    </section>
  );
}

/** The rotator with its Session dates (both stored forms) set from the grid. */
function withSessions(r: Rotator, sessions: { date: ISODate; session?: string }[]): Rotator {
  return { ...r, dates: sessions.map(x => x.date), dateSessions: sessions };
}
