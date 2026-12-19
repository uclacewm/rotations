// Preceptor availability page. No sign-in: a preceptor picks their name (remembered
// on this device), sees only their own week across all their sites, taps half-days
// to cycle off → available → preferred, confirms it's still correct, and can leave
// a note. The coordinator sees everyone in the planner (Availability page),
// and this page deliberately shows no one else's availability.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/preceptor.css';
import { PROVIDER_NOTES } from '../data/providerNotes';
import * as api from '../lib/api';
import { allProviderNames, cycleSlot, lastCheckedAt, locationsFor, notesFor, timeAgo, type SlotValue } from '../lib/availability';
import { blockedLabel, DAY_LABELS, DAYS, HALVES, isBlocked, type Day, type Half } from '../lib/providers';
import { useAvailability } from '../lib/useAvailability';
import { Toast, useToast } from '../components/Toast';
import { currentName } from '../lib/providerNames';

const ME_KEY = 'cewm-preceptor-name';
const readMe = () => { try { return currentName(localStorage.getItem(ME_KEY) ?? ''); } catch { return ''; } };
const writeMe = (v: string) => { try { if (v) localStorage.setItem(ME_KEY, v); else localStorage.removeItem(ME_KEY); } catch { /* private mode */ } };

const stateText = (v: SlotValue) => (v.avail ? (v.pref ? 'preferred' : 'available') : 'off');

export default function PreceptorPage() {
  const av = useAvailability();
  const toast = useToast();
  const [me, setMeState] = useState(readMe);
  const names = useMemo(() => allProviderNames(av.index), [av.index]);
  const setMe = (v: string) => { setMeState(v); writeMe(v); };

  // A remembered name that's no longer on the list (renamed/removed) falls back to the picker.
  const known = !av.loading && names.includes(me);

  useEffect(() => {
    // Successful saves show quietly in the card; only failures get a toast.
    if (av.saveState === 'error') toast.show('Could not save — check connection', 'error');
  }, [av.saveState]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="preceptor">
      <header className="page-header">
        <h1><span className="title-dark">ROTATION PRECEPTOR</span> <span className="title-light">AVAILABILITY</span></h1>
        <p>When can you take a rotator? Set your usual week; changes reach the coordinator right away.</p>
      </header>

      <main className="pc-main">
        {av.loadError && <div className="error-banner" role="alert">Could not load availability: {av.loadError}</div>}

        <div className="pc-picker">
          <label htmlFor="nameSelect">I am:</label>
          <select id="nameSelect" value={known ? me : ''} onChange={e => setMe(e.target.value)} disabled={av.loading}>
            <option value="">{av.loading ? 'Loading…' : '— Select your name —'}</option>
            {names.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>

        {known ? (
          <>
            <MyWeek name={me} av={av} onConfirm={ok => toast.show(ok ? '✓ Thanks — marked as up to date' : 'Could not save — check connection', ok ? 'success' : 'error')} />
            <NoteBox name={me} onDone={ok => toast.show(ok ? '✓ Note sent to the coordinator' : 'Could not send note — check connection', ok ? 'success' : 'error')} />
          </>
        ) : !av.loading && (
          <p className="pc-hint">Pick your name to see and update your week.</p>
        )}
      </main>

      <Link to="/planner" className="coord-link">🔐 Coordinator</Link>
      <Toast {...toast.state} />
    </div>
  );
}

type Av = ReturnType<typeof useAvailability>;

function MyWeek({ name, av, onConfirm }: { name: string; av: Av; onConfirm: (ok: boolean) => void }) {
  const locs = locationsFor(av.index, name);
  const info = locs.length ? av.index[locs[0]][name] : undefined;
  const notes = notesFor(PROVIDER_NOTES, name, locs);
  const checked = lastCheckedAt(av.overrides, av.confirmations, name);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try { await av.confirm(name); onConfirm(true); } catch { onConfirm(false); } finally { setBusy(false); }
  }

  return (
    <section className="pc-card" aria-label="My week">
      <div className="pc-card-head">
        <div>
          <div className="pc-name">{name}</div>
          <div className="pc-meta">
            {info?.cred}
            {info?.tier === 'fellow' && <span className="pc-badge">Fellow</span>}
            {locs.length > 0 && <> · {locs.join(' · ')}</>}
          </div>
        </div>
        <span className={'pc-save ' + av.saveState} role="status">
          {av.saveState === 'error' ? 'Could not save' : av.saveState === 'saving' || Object.keys(av.pending).length ? 'Saving…' : av.saveState === 'saved' ? '✓ Saved' : ''}
        </span>
      </div>

      {isBlocked(name) && (
        <div className="pc-blocked">⚠ The coordinator currently has you as <b>do not schedule</b> — {blockedLabel(name)}.</div>
      )}

      {notes.length > 0 && (
        <ul className="pc-notes" aria-label="What the coordinator has on file">
          {notes.map((n, i) => <li key={i}>{locs.length > 1 && <span className="pc-note-loc">{n.loc}: </span>}{n.text}</li>)}
        </ul>
      )}

      <p className="pc-howto">Tap a half-day to change it: <span className="pc-key off">Off</span> → <span className="pc-key on">Available</span> → <span className="pc-key pref">★ Preferred</span></p>

      {locs.map(loc => (
        <div className="pc-site" key={loc}>
          {locs.length > 1 && <h2 className="pc-site-title">{loc}</h2>}
          <div className="pc-grid" role="group" aria-label={loc}>
            <div className="pc-grid-head" aria-hidden><span /><span>AM</span><span>PM</span></div>
            {DAYS.map(day => (
              <div className="pc-row" key={day}>
                <span className="pc-day">{DAY_LABELS[day]}</span>
                {HALVES.map(half => <SlotButton key={half} av={av} name={name} loc={loc} day={day} half={half} />)}
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="pc-confirm">
        <button className="pc-confirm-btn" onClick={confirm} disabled={busy}>
          {busy ? 'Saving…' : '✓ My availability is correct'}
        </button>
        <span className="pc-checked">{checked ? `Last checked ${timeAgo(checked)}` : 'Not checked yet'}</span>
      </div>
    </section>
  );
}

function SlotButton({ av, name, loc, day, half }: { av: Av; name: string; loc: string; day: Day; half: Half }) {
  const v = av.slot(name, loc, day, half);
  const st = stateText(v);
  return (
    <button type="button" className={'pc-slot ' + (v.avail ? (v.pref ? 'pref' : 'on') : 'off')}
      aria-label={`${DAY_LABELS[day]} ${half.toUpperCase()} at ${loc}: ${st}`}
      onClick={() => av.setSlot(name, loc, day, half, cycleSlot(v), name)}>
      {v.avail ? (v.pref ? '★ Preferred' : 'Available') : 'Off'}
    </button>
  );
}

function NoteBox({ name, onDone }: { name: string; onDone: (ok: boolean) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(''), [name]);
  async function submit() {
    setBusy(true);
    try { await api.submitNote(name, text.trim()); setText(''); onDone(true); }
    catch { onDone(false); }
    finally { setBusy(false); }
  }
  return (
    <section className="pc-card pc-notebox" aria-label="Note for the coordinator">
      <h2 className="pc-card-title">Anything else?</h2>
      <p className="pc-sub">Time off, a new limit, “max 2 sessions a month” — the coordinator will see it.</p>
      <textarea aria-label="Note for the coordinator" value={text} onChange={e => setText(e.target.value)}
        placeholder="e.g. Out Dec 21 – Jan 2" />
      <div className="pc-note-actions">
        <button className="btn-submit-note" disabled={!text.trim() || busy} onClick={submit}>
          {busy ? 'Sending…' : 'Send note'}
        </button>
      </div>
    </section>
  );
}
