// Home → To do: who to send evaluations to, with the email to copy or the CSV for the Qualtrics
// mailer. Sending (either way) records the date shared by all coordinators (rot_docs kv/ewm_eval_sent).
// Logic lives in src/lib/home.ts and src/lib/evaluations.ts.
import { useEffect, useState } from 'react';
import '../styles/rotators.css';
import * as api from '../lib/api';
import { evaluationCsv } from '../lib/evaluations';
import { evalDefaults, evalEmail, type EvalSent } from '../lib/rotatorEmails';
import { fmtDate } from '../lib/rotatorList';
import { mondayOf } from '../lib/weekly';
import type { EvalDue } from '../lib/home';
import { isScattered } from '../lib/rotators';
import { emptyContacts, visitingEvalEmail, type VisitingContacts } from '../lib/visitingEmails';

export function EvaluationsList({ rows, today, onSent, onError }: {
  rows: EvalDue[]; today: string;
  /** The saved sent dates after a change */
  onSent: (sent: EvalSent) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState('');
  const unsent = rows.filter(r => !r.sent);
  // Visiting rotators get Template 11 (evaluation and badge return), which needs the office contacts.
  const anyVisiting = rows.some(r => r.rotator.type === 'visiting');
  const [contacts, setContacts] = useState<VisitingContacts>(emptyContacts());
  useEffect(() => {
    if (!anyVisiting) return;
    let live = true;
    api.loadVisitingContacts().then(c => { if (live) setContacts(c); }).catch(() => { /* placeholders stay */ });
    return () => { live = false; };
  }, [anyVisiting]);
  const ready = unsent.filter(r => r.email);

  async function save(id: string, fn: () => Promise<EvalSent>, what: string) {
    setBusy(id);
    try { onSent(await fn()); }
    catch (e) { onError(`Could not ${what}: ${(e as Error).message}`); }
    finally { setBusy(''); }
  }
  const markSent = (id: string) => save(id, () => api.markEvalSentRemote(id, today), 'record the sent date');
  const undo = (id: string) => save(id, () => api.clearEvalSentRemote(id), 'undo the sent date');

  async function copyEmail(r: EvalDue) {
    const id = String(r.rotator.id);
    const text = r.rotator.type === 'visiting' ? visitingEvalEmail(r.rotator, contacts) : evalEmail(evalDefaults(r.rotator));
    try { await navigator.clipboard.writeText(text); }
    catch { onError('Could not copy the email. Use the Evaluation tab on Rotator Emails instead.'); return; }
    setCopied(id);
    await markSent(id);
  }

  function download() {
    const blob = new Blob([evaluationCsv(ready)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `evaluations-${mondayOf(today)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  if (!rows.length) return null;
  return (
    <div className="home-evals">
      <div className="task-subhead" id="home-eval-h">Evaluations to send{unsent.length ? ` (${unsent.length})` : ' · all sent'}</div>
      <div className="card-body">
        <ul className="eval-list" aria-label="Evaluations to send">
          {rows.map(r => {
            const id = String(r.rotator.id);
            const past = r.end < mondayOf(today);
            return (
              <li key={id}>
                <div className="eval-row">
                  <div>
                    <div><strong>{r.rotator.name}</strong> <span className="muted">· {r.type} · last day {fmtDate(r.end)}</span>
                      {past && !r.sent && <span className="eval-warn"> · finished, not sent</span>}
                      {/* Scattered sessions: sent once, after the last one (visiting rotators need theirs before they leave) */}
                      {!r.sent && r.end > today && isScattered(r.rotator) && r.rotator.type !== 'visiting' && <span className="muted"> · send that day</span>}</div>
                    <div className="eval-preceptors">
                      {r.preceptors.length ? r.preceptors.join(', ') : <span className="muted">No preceptors yet</span>}
                      {r.source === 'draft' && <span className="eval-warn"> · from a draft schedule (not approved)</span>}
                      {r.source === 'none' && <span className="eval-warn"> · no saved schedule</span>}
                    </div>
                    {!r.email && !r.sent && <div className="eval-warn">⚠ No email on file, so left out of the CSV. Add one on Rotators.</div>}
                  </div>
                  <div className="eval-row-actions">
                    {r.sent ? <>
                      <span className="eval-sent">✓ Sent {fmtDate(r.sent)}{copied === id ? ' · email copied' : ''}</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => void undo(id)} disabled={busy === id} aria-label={`Undo sent for ${r.rotator.name}`}>Undo</button>
                    </> : <>
                      <button className="btn btn-ghost btn-sm" onClick={() => void copyEmail(r)} disabled={busy === id} aria-label={`Copy email for ${r.rotator.name}`}>Copy email</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void markSent(id)} disabled={busy === id} aria-label={`Mark sent for ${r.rotator.name}`}>Mark sent</button>
                    </>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="eval-actions">
          <button className="btn btn-primary btn-sm" onClick={download} disabled={!ready.length}>
            Download CSV{ready.length ? ` (${ready.length})` : ''}
          </button>
          <span className="hint">Listed: finishing this week, or finished in the last 4 weeks and not sent. For the Qualtrics mailer: Contacts → “EWM rotator evaluations” → Import contacts, then Mark sent.
            Copy email puts the reminder with the survey link on the clipboard and records today as sent.</span>
        </div>
      </div>
    </div>
  );
}
