import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthFrame from '../components/AuthFrame.jsx';
import Notice from '../components/Notice.jsx';

export default function SignupPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', rollNo: '', branch: '', year: '1', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await apiRequest('/auth/signup', {
        method: 'POST',
        body: { ...form, year: Number(form.year) },
      });
      signIn(result);
      navigate('/student', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'We could not create your account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame mode="signup">
      <div className="mb-6">
        <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-forest">Student registration</p>
        <h2 className="text-3xl font-black tracking-tight text-ink">Find your people.</h2>
        <p className="mt-2 text-sm leading-6 text-muted">Create an account with your college email to join events.</p>
      </div>
      <Notice>{error}</Notice>
      <form className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
        <label className="field-label sm:col-span-2">Full name<input className="field-input" value={form.name} onChange={update('name')} autoComplete="name" required /></label>
        <label className="field-label">Roll number<input className="field-input" value={form.rollNo} onChange={update('rollNo')} required /></label>
        <label className="field-label">Branch<input className="field-input" value={form.branch} onChange={update('branch')} placeholder="CSE" required /></label>
        <label className="field-label">Year<select className="field-input" value={form.year} onChange={update('year')}>{[1, 2, 3, 4, 5, 6].map((year) => <option key={year} value={year}>{year}{year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th'} year</option>)}</select></label>
        <label className="field-label">College email<input className="field-input" type="email" value={form.email} onChange={update('email')} autoComplete="email" placeholder="you@college.edu" required /></label>
        <label className="field-label sm:col-span-2">Password<input className="field-input" type="password" value={form.password} onChange={update('password')} autoComplete="new-password" minLength={8} required /></label>
        <button className="button-primary mt-1 w-full justify-center py-3.5 sm:col-span-2" type="submit" disabled={loading}>
          {loading ? <><span className="button-spinner" /> Creating account…</> : <>Create student account <span aria-hidden="true">→</span></>}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">Already have an account? <Link className="font-extrabold text-forest hover:underline" to="/login">Sign in</Link></p>
    </AuthFrame>
  );
}
