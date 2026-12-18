import { Link } from 'react-router-dom';
import { BrandMark } from './AppShell.jsx';

export default function AuthFrame({ children, mode = 'login' }) {
  return (
    <main className="auth-bg min-h-screen px-4 py-7 sm:px-8 sm:py-10">
      <div className="mx-auto grid min-h-[calc(100vh-3.5rem)] max-w-6xl overflow-hidden rounded-[2rem] bg-white shadow-2xl shadow-ink/10 lg:grid-cols-[0.92fr_1.08fr]">
        <aside className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
          <div className="auth-orb auth-orb-one" />
          <div className="auth-orb auth-orb-two" />
          <Link to="/login" className="relative z-10 inline-flex w-fit items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-lime text-ink"><BrandMark /></span>
            <span className="text-lg font-extrabold tracking-tight">CampusCheck</span>
          </Link>
          <div className="relative z-10 max-w-md">
            <p className="mb-4 text-xs font-extrabold uppercase tracking-[0.22em] text-lime">Show up. Scan in.</p>
            <h1 className="text-5xl font-black leading-[1.05] tracking-tight xl:text-6xl">Your campus,<br />in the room.</h1>
            <p className="mt-6 max-w-sm text-base leading-7 text-white/65">A better way to bring campus events together — one quick scan at a time.</p>
          </div>
          <div className="relative z-10 flex items-center gap-3 text-xs font-medium text-white/50">
            <span className="h-2 w-2 rounded-full bg-lime" /> Secure event check-in for your campus
          </div>
        </aside>
        <section className="flex items-center justify-center px-5 py-10 sm:px-10 lg:px-12 xl:px-20">
          <div className="w-full max-w-md">
            <Link to="/login" className="mb-9 inline-flex items-center gap-2 font-extrabold tracking-tight lg:hidden">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-lime"><BrandMark className="h-4 w-4" /></span>
              CampusCheck
            </Link>
            {children}
            <p className="mt-9 text-center text-[11px] font-medium text-slate-400">CampusCheck · Made for campus moments</p>
          </div>
        </section>
      </div>
      <span className="sr-only">{mode === 'login' ? 'Sign in to CampusCheck' : 'Create a student account'}</span>
    </main>
  );
}
