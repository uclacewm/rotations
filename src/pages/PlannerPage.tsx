// Coordinator planner: sign-in, the navigation shell and one React component per panel.
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import '../styles/planner.css';
import * as api from '../lib/api';
import { onOpenPanel } from '../lib/plannerNav';
import { AvailabilityPanel } from '../components/AvailabilityPanel';
import { RulesGuidePanel } from '../components/RulesGuidePanel';
import { RotatorEmailsPanel } from '../components/RotatorEmailsPanel';
import { WeeklyEmailPanel } from '../components/WeeklyEmailPanel';
import { AcademicDayPanel } from '../components/AcademicDayPanel';
import { CherngScholarsPanel } from '../components/CherngScholarsPanel';
import { RotatorsPanel } from '../components/RotatorsPanel';
import { HomePanel } from '../components/HomePanel';
import { VisitingPanel } from '../components/VisitingPanel';
import { DraftSchedulePanel } from '../components/DraftSchedulePanel';
import { ChangePassword } from '../components/ChangePassword';

/** label: the sidebar name; title: the page heading when it differs (a longer, full name). */
type PanelDef = { id: string; label: string; title?: string; icon: string; sub: string };
export const PANELS: { section: string; items: PanelDef[] }[] = [
  // Home has no section heading: it sits on its own at the top. Its id stays "planning" so a saved panel still opens it.
  { section: '', items: [
    { id: 'planning', label: 'Home', icon: '🏠', sub: 'What to do, what’s happening this week and what’s coming up' },
  ] },
  { section: 'Scheduling', items: [
    { id: 'availability', label: 'Availability', icon: '🏥', sub: 'Who can teach when: week view, usual week, leave and preceptor notes' },
    { id: 'rotators', label: 'Rotators', icon: '👤', sub: 'MS4s, Fellows, Residents & Cherng Scholars' },
    { id: 'visiting', label: 'Visiting Onboarding', icon: '🧑‍⚕️', sub: 'GME onboarding steps for each visiting rotator' },
    { id: 'schedule', label: 'Draft Schedule', icon: '📅', sub: 'Build and approve schedules' },
    { id: 'weekly', label: 'Weekly Email', icon: '✉️', sub: 'Draft for preceptors' },
    { id: 'emails', label: 'Rotator Emails', icon: '📨', sub: 'Welcome & evaluation reminder templates' },
  ] },
  { section: 'Programs', items: [
    { id: 'academic', label: 'Academic Day', title: 'Academic Day & Case Conferences', icon: '🎤', sub: 'Zoom talks open to everyone' },
    { id: 'cherng', label: 'Cherng Scholars', icon: '🎓', sub: 'Workshops & case reviews, training hours and attendance' },
  ] },
  { section: 'Reference', items: [
    { id: 'rules', label: 'Guide', title: 'Rules & Guide', icon: '📖', sub: 'How to use this system, and the scheduling rules' },
  ] },
];
const ALL = PANELS.flatMap(s => s.items);
/** Panels merged into another one; a saved or linked old id opens its new home. */
const MOVED: Record<string, string> = { upload: 'availability', providers: 'availability', notes: 'availability', hours: 'cherng' };
const panelId = (id: string | null) => (id && MOVED[id]) || id;

export default function PlannerPage() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [coord, setCoord] = useState<'unknown' | 'yes' | 'no' | 'error'>('unknown');
  const [coordErr, setCoordErr] = useState('');

  useEffect(() => {
    void api.getSession().then(setSession);
    return api.onAuthChange(setSession);
  }, []);

  useEffect(() => {
    if (!session) { setCoord('unknown'); return; }
    api.isCoordinator()
      .then(ok => setCoord(ok ? 'yes' : 'no'))
      .catch(e => { setCoordErr((e as Error).message); setCoord('error'); });
  }, [session]);

  if (session === undefined) return <div className="planner"><div className="gate">Loading…</div></div>;
  if (!session) return <div className="planner"><SignIn /></div>;
  if (coord === 'unknown') return <div className="planner"><div className="gate">Checking access…</div></div>;
  if (coord !== 'yes') {
    return (
      <div className="planner">
        <SignIn message={coord === 'error'
          ? `Supabase setup is incomplete: ${coordErr}`
          : `${session.user.email} is not on the coordinator list (table rot_coordinators).`} signOutFirst />
      </div>
    );
  }
  return <PlannerShell email={session.user.email ?? ''} />;
}

function SignIn({ message, signOutFirst }: { message?: string; signOutFirst?: boolean }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(message ?? '');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (signOutFirst) await api.signOut();
      await api.signIn(email.trim(), pw);
    } catch (e2) { setErr('Sign-in failed: ' + (e2 as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit} aria-label="Coordinator sign-in">
        <div className="brand">Rotation Planner</div>
        <div className="sub">Center for East-West Medicine · coordinator sign-in</div>
        <label htmlFor="gate-email">Email</label>
        <input id="gate-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
        <label htmlFor="gate-pw">Password</label>
        <input id="gate-pw" type="password" autoComplete="current-password" required value={pw} onChange={e => setPw(e.target.value)} />
        <div className="gate-msg" role="alert">{err}</div>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/" className="gate-link">← Preceptor availability page</Link>
      </form>
    </div>
  );
}

function PlannerShell({ email }: { email: string }) {
  const [active, setActive] = useState(() => {
    const saved = (() => { try { return localStorage.getItem('rot-planner-panel'); } catch { return null; } })();
    const id = panelId(saved);
    return ALL.some(p => p.id === id) ? id! : 'planning';
  });
  const panel = ALL.find(p => p.id === active)!;

  useEffect(() => {
    try { localStorage.setItem('rot-planner-panel', active); } catch { /* private mode */ }
  }, [active]);
  useEffect(() => onOpenPanel(id => { if (ALL.some(p => p.id === id)) setActive(id); }), []);

  return (
    <div className="planner shell">
      <nav className="nav" aria-label="Planner sections">
        <div className="nav-brand">
          <div className="nav-brand-name">Rotation Planner</div>
          <div className="nav-brand-sub">Center for East-West Medicine</div>
        </div>
        {PANELS.map(s => (
          <div key={s.section || 'home'}>
            {s.section && <div className="nav-section">{s.section}</div>}
            {s.items.map(p => (
              <button key={p.id} className={'nav-item' + (p.id === active ? ' active' : '')}
                aria-current={p.id === active ? 'page' : undefined} onClick={() => setActive(p.id)}>
                <span className="icon" aria-hidden>{p.icon}</span> {p.label}
              </button>
            ))}
          </div>
        ))}
        <div className="nav-footer">Data is shared through Supabase. Preceptors update availability on the preceptor page.</div>
      </nav>
      <div className="main">
        <header className="topbar">
          <select className="nav-mobile" aria-label="Section" value={active} onChange={e => setActive(e.target.value)}>
            {ALL.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <div>
            <div className="topbar-title">{panel.title ?? panel.label}</div>
            <div className="topbar-sub">{panel.sub}</div>
          </div>
          <div className="topbar-actions">
            <span className="who">{email}</span>
            <ChangePassword email={email} />
            <button className="btn btn-ghost btn-sm" onClick={() => void api.signOut()}>Sign out</button>
          </div>
        </header>
        <div className="content">
          {panel.id === 'availability' && <AvailabilityPanel who={email} />}
          {panel.id === 'planning' && <HomePanel />}
          {panel.id === 'visiting' && <VisitingPanel />}
          {panel.id === 'rotators' && <RotatorsPanel />}
          {panel.id === 'schedule' && <DraftSchedulePanel />}
          {panel.id === 'weekly' && <WeeklyEmailPanel />}
          {panel.id === 'emails' && <RotatorEmailsPanel />}
          {panel.id === 'academic' && <AcademicDayPanel />}
          {panel.id === 'cherng' && <CherngScholarsPanel />}
          {panel.id === 'rules' && <RulesGuidePanel onOpen={setActive} panelLabel={id => ALL.find(p => p.id === id)?.label} />}
        </div>
      </div>
    </div>
  );
}
