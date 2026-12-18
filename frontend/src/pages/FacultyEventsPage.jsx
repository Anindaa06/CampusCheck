import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Notice from '../components/Notice.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export default function FacultyEventsPage() {
  const { token } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setEvents(await apiRequest('/events', { token })); }
    catch (requestError) { setError(requestError.message || 'Could not load your events.'); }
    finally { setLoading(false); }
  }, [token]);

  useEffect(() => { loadEvents(); }, [loadEvents]);

  return (
    <div className="page-container pb-12 pt-8 sm:pt-12">
      <PageHeading eyebrow="Faculty workspace" title="Your events" description="Create an event, get your room ready, and follow the check-ins as they happen." action={<Link className="button-primary" to="/faculty/events/new"><span className="text-lg leading-none">+</span> Create event</Link>} />
      <Notice>{error}</Notice>
      {loading ? <LoadingState label="Loading your events…" /> : events.length === 0 ? (
        <EmptyState title="Your first event starts here" description="Add a name, a room, and a capacity. You can take it live whenever you’re ready." action={<Link className="button-primary" to="/faculty/events/new">Create an event</Link>} />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_1fr_0.65fr_auto] gap-4 border-b border-line bg-slate-50/80 px-6 py-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted md:grid">
            <span>Event</span><span>Date & venue</span><span>Status</span><span>Actions</span>
          </div>
          <div className="divide-y divide-line">
            {events.map((event) => (
              <article key={event.id} className="grid gap-4 px-4 py-5 sm:px-6 md:grid-cols-[minmax(0,1.5fr)_1fr_0.65fr_auto] md:items-center">
                <div className="min-w-0">
                  <Link className="text-base font-extrabold tracking-tight hover:text-forest" to={`/faculty/events/${event.id}`}>{event.name}</Link>
                  <p className="mt-1 line-clamp-1 text-xs text-muted">{event.description || 'No description added.'}</p>
                </div>
                <div className="text-xs font-semibold text-muted"><p>{formatDate(event.starts_at)}</p><p className="mt-1">{event.venue}</p></div>
                <div><StatusPill status={event.status} /></div>
                <div className="flex flex-wrap gap-2">
                  <Link className="button-quiet px-3 py-2 text-xs" to={`/faculty/events/${event.id}`}>Manage</Link>
                  <Link className="button-quiet px-3 py-2 text-xs" to={`/faculty/events/${event.id}/dashboard`}>Dashboard</Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
