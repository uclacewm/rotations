// Weekly Email: the week's rotator calendar (to screenshot) and the email to preceptors.
// Logic lives in src/lib/weekly.ts.
import { useEffect, useMemo, useState } from 'react';
import '../styles/emails.css';
import '../styles/weekly.css';
import { TYPE_LABELS, todayISO, type ISODate } from '../lib/rotators';
import { useRotatorData } from '../lib/useRotatorData';
import {
  cellFor, collectWeek, defaultWeek, doubleBooked, emailClipboardText, holidayName, monthDay, rotatorWeeks,
  weekDates, weekOptionLabel, weeklyEmail, type Cell, type Chip, type WeekRow,
} from '../lib/weekly';

const FROM_KEY = 'ewm_email_from'; // same key as the legacy planner
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

function readFrom(): string {
  try { return localStorage.getItem(FROM_KEY) ?? ''; } catch { return ''; }
}

export function WeeklyEmailPanel() {
  const { rotators, history, cherngMap, error } = useRotatorData();
  const list = useMemo(() => rotators ?? [], [rotators]);
  const today = todayISO();
  const weeks = useMemo(() => rotatorWeeks(list), [list]);
  const [picked, setPicked] = useState('');
  const week = picked && weeks.includes(picked) ? picked : defaultWeek(weeks, today);
  const idx = weeks.indexOf(week);
  const current = defaultWeek(weeks, today);

  const [from, setFrom] = useState(readFrom);
  useEffect(() => { try { if (from.trim()) localStorage.setItem(FROM_KEY, from.trim()); } catch { /* private mode */ } }, [from]);

  const rows = useMemo(() => (week ? collectWeek(week, list, history, cherngMap) : []), [week, list, history, cherngMap]);
  const email = useMemo(() => (week ? weeklyEmail(week, list, history, cherngMap, from) : null), [week, list, history, cherngMap, from]);

  const [copied, setCopied] = useState<'' | 'ok' | 'failed'>('');
  useEffect(() => { setCopied(''); }, [email]);
  async function copy() {
    if (!email) return;
    try { await navigator.clipboard.writeText(emailClipboardText(email)); setCopied('ok'); }
    catch { setCopied('failed'); }
  }

  const loading = rotators === null;

  return (
    <div className="panel-body weekly">
      {error && <div className="alert alert-warn" role="alert">{error}</div>}

      <section className="card" aria-labelledby="wk-cal-h">
        <div className="card-head"><span aria-hidden>📅</span><div>
          <div className="card-title" id="wk-cal-h">Draft Schedule to Preceptors</div>
          <div className="card-sub">Weekly rotator calendar from saved schedules — screenshot it for the email</div></div>
          {weeks.length > 0 && (
            <div className="card-head-actions week-nav">
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx - 1])} disabled={idx <= 0} aria-label="Previous week">‹ Prev</button>
              <label className="sr-only" htmlFor="wk-week">Week</label>
              <select id="wk-week" value={week} onChange={e => setPicked(e.target.value)}>
                {weeks.map(w => <option key={w} value={w}>{weekOptionLabel(w)}</option>)}
              </select>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx + 1])} disabled={idx >= weeks.length - 1} aria-label="Next week">Next ›</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(current)} disabled={week === current}>Today</button>
            </div>
          )}
        </div>
        <div className="card-body">
          {loading ? <div className="empty">Loading…</div>
            : !week ? <div className="empty">No rotator dates found.</div>
            : <WeekCalendar week={week} rows={rows} />}
        </div>
      </section>

      <section className="card emails" aria-labelledby="wk-email-h">
        <div className="card-head"><span aria-hidden>✉️</span><div>
          <div className="card-title" id="wk-email-h">Weekly Preceptor Email</div>
          <div className="card-sub">Built from the week above — copy and send to the preceptors</div></div></div>
        <div className="card-body">
          <div className="fields two">
            <div className="field">
              <label htmlFor="wk-from">From name</label>
              <input id="wk-from" value={from} onChange={e => setFrom(e.target.value)} placeholder="Your name" />
            </div>
            <div className="field">
              <label htmlFor="wk-subject">Subject</label>
              <output id="wk-subject" className="readonly">{email?.subject ?? '—'}</output>
            </div>
          </div>
          <div className="field">
            <label htmlFor="wk-to">To</label>
            <output id="wk-to" className="readonly recip">{email?.to ?? '—'}</output>
          </div>
          <div className="field">
            <label htmlFor="wk-cc">Cc</label>
            <output id="wk-cc" className="readonly recip">{email?.cc || '—'}</output>
          </div>
          <div className="preview">
            <div className="preview-head">
              <span className="preview-label">Email body</span>
              <button className="btn btn-primary btn-sm" onClick={() => void copy()} disabled={!email}>📋 Copy email</button>
              <span className={'copy-status' + (copied === 'failed' ? ' failed' : '')} role="status">
                {copied === 'ok' ? '✓ Copied subject, To, Cc and body' : copied === 'failed' ? 'Could not copy — select the text and copy it' : ''}
              </span>
            </div>
            <pre aria-label="Email preview" tabIndex={0}>{email?.body ?? 'Select a week above to build the email.'}</pre>
          </div>
        </div>
      </section>
    </div>
  );
}

function WeekCalendar({ week, rows }: { week: ISODate; rows: WeekRow[] }) {
  const dates = weekDates(week);
  const booked = useMemo(() => doubleBooked(rows), [rows]);
  const n = Math.max(rows.length, 1);
  const holidayCell = (d: ISODate) => (
    <td key={d} className="wc-cell wc-holiday" rowSpan={n}><div aria-hidden>🎊</div><div>{holidayName(d)}</div></td>
  );
  return (
    <div className="table-wrap">
      <table className="week-cal" aria-label={`Rotator schedule, ${weekOptionLabel(week)}`}>
        <thead>
          <tr>
            <th className="wc-corner" scope="col">Rotator</th>
            {dates.map((d, i) => (
              <th key={d} scope="col" className={holidayName(d) ? 'wc-holiday' : ''}>{DAY_NAMES[i]}<span className="wc-date">{monthDay(d)}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <th scope="row" className="wc-rot wc-none">No schedules yet</th>
              {dates.map(d => (holidayName(d) ? holidayCell(d) : <td key={d} className="wc-cell" />))}
            </tr>
          ) : rows.map((r, ri) => (
            <tr key={r.rotId}>
              <th scope="row" className="wc-rot">
                <span className={`wc-badge t-${r.rotType}`}>{TYPE_LABELS[r.rotType] ?? r.rotType}</span>
                <span className="wc-name">{r.rotName || '—'}</span>
              </th>
              {dates.map(d => {
                if (holidayName(d)) return ri === 0 ? holidayCell(d) : null;
                return <CellView key={d} cell={cellFor(r.days[d], r.rotType, booked)} rotType={r.rotType} />;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SPECIAL: Record<string, { icon: string; label: string }> = {
  online: { icon: '📗', label: 'Online' },
  jeopardy: { icon: '🔔', label: 'Jeopardy' },
  sick: { icon: '🤒', label: 'Sick' },
};

function CellView({ cell, rotType }: { cell: Cell; rotType: string }) {
  if (cell.kind === 'none') return <td className="wc-cell"><ChipView chip={{ kind: 'dash' }} rotType={rotType} /></td>;
  if (cell.kind === 'blocked') return <td className="wc-cell wc-muted"><ChipView chip={{ kind: 'dash' }} rotType={rotType} /></td>;
  if (cell.kind !== 'clinical') {
    const s = SPECIAL[cell.kind];
    return <td className={`wc-cell wc-special wc-${cell.kind}`}><div aria-hidden>{s.icon}</div><div>{s.label}</div></td>;
  }
  return (
    <td className="wc-cell">
      {cell.both ? (
        <div><ChipView chip={cell.both} rotType={rotType} /><span className="wc-half both">AM+PM</span></div>
      ) : (
        <>
          <div><span className="wc-half am">AM</span><ChipView chip={cell.am} rotType={rotType} /></div>
          <div><span className="wc-half pm">PM</span><ChipView chip={cell.pm} rotType={rotType} /></div>
        </>
      )}
    </td>
  );
}

function ChipView({ chip, rotType }: { chip: Chip; rotType: string }) {
  switch (chip.kind) {
    case 'dash': return <span className="wc-chip empty" aria-label="none">—</span>;
    case 'tbd': return <span className={`wc-chip tbd t-${rotType}`}>TBD</span>;
    case 'blocked': return <span className="wc-chip conflict">⛔ Conflict</span>;
    case 'online': return <span className="wc-chip special">📗 Online</span>;
    case 'provider': return (
      <span className={`wc-chip tier-${chip.tier}`}
        title={`${chip.name}${chip.fullLoc ? ' · ' + chip.fullLoc : ''}${chip.doubleBooked ? ' · also assigned to another rotator this week' : ''}`}>
        {chip.name}{chip.cred && `, ${chip.cred}`}
        {chip.loc && <span className="wc-loc">{chip.loc}</span>}
        {chip.doubleBooked && <span className="wc-warn" aria-label="also assigned to another rotator this week"> ⚠️</span>}
      </span>
    );
  }
}
