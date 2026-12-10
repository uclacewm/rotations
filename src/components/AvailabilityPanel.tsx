// Availability: who can teach when. Faculty leave (the monthly action) sits at the top;
// below it, a dated week (usual half-days with leave,
// date conflicts, closures and holidays marked); "Usual week" edits the shared template
// grid. Preceptor notes and recent edits (first few shown) sit at the bottom.
// Logic lives in src/lib/availabilityWeek.ts, availability.ts and leave.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import '../styles/availability.css';
import * as api from '../lib/api';
import { lastCheckedAt, orderedLocations, sortProviderEntries } from '../lib/availability';
import { outThisWeek, weekCell, weekDays, type WeekContext } from '../lib/availabilityWeek';
import type { LeaveEntry } from '../lib/leave';
import { blockedLabel, HALVES, isBlocked } from '../lib/providers';
import { todayISO } from '../lib/rotators';
import { useAvailability } from '../lib/useAvailability';
import { addDays, mondayOf, weekOptionLabel } from '../lib/weekly';
import { LeaveSection, type LeaveSave } from './LeaveSection';
import { NotesSection } from './NotesSection';
import { CheckedLine, UsualWeekGrid } from './UsualWeekGrid';

type View = 'week' | 'usual';
const DOW = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri' } as const;
const md = (iso: string) => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}`;

export function AvailabilityPanel({ who }: { who: string }) {
  const av = useAvailability({ saveDelayMs: 600 });
  const [view, setView] = useState<View>('week');
  const [leave, setLeave] = useState<LeaveEntry[] | null>(null);
  const [leaveErr, setLeaveErr] = useState('');

  useEffect(() => {
    api.loadFacultyLeave().then(setLeave).catch(e => { setLeave([]); setLeaveErr((e as Error).message); });
  }, []);
  const saveLeave: LeaveSave = useCallback(async change => {
    const next = await api.updateFacultyLeave(change);
    setLeave(next);
    return next;
  }, []);

  const changes = useMemo(() => (av.loading ? null
    : Object.values(av.overrides).sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0)).slice(0, 50)), [av.loading, av.overrides]);

  return (
    <div className="panel-body availability">
      <LeaveSection list={leave} loadError={leaveErr} onSave={saveLeave} />
      <div className="av-toolbar">
        <div className="seg" role="tablist" aria-label="Availability view">
          {([['week', 'Week'], ['usual', 'Usual week']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={view === id} className={'seg-btn' + (view === id ? ' on' : '')}
              onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
        <a className="btn btn-ghost btn-sm" href="#/" target="_blank" rel="noreferrer"
          title="The page where preceptors enter their availability (no sign-in)">Preceptor page ↗</a>
      </div>
      {view === 'week' ? <WeekView av={av} leave={leave ?? []} /> : <UsualWeekGrid av={av} who={who} />}
      <NotesSection changes={changes} />
    </div>
  );
}

function WeekView({ av, leave }: { av: ReturnType<typeof useAvailability>; leave: LeaveEntry[] }) {
  const [monday, setMonday] = useState(() => mondayOf(todayISO()));
  const ctx: WeekContext = useMemo(() => ({ index: av.index, overrides: av.overrides, leave }), [av.index, av.overrides, leave]);
  const days = useMemo(() => weekDays(monday), [monday]);
  const out = useMemo(() => outThisWeek(ctx, monday), [ctx, monday]);
  return (
    <section className="card" aria-labelledby="av-week-h">
      <div className="card-head"><span aria-hidden>📆</span><div>
        <div className="card-title" id="av-week-h">Who can teach this week</div>
        <div className="card-sub">Usual half-days, with leave, date conflicts, clinic closures and holidays marked</div></div>
        <div className="card-head-actions month-nav">
          <button className="btn btn-ghost btn-sm" onClick={() => setMonday(addDays(monday, -7))} aria-label="Previous week">‹</button>
          <span className="month-label" aria-live="polite">{weekOptionLabel(monday)}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonday(addDays(monday, 7))} aria-label="Next week">›</button>
        </div>
      </div>
      <div className="card-body av-summary" aria-label="Out this week">
        {out.length === 0 ? <span className="muted">Nobody on leave or with a date conflict this week.</span>
          : <><strong>Out this week:</strong> {out.map(o => <span key={o.name} className="av-out">{o.name} <span className="muted">({o.what})</span></span>)}</>}
        <span className="av-legend" aria-hidden>
          <span className="chip on">AM</span> usual <span className="chip pref">AM ★</span> preferred <span className="chip leave">AM</span> on leave
          <span className="chip conflict">AM</span> date conflict <span className="chip closed">AM</span> clinic closed
        </span>
      </div>
      {av.loadError && <div className="alert alert-warn">Could not load availability: {av.loadError}</div>}
      {av.loading ? <div className="empty">Loading…</div> : (
        <div className="table-wrap">
          <table className="grid-table av-week" aria-label={`Availability, ${weekOptionLabel(monday)}`}>
            <thead>
              <tr><th scope="col">Provider</th>{days.map(d => (
                <th scope="col" key={d.date} className={d.holiday ? 'av-holiday' : ''}>
                  {DOW[d.day]} {md(d.date)}
                  {d.holiday && <span className="av-day-note">{d.holiday}</span>}
                  {d.closures.map(c => <span key={c.loc + c.half} className="av-day-note">{c.label}</span>)}
                </th>
              ))}</tr>
            </thead>
            {orderedLocations(av.index).map(loc => (
              <tbody key={loc}>
                <tr className="loc-row"><th colSpan={6} scope="rowgroup">{loc}</th></tr>
                {sortProviderEntries(Object.entries(av.index[loc])).map(([name, info]) => (
                  <tr key={name}>
                    <th scope="row" className="prov">
                      {name} <span className="cred">{info.cred}</span>
                      <CheckedLine ts={lastCheckedAt(av.overrides, av.confirmations, name)} />
                    </th>
                    {isBlocked(name) ? <td colSpan={5} className="blocked">⚠ Do not schedule — {blockedLabel(name)}</td>
                      : days.map(d => {
                        if (d.holiday) return <td key={d.date} className="av-holiday" aria-label={`${name} ${DOW[d.day]} ${md(d.date)}: holiday`} />;
                        const cells = HALVES.map(h => ({ h, c: weekCell(ctx, name, loc, d.date, d.day, h) })).filter(x => x.c.state !== 'off');
                        return (
                          <td key={d.date}>
                            {cells.length ? cells.map(({ h, c }) => (
                              <span key={h} className={'chip ' + c.state} title={c.label}
                                aria-label={`${name} ${DOW[d.day]} ${md(d.date)} ${h.toUpperCase()}: ${c.state === 'pref' ? 'preferred' : c.state === 'on' ? 'available' : c.label}`}>
                                {h.toUpperCase()}{c.state === 'pref' && ' ★'}
                              </span>
                            )) : <span className="dash">—</span>}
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
    </section>
  );
}
