// "Change password" for the signed-in coordinator: top-bar button plus its dialog.
import { useState, type FormEvent } from 'react';
import * as api from '../lib/api';
import { Dialog } from './Dialog';
import { Toast, useToast } from './Toast';

const MIN_LENGTH = 8;

export function ChangePassword({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  function close() {
    if (busy) return;
    setOpen(false); setPw(''); setAgain(''); setErr('');
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (pw.length < MIN_LENGTH) { setErr(`Use at least ${MIN_LENGTH} characters.`); return; }
    if (pw !== again) { setErr('The two passwords don’t match.'); return; }
    setBusy(true); setErr('');
    try {
      await api.changePassword(pw);
      setOpen(false); setPw(''); setAgain('');
      toast.show('Password changed', 'success');
    } catch (e2) { setErr('Password not changed: ' + (e2 as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>Change password</button>
      <Dialog open={open} title="Change password" onClose={close}
        actions={<>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" form="change-pw" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        </>}>
        <form id="change-pw" className="fields" onSubmit={submit} noValidate>
          {/* Lets password managers update the right saved login */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <div className="field">
            <label htmlFor="new-pw">New password</label>
            <input id="new-pw" type="password" autoComplete="new-password" autoFocus aria-describedby="new-pw-hint" value={pw} onChange={e => setPw(e.target.value)} />
            <span id="new-pw-hint" className="hint">At least {MIN_LENGTH} characters</span>
          </div>
          <div className="field">
            <label htmlFor="new-pw-again">New password again</label>
            <input id="new-pw-again" type="password" autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} />
          </div>
          <div className="gate-msg" role="alert">{err}</div>
        </form>
      </Dialog>
      {/* Only once there is something to say: panels have their own status messages */}
      {toast.state.message && <Toast {...toast.state} />}
    </>
  );
}
