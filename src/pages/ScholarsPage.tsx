// Public Cherng Scholar page (#/scholars): the cohort's acupuncture workshops and case
// review discussions, plus each scholar's clinic days as coloured initials (no names,
// preceptors or times; details reach scholars by calendar invitation). No sign-in.
import { useEffect, useMemo, useState } from 'react';
import '../styles/scholars.css';
import * as api from '../lib/api';
import { BRUIN_LEARN_URL, COHORTS, INSTRUCTOR, type Cohort } from '../data/scholars';
import { todayISO, type ISODate } from '../lib/rotators';
import {
  clinicByDate, cohortEvents, cohortMonths, defaultDay, type CalEvent, type PublicScholar, type PublicScholarCalendar,
} from '../lib/scholars';

type View = 'list' | 'calendar';
type Filter = 'upcoming' | 'all' | 'past';
const VIEW_KEY = 'scholars-view';
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
const longDate = (iso: ISODate) => at(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDate = (iso: ISODate) => at(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const monthName = (ym: string) => at(ym + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const kindLabel = (e: CalEvent) => (e.kind === 'workshop' ? `Acupuncture workshop ${e.n}` : `Case review ${e.n}`);
const readView = (): View => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'calendar'; } catch { return 'calendar'; } };

export default function ScholarsPage() {
  const today = todayISO();
  const [cohortIdx, setCohortIdx] = useState(() => Math.max(0, COHORTS.findIndex(c => today >= c.start && today <= c.end)));
  const cohort = COHORTS[cohortIdx];
  const [cal, setCal] = useState<PublicScholarCalendar | null>(null);
  const [calError, setCalError] = useState(false);
  const [view, setView] = useState<View>(readView);
  useEffect(() => { document.title = 'Cherng Scholar Curriculum & Calendar · CEWM'; }, []);
  useEffect(() => { api.loadScholarCalendar().then(setCal).catch(() => setCalError(true)); }, []);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* private mode */ } }, [view]);

  const scholars = useMemo(() => (cal?.scholars ?? []).filter(s => s.cohort === cohort.label), [cal, cohort]);

  return (
    <div className="scholars">
      <header className="sc-head">
        <div className="sc-eyebrow">UCLA Center for East-West Medicine</div>
        <h1>Cherng Scholar Curriculum &amp; Calendar <span className="sc-year">{cohort.label}</span></h1>
        <p className="sc-sub">In-person acupuncture workshops and Zoom case review discussions with <a href={INSTRUCTOR.url} target="_blank" rel="noreferrer">{INSTRUCTOR.name}</a>, and each scholar's clinical training days.</p>
        <div className="sc-links">
          <a className="sc-btn sc-btn-primary" href={BRUIN_LEARN_URL} target="_blank" rel="noreferrer">Online course on Bruin Learn ↗</a>
          {COHORTS.length > 1 && (
            <label className="sc-cohort">Year
              <select value={cohortIdx} onChange={e => setCohortIdx(+e.target.value)}>
                {COHORTS.map((c, i) => <option key={c.label} value={i}>{c.label}</option>)}
              </select>
            </label>
          )}
        </div>
      </header>

      <main className="sc-main">
        <div className="sc-toolbar">
          <div className="sc-seg" role="group" aria-label="View">
            <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>☰ List</button>
            <button className={view === 'calendar' ? 'on' : ''} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>▦ Calendar</button>
          </div>
        </div>
        {view === 'list'
          ? <ListView cohort={cohort} today={today} />
          : <CalendarView cohort={cohort} scholars={scholars} today={today} calError={calError} />}
      </main>

      <footer className="sc-foot">
        Clinical training days show scholars' initials only. Times, preceptors and locations come in each scholar's calendar invitation.
      </footer>
    </div>
  );
}

// ---------- list: workshops and case reviews ----------
function ListView({ cohort, today }: { cohort: Cohort; today: ISODate }) {
  const [filter, setFilter] = useState<Filter>('upcoming');
  const events = cohortEvents(cohort);
  const shown = events.filter(e => (filter === 'all' ? true : filter === 'past' ? e.date < today : e.date >= today));
  return (
    <>
      <div className="sc-filter sc-seg" role="group" aria-label="Show">
        {(['upcoming', 'all', 'past'] as Filter[]).map(f => (
          <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
        ))}
      </div>
      {shown.length === 0
        ? <div className="sc-card sc-empty">{filter === 'upcoming' ? 'No more sessions this year.' : 'No sessions yet.'}</div>
        : <ol className="sc-list">{shown.map(e => <li key={e.kind + e.n}><EventCard e={e} today={today} withDate /></li>)}</ol>}
    </>
  );
}

function EventCard({ e, today, withDate }: { e: CalEvent; today: ISODate; withDate?: boolean }) {
  const [open, setOpen] = useState(false);
  const past = e.date < today;
  return (
    <article className={`sc-event k-${e.kind}${past ? ' past' : ''}`} aria-label={`${kindLabel(e)}, ${longDate(e.date)}`}>
      {withDate && (
        <div className="sc-event-date" aria-hidden>
          <span className="m">{at(e.date).toLocaleDateString('en-US', { month: 'short' })}</span>
          <span className="d">{at(e.date).getDate()}</span>
          <span className="w">{at(e.date).toLocaleDateString('en-US', { weekday: 'short' })}</span>
        </div>
      )}
      <div className="sc-event-body">
        <div className="sc-event-meta">
          <span className={`sc-kind k-${e.kind}`}>{e.kind === 'workshop' ? `Workshop ${e.n}` : `Case review ${e.n}`}</span>
          <span>{withDate ? shortDate(e.date) + ' · ' : ''}{e.time}</span>
          <span className={`sc-format f-${e.format}`}>{e.format === 'zoom' ? '💻 Remote (Zoom)' : '📍 In person'}</span>
          <span className={'sc-status' + (past ? ' done' : '')}>{past ? 'Completed' : 'Upcoming'}</span>
        </div>
        <h3>{e.kind === 'workshop' ? cap(e.title.replace(/^Acupuncture workshop \d+:\s*/, '')) : e.title}</h3>
        {!!e.topics?.length && (
          <>
            <button className="sc-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? '− Hide syllabus' : '+ Syllabus topics'}</button>
            {open && (
              <ul className="sc-topics">
                {e.topics.map(t => (
                  <li key={t.text}>{t.text}{t.points && <ul>{t.points.map(p => <li key={p}>{p}</li>)}</ul>}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </article>
  );
}

// ---------- calendar ----------
function Legend({ scholars }: { scholars: PublicScholar[] }) {
  return (
    <div className="sc-legend" aria-label="Legend">
      <span><i className="sw k-workshop" aria-hidden /> Acupuncture workshop</span>
      <span><i className="sw k-case" aria-hidden /> Case review</span>
      <span><i className="sw today" aria-hidden /> Today</span>
      {scholars.length > 0 && (
        <span className="sc-legend-scholars">Clinical training:
          {scholars.map(s => <Chip key={s.initials} s={s} />)}
        </span>
      )}
    </div>
  );
}

const Chip = ({ s }: { s: PublicScholar }) => <span className={`sc-chip c${s.color}`}>{s.initials}</span>;

function CalendarView({ cohort, scholars, today, calError }: { cohort: Cohort; scholars: PublicScholar[]; today: ISODate; calError: boolean }) {
  const events = useMemo(() => cohortEvents(cohort), [cohort]);
  const eventsOn = useMemo(() => {
    const m = new Map<ISODate, CalEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [events]);
  const clinic = useMemo(() => clinicByDate(scholars), [scholars]);
  const months = useMemo(() => cohortMonths(cohort, scholars), [cohort, scholars]);
  const [picked, setPicked] = useState<ISODate>('');
  const day = picked || defaultDay([...eventsOn.keys(), ...clinic.keys()], today);
  return (
    <>
      <Legend scholars={scholars} />
      {calError && <div className="sc-note" role="status">Clinical training days couldn't be loaded right now; workshops and case reviews are shown.</div>}
      <DayCard day={day} events={eventsOn.get(day) ?? []} clinic={clinic.get(day) ?? []} today={today} />
      <div className="sc-months">
        {months.map(ym => <Month key={ym} ym={ym} eventsOn={eventsOn} clinic={clinic} today={today} day={day} onPick={setPicked} />)}
      </div>
    </>
  );
}

function DayCard({ day, events, clinic, today }: { day: ISODate; events: CalEvent[]; clinic: PublicScholar[]; today: ISODate }) {
  return (
    <section className="sc-card sc-day" aria-live="polite" aria-label="Selected day">
      <h2>{longDate(day)}</h2>
      {!events.length && !clinic.length && <p className="sc-muted">Nothing scheduled this day.</p>}
      {events.map(e => <EventCard key={e.kind + e.n} e={e} today={today} />)}
      {clinic.length > 0 && (
        <div className="sc-clinic">
          <span className="sc-kind k-clinic">Clinical training</span>
          <span className="sc-chips">{clinic.map(s => <Chip key={s.initials} s={s} />)}</span>
          <span className="sc-muted">See your calendar invitation for the time and place.</span>
        </div>
      )}
    </section>
  );
}

function Month({ ym, eventsOn, clinic, today, day, onPick }: {
  ym: string; eventsOn: Map<ISODate, CalEvent[]>; clinic: Map<ISODate, PublicScholar[]>; today: ISODate; day: ISODate; onPick: (d: ISODate) => void;
}) {
  const first = at(ym + '-01');
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const dates = Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const ev = dates.flatMap(d => eventsOn.get(d) ?? []);
  const clinicDays = dates.filter(d => clinic.has(d)).length;
  const summary = [
    ev.filter(e => e.kind === 'workshop').length && `${ev.filter(e => e.kind === 'workshop').length} workshop${ev.filter(e => e.kind === 'workshop').length > 1 ? 's' : ''}`,
    ev.filter(e => e.kind === 'case').length && `${ev.filter(e => e.kind === 'case').length} case review${ev.filter(e => e.kind === 'case').length > 1 ? 's' : ''}`,
    clinicDays && `${clinicDays} clinic day${clinicDays > 1 ? 's' : ''}`,
  ].filter(Boolean).join(' · ');
  return (
    <section className="sc-card sc-month" aria-label={monthName(ym)}>
      <div className="sc-month-head"><h3>{monthName(ym)}</h3>{summary && <span className="sc-muted">{summary}</span>}</div>
      <div className="sc-grid">
        {DOW.map((d, i) => <div key={i} className="sc-dow" aria-hidden>{d}</div>)}
        {Array.from({ length: first.getDay() }, (_, i) => <div key={'b' + i} aria-hidden />)}
        {dates.map(d => {
          const e = eventsOn.get(d) ?? [];
          const c = clinic.get(d) ?? [];
          const kind = e.find(x => x.kind === 'workshop') ? 'k-workshop' : e.length ? 'k-case' : '';
          const label = [monthName(ym).split(' ')[0] + ' ' + +d.slice(8), ...e.map(kindLabel), c.length ? 'clinical training ' + c.map(s => s.initials).join(', ') : ''].filter(Boolean).join('; ');
          const weekend = [0, 6].includes(at(d).getDay());
          return (
            <button key={d} className={`sc-cell ${kind}${d === today ? ' today' : ''}${d === day ? ' on' : ''}${weekend ? ' we' : ''}${d < today ? ' past' : ''}`}
              aria-label={label} aria-pressed={d === day} onClick={() => onPick(d)}>
              <span className="n">{+d.slice(8)}</span>
              {c.length > 0 && (
                <span className="sc-cell-chips">
                  {c.slice(0, 3).map(s => <span key={s.initials} className={`sc-chip sm c${s.color}`}>{s.initials}</span>)}
                  {c.length > 3 && <span className="sc-more-n">+{c.length - 3}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
