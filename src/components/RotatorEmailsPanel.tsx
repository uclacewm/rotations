// Rotator Emails: welcome emails (MS4, resident/fellow) and the evaluation reminder.
// Templates and auto-fill rules live in src/lib/rotatorEmails.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import '../styles/emails.css';
import * as api from '../lib/api';
import {
  evalOptions, findRotator, fmtMedium, fmtShort, rotatorOptions, todayISO, type ISODate, type RotatorOptions,
} from '../lib/rotators';
import { useRotatorData } from '../lib/useRotatorData';
import {
  RES_TYPES, evalDefaults, evalEmail, ms4Defaults, ms4Email, resDateChoices, resDefaults, resEmail, resScenario,
  resWithDate, type EvalFields, type EvalSent, type Ms4Fields, type ResFields, type ResScenario, type SessionTime,
} from '../lib/rotatorEmails';

type Tab = 'ms4' | 'res' | 'eval';
const TABS: { id: Tab; label: string }[] = [
  { id: 'ms4', label: '🎓 MS4 Email' },
  { id: 'res', label: '🩺 Resident / Fellow Email' },
  { id: 'eval', label: '📋 Evaluation Reminder' },
];

// Shared with the legacy planner frame (same origin), which reads it on render.
const LOCAL_EVAL_KEY = 'ewm_eval_sent';

const EMPTY_MS4: Ms4Fields = { first: '', last: '', startDate: '', firstClinical: '' };
const EMPTY_RES: ResFields = { first: '', last: '', date: '', time: '', startPhrase: '', firstProvider: '' };
const EMPTY_EVAL: EvalFields = { salutation: 'Dr.', first: '', last: '' };

const SCENARIO_TEXT: Record<ResScenario, string> = {
  block: 'Block rotation — opens with “We look forward to welcoming you…”',
  scattered: 'Scattered focus sessions — opens with “Welcome… Your first session will be…”',
  returning: 'Returning rotator (earlier schedule on record) — opens with “Welcome back…”',
};

export function RotatorEmailsPanel() {
  const [tab, setTab] = useState<Tab>('ms4');
  const { rotators, history, error: loadErr } = useRotatorData();
  const [evalSent, setEvalSent] = useState<EvalSent>({});
  const [saveErr, setErr] = useState('');
  const err = loadErr || saveErr;
  const today = todayISO();

  useEffect(() => {
    api.loadEvalSent().then(setEvalSent).catch(() => { /* shown as not sent */ });
  }, []);

  const list = useMemo(() => rotators ?? [], [rotators]);
  const ms4Opts = useMemo(() => rotatorOptions(list, r => r.type === 'ms4', today), [list, today]);
  const resOpts = useMemo(() => rotatorOptions(list, r => RES_TYPES.has(r.type ?? ''), today), [list, today]);
  const evalOpts = useMemo(() => evalOptions(list, today), [list, today]);

  // MS4
  const [ms4Id, setMs4Id] = useState('');
  const [ms4, setMs4] = useState<Ms4Fields>(EMPTY_MS4);
  // Resident / fellow
  const [resId, setResId] = useState('');
  const [res, setRes] = useState<ResFields>(EMPTY_RES);
  const resRot = findRotator(list, resId);
  const scenario = resScenario(resRot, history, res.date, today);
  // Evaluation
  const [evalId, setEvalId] = useState('');
  const [ev, setEv] = useState<EvalFields>(EMPTY_EVAL);

  function pickMs4(id: string) {
    setMs4Id(id);
    const r = findRotator(list, id);
    setMs4(r ? ms4Defaults(r) : EMPTY_MS4);
  }
  function pickRes(id: string) {
    setResId(id);
    const r = findRotator(list, id);
    setRes(r ? resDefaults(r, history) : EMPTY_RES);
  }
  function pickEval(id: string) {
    setEvalId(id);
    const r = findRotator(list, id);
    setEv(r ? evalDefaults(r) : EMPTY_EVAL);
  }
  function resDate(date: ISODate, time: SessionTime) {
    setRes(f => (resRot ? resWithDate(resRot, history, f, date, time) : { ...f, date, time }));
  }

  async function onEvalCopied() {
    if (!evalId) return;
    try {
      const next = await api.markEvalSentRemote(evalId, today);
      setEvalSent(next);
      try { localStorage.setItem(LOCAL_EVAL_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    } catch (e) { setErr('Copied, but could not record the sent date: ' + (e as Error).message); }
  }

  const loading = rotators === null;

  return (
    <div className="panel-body">
      <section className="card emails" aria-labelledby="emails-h">
        <div className="card-head"><span aria-hidden>📨</span><div>
          <div className="card-title" id="emails-h">Rotator Email Templates</div>
          <div className="card-sub">Pick a rotator, check the fields, then copy the draft</div></div></div>
        {err && <div className="alert alert-warn" role="alert">{err}</div>}
        <div className="card-body">
          <div className="tabs" role="tablist" aria-label="Email type">
            {TABS.map(t => (
              <button key={t.id} role="tab" id={`etab-${t.id}`} aria-selected={tab === t.id} aria-controls={`epanel-${t.id}`}
                className={'btn btn-sm' + (tab === t.id ? ' btn-primary' : ' btn-ghost')} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </div>

          {tab === 'ms4' && (
            <div role="tabpanel" id="epanel-ms4" aria-labelledby="etab-ms4" className="email-form">
              <RotatorPicker id="ems4-rot" label="MS4" opts={ms4Opts} value={ms4Id} onChange={pickMs4} loading={loading} placeholder="— Select an MS4 —" />
              <div className="fields two">
                <Field id="ems4-first" label="First name"><input id="ems4-first" value={ms4.first} onChange={e => setMs4({ ...ms4, first: e.target.value })} placeholder="e.g. Jane" /></Field>
                <Field id="ems4-last" label="Last name"><input id="ems4-last" value={ms4.last} onChange={e => setMs4({ ...ms4, last: e.target.value })} placeholder="e.g. Phan" /></Field>
                <Field id="ems4-start" label="Rotation start date" hint="from the rotator">
                  <output id="ems4-start" className="readonly">{ms4.startDate ? fmtMedium(ms4.startDate) : '— select a rotator above —'}</output>
                </Field>
                <Field id="ems4-clinical" label="First in-person clinical day">
                  <input id="ems4-clinical" type="date" value={ms4.firstClinical} onChange={e => setMs4({ ...ms4, firstClinical: e.target.value })} />
                </Field>
              </div>
              <Attach>📎 Attach: <strong>Course Syllabus PDF</strong> + <strong>ME-ME207.01 Self-Enrollment Guide PDF</strong> + <strong>Rotation Schedule PDF</strong> (print from Draft Schedule)</Attach>
              <Preview text={ms4Email(ms4)} />
            </div>
          )}

          {tab === 'res' && (
            <div role="tabpanel" id="epanel-res" aria-labelledby="etab-res" className="email-form">
              <RotatorPicker id="eres-rot" label="Resident / fellow" opts={resOpts} value={resId} onChange={pickRes} loading={loading} placeholder="— Select a Resident / Fellow —" />
              <div className="scenario" aria-live="polite"><strong>Email type:</strong> {SCENARIO_TEXT[scenario]}</div>
              <div className="fields two">
                <Field id="eres-first" label="First name"><input id="eres-first" value={res.first} onChange={e => setRes({ ...res, first: e.target.value })} placeholder="e.g. Johanna" /></Field>
                <Field id="eres-last" label="Last name"><input id="eres-last" value={res.last} onChange={e => setRes({ ...res, last: e.target.value })} placeholder="e.g. Smith" /></Field>
                <Field id="eres-date" label="Rotation start date">
                  <select id="eres-date" value={res.date} onChange={e => resDate(e.target.value, res.time)} disabled={!resRot}>
                    <option value="">{resRot ? '— select a date —' : '— select a rotator first —'}</option>
                    {resRot && resDateChoices(resRot).map(d => <option key={d} value={d}>{fmtShort(d)}</option>)}
                  </select>
                </Field>
                <Field id="eres-time" label="Time" hint="scattered only">
                  <select id="eres-time" value={res.time} onChange={e => resDate(res.date, e.target.value as SessionTime)}>
                    <option value="">— block rotation —</option>
                    <option value="8:00 AM">8:00 AM</option>
                    <option value="1:00 PM">1:00 PM</option>
                  </select>
                </Field>
              </div>
              <Field id="eres-phrase" label="Rotation start phrase" hint="filled in above, or type to override">
                <input id="eres-phrase" value={res.startPhrase} onChange={e => setRes({ ...res, startPhrase: e.target.value })} placeholder="e.g. Tuesday, October 6, 2026 at 1:00 PM" />
              </Field>
              <Field id="eres-prov" label="First session provider" hint="leave blank for block rotations">
                <input id="eres-prov" value={res.firstProvider} onChange={e => setRes({ ...res, firstProvider: e.target.value })} placeholder="e.g. Dr. Mary Fok" />
              </Field>
              <Attach>📎 Attach: <strong>EW Rotator Course Self-Enrollment Guide.pdf</strong> + <strong>Rotation Schedule PDF</strong> (print from Draft Schedule)</Attach>
              <Preview text={resEmail(res, scenario, resRot)} />
            </div>
          )}

          {tab === 'eval' && (
            <div role="tabpanel" id="epanel-eval" aria-labelledby="etab-eval" className="email-form">
              <RotatorPicker id="eeval-rot" label="Rotator" opts={evalOpts} value={evalId} onChange={pickEval} loading={loading} placeholder="— Select a rotator —" />
              {evalId && (
                <div className="scenario">{evalSent[evalId]
                  ? <>✓ Evaluation email sent {fmtShort(evalSent[evalId])}</>
                  : <>Not sent yet. Copying the email records today’s date.</>}</div>
              )}
              <div className="fields three">
                <Field id="eeval-sal" label="Title"><input id="eeval-sal" value={ev.salutation} onChange={e => setEv({ ...ev, salutation: e.target.value })} placeholder="Dr." /></Field>
                <Field id="eeval-first" label="First name"><input id="eeval-first" value={ev.first} onChange={e => setEv({ ...ev, first: e.target.value })} placeholder="e.g. Johanna" /></Field>
                <Field id="eeval-last" label="Last name"><input id="eeval-last" value={ev.last} onChange={e => setEv({ ...ev, last: e.target.value })} placeholder="e.g. Smith" /></Field>
              </div>
              <Preview text={evalEmail(ev)} onCopied={() => void onEvalCopied()} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span className="hint"> ({hint})</span>}</label>
      {children}
    </div>
  );
}

function Attach({ children }: { children: ReactNode }) {
  return <div className="attach">{children}</div>;
}

function RotatorPicker({ id, label, opts, value, onChange, loading, placeholder }: {
  id: string; label: string; opts: RotatorOptions; value: string; onChange: (id: string) => void; loading: boolean; placeholder: string;
}) {
  const none = !loading && opts.upcoming.length + opts.completed.length === 0;
  return (
    <Field id={id} label={label} hint="fills in the fields below">
      <select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={loading}>
        <option value="">{loading ? 'Loading rotators…' : none ? '— no rotators found —' : placeholder}</option>
        {opts.upcoming.length > 0 && <optgroup label="Upcoming">{opts.upcoming.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>}
        {opts.completed.length > 0 && <optgroup label="Completed">{opts.completed.map(o => <option key={o.id} value={o.id}>{o.label} ✓</option>)}</optgroup>}
      </select>
    </Field>
  );
}

function Preview({ text, onCopied }: { text: string; onCopied?: () => void }) {
  const [status, setStatus] = useState<'' | 'copied' | 'failed'>('');
  useEffect(() => { setStatus(''); }, [text]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
      onCopied?.();
    } catch { setStatus('failed'); }
  }
  return (
    <div className="preview">
      <div className="preview-head">
        <span className="preview-label">Preview</span>
        <button className="btn btn-primary btn-sm" onClick={() => void copy()}>📋 Copy email</button>
        <span className={'copy-status' + (status === 'failed' ? ' failed' : '')} role="status">
          {status === 'copied' ? '✓ Copied to clipboard' : status === 'failed' ? 'Could not copy — select the text and copy it' : ''}
        </span>
      </div>
      <pre aria-label="Email preview" tabIndex={0}>{text}</pre>
    </div>
  );
}
