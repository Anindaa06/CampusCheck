import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Notice from '../components/Notice.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';

function formatEventDate(value) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export default function StudentHomePage() {
  const { token, user } = useAuth();
  const [events, setEvents] = useState([]);
  const [registered, setRegistered] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest('/events', { token });
      setEvents(result);
    } catch (requestError) {
      setError(requestError.message || 'Events could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  async function register(eventId) {
    setRegistering(eventId);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/events/${eventId}/register`, { method: 'POST', token });
      setRegistered((current) => new Set(current).add(eventId));
      setMessage('You’re on the list. See you there!');
    } catch (requestError) {
      setError(requestError.message || 'We could not register you for this event.');
    } finally {
      setRegistering('');
    }
  }

  return (
    <div className="page-container pb-12 pt-8 sm:pt-12">
      <PageHeading
        eyebrow="Your campus calendar"
        title={<>Find your next<br className="sm:hidden" /> campus moment.</>}
        description={`Good to have you here, ${user?.name?.split(' ')[0] || 'student'}. Discover what’s happening around campus.`}
        action={<Link to="/scan" className="button-primary"><ScanIcon /> Scan to check in</Link>}
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-extrabold">Upcoming events</h2><p className="mt-0.5 text-xs text-muted">Pick a room. Make a memory.</p></div>
        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-muted ring-1 ring-line">{events.length} {events.length === 1 ? 'event' : 'events'}</span>
      </div>
      <Notice>{error}</Notice>
      <Notice tone="success">{message}</Notice>
      {loading ? <LoadingState label="Finding events for you…" /> : events.length === 0 ? (
        <EmptyState title="It’s quiet for now" description="New campus events will show up here. Check back soon." action={<button type="button" className="button-quiet" onClick={loadEvents}>Refresh events</button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((event, index) => (
            <article className="event-card group" key={event.id}>
              <div className={`event-card-top event-card-tone-${index % 4}`}>
                <div className="flex items-start justify-between gap-3"><span className="event-date-chip">{formatEventDate(event.starts_at)}</span><StatusPill status={event.status} /></div>
                <span className="event-card-mark" aria-hidden="true">{['✳', '◉', '⌁', '✦'][index % 4]}</span>
              </div>
              <div className="p-5">
                <h3 className="line-clamp-1 text-lg font-black tracking-tight">{event.name}</h3>
                <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-muted">{event.description || 'A campus event you won’t want to miss.'}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 text-xs font-semibold text-muted">
                  <span className="inline-flex items-center gap-1.5"><PinIcon /> {event.venue || 'Venue to be announced'}</span>
                  <span>{event.capacity} spots</span>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button type="button" className="button-primary justify-center px-3 py-2.5 text-xs" onClick={() => register(event.id)} disabled={registering === event.id || registered.has(event.id)}>
                    {registering === event.id ? 'Joining…' : registered.has(event.id) ? 'You’re registered' : 'Register'}
                  </button>
                  <Link className="button-quiet justify-center px-3 py-2.5 text-xs" to={`/scan?eventId=${event.id}`}>Scan to check in</Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function ScanIcon() {
  return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8v6H8z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function PinIcon() {
  return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="10" r="2" stroke="currentColor" strokeWidth="1.8" /></svg>;
}
