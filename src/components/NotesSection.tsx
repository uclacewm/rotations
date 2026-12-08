// Availability page: preceptor notes (from the preceptor page) and the latest availability edits.
import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { describeChange, timeAgo, type OverrideRow } from '../lib/availability';
import { ShowMore } from './ShowMore';

/** `changes`: the latest availability edits, newest first (from the page's loaded overrides, so new edits show at once). */
export function NotesSection({ changes }: { changes: OverrideRow[] | null }) {
  const [notes, setNotes] = useState<api.Note[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.loadNotes().then(setNotes).catch(e => setErr((e as Error).message));
  }, []);

  async function remove(id: number) {
    if (!confirm('Delete this note for everyone? This cannot be undone.')) return;
    try { await api.deleteNote(id); setNotes(n => (n ?? []).filter(x => x.id !== id)); }
    catch (e) { setErr((e as Error).message); }
  }

  return (
    <div className="two-col">
      {err && <div className="alert alert-warn" style={{ gridColumn: '1 / -1' }}>{err}</div>}
      <section className="card" aria-labelledby="notes-h">
        <div className="card-head"><span aria-hidden>📝</span><div>
          <div className="card-title" id="notes-h">Preceptor Notes</div>
          <div className="card-sub">Submitted on the preceptor page</div></div></div>
        <div className="card-body list">
          {notes === null ? <div className="empty">Loading…</div>
            : notes.length === 0 ? <div className="empty">No notes yet.</div>
            : <ShowMore items={notes} label="notes" render={n => (
              <div className="list-item" key={n.id}>
                <div className="meta"><strong>{n.name}</strong> · {timeAgo(Number(n.submitted_at))}
                  <button className="link-btn" onClick={() => void remove(n.id)}>Delete</button></div>
                <div>{n.note}</div>
              </div>
            )} />}
        </div>
      </section>
      <section className="card" aria-labelledby="changes-h">
        <div className="card-head"><span aria-hidden>🔄</span><div>
          <div className="card-title" id="changes-h">Recent Availability Changes</div>
          <div className="card-sub">Newest edits from preceptors and coordinators (up to 50)</div></div></div>
        <div className="card-body list">
          {changes === null ? <div className="empty">Loading…</div>
            : changes.length === 0 ? <div className="empty">No changes yet.</div>
            : <ShowMore items={changes} label="changes" render={r => {
              const c = describeChange(r);
              return (
                <div className="list-item row" key={r.key}>
                  <span className="who">{c.who}</span><span className="what">{c.what}</span>
                  <span className="when">{timeAgo(r.updated_at)}</span>
                </div>
              );
            }} />}
        </div>
      </section>
    </div>
  );
}
