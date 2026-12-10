// Weekly Email: the week's rotator calendar and the email to preceptors (calendar included, ready to paste).
// Logic lives in src/lib/weekly.ts.
import { useEffect, useMemo, useState } from 'react';
import '../styles/emails.css';
import '../styles/weekly.css';
import { todayISO } from '../lib/rotators';
import { useRotatorData } from '../lib/useRotatorData';
import {
  collectWeek, defaultWeek, emailHtml, emailMailto, rotatorWeeks, weekOptionLabel, weeklyEmail,
} from '../lib/weekly';
import { WeekCalendar } from './WeekCalendar';

const FROM_KEY = 'ewm_email_from'; // same key as the legacy planner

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

  const html = useMemo(() => (email && week ? emailHtml(email, week) : ''), [email, week]);

  const [copied, setCopied] = useState('');
  useEffect(() => { setCopied(''); }, [email]);
  /** Copies the body as formatted text (the calendar pastes as a table), with plain text for apps that want it. */
  async function copyBody() {
    if (!email) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([email.body], { type: 'text/plain' }),
        })]);
      } else {
        await navigator.clipboard.writeText(email.body);
      }
      setCopied('✓ Copied the email body — paste it into the message');
    } catch { setCopied('failed'); }
  }
  async function copyText(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setCopied(`✓ Copied ${what}`); } catch { setCopied('failed'); }
  }

  const loading = rotators === null;

  return (
    <div className="panel-body weekly">
      {error && <div className="alert alert-warn" role="alert">{error}</div>}

      <section className="card" aria-labelledby="wk-cal-h">
        <div className="card-head"><span aria-hidden>📅</span><div>
          <div className="card-title" id="wk-cal-h">Draft Schedule to Preceptors</div>
          <div className="card-sub">Weekly rotator calendar from saved schedules — it goes into the email below</div></div>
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
          <div className="card-sub">Built from the week above, calendar included — no screenshot needed</div></div></div>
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
            <div className="recip-row">
              <output id="wk-to" className="readonly recip">{email?.to ?? '—'}</output>
              <button className="btn btn-ghost btn-sm" onClick={() => void copyText(email!.toEmails.join('; '), 'To')} disabled={!email?.toEmails.length}>Copy</button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="wk-cc">Cc</label>
            <div className="recip-row">
              <output id="wk-cc" className="readonly recip">{email?.cc || '—'}</output>
              <button className="btn btn-ghost btn-sm" onClick={() => void copyText(email!.ccEmails.join('; '), 'Cc')} disabled={!email?.ccEmails.length}>Copy</button>
            </div>
          </div>
          <ol className="wk-steps">
            <li><a className={'btn btn-ghost btn-sm' + (email?.toEmails.length ? '' : ' disabled')} href={email?.toEmails.length ? emailMailto(email) : undefined}
              aria-disabled={!email?.toEmails.length}>✉️ Open in email app</a> — To, Cc and Subject are filled in</li>
            <li><button className="btn btn-primary btn-sm" onClick={() => void copyBody()} disabled={!email}>📋 Copy email body</button> — then paste it into the message; the calendar comes in as a table</li>
          </ol>
          <span className={'copy-status' + (copied === 'failed' ? ' failed' : '')} role="status">
            {copied === 'failed' ? 'Could not copy — select the preview below and copy it' : copied}
          </span>
          <div className="preview">
            <div className="preview-head"><span className="preview-label">Email body preview</span></div>
            {email
              // Our own HTML: every value in it is escaped by emailHtml.
              ? <div className="wk-email" aria-label="Email preview" tabIndex={0} dangerouslySetInnerHTML={{ __html: html }} />
              : <pre aria-label="Email preview" tabIndex={0}>Select a week above to build the email.</pre>}
          </div>
        </div>
      </section>
    </div>
  );
}
