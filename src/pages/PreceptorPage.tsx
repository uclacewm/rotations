// Preceptor availability page (was uclacewm.github.io/rotations). No sign-in:
// a preceptor picks their name, toggles AM/PM slots, and can leave a note.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/preceptor.css';
import { PROVIDER_NOTES } from '../data/providerNotes';
import * as api from '../lib/api';
import {
  allProviderNames, hasDayEntry, lastUpdatedAt, orderedLocations, sortProviderEntries,
  timeAgo, toggleAvail, togglePref,
} from '../lib/availability';
import { blockedLabel, DAY_LABELS, DAYS, HALVES, isBlocked, LOCATION_STYLES } from '../lib/providers';
import { useAvailability } from '../lib/useAvailability';
import { Toast, useToast } from '../components/Toast';

export default function PreceptorPage() {
  const av = useAvailability();
  const [me, setMe] = useState('');
  const toast = useToast();
  const names = useMemo(() => allProviderNames(av.index), [av.index]);

  useEffect(() => {
    if (av.saveState === 'saved') toast.show('✓ Saved for everyone', 'success');
    if (av.saveState === 'error') toast.show('Could not save — check connection', 'error');
  }, [av.saveState]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!me) return;
    document.querySelector(`[data-name="${CSS.escape(me)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [me]);

  return (
    <div className="preceptor">
      <div className="page-header">
        <h1><span className="title-dark">ROTATION PRECEPTOR</span> <span className="title-light">AVAILABILITY</span></h1>
        <p>Select your name to update your availability. Changes save for everyone instantly.</p>
      </div>

      <Legend />

      <div className="selector-bar">
        <label htmlFor="nameSelect">I am:</label>
        <select id="nameSelect" value={me} onChange={e => setMe(e.target.value)}>
          <option value="">— Select your name —</option>
          {names.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        {me && <div className="editing-pill visible"><div className="dot" /><span>{me}</span></div>}
      </div>

      {me && <NoteBox name={me} onDone={ok => toast.show(ok ? '✓ Note submitted!' : 'Could not save note — check connection', ok ? 'success' : 'error')} />}

      {av.loadError && <div className="error-banner visible">Could not load data from Supabase: {av.loadError}</div>}

      <div className="grid-wrap">
        {av.loading ? <div className="loading-state">Loading availability…</div> : orderedLocations(av.index).map(loc => {
          const st = LOCATION_STYLES[loc] ?? { bg: '#374151', text: '#fff' };
          return (
            <section className="loc-section" key={loc} aria-label={loc}>
              <div className="loc-header" style={{ background: st.bg }}>
                <div className="loc-title" style={{ color: st.text }}>{loc}</div>
                {DAYS.map(d => <div key={d} className="day-col-header" style={{ color: st.text }}>{DAY_LABELS[d]}</div>)}
              </div>
              <div className="provider-rows">
                {sortProviderEntries(Object.entries(av.index[loc])).map(([name, info]) => {
                  const isMe = name === me;
                  const ts = lastUpdatedAt(av.overrides, name);
                  return (
                    <div key={name} className={'provider-row' + (isMe ? ' is-me' : '')} data-name={name}>
                      <div className="provider-name">
                        <span className="prov-name-line">{name}</span>
                        <span className="prov-cred">{info.cred}
                          {info.tier === 'fellow' && <span className="prov-tier-badge tier-fellow">Fellow</span>}
                          {info.tier === 'lac' && <span className="prov-tier-badge tier-lac">Acupuncturist</span>}
                        </span>
                        {ts > 0 && <span className="last-updated">Updated {timeAgo(ts)}</span>}
                      </div>
                      {isBlocked(name) ? (
                        <div className="day-cell blocked-cell" style={{ gridColumn: 'span 5' }}>
                          <div className="blocked-pill">⚠ DO NOT SCHEDULE — {blockedLabel(name)}</div>
                        </div>
                      ) : DAYS.map(day => {
                        if (isMe) return (
                          <div key={day} className="day-cell" style={{ flexDirection: 'column', gap: 4 }}>
                            {HALVES.map(half => {
                              const v = av.slot(name, loc, day, half);
                              const cls = ['slot-btn', v.avail ? (v.pref ? 'pref-on' : 'on') : ''].filter(Boolean).join(' ');
                              return (
                                <span key={half} style={{ display: 'contents' }}>
                                  <button className={cls} aria-pressed={v.avail}
                                    aria-label={`${DAY_LABELS[day]} ${half.toUpperCase()} at ${loc}`}
                                    onClick={() => av.setSlot(name, loc, day, half, toggleAvail(v), name)}>
                                    {half.toUpperCase()}
                                  </button>
                                  {v.avail && (
                                    <button type="button" className="pref-toggle" style={{ background: 'none', border: 0 }}
                                      onClick={() => av.setSlot(name, loc, day, half, togglePref(v), name)}>
                                      {v.pref ? '★ preferred' : '☆ set preferred'}
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        );
                        if (!hasDayEntry(av.index, av.overrides, name, loc, day)) {
                          return <div key={day} className="day-cell"><span className="no-avail">—</span></div>;
                        }
                        return (
                          <div key={day} className="day-cell">
                            {HALVES.map(half => {
                              const v = av.slot(name, loc, day, half);
                              return v.avail ? <span key={half} className={'avail-slot' + (v.pref ? ' pref' : '')}>{half.toUpperCase()}</span> : null;
                            })}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="notes-section">
        <div className="notes-header">Provider Notes &amp; Constraints</div>
        <div className="notes-body">
          {PROVIDER_NOTES.map(g => (
            <div key={g.loc}>
              <div className="notes-loc-title">{g.loc}</div>
              {g.items.map(i => <div key={i} className="notes-item">{i}</div>)}
            </div>
          ))}
        </div>
      </div>

      <Link to="/planner" className="coord-link">🔐 Coordinator</Link>
      {av.saveState === 'saving' && <div className="save-banner visible">💾 Saving…</div>}
      <Toast {...toast.state} />
    </div>
  );
}

function Legend() {
  const sw = (bg: string, bd: string, c: string, t: string) =>
    <div className="legend-swatch" style={{ background: bg, borderColor: bd, color: c }}>{t}</div>;
  return (
    <div className="legend">
      <span style={{ fontSize: 11, fontWeight: 600, marginRight: 4 }}>Legend:</span>
      <div className="legend-item">{sw('#DCFCE7', '#86EFAC', '#15803D', 'AM')} Available</div>
      <div className="legend-item">{sw('#FEF9C3', '#FDE047', '#854D0E', 'AM')} Preferred</div>
      <div className="legend-item">{sw('#fff', '#d1d5db', '#9ca3af', 'AM')} Not available</div>
      <div className="legend-item">{sw('#FFF1F2', '#FECDD3', '#BE123C', '⚠')} Blocked</div>
      <div className="legend-item">{sw('#FEF3C7', '#FCD34D', '#92400E', 'F')} Fellow</div>
      <div className="legend-item">{sw('#F3E8FF', '#D8B4FE', '#6B21A8', 'Ac')} Acupuncturist</div>
    </div>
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
    <div className="provider-note-box visible">
      <div className="note-box-header">📝 Leave a Note <span>— {name}</span></div>
      <div className="note-box-body">
        <textarea aria-label="Note for the coordinator" value={text} onChange={e => setText(e.target.value)}
          placeholder="Any scheduling notes or constraints for the coordinator…" />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn-submit-note" disabled={!text.trim() || busy} onClick={submit}>
            {busy ? 'Saving…' : 'Submit Note'}
          </button>
        </div>
      </div>
    </div>
  );
}
