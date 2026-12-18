import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

export default function AppShell() {
  const { user, signOut } = useAuth();
  const faculty = user?.role === 'faculty';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link to={faculty ? '/faculty/events' : '/student'} className="flex items-center gap-3" aria-label="CampusCheck home">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-ink text-lime shadow-sm">
              <BrandMark />
            </span>
            <span>
              <span className="block text-sm font-extrabold tracking-tight">CampusCheck</span>
              <span className="hidden text-[11px] font-semibold uppercase tracking-[0.18em] text-muted sm:block">
                {faculty ? 'Faculty workspace' : 'Campus events'}
              </span>
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-5">
            {faculty ? (
              <NavLink className={({ isActive }) => `hidden text-sm font-semibold sm:inline ${isActive ? 'text-forest' : 'text-muted hover:text-ink'}`} to="/faculty/events">
                Events
              </NavLink>
            ) : (
              <NavLink className={({ isActive }) => `hidden text-sm font-semibold sm:inline ${isActive ? 'text-forest' : 'text-muted hover:text-ink'}`} to="/student">
                Discover
              </NavLink>
            )}
            <div className="hidden max-w-40 truncate text-right sm:block">
              <p className="truncate text-xs font-bold">{user?.name || user?.email}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{user?.role}</p>
            </div>
            <button type="button" className="button-quiet px-3 py-2 text-xs" onClick={signOut}>Sign out</button>
          </nav>
        </div>
      </header>
      <main><Outlet /></main>
    </div>
  );
}

export function BrandMark({ className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" stroke="currentColor" strokeWidth="2" />
      <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" fill="currentColor" />
    </svg>
  );
}
