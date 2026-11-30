import type { ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { isAdmin, usePartners, useSession, useViewer, type Viewer } from '../lib/auth';
import { supabase } from '../lib/supabase';

const NAV = [
  { to: '/pipeline', label: 'Pipeline', adminOnly: false },
  { to: '/projects', label: 'Projects', adminOnly: false },
  { to: '/statements', label: 'Statements', partnerLabel: 'Statement', adminOnly: false },
  { to: '/accounts', label: 'Accounts', adminOnly: true },
  { to: '/events', label: 'Field calendar', adminOnly: true },
];

// Signed-in layout route. An admin gets every page; a partner gets the pipeline, projects and
// statement, holding only their own prospects and clients. Pages mount (and start querying) only once this has decided who is looking,
// and read the answer with useViewer().
export default function Shell() {
  const session = useSession();
  const location = useLocation();
  const partners = usePartners(session?.user.id);

  if (!supabase) {
    return (
      <Centered>
        <p className="text-sm text-ink-muted">
          Supabase is not configured. Copy <code>.env.example</code> to <code>.env</code> and fill in the project keys.
        </p>
      </Centered>
    );
  }
  if (session === undefined) return <Centered><p className="text-sm text-ink-muted">Loading…</p></Centered>;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const signOut = () => supabase?.auth.signOut();
  const admin = isAdmin(session);
  // An admin does not wait on the partner list, and still gets in if it cannot be read.
  if (!admin && partners.isLoading) return <Centered><p className="text-sm text-ink-muted">Loading…</p></Centered>;

  const me = partners.data?.find((p) => p.user_id === session.user.id && p.active) ?? null;
  if (!admin && !me) {
    return (
      <Centered>
        <h1 className="text-2xl">No access</h1>
        <p className="mt-3 text-sm text-ink-muted">
          {session.user.email} is signed in but does not have access to the pipeline.
        </p>
        <button type="button" className="btn-secondary mt-6" onClick={signOut}>Sign out</button>
      </Centered>
    );
  }

  const viewer: Viewer = {
    userId: session.user.id,
    email: session.user.email ?? '',
    role: admin ? 'admin' : 'partner',
    partner: admin ? null : me,
    partners: partners.data ?? [],
  };

  return (
    <div className="min-h-screen">
      <header className="border-b border-cream-line bg-cream print:hidden">
        <div className="mx-auto flex max-w-[96rem] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <Link to="/pipeline" className="flex shrink-0 items-center gap-2.5">
              <img src="/favicon.svg" alt="" className="h-7 w-7" />
              <span className="hidden font-display text-lg sm:inline">Tenorworth</span>
            </Link>
            <nav className="flex min-w-0 items-center gap-4 overflow-x-auto whitespace-nowrap">
              {NAV.filter((n) => admin || !n.adminOnly).map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  className={({ isActive }) => `eyebrow ${isActive ? '' : 'text-ink-muted hover:text-brass-deep'}`}
                >
                  {!admin && 'partnerLabel' in n ? n.partnerLabel : n.label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-4 text-sm">
            <Link to="/password" className="text-ink-muted hover:text-brass-deep" title="Change your password">
              <span className="hidden md:inline">{session.user.email}</span>
              <span className="md:hidden">Password</span>
            </Link>
            <button type="button" onClick={signOut} className="text-ink-muted hover:text-brass-deep">Sign out</button>
          </div>
        </div>
      </header>
      <Outlet context={viewer} />
    </div>
  );
}

// Wraps the pages a partner has no data for. The database would return nothing anyway; this
// sends them somewhere useful instead of to an empty screen.
export function AdminOnly() {
  const viewer = useViewer();
  return viewer.role === 'admin' ? <Outlet context={viewer} /> : <Navigate to="/pipeline" replace />;
}

function Centered({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-md px-6 py-24">{children}</main>;
}
