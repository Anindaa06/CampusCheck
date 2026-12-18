import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import AuthFrame from '../components/AuthFrame.jsx';
import Notice from '../components/Notice.jsx';

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      signIn(result);
      navigate(location.state?.from?.pathname || (result.user.role === 'faculty' ? '/faculty/events' : '/student'), { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'We could not sign you in. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame>
      <div className="mb-8">
        <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-forest">Welcome to the community</p>
        <h2 className="text-3xl font-black tracking-tight text-ink sm:text-4xl">Welcome back</h2>
        <p className="mt-2 text-sm leading-6 text-muted">Sign in to find your next campus moment.</p>
      </div>
      <Notice>{error}</Notice>
      <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
        <label className="field-label">
          College email
          <input
            className="field-input"
            type="email"
            autoComplete="email"
            placeholder="you@college.edu"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="field-label">
          Password
          <input
            className="field-input"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button className="button-primary w-full justify-center py-3.5" type="submit" disabled={loading}>
          {loading ? <><span className="button-spinner" /> Signing in…</> : <>Sign in <span aria-hidden="true">→</span></>}
        </button>
      </form>
      <p className="mt-7 text-center text-sm text-muted">
        New to CampusCheck? <Link className="font-extrabold text-forest hover:underline" to="/signup">Create a student account</Link>
      </p>
    </AuthFrame>
  );
}
