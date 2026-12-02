// Coordinator planner. Sign-in and the shell are React; panels are either React
// components or (until ported) the legacy planner panels in one embedded frame.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import '../styles/planner.css';
import * as api from '../lib/api';
import { ProviderGridPanel } from '../components/ProviderGridPanel';
import { NotesPanel } from '../components/NotesPanel';
import { RulesGuidePanel } from '../components/RulesGuidePanel';
import { RotatorEmailsPanel } from '../components/RotatorEmailsPanel';
import { WeeklyEmailPanel } from '../components/WeeklyEmailPanel';
import { FacultyLeavePanel } from '../components/FacultyLeavePanel';
import { RotatorsPanel } from '../components/RotatorsPanel';
import { PlanningPanel } from '../components/PlanningPanel';
import { VisitingPanel } from '../components/VisitingPanel';
import { DraftSchedulePanel } from '../components/DraftSchedulePanel';

type PanelDef = { id: string; label: string; icon: string; sub: string; kind: 'react' | 'legacy' };
export const PANELS: { section: string; items: PanelDef[] }[] = [
  { section: 'Planning', items: [
    { id: 'planning', label: 'Planning', icon: '📝', sub: 'Upcoming tasks by week', kind: 'react' },
    { id: 'visiting', label: 'Visiting Rotators', icon: '🧑‍⚕️', sub: 'Onboarding tracker', kind: 'react' },
  ] },
  { section: 'Scheduling', items: [
    { id: 'upload', label: 'Faculty Leave', icon: '🏖️', sub: 'Upload monthly leave calendar', kind: 'react' },
    { id: 'rotators', label: 'Rotators', icon: '👤', sub: 'MS4s, Fellows, Residents & Cherng Scholars', kind: 'react' },
    { id: 'schedule', label: 'Draft Schedule', icon: '📅', sub: 'Build and approve schedules', kind: 'react' },
    { id: 'weekly', label: 'Weekly Email', icon: '✉️', sub: 'Draft for preceptors', kind: 'react' },
    { id: 'emails', label: 'Rotator Emails', icon: '📨', sub: 'Welcome & evaluation reminder templates', kind: 'react' },
  ] },
  { section: 'Preceptors', items: [
    { id: 'providers', label: 'Provider Availability', icon: '🏥', sub: 'Shared with the preceptor page', kind: 'react' },
    { id: 'notes', label: 'Notes & Changes', icon: '🗒️', sub: 'Preceptor notes and recent availability edits', kind: 'react' },
  ] },
  { section: 'Reference', items: [
    { id: 'rules', label: 'Rules & Guide', icon: '📋', sub: 'How to use this system', kind: 'react' },
  ] },
];
const ALL = PANELS.flatMap(s => s.items);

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
  const [email, setEmail] = useState(api.COORD_EMAIL);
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

type LegacyWindow = Window & { showPanel?: (id: string) => void; rotReloadOverrides?: () => Promise<void> };

function PlannerShell({ email }: { email: string }) {
  const [active, setActive] = useState(() => {
    const saved = (() => { try { return localStorage.getItem('rot-planner-panel'); } catch { return null; } })();
    return ALL.some(p => p.id === saved) ? saved! : 'planning';
  });
  const [legacyReady, setLegacyReady] = useState(false);
  const [legacyUsed, setLegacyUsed] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const panel = ALL.find(p => p.id === active)!;

  useEffect(() => {
    try { localStorage.setItem('rot-planner-panel', active); } catch { /* private mode */ }
    if (panel.kind === 'legacy') setLegacyUsed(true);
  }, [active, panel.kind]);

  // Legacy frame tells us when its app has loaded
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data === 'rot-legacy-ready') setLegacyReady(true);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    if (panel.kind !== 'legacy' || !legacyReady) return;
    (frame.current?.contentWindow as LegacyWindow | null)?.showPanel?.(panel.id);
  }, [panel, legacyReady]);

  // When availability changes in the React grid, refresh the legacy panels' copy
  const onAvailabilitySaved = useCallback(() => {
    void (frame.current?.contentWindow as LegacyWindow | null)?.rotReloadOverrides?.();
  }, []);

  return (
    <div className="planner shell">
      <nav className="nav" aria-label="Planner sections">
        <div className="nav-brand">
          <div className="nav-brand-name">Rotation Planner</div>
          <div className="nav-brand-sub">Center for East-West Medicine</div>
        </div>
        {PANELS.map(s => (
          <div key={s.section}>
            <div className="nav-section">{s.section}</div>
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
            <div className="topbar-title">{panel.label}</div>
            <div className="topbar-sub">{panel.sub}</div>
          </div>
          <div className="topbar-actions">
            <Link className="btn btn-ghost btn-sm" to="/" target="_blank">Preceptor page ↗</Link>
            <span className="who">{email}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => void api.signOut()}>Sign out</button>
          </div>
        </header>
        <div className="content">
          {panel.id === 'providers' && <ProviderGridPanel who={email} onSaved={onAvailabilitySaved} />}
          {panel.id === 'notes' && <NotesPanel />}
          {panel.id === 'planning' && <PlanningPanel />}
          {panel.id === 'visiting' && <VisitingPanel />}
          {panel.id === 'upload' && <FacultyLeavePanel />}
          {panel.id === 'rotators' && <RotatorsPanel />}
          {panel.id === 'schedule' && <DraftSchedulePanel />}
          {panel.id === 'weekly' && <WeeklyEmailPanel />}
          {panel.id === 'emails' && <RotatorEmailsPanel />}
          {panel.id === 'rules' && <RulesGuidePanel onOpen={setActive} panelLabel={id => ALL.find(p => p.id === id)?.label} />}
          {legacyUsed && (
            <iframe ref={frame} title="Planner panels" className="legacy-frame"
              hidden={panel.kind !== 'legacy'}
              src={`${import.meta.env.BASE_URL}legacy/planner.html?embed=1&panel=${encodeURIComponent(panel.kind === 'legacy' ? panel.id : 'planning')}`} />
          )}
        </div>
      </div>
    </div>
  );
}
