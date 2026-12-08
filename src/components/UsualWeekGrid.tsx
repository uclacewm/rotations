// Availability page, "Usual week": the coordinator's copy of the preceptor grid. Same data as
// the preceptor page; one click cycles a half-day: off → available → preferred → off.
import { useState } from 'react';
import { cycleSlot, hasDayEntry, lastCheckedAt, orderedLocations, sortProviderEntries, timeAgo } from '../lib/availability';
import { blockedLabel, DAY_LABELS, DAYS, HALVES, isBlocked, TEMPLATE_SOURCE } from '../lib/providers';
import type { useAvailability } from '../lib/useAvailability';

export function UsualWeekGrid({ av, who }: { av: ReturnType<typeof useAvailability>; who: string }) {
  const [edit, setEdit] = useState(false);
  return (
    <div>
      <div className="card">
        <div className="card-head">
          <span aria-hidden>🏥</span>
          <div>
            <div className="card-title">Usual week</div>
            <div className="card-sub">
              {edit ? 'Click a half-day to cycle: off → available → ★ preferred → off' : `Base template: ${TEMPLATE_SOURCE} · plus preceptors' own edits · "checked" = last time the preceptor edited or confirmed`}
            </div>
          </div>
          <div className="card-head-actions">
            <SaveStatus state={av.saveState} />
            <button className={'btn btn-sm ' + (edit ? 'btn-primary' : 'btn-ghost')} onClick={() => setEdit(e => !e)}>
              {edit ? '✅ Done' : '✏️ Edit grid'}
            </button>
          </div>
        </div>
        {av.loadError && <div className="alert alert-warn">Could not load availability: {av.loadError}</div>}
        {av.loading ? <div className="empty">Loading…</div> : (
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr><th scope="col">Provider</th>{DAYS.map(d => <th scope="col" key={d}>{DAY_LABELS[d].slice(0, 3)}</th>)}</tr>
              </thead>
              {orderedLocations(av.index).map(loc => (
                <tbody key={loc}>
                  <tr className="loc-row"><th colSpan={6} scope="rowgroup">{loc}</th></tr>
                  {sortProviderEntries(Object.entries(av.index[loc])).map(([name, info]) => (
                    <tr key={name}>
                      <th scope="row" className="prov">
                        {name} <span className="cred">{info.cred}{info.tier === 'fellow' ? ' · Fellow' : info.tier === 'lac' && !/LAc/i.test(info.cred) ? ' · Acupuncturist' : ''}</span>
                        <CheckedLine ts={lastCheckedAt(av.overrides, av.confirmations, name)} />
                      </th>
                      {isBlocked(name) ? (
                        <td colSpan={5} className="blocked">⚠ Do not schedule — {blockedLabel(name)}</td>
                      ) : DAYS.map(day => {
                        const shown = edit || hasDayEntry(av.index, av.overrides, name, loc, day);
                        return (
                          <td key={day}>
                            {shown ? HALVES.map(half => {
                              const v = av.slot(name, loc, day, half);
                              const cls = 'chip' + (v.avail ? (v.pref ? ' pref' : ' on') : ' off');
                              const label = `${half.toUpperCase()}${v.pref ? ' ★' : ''}`;
                              return edit ? (
                                <button key={half} className={cls}
                                  aria-label={`${name} ${loc} ${DAY_LABELS[day]} ${half.toUpperCase()}: ${v.avail ? (v.pref ? 'preferred' : 'available') : 'off'}`}
                                  onClick={() => av.setSlot(name, loc, day, half, cycleSlot(v), who)}>{label}</button>
                              ) : v.avail ? <span key={half} className={cls}>{label}</span> : null;
                            }) : <span className="dash">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export const STALE_MS = 90 * 86_400_000;
/** When the preceptor last edited or confirmed their availability on the preceptor page. */
export function CheckedLine({ ts }: { ts: number }) {
  const stale = !ts || Date.now() - ts > STALE_MS;
  return <span className={'checked' + (stale ? ' stale' : '')}>{ts ? `checked ${timeAgo(ts)}` : 'never checked'}</span>;
}

export function SaveStatus({ state }: { state: string }) {
  const text = state === 'saving' ? 'Saving…' : state === 'saved' ? '✓ Saved for everyone' : state === 'error' ? 'Could not save' : '';
  return <span role="status" className={'save-status ' + state}>{text}</span>;
}
