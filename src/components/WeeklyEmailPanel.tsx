// Weekly Email: the week's rotator calendar and the email to preceptors (calendar included, ready to
// paste). Sent before the week (Thu/Fri), so it opens on next week. Calendar, rotator list and To line
// come from approved schedules only, with checks to look at before sending. Logic: src/lib/weekly.ts.
import { useEffect, useMemo, useState } from 'react';
import '../styles/emails.css';
import '../styles/weekly.css';
import { htmlToPng } from '../lib/htmlPicture';
import { todayISO } from '../lib/rotators';
import { useRotatorData } from '../lib/useRotatorData';
import {
  calendarHtml, defaultWeek, emailHtml, emailMailto, nextMonday, rotatorWeeks, weekChecks, weekOptionLabel, weeklyEmail,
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
  const toSend = defaultWeek(weeks, today);

  const [from, setFrom] = useState(readFrom);
  useEffect(() => { try { if (from.trim()) localStorage.setItem(FROM_KEY, from.trim()); } catch { /* private mode */ } }, [from]);

  // One source: the calendar shown is the one in the email, and its preceptors are the To line
  const email = useMemo(() => (week ? weeklyEmail(week, list, history, cherngMap, from) : null), [week, list, history, cherngMap, from]);
  const rows = email?.rows ?? [];
  const checks = useMemo(() => (email ? weekChecks(email, history) : []), [email, history]);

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
  /** The calendar alone as a picture, for email apps that change how the table looks. */
  async function copyPicture() {
    if (!email) return;
    try {
      // The picture is passed as a promise so the copy still counts as part of the click
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': htmlToPng(calendarHtml(week, email.rows)) })]);
      setCopied('✓ Copied the calendar picture — paste it over the table in the message');
    } catch { setCopied('picture-failed'); }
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
          <div className="card-title" id="wk-cal-h">{week && week === nextMonday(today) ? 'Next week' : 'Week calendar'}</div>
          <div className="card-sub">From approved schedules; it goes into the email below</div></div>
          {weeks.length > 0 && (
            <div className="card-head-actions week-nav">
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx - 1])} disabled={idx <= 0} aria-label="Previous week">‹ Prev</button>
              <label className="sr-only" htmlFor="wk-week">Week</label>
              <select id="wk-week" value={week} onChange={e => setPicked(e.target.value)}>
                {weeks.map(w => <option key={w} value={w}>{weekOptionLabel(w)}</option>)}
              </select>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(weeks[idx + 1])} disabled={idx >= weeks.length - 1} aria-label="Next week">Next ›</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setPicked(toSend)} disabled={week === toSend}
                title="The next week with rotators, starting next Monday">Next week to send</button>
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
          {email && (checks.length ? (
            <div className="alert alert-warn wk-checks" role="region" aria-label="Before sending">
              <strong>Before sending</strong>
              <ul>{checks.map(c => <li key={c.kind + c.text}>{c.text}</li>)}</ul>
            </div>
          ) : <div className="alert alert-info wk-checks" role="region" aria-label="Before sending">✓ Every day has an approved schedule, nothing is TBD, and everyone has an email address.</div>)}
          <ol className="wk-steps">
            <li><a className={'btn btn-ghost btn-sm' + (email?.toEmails.length ? '' : ' disabled')} href={email?.toEmails.length ? emailMailto(email) : undefined}
              aria-disabled={!email?.toEmails.length}>✉️ Open in email app</a> — To, Cc and Subject are filled in</li>
            <li><button className="btn btn-primary btn-sm" onClick={() => void copyBody()} disabled={!email}>📋 Copy email body</button> — then paste it into the message; the calendar comes in as a table</li>
            <li>Table doesn’t look right in your email app? <button className="btn btn-ghost btn-sm" onClick={() => void copyPicture()} disabled={!email}>🖼️ Copy calendar as picture</button> — then select the table in the message and paste over it</li>
          </ol>
          <span className={'copy-status' + (copied.endsWith('failed') ? ' failed' : '')} role="status">
            {copied === 'failed' ? 'Could not copy — select the preview below and copy it'
              : copied === 'picture-failed' ? 'Could not copy the picture in this browser — try Chrome, or take a screenshot of the calendar' : copied}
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
