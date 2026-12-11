// Training Hours: each Cherng Scholar's completed and scheduled hours for the program year,
// a copyable report for leadership, and attendance (every past session counts unless it is
// marked missed; Academic Day & Case Conferences counts only when ticked). Logic lives in
// src/lib/trainingHours.ts.
import { Fragment, useEffect, useMemo, useState } from 'react';
import '../styles/emails.css';
import '../styles/hours.css';
import * as api from '../lib/api';
import { openPanel } from '../lib/plannerNav';
import { todayISO } from '../lib/rotators';
import { cohortLabel } from '../lib/scholars';
import {
  CLINIC_HALF_HOURS, CLINIC_REQUIRED_HOURS, fmtHours, hoursDate, hoursReport, hoursRows, hoursYears, type HoursRow, type MissedMap, type Tally,
} from '../lib/trainingHours';
import { useRotatorData } from '../lib/useRotatorData';
import { ACADEMIC_DAY, type Cohort } from '../data/scholars';

const longDay = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const range = (from: string, to: string) => `${longDay(from)} – ${longDay(to)}`;

function TallyCell({ t, strong, label, required }: { t: Tally; strong?: boolean; label: string; required?: number }) {
  return (
    <td className={'hrs-num' + (strong ? ' strong' : '')} data-label={label}>
      <b>{fmtHours(t.done)}</b><span className="hrs-of"> of {fmtHours(t.planned)} h</span>
      {required !== undefined && (
        <div className={'hrs-req' + (t.done >= required ? ' met' : t.planned < required ? ' short' : '')}>
          {t.done >= required ? `✓ ${required} h requirement met` : t.planned < required ? `${required} h required · ${fmtHours(required - t.planned)} h not yet scheduled` : `${required} h required`}
        </div>
      )}
    </td>
  );
}

function AcademicCell({ r }: { r: HoursRow }) {
  const { attended, ahead } = r.academic;
  const need = ACADEMIC_DAY.minimum - attended;
  return (
    <td className="hrs-num" data-label="Academic Day">
      <b>{attended}</b><span className="hrs-of"> attended</span>
      <div className={'hrs-req' + (need <= 0 ? ' met' : need > ahead ? ' short' : '')}>
        {need <= 0 ? `✓ minimum of ${ACADEMIC_DAY.minimum} met` : need > ahead ? `${need} more needed, only ${ahead} left` : `${need} more to reach ${ACADEMIC_DAY.minimum}`}
      </div>
    </td>
  );
}

/** Hours & Attendance tab of Planner → Cherng Scholars. */
export function TrainingHoursPanel({ cohorts }: { cohorts: Cohort[] }) {
  const { rotators, cherngMap, error } = useRotatorData();
  const list = useMemo(() => rotators ?? [], [rotators]);
  const today = todayISO();
  const years = useMemo(() => hoursYears(list), [list]);
  const [picked, setPicked] = useState('');
  const year = picked && years.includes(picked) ? picked : (years.find(y => y === cohortLabel(today)) ?? years[0] ?? '');

  const [missed, setMissed] = useState<MissedMap>({});
  const [missedErr, setMissedErr] = useState('');
  useEffect(() => { api.loadCherngMissed().then(setMissed).catch(e => setMissedErr('Could not load attendance: ' + (e as Error).message)); }, []);

  const rows = useMemo(() => (year ? hoursRows(list, cherngMap, missed, today, year, cohorts) : []), [list, cherngMap, missed, today, year, cohorts]);
  const [open, setOpen] = useState('');
  const [saving, setSaving] = useState('');

  async function toggle(r: HoursRow, key: string, isMissed: boolean) {
    setSaving(r.id + key);
    setMissed(m => { // shown at once; replaced by the saved copy below
      const mine = { ...(m[r.id] ?? {}) };
      if (isMissed) mine[key] = true; else delete mine[key];
      return { ...m, [r.id]: mine };
    });
    try { setMissed(await api.setCherngMissed(r.id, key, isMissed)); setMissedErr(''); }
    catch (e) { setMissedErr('Could not save attendance: ' + (e as Error).message); setMissed(await api.loadCherngMissed().catch(() => missed)); }
    finally { setSaving(''); }
  }

  const [copied, setCopied] = useState('');
  async function copyReport() {
    const { text, html } = hoursReport(rows, year, today);
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        })]);
      } else await navigator.clipboard.writeText(text);
      setCopied('✓ Copied — paste it into an email; it comes in as a table');
    } catch { setCopied('failed'); }
  }

  const loading = rotators === null;

  return (
    <div className="panel-body hours">
      {error && <div className="alert alert-warn" role="alert">{error}</div>}
      {missedErr && <div className="alert alert-warn" role="alert">{missedErr}</div>}

      <section className="card" aria-labelledby="hrs-h">
        <div className="card-head"><span aria-hidden>⏱️</span><div>
          <div className="card-title" id="hrs-h">Cherng Scholar Training Hours</div>
          <div className="card-sub">Completed so far, of what's scheduled for the year · clinic half-day = {CLINIC_HALF_HOURS} h · cancelled sessions don't count</div></div>
          {years.length > 0 && (
            <div className="card-head-actions">
              <label className="sr-only" htmlFor="hrs-year">Program year</label>
              <select id="hrs-year" value={year} onChange={e => { setPicked(e.target.value); setOpen(''); }}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <button className="btn btn-primary btn-sm" onClick={() => void copyReport()} disabled={!rows.length}>📋 Copy</button>
            </div>
          )}
        </div>
        <div className="card-body">
          <span className={'copy-status' + (copied === 'failed' ? ' failed' : '')} role="status">
            {copied === 'failed' ? 'Could not copy — select the table and copy it' : copied}
          </span>
          {loading ? <div className="empty">Loading…</div>
            : !rows.length ? <div className="empty">No Cherng Scholars with a start date yet.</div>
            : (
              <div className="hrs-wrap">
                <table className="hrs-table" aria-label="Training hours">
                  <thead><tr><th>Scholar</th><th>Clinic</th><th>Workshops</th><th>Case reviews</th><th>Total</th><th>Academic Day</th><th>Attendance</th></tr></thead>
                  <tbody>
                    {rows.map(r => (
                      <Fragment key={r.id}>
                        <tr>
                          <th scope="row">{r.name}<div className="hrs-sub">{range(r.from, r.to)}</div></th>
                          <TallyCell t={r.clinic} label="Clinic" required={CLINIC_REQUIRED_HOURS} /><TallyCell t={r.workshop} label="Workshops" /><TallyCell t={r.case} label="Case reviews" /><TallyCell t={r.total} label="Total" strong /><AcademicCell r={r} />
                          <td className="hrs-act">
                            <button className="btn btn-ghost btn-sm" aria-expanded={open === r.id} onClick={() => setOpen(o => (o === r.id ? '' : r.id))}
                              aria-label={`Attendance for ${r.name}`}>
                              {r.missed ? <span className="hrs-missed-n">{r.missed} missed</span> : 'All attended'} {open === r.id ? '▴' : '▾'}
                            </button>
                          </td>
                        </tr>
                        {open === r.id && (
                          <tr className="hrs-detail"><td colSpan={7}>
                            <Attendance r={r} missed={missed[r.id] ?? {}} today={today} saving={saving} onToggle={(k, m) => void toggle(r, k, m)} />
                          </td></tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </div>
      </section>
    </div>
  );
}

function Attendance({ r, missed, today, saving, onToggle }: {
  r: HoursRow; missed: Record<string, true>; today: string; saving: string; onToggle: (key: string, missed: boolean) => void;
}) {
  const past = r.items.filter(it => it.date < today);
  const ahead = r.items.filter(it => it.date >= today);
  return (
    <div className="hrs-att" aria-label={`Attendance for ${r.name}`} role="group">
      <p className="hrs-help">
        Every past session counts as attended. Untick one to mark it missed and take its hours off.
        To move or cancel a clinic day, change it in <button className="btn-link" onClick={() => openPanel({ panel: 'schedule', tab: 'cherng', rotId: r.id })}>Draft Schedule → Cherng Scholar</button>.
      </p>
      {!past.length ? <div className="empty">No sessions have happened yet.</div> : (
        <ul className="hrs-items">
          {past.map(it => {
            const off = !!missed[it.key];
            return (
              <li key={it.key} className={off ? 'off' : ''}>
                <label>
                  <input type="checkbox" checked={!off} disabled={saving === r.id + it.key} onChange={e => onToggle(it.key, !e.target.checked)} />
                  <span className="hrs-date">{hoursDate(it.date)}</span>
                  <span className={`hrs-kind k-${it.kind}`}>{it.label}</span>
                  <span className="hrs-h">{fmtHours(it.hours)} h</span>
                  {off && <span className="hrs-tag">Missed</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {ahead.length > 0 && <p className="hrs-help">Still to come: {ahead.length} session{ahead.length > 1 ? 's' : ''}, {fmtHours(ahead.reduce((s, it) => s + it.hours, 0))} h.</p>}

      <h4 className="hrs-att-h">{ACADEMIC_DAY.title}</h4>
      <p className="hrs-help">
        Zoom talks, optional each time, with at least {ACADEMIC_DAY.minimum} expected during the year. Tick the ones {r.name.split(' ')[0]} attended.
        Dates are set in the Sessions tab.
      </p>
      {!r.academic.held.length ? <div className="empty">None held yet.</div> : (
        <ul className="hrs-items" aria-label={`${ACADEMIC_DAY.title} attendance`}>
          {r.academic.held.map(({ key, date, title, speaker, label }) => {
            const went = !!missed[key];
            return (
              <li key={key}>
                <label>
                  <input type="checkbox" checked={went} disabled={saving === r.id + key} onChange={e => onToggle(key, e.target.checked)} />
                  <span className="hrs-date">{hoursDate(date)}</span>
                  <span className="hrs-kind k-academic">{title ? `${label}: ${title}` : label}</span>
                  {speaker && <span className="hrs-speaker">{speaker}</span>}
                  {went && <span className="hrs-tag ok">Attended</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {r.academic.ahead > 0 && <p className="hrs-help">Still to come: {r.academic.ahead} Academic Day{r.academic.ahead > 1 ? 's' : ''}.</p>}
    </div>
  );
}
