// Form pieces shared by the Rotator Emails tabs: labelled field, attachment note, rotator
// picker and the email preview with its Copy button.
import { useEffect, useState, type ReactNode } from 'react';
import type { RotatorOptions } from '../lib/rotators';

export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{hint && <span className="hint"> ({hint})</span>}</label>
      {children}
    </div>
  );
}

export function Attach({ children }: { children: ReactNode }) {
  return <div className="attach">{children}</div>;
}

export function RotatorPicker({ id, label, opts, value, onChange, loading, placeholder }: {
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

export function Preview({ text, onCopied }: { text: string; onCopied?: () => void }) {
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
