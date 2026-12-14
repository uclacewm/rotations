// Public Cherng Scholar page (#/cherngscholars), in the UCLA CEWM look of the fellowship page: the cohort's acupuncture workshops and case
// review discussions, plus each scholar's clinic days as coloured initials (no names,
// preceptors or times; details reach scholars by calendar invitation). No sign-in.
import { Fragment, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import '../styles/scholars.css';
import logo from '../assets/cewm-logo.png';
import * as api from '../lib/api';
import { ACADEMIC_DAY, BRUIN_LEARN_URL, INSTRUCTOR, TALK_LABEL, type Cohort, type CohortSession } from '../data/scholars';
import { useCherngCohorts } from '../lib/useCherngCohorts';
import { todayISO, type ISODate } from '../lib/rotators';
import {
  clinicByDate, publicTalks, cohortEvents, cohortMonths, type CalEvent, type PublicScholar, type PublicScholarCalendar,
} from '../lib/scholars';

type View = 'list' | 'calendar';
type Filter = 'upcoming' | 'all' | 'past';
const VIEW_KEY = 'scholars-view';
const MINE_KEY = 'cherng-scholar'; // initials a scholar picked on this device
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const CONTACT = 'cewm@mednet.ucla.edu';

const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
const longDate = (iso: ISODate) => at(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const shortDate = (iso: ISODate) => at(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const monthName = (ym: string) => at(ym + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const kindLabel = (e: CalEvent) => (e.kind === 'workshop' ? `Acupuncture workshop ${e.n}` : `Case review ${e.n}`);
const readView = (): View => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'calendar'; } catch { return 'calendar'; } };

export default function ScholarsPage() {
  const today = todayISO();
  // Program years: the coordinators' saved copy, else the built-in list; opens on the year today falls in
  const { cohorts } = useCherngCohorts();
  const [pickedYear, setPickedYear] = useState('');
  const cohort = cohorts.find(c => c.label === pickedYear) ?? cohorts.find(c => today >= c.start && today <= c.end) ?? cohorts[0];
  const [cal, setCal] = useState<PublicScholarCalendar | null>(null);
  const [calError, setCalError] = useState(false);
  const [view, setView] = useState<View>(readView);
  const [filter, setFilter] = useState<Filter>('upcoming');
  useEffect(() => { document.title = 'Cherng Scholar Training Calendar · CEWM'; }, []);
  useEffect(() => { api.loadScholarCalendar().then(setCal).catch(() => setCalError(true)); }, []);
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* private mode */ } }, [view]);

  const scholars = useMemo(() => (cal?.scholars ?? []).filter(s => s.cohort === cohort.label), [cal, cohort]);

  // One scholar's clinic days only: from the link (?s=YT), else this device's last choice; '' shows everyone.
  const [params, setParams] = useSearchParams();
  // ?embed=1: shown inside the Bruin Learn course, so the logo and the Bruin Learn button are left out
  // (title, description and credit stay).
  const embed = params.get('embed') === '1';
  const [mine, setMine] = useState(() => {
    const fromUrl = params.get('s');
    if (fromUrl !== null) return fromUrl.toUpperCase();
    try { return localStorage.getItem(MINE_KEY) ?? ''; } catch { return ''; }
  });
  const pickMine = (ini: string) => {
    setMine(ini);
    try { if (ini) localStorage.setItem(MINE_KEY, ini); else localStorage.removeItem(MINE_KEY); } catch { /* private mode */ }
    setParams({ ...(ini ? { s: ini } : {}), ...(embed ? { embed: '1' } : {}) }, { replace: true });
  };
  // A link opened while the page is already showing (only ?s= changes)
  const urlMine = params.get('s');
  useEffect(() => { if (urlMine !== null) setMine(urlMine.toUpperCase()); }, [urlMine]);
  const selected = scholars.some(s => s.initials === mine) ? mine : '';
  const next = cohortEvents(cohort).find(e => e.date >= today && !e.cancelled);

  return (
    <div className={'scholars' + (embed ? ' embed' : '')}>
      <header className="sc-head">
        {!embed && (
        <div className="sc-brand">
          <img className="sc-logo" src={logo} alt="UCLA Health Center for East-West Medicine" />
          <a className="sc-btn sc-btn-outline" href={BRUIN_LEARN_URL} target="_blank" rel="noreferrer">Online course on Bruin Learn ↗</a>
        </div>
        )}
        <div className="sc-eyebrow">Cherng Scholars Program · {cohort.label}</div>
        <h1><span className="k1">Cherng Scholar</span> <span className="k2">Training Calendar</span></h1>
        <p className="sc-sub">In-person acupuncture workshops, Zoom case review discussions, and each scholar's clinical training days.</p>
        <p className="sc-credit">Curriculum developed by {INSTRUCTOR.credit} · <a href={INSTRUCTOR.url} target="_blank" rel="noreferrer">Learn more about Dr. Ma</a></p>
        <p className="sc-sub sc-sub-2">
          {view === 'list' && <>Clinical training days are in the <button className="sc-more" onClick={() => setView('calendar')}>Calendar view</button>. </>}
          Locations and Zoom links are in your calendar invitations. Questions? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
        <div className="sc-links">
          {cohorts.length > 1 && (
            <label className="sc-cohort">Year
              <select value={cohort.label} onChange={e => setPickedYear(e.target.value)}>
                {cohorts.map(c => <option key={c.label} value={c.label}>{c.label}</option>)}
              </select>
            </label>
          )}
        </div>
      </header>

      <main className="sc-main">
        <div className="sc-toolbar">
          {view === 'list' && (
            <div className="sc-seg" role="group" aria-label="Show">
              {(['upcoming', 'all', 'past'] as Filter[]).map(f => (
                <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>{cap(f)}</button>
              ))}
            </div>
          )}
          <div className="sc-seg sc-view" role="group" aria-label="View">
            <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>☰ List</button>
            <button className={view === 'calendar' ? 'on' : ''} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>▦ Calendar</button>
          </div>
        </div>
        {next && !(view === 'list' && filter === 'past') && <NextCard e={next} today={today} />}
        {view === 'list'
          ? <ListView cohort={cohort} filter={filter} today={today} skip={next} />
          : <CalendarView cohort={cohort} scholars={scholars} mine={selected} onMine={pickMine} today={today} calError={calError} />}
      </main>
      {/* Back to the planner, as on the preceptor page; not in the Bruin Learn embed */}
      {!embed && <Link to="/planner" className="coord-link">🔐 Coordinator</Link>}
    </div>
  );
}

// ---------- next session (blue card, as on the fellowship page) ----------
function NextCard({ e, today }: { e: CalEvent; today: ISODate }) {
  const d = at(e.date);
  return (
    <section className="sc-next" aria-label="Next session">
      <div className="sc-next-date" aria-hidden>
        <span>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        <b>{d.getDate()}</b>
        <span>{d.toLocaleDateString('en-US', { month: 'short' })}</span>
      </div>
      <div>
        <div className="sc-next-lbl">{e.date === today ? 'Today' : 'Next session'} · {kindLabel(e)} · {d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' })}</div>
        <h2>{e.kind === 'workshop' ? cap(e.title.replace(/^Acupuncture workshop \d+:\s*/, '')) : e.title}</h2>
        <div className="sc-next-meta">{e.time} · {e.format === 'zoom' ? '💻 Zoom' : '📍 In person'}</div>
      </div>
    </section>
  );
}

// ---------- list: workshops and case reviews ----------
// skip: the session already on the blue card, left out of Upcoming so it isn't listed twice
function ListView({ cohort, filter, today, skip }: { cohort: Cohort; filter: Filter; today: ISODate; skip?: CalEvent }) {
  const events = cohortEvents(cohort);
  const inView = (d: ISODate) => (filter === 'all' ? true : filter === 'past' ? d < today : d >= today);
  const shown = events.filter(e => inView(e.date) && !(filter === 'upcoming' && skip && e.kind === skip.kind && e.n === skip.n));
  // Academic Day & Case Conferences talks sit among the sessions by date, marked Optional (not numbered)
  const talks = [...publicTalks(cohort).values()].filter(s => inView(s.date));
  const items = [
    ...shown.map(e => ({ date: e.date, key: e.kind + e.n, el: <EventCard e={e} today={today} withDate status={filter === 'all'} /> })),
    ...talks.map(s => ({ date: s.date, key: 'ad' + s.id, el: <TalkCard s={s} today={today} status={filter === 'all'} /> })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      {talks.length > 0 && (
        <p className="sc-ad-line"><span className="sc-opt">Optional</span> {ACADEMIC_DAY.title}: Zoom talks, usually the 1st and 2nd Thursdays at lunch. Join any you can; attend at least {ACADEMIC_DAY.minimum} during the year.</p>
      )}
      {items.length === 0
        ? <div className="sc-card sc-empty">{filter === 'upcoming' ? (skip ? 'No other sessions this year.' : 'No more sessions this year.') : 'No sessions yet.'}</div>
        : <ol className="sc-list">{items.map(i => <li key={i.key}>{i.el}</li>)}</ol>}
    </>
  );
}

// "Academic Day" or "Case Conference", then "Optional", like the Workshop 3 / Case review 2 tags
function TalkTags({ s }: { s: CohortSession }) {
  const t = s.talk ?? 'academic';
  return <><span className={`sc-kind k-talk-${t}`}>{TALK_LABEL[t]}</span><span className="sc-opt">Optional</span></>;
}

// One Academic Day & Case Conferences talk in List view: lighter than the required sessions, tagged Optional
function TalkCard({ s, today, status }: { s: CohortSession; today: ISODate; status: boolean }) {
  const past = s.date < today;
  return (
    <article className={`sc-event k-academic t-${s.talk ?? 'academic'}${past ? ' past' : ''}`} aria-label={`${TALK_LABEL[s.talk ?? 'academic']} (optional), ${longDate(s.date)}`}>
      <div className="sc-event-date" aria-hidden>
        <span className="m">{at(s.date).toLocaleDateString('en-US', { month: 'short' })}</span>
        <span className="d">{at(s.date).getDate()}</span>
        <span className="w">{at(s.date).toLocaleDateString('en-US', { weekday: 'short' })}</span>
      </div>
      <div className="sc-event-body">
        <div className="sc-event-meta">
          <TalkTags s={s} />
          <span>{shortDate(s.date)} · {s.time}</span>
          <span className="sc-format f-zoom">💻 Zoom</span>
          {status && <span className={'sc-status' + (past ? ' done' : '')}>{past ? 'Completed' : 'Upcoming'}</span>}
        </div>
        <h3>{s.title || 'Topic to be announced'}</h3>
        {s.speaker && <p className="sc-talk-sub">{s.speaker}</p>}
      </div>
    </article>
  );
}

function AcademicBlock({ s }: { s: CohortSession }) {
  return (
    <div className="sc-ad-day">
      <TalkTags s={s} />
      <span><b>{s.title || 'Topic to be announced'}</b>{s.speaker && <> · {s.speaker}</>} · {s.time} · 💻 Zoom</span>
      <span className="sc-muted">Join any you can; attend at least {ACADEMIC_DAY.minimum} during the year.</span>
    </div>
  );
}

// status: the Upcoming/Completed tag, left off where the tab already says it
function EventCard({ e, today, withDate, status = true }: { e: CalEvent; today: ISODate; withDate?: boolean; status?: boolean }) {
  const [open, setOpen] = useState(false);
  const past = e.date < today;
  return (
    <article className={`sc-event k-${e.kind}${past ? ' past' : ''}${e.cancelled ? ' cancelled' : ''}`} aria-label={`${kindLabel(e)}, ${longDate(e.date)}${e.cancelled ? ', cancelled' : ''}`}>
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
          <span className={`sc-format f-${e.format}`}>{e.format === 'zoom' ? '💻 Zoom' : '📍 In person'}</span>
          {e.cancelled
            ? <span className="sc-status cancelled">Cancelled</span>
            : status && <span className={'sc-status' + (past ? ' done' : '')}>{past ? 'Completed' : 'Upcoming'}</span>}
        </div>
        <h3>{e.kind === 'workshop' ? cap(e.title.replace(/^Acupuncture workshop \d+:\s*/, '')) : e.title}</h3>
        {e.note && <p className="sc-update" role="note">{e.note}</p>}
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
function Legend({ scholars, mine, onMine }: { scholars: PublicScholar[]; mine: string; onMine: (ini: string) => void }) {
  return (
    <div className="sc-legend" aria-label="Legend">
      <span><i className="sw k-workshop" aria-hidden /> Acupuncture workshop</span>
      <span><i className="sw k-case" aria-hidden /> Case review</span>
      <span><i className="sw k-academic" aria-hidden /> Academic Day (optional)</span>
      <span><i className="sw today" aria-hidden /> Today</span>
      {scholars.length > 0 && (
        <span className="sc-legend-scholars" role="group" aria-label="Show clinical training for">Clinical training:
          <button className={'sc-pick' + (mine ? '' : ' on')} aria-pressed={!mine} onClick={() => onMine('')}>All</button>
          {scholars.map(s => (
            <button key={s.initials} className={`sc-pick sc-chip c${s.color}${mine === s.initials ? ' on' : ''}${mine && mine !== s.initials ? ' dim' : ''}`}
              aria-pressed={mine === s.initials} aria-label={`Only ${s.initials}`} onClick={() => onMine(mine === s.initials ? '' : s.initials)}>{s.initials}</button>
          ))}
        </span>
      )}
    </div>
  );
}

const Chip = ({ s }: { s: PublicScholar }) => <span className={`sc-chip c${s.color}`}>{s.initials}</span>;

function CalendarView({ cohort, scholars, mine, onMine, today, calError }: {
  cohort: Cohort; scholars: PublicScholar[]; mine: string; onMine: (ini: string) => void; today: ISODate; calError: boolean;
}) {
  const events = useMemo(() => cohortEvents(cohort), [cohort]);
  const eventsOn = useMemo(() => {
    const m = new Map<ISODate, CalEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [events]);
  // Workshops and case reviews are for everyone; only clinic days follow the scholar picked
  const clinic = useMemo(() => clinicByDate(mine ? scholars.filter(s => s.initials === mine) : scholars), [scholars, mine]);
  const months = useMemo(() => cohortMonths(cohort, scholars), [cohort, scholars]);
  const academic = useMemo(() => publicTalks(cohort), [cohort]);
  // Start at this month; months already over sit behind a button (all of them show once the year is over)
  const [early, setEarly] = useState(false);
  const fromNow = months.filter(ym => ym >= today.slice(0, 7));
  const shown = early || !fromNow.length ? months : fromNow;
  const hidden = months.length - fromNow.length;
  // No day card until a date is tapped; tapping the same date again closes it
  const [picked, setPicked] = useState<ISODate>('');
  const day = picked;
  const pick = (d: ISODate) => setPicked(p => (p === d ? '' : d));
  // The day's details sit right under its month, and come into view when a date is tapped
  const dayRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!picked) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    dayRef.current?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [picked]);
  const dayCard = day && <DayCard ref={dayRef} day={day} events={eventsOn.get(day) ?? []} clinic={clinic.get(day) ?? []} academic={academic.get(day)} today={today} onClose={() => setPicked('')} />;
  const dayInView = !!day && shown.includes(day.slice(0, 7));
  return (
    <>
      <Legend scholars={scholars} mine={mine} onMine={onMine} />
      {scholars.length > 0 && !mine && <p className="sc-hint">Tap your initials to see only your clinical training days. Tap a date for details.</p>}
      {mine && <div className="sc-note sc-mine" role="status">Showing {mine}'s clinical training days. <button className="sc-more" onClick={() => onMine('')}>Show all scholars</button></div>}
      {calError && <div className="sc-note" role="status">Clinical training days couldn't be loaded right now; workshops and case reviews are shown.</div>}
      {day && !dayInView && dayCard}
      {hidden > 0 && fromNow.length > 0 && (
        <button className="sc-more sc-earlier" aria-expanded={early} onClick={() => setEarly(o => !o)}>
          {early ? '− Hide earlier months' : `+ Show earlier months (${hidden})`}
        </button>
      )}
      <div className="sc-months">
        {shown.map(ym => (
          <Fragment key={ym}>
            <Month ym={ym} eventsOn={eventsOn} clinic={clinic} academic={academic} today={today} day={day} onPick={pick} />
            {dayInView && ym === day.slice(0, 7) && dayCard}
          </Fragment>
        ))}
      </div>
    </>
  );
}

function DayCard({ day, events, clinic, academic, today, onClose, ref }: {
  day: ISODate; events: CalEvent[]; clinic: PublicScholar[]; academic?: CohortSession; today: ISODate; onClose: () => void; ref?: Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} className="sc-card sc-day" aria-live="polite" aria-label="Selected day">
      <div className="sc-day-head"><h2>{longDate(day)}</h2><button className="sc-close" aria-label="Close" onClick={onClose}>×</button></div>
      {!events.length && !clinic.length && !academic && <p className="sc-muted">Nothing scheduled this day.</p>}
      {events.map(e => <EventCard key={e.kind + e.n} e={e} today={today} />)}
      {academic && <AcademicBlock s={academic} />}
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

function Month({ ym, eventsOn, clinic, academic, today, day, onPick }: {
  ym: string; eventsOn: Map<ISODate, CalEvent[]>; clinic: Map<ISODate, PublicScholar[]>; academic: Map<ISODate, CohortSession>; today: ISODate; day: ISODate; onPick: (d: ISODate) => void;
}) {
  const first = at(ym + '-01');
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const dates = Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const ev = dates.flatMap(d => eventsOn.get(d) ?? []).filter(e => !e.cancelled);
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
          const live = e.filter(x => !x.cancelled); // a cancelled session doesn't colour the day
          const kind = live.find(x => x.kind === 'workshop') ? 'k-workshop' : live.length ? 'k-case' : '';
          const label = [monthName(ym).split(' ')[0] + ' ' + +d.slice(8), ...e.map(x => kindLabel(x) + (x.cancelled ? ' (cancelled)' : '')), academic.has(d) ? 'Academic Day (optional)' : '', c.length ? 'clinical training ' + c.map(s => s.initials).join(', ') : ''].filter(Boolean).join('; ');
          const weekend = [0, 6].includes(at(d).getDay());
          return (
            <button key={d} className={`sc-cell ${kind}${academic.has(d) ? ' ad' : ''}${d === today ? ' today' : ''}${d === day ? ' on' : ''}${weekend ? ' we' : ''}${d < today ? ' past' : ''}`}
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
