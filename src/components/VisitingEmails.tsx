// Rotator Emails → Visiting: the 11 onboarding procedure templates for a visiting rotator,
// filled in from the rotator, their Box link (Visiting Onboarding) and the office contacts
// (saved for all coordinators in rot_docs kv/visiting_contacts; never in the repo).
// Templates live in src/lib/visitingEmails.ts.
import { useEffect, useMemo, useState } from 'react';
import { Field, Preview, RotatorPicker } from './EmailParts';
import * as api from '../lib/api';
import { findRotator, fmtShort, rotatorOptions, type ISODate, type Rotator } from '../lib/rotators';
import { useVisitingInfo } from '../lib/useVisitingInfo';
import {
  CONTACT_FIELDS, VISITING_TEMPLATES, emptyContacts, visitingDefaults, visitingEmail,
  type AaStatus, type BadgeOffice, type VisitingContacts, type VisitingFields,
} from '../lib/visitingEmails';

const EMPTY: VisitingFields = { first: '', last: '', box: '', aa: 'active', badgeOffice: '', medhubDue: '', ucpathDue: '' };

export function VisitingEmails({ rotators, loading, today, evalSentOn, onEvalCopied }: {
  rotators: Rotator[];
  loading: boolean;
  today: ISODate;
  /** Date the evaluation email was sent, by rotator id */
  evalSentOn: Record<string, ISODate>;
  /** Template 11 copied: record the evaluation as sent (ticks the onboarding step) */
  onEvalCopied: (rotatorId: string) => void;
}) {
  const opts = useMemo(() => rotatorOptions(rotators, r => r.type === 'visiting', today), [rotators, today]);
  const { info } = useVisitingInfo();
  const [id, setId] = useState('');
  const [n, setN] = useState(1);
  const [f, setF] = useState<VisitingFields>(EMPTY);
  const rot = findRotator(rotators, id);

  const [contacts, setContacts] = useState<VisitingContacts>(emptyContacts());
  const [edit, setEdit] = useState<VisitingContacts | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    api.loadVisitingContacts().then(c => { if (live) setContacts(c); })
      .catch(() => { if (live) setMsg('Could not load the office contacts: the emails show [placeholders] instead.'); });
    return () => { live = false; };
  }, []);
  const missing = CONTACT_FIELDS.filter(c => !contacts[c.key].trim()).length;

  function pick(next: string) {
    setId(next);
    const r = findRotator(rotators, next);
    setF(r ? visitingDefaults(r, info?.rotators[String(r.id)]?.box ?? '') : EMPTY);
  }
  async function saveContacts() {
    if (!edit) return;
    const clean = Object.fromEntries(Object.entries(edit).map(([k, v]) => [k, String(v).trim()])) as unknown as VisitingContacts;
    try { await api.saveVisitingContacts(clean); setContacts(clean); setEdit(null); setMsg('✓ Saved for all coordinators'); }
    catch (e) { setMsg('Could not save: ' + (e as Error).message); }
  }

  // The Box link may load after the rotator was picked.
  const savedBox = rot ? info?.rotators[String(rot.id)]?.box ?? '' : '';
  useEffect(() => { if (savedBox) setF(x => (x.box ? x : { ...x, box: savedBox })); }, [savedBox]);

  const t = VISITING_TEMPLATES.find(x => x.n === n)!;
  return (
    <div role="tabpanel" id="epanel-visiting" aria-labelledby="etab-visiting" className="email-form">
      <RotatorPicker id="evis-rot" label="Visiting rotator" opts={opts} value={id} onChange={pick} loading={loading} placeholder="— Select a visiting rotator —" />
      <Field id="evis-tpl" label="Template" hint="from the Visiting Rotator Onboarding Procedure">
        <select id="evis-tpl" value={n} onChange={e => setN(+e.target.value)}>
          {VISITING_TEMPLATES.map(x => <option key={x.n} value={x.n}>{x.n}. {x.title}</option>)}
        </select>
      </Field>
      <div className="scenario"><strong>When:</strong> {t.when}
        {n === 11 && id && <> · {evalSentOn[id] ? <>✓ Evaluation email sent {fmtShort(evalSentOn[id])}</> : <>Copying records today as the evaluation sent date and ticks the onboarding step.</>}</>}
      </div>
      <div className="fields two">
        <Field id="evis-first" label="First name"><input id="evis-first" value={f.first} onChange={e => setF({ ...f, first: e.target.value })} /></Field>
        <Field id="evis-last" label="Last name"><input id="evis-last" value={f.last} onChange={e => setF({ ...f, last: e.target.value })} /></Field>
        {[1, 2, 6, 10].includes(n) && (
          <Field id="evis-box" label="Box upload link" hint="from Visiting Onboarding">
            <input id="evis-box" value={f.box} onChange={e => setF({ ...f, box: e.target.value })} placeholder="https://…box.com/f/…" />
          </Field>
        )}
        {n === 4 && (
          <Field id="evis-aa" label="Affiliation Agreement">
            <select id="evis-aa" value={f.aa} onChange={e => setF({ ...f, aa: e.target.value as AaStatus })}>
              <option value="active">Active, and the PLA is signed</option>
              <option value="pending">Initiated, not yet executed</option>
            </select>
          </Field>
        )}
        {n === 5 && <Field id="evis-medhub" label="MedHub documents due"><input id="evis-medhub" type="date" value={f.medhubDue} onChange={e => setF({ ...f, medhubDue: e.target.value })} /></Field>}
        {n === 6 && <Field id="evis-ucpath" label="UCPath form due back"><input id="evis-ucpath" type="date" value={f.ucpathDue} onChange={e => setF({ ...f, ucpathDue: e.target.value })} /></Field>}
        {n === 10 && (
          <Field id="evis-badge" label="Badge pickup">
            <select id="evis-badge" value={f.badgeOffice} onChange={e => setF({ ...f, badgeOffice: e.target.value as BadgeOffice })}>
              <option value="">— choose —</option>
              <option value="Santa Monica">Santa Monica</option>
              <option value="CHS">CHS</option>
            </select>
          </Field>
        )}
      </div>
      {t.attach && <div className="attach">📎 Attach: <strong>{t.attach}</strong></div>}

      <details className="contacts">
        <summary>Office contacts{missing ? ` (${missing} not set: shown as [placeholders])` : ''}</summary>
        <p className="hint">Saved for all coordinators, never in the public code. Used in the emails above.</p>
        {msg && <p role="status" className="hint">{msg}</p>}
        {edit ? (
          <div className="fields two">
            {CONTACT_FIELDS.map(c => (
              <Field key={c.key} id={`evis-c-${c.key}`} label={c.label}>
                {c.multiline
                  ? <textarea id={`evis-c-${c.key}`} rows={2} value={edit[c.key]} placeholder={c.placeholder} onChange={e => setEdit({ ...edit, [c.key]: e.target.value })} />
                  : <input id={`evis-c-${c.key}`} value={edit[c.key]} placeholder={c.placeholder} onChange={e => setEdit({ ...edit, [c.key]: e.target.value })} />}
              </Field>
            ))}
            <div><button className="btn btn-primary btn-sm" onClick={() => void saveContacts()}>Save contacts</button>{' '}
              <button className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>Cancel</button></div>
          </div>
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={() => { setEdit({ ...contacts }); setMsg(''); }}>Edit contacts</button>
        )}
      </details>

      <Preview text={visitingEmail(n, rot, f, contacts)} onCopied={n === 11 && id ? () => onEvalCopied(id) : undefined} />
    </div>
  );
}
