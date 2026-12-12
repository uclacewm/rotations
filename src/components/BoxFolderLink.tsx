// The Box folder where a kind of Zoom recording is uploaded, for reference: a link to open it,
// with Change if the folder ever moves. The folders already exist; the links are stored in rot_docs
// kv/box_folders (coordinators only), never in the public code. Nothing shows when none is stored.
import { useState } from 'react';
import { BOX_FOLDER_LABEL, validBoxLink, type BoxFolderKind, type BoxFolders } from '../lib/recordings';

export function BoxFolderLink({ kind, folders, onSave }: {
  kind: BoxFolderKind; folders: BoxFolders; onSave: (kind: BoxFolderKind, url: string) => Promise<void>;
}) {
  const url = folders[kind];
  const [edit, setEdit] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const label = BOX_FOLDER_LABEL[kind];

  async function save() {
    if (edit === null) return;
    if (!validBoxLink(edit)) { setErr('Paste the folder link, starting with https://'); return; } // never cleared: there is no Add button
    setBusy(true); setErr('');
    try { await onSave(kind, edit); setEdit(null); }
    catch (e) { setErr('Could not save: ' + (e as Error).message); }
    finally { setBusy(false); }
  }

  if (edit !== null) return (
    <span className="box-edit">
      <input aria-label={`Box folder link: ${label}`} value={edit} placeholder="https://uclahs.app.box.com/folder/…" autoFocus
        onChange={e => setEdit(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') setEdit(null); }} />
      <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={busy}>Save</button>
      <button className="btn btn-ghost btn-sm" onClick={() => { setEdit(null); setErr(''); }} disabled={busy}>Cancel</button>
      {err && <span className="box-err" role="alert">{err}</span>}
    </span>
  );
  if (!url) return null;
  return (
    <span className="box-link">
      <a className="btn btn-ghost btn-sm" href={url} target="_blank" rel="noreferrer" title={`Box folder: ${label}`}>📁 Recordings on Box ↗</a>
      <button className="btn-link box-change" onClick={() => setEdit(url)} aria-label={`Change Box folder link: ${label}`}>Change</button>
    </span>
  );
}
