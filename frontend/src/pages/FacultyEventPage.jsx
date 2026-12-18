import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest, downloadAttendanceCsv } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Notice from '../components/Notice.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export default function FacultyEventPage() {
  const { eventId } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadEvent = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setEvent(await apiRequest(`/events/${eventId}`, { token })); }
    catch (requestError) { setError(requestError.message || 'Could not load this event.'); }
    finally { setLoading(false); }
  }, [eventId, token]);

  useEffect(() => { loadEvent(); }, [loadEvent]);

  async function transition(action) {
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest(`/events/${eventId}/${action}`, { method: 'POST', token });
      setEvent(updated);
      setNotice(action === 'start' ? 'Your event is live. The QR is ready to share.' : 'Event ended. Attendance is now final.');
    } catch (requestError) {
      setError(requestError.message || `Could not ${action} this event.`);
    } finally { setWorking(false); }
  }

  async function exportCsv() {
    setDownloading(true);
    setError('');
    try { await downloadAttendanceCsv(eventId, token); }
    catch (requestError) { setError(requestError.message || 'Could not download the CSV.'); }
    finally { setDownloading(false); }
  }

  if (loading) return <LoadingState label="Loading event…" fullPage />;

  return (
    <div className="page-container pb-12 pt-8 sm:pt-12">
      <button className="mb-5 text-sm font-bold text-muted hover:text-ink" onClick={() => navigate('/faculty/events')} type="button">← All events</button>
      <Notice>{error}</Notice>
      <Notice tone="success">{notice}</Notice>
      {!event ? <div className="mt-6 rounded-3xl bg-white p-8 text-center text-sm text-muted">Event not found.</div> : <>
        <PageHeading
          eyebrow="Event control room"
          title={event.name}
          description={event.description || 'Your event, all in one place.'}
          action={<StatusPill status={event.status} />}
        />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
          <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-7">
            <div className="mb-6 flex items-center justify-between gap-3 border-b border-line pb-5">
              <div><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted">Event details</p><h2 className="mt-1 text-lg font-black">The plan</h2></div>
              {event.status !== 'ENDED' && <Link className="button-quiet px-3 py-2 text-xs" to={`/faculty/events/${eventId}/edit`}>Edit details</Link>}
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Detail label="When" value={formatDate(event.starts_at)} />
              <Detail label="Where" value={event.venue} />
              <Detail label="Capacity" value={`${event.capacity} people`} />
              <Detail label="Created" value={formatDate(event.created_at)} />
              {event.ended_at && <Detail label="Ended at" value={formatDate(event.ended_at)} />}
            </div>
            <div className="mt-8 border-t border-line pt-6">
              <p className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted">Event actions</p>
              <div className="flex flex-wrap gap-2">
                {event.status === 'DRAFT' && <button className="button-primary" onClick={() => transition('start')} disabled={working}>{working ? 'Starting…' : <><span className="live-dot" /> Start event</>}</button>}
                {event.status === 'LIVE' && <>
                  <button className="button-primary" onClick={() => transition('end')} disabled={working}>{working ? 'Ending…' : 'End event'}</button>
                  <Link className="button-quiet" to={`/faculty/events/${eventId}/projector`}>Open projector QR ↗</Link>
                </>}
                {event.status === 'ENDED' && <button className="button-primary" type="button" onClick={exportCsv} disabled={downloading}>{downloading ? 'Preparing CSV…' : '↓ Download attendance CSV'}</button>}
                <Link className="button-quiet" to={`/faculty/events/${eventId}/dashboard`}>View dashboard ↗</Link>
              </div>
              {event.status === 'DRAFT' && <p className="mt-3 text-xs leading-5 text-muted">Starting makes the event visible to students and activates the rotating QR code.</p>}
              {event.status === 'LIVE' && <p className="mt-3 text-xs leading-5 text-muted">The projector QR refreshes on its own. Ending the event locks the attendance list.</p>}
            </div>
          </section>
          <aside className="rounded-3xl bg-ink p-6 text-white shadow-card sm:p-7">
            <div className="mb-8 flex items-center justify-between">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 text-lime"><SparkIcon /></span>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-white/45">Quick links</span>
            </div>
            <h2 className="text-2xl font-black tracking-tight">Keep the room in sync.</h2>
            <p className="mt-2 text-sm leading-6 text-white/60">Your live dashboard follows every check-in as it arrives.</p>
            <Link className="mt-6 flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-sm font-bold transition hover:bg-white/10" to={`/faculty/events/${eventId}/dashboard`}>
              Open live dashboard <span className="text-lime">↗</span>
            </Link>
            {event.status === 'LIVE' && <Link className="mt-3 flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-sm font-bold transition hover:bg-white/10" to={`/faculty/events/${eventId}/projector`}>
              Project QR code <span className="text-lime">↗</span>
            </Link>}
          </aside>
        </div>
      </>}
    </div>
  );
}

function Detail({ label, value }) {
  return <div><p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">{label}</p><p className="mt-1.5 text-sm font-bold leading-5">{value || '—'}</p></div>;
}

function SparkIcon() {
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 2 1.8 7.2L21 12l-7.2 1.8L12 21l-1.8-7.2L3 12l7.2-2.8L12 2Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;
}
