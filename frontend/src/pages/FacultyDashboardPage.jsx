import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { API_BASE_URL, apiRequest, downloadAttendanceCsv } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Notice from '../components/Notice.jsx';
import PageHeading from '../components/PageHeading.jsx';
import StatusPill from '../components/StatusPill.jsx';

function formatLocalTime(value) {
  return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function FacultyDashboardPage() {
  const { eventId } = useParams();
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setData(await apiRequest(`/events/${eventId}/dashboard`, { token })); }
    catch (err) { setError(err.message || 'Could not load the dashboard.'); }
    finally { setLoading(false); }
  }, [eventId, token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(API_BASE_URL, { auth: { token }, transports: ['websocket'] });
    socket.on('connect', () => socket.emit('dashboard:join', { eventId }, (result) => {
      if (result?.error) setError(result.error);
    }));
    socket.on('headcount:update', (update) => {
      if (update.eventId === eventId) setData((current) => current && { ...current, headcount: update.headcount });
    });
    socket.on('checkin:new', (checkin) => {
      setData((current) => {
        if (!current || current.checkedIn.some((item) => item.student.rollNo === checkin.student.rollNo)) return current;
        const registered = current.registeredNotArrived.filter((item) => item.rollNo !== checkin.student.rollNo);
        return { ...current, checkedIn: [checkin, ...current.checkedIn], registeredNotArrived: registered };
      });
    });
    socket.on('event:ended', (update) => {
      if (update.eventId === eventId) setData((current) => current && { ...current, event: { ...current.event, status: 'ENDED', final_count: update.finalCount } });
    });
    socket.on('connect_error', (err) => setError(err.message || 'Live updates disconnected.'));
    return () => socket.disconnect();
  }, [eventId, token]);

  async function exportCsv() {
    setDownloading(true);
    setError('');
    try { await downloadAttendanceCsv(eventId, token); }
    catch (err) { setError(err.message || 'Could not download the CSV.'); }
    finally { setDownloading(false); }
  }

  if (loading) return <LoadingState label="Loading live dashboard…" fullPage />;
  const event = data?.event;
  return <div className="page-container pb-12 pt-8 sm:pt-12">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <Link className="text-sm font-bold text-muted hover:text-ink" to={`/faculty/events/${eventId}`}>← Event controls</Link>
      {event?.status === 'ENDED' && <button className="button-primary" onClick={exportCsv} disabled={downloading}>{downloading ? 'Preparing CSV…' : '↓ Download CSV'}</button>}
    </div>
    <Notice>{error}</Notice>
    {!data ? <EmptyState title="Dashboard unavailable" description="Try loading this event dashboard again." /> : <>
      <PageHeading eyebrow="Live attendance" title={event.name} description="Check-ins update here as students arrive." action={<StatusPill status={event.status} />} />
      <section className="mb-5 grid gap-4 sm:grid-cols-3">
        <Metric label="Checked in" value={data.headcount} />
        <Metric label="Capacity" value={event.capacity} />
        <Metric label="Registered, not arrived" value={data.registeredNotArrived.length} />
      </section>
      <section className="mb-5 rounded-3xl border border-line bg-white p-5 shadow-card sm:p-7">
        <div className="mb-5"><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted">Check-in pace</p><h2 className="mt-1 text-lg font-black">Arrivals over time</h2></div>
        <div className="h-64 w-full" role="img" aria-label="Check-in rate line chart">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={data.checkinRate} margin={{ top: 8, right: 12, bottom: 4, left: -20 }}>
            <CartesianGrid stroke="#e8ece9" strokeDasharray="4 4" />
            <XAxis dataKey="minute" tickFormatter={formatLocalTime} tick={{ fill: '#77827d', fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fill: '#77827d', fontSize: 11 }} />
            <Tooltip labelFormatter={formatLocalTime} />
            <Line type="monotone" dataKey="count" name="Check-ins" stroke="#176b4d" strokeWidth={3} dot={{ r: 3 }} />
          </LineChart></ResponsiveContainer>
        </div>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        <PeopleList title="Checked in" count={data.checkedIn.length} empty="No one has checked in yet." items={data.checkedIn} checkedIn />
        <PeopleList title="Registered, not arrived" count={data.registeredNotArrived.length} empty="Everyone registered has arrived." items={data.registeredNotArrived} />
      </div>
    </>}
  </div>;
}

function Metric({ label, value }) {
  return <div className="rounded-3xl border border-line bg-white p-5 shadow-card"><p className="text-xs font-bold text-muted">{label}</p><p className="mt-2 text-3xl font-black tracking-tight">{value ?? 0}</p></div>;
}

function PeopleList({ title, count, empty, items, checkedIn = false }) {
  return <section className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6">
    <div className="mb-4 flex items-center justify-between"><h2 className="font-black">{title}</h2><span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-extrabold">{count}</span></div>
    {items.length === 0 ? <p className="rounded-2xl bg-canvas px-4 py-6 text-center text-sm text-muted">{empty}</p> : <ul className="divide-y divide-line">
      {items.map((item, index) => {
        const student = item.student || item;
        return <li className="flex items-center justify-between gap-3 py-3" key={`${student.rollNo}-${index}`}>
          <div className="min-w-0"><p className="truncate text-sm font-extrabold">{student.name}</p><p className="mt-0.5 truncate text-xs text-muted">{student.rollNo} · {student.branch} · Year {student.year}</p></div>
          {checkedIn && <time className="shrink-0 text-xs font-semibold text-muted">{item.checkedInAt ? new Date(item.checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}</time>}
        </li>;
      })}
    </ul>}
  </section>;
}
