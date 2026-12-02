// Week-at-a-glance calendar of every rotator's half-days (Weekly Email, Draft Schedule).
import { useMemo } from 'react';
import '../styles/weekly.css';
import { TYPE_LABELS, type ISODate } from '../lib/rotators';
import { cellFor, doubleBooked, holidayName, monthDay, weekDates, weekOptionLabel, type Cell, type Chip, type WeekRow } from '../lib/weekly';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export function WeekCalendar({ week, rows }: { week: ISODate; rows: WeekRow[] }) {
  const dates = weekDates(week);
  const booked = useMemo(() => doubleBooked(rows), [rows]);
  const n = Math.max(rows.length, 1);
  const holidayCell = (d: ISODate) => (
    <td key={d} className="wc-cell wc-holiday" rowSpan={n}><div aria-hidden>🎊</div><div>{holidayName(d)}</div></td>
  );
  return (
    <div className="table-wrap">
      <table className="week-cal" aria-label={`Rotator schedule, ${weekOptionLabel(week)}`}>
        <thead>
          <tr>
            <th className="wc-corner" scope="col">Rotator</th>
            {dates.map((d, i) => (
              <th key={d} scope="col" className={holidayName(d) ? 'wc-holiday' : ''}>{DAY_NAMES[i]}<span className="wc-date">{monthDay(d)}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <th scope="row" className="wc-rot wc-none">No schedules yet</th>
              {dates.map(d => (holidayName(d) ? holidayCell(d) : <td key={d} className="wc-cell" />))}
            </tr>
          ) : rows.map((r, ri) => (
            <tr key={r.rotId}>
              <th scope="row" className="wc-rot">
                <span className={`wc-badge t-${r.rotType}`}>{TYPE_LABELS[r.rotType] ?? r.rotType}</span>
                <span className="wc-name">{r.rotName || '—'}</span>
              </th>
              {dates.map(d => {
                if (holidayName(d)) return ri === 0 ? holidayCell(d) : null;
                return <CellView key={d} cell={cellFor(r.days[d], r.rotType, booked)} rotType={r.rotType} />;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SPECIAL: Record<string, { icon: string; label: string }> = {
  online: { icon: '📗', label: 'Online' },
  jeopardy: { icon: '🔔', label: 'Jeopardy' },
  sick: { icon: '🤒', label: 'Sick' },
};

function CellView({ cell, rotType }: { cell: Cell; rotType: string }) {
  if (cell.kind === 'none') return <td className="wc-cell"><ChipView chip={{ kind: 'dash' }} rotType={rotType} /></td>;
  if (cell.kind === 'blocked') return <td className="wc-cell wc-muted"><ChipView chip={{ kind: 'dash' }} rotType={rotType} /></td>;
  if (cell.kind !== 'clinical') {
    const s = SPECIAL[cell.kind];
    return <td className={`wc-cell wc-special wc-${cell.kind}`}><div aria-hidden>{s.icon}</div><div>{s.label}</div></td>;
  }
  return (
    <td className="wc-cell">
      {cell.both ? (
        <div><ChipView chip={cell.both} rotType={rotType} /><span className="wc-half both">AM+PM</span></div>
      ) : (
        <>
          <div><span className="wc-half am">AM</span><ChipView chip={cell.am} rotType={rotType} /></div>
          <div><span className="wc-half pm">PM</span><ChipView chip={cell.pm} rotType={rotType} /></div>
        </>
      )}
    </td>
  );
}

function ChipView({ chip, rotType }: { chip: Chip; rotType: string }) {
  switch (chip.kind) {
    case 'dash': return <span className="wc-chip empty" aria-label="none">—</span>;
    case 'tbd': return <span className={`wc-chip tbd t-${rotType}`}>TBD</span>;
    case 'blocked': return <span className="wc-chip conflict">⛔ Conflict</span>;
    case 'online': return <span className="wc-chip special">📗 Online</span>;
    case 'provider': return (
      <span className={`wc-chip tier-${chip.tier}`}
        title={`${chip.name}${chip.fullLoc ? ' · ' + chip.fullLoc : ''}${chip.doubleBooked ? ' · also assigned to another rotator this week' : ''}`}>
        {chip.name}{chip.cred && `, ${chip.cred}`}
        {chip.loc && <span className="wc-loc">{chip.loc}</span>}
        {chip.doubleBooked && <span className="wc-warn" aria-label="also assigned to another rotator this week"> ⚠️</span>}
      </span>
    );
  }
}
