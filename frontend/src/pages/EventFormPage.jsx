import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Notice from '../components/Notice.jsx';
import PageHeading from '../components/PageHeading.jsx';

const emptyForm = { name: '', description: '', venue: '', starts_at: '', capacity: '50' };

function toLocalDateTime(value) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function EventFormPage({ edit = false }) {
  const { eventId } = useParams();
  const isEditing = edit || Boolean(eventId);
  const { token } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const [loadingEvent, setLoadingEvent] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEditing) return undefined;
    let active = true;
    apiRequest(`/events/${eventId}`, { token })
      .then((event) => {
        if (!active) return;
        setForm({
          name: event.name || '',
          description: event.description || '',
          venue: event.venue || '',
          starts_at: toLocalDateTime(event.starts_at),
          capacity: String(event.capacity),
        });
      })
      .catch((requestError) => active && setError(requestError.message || 'Could not load this event.'))
      .finally(() => active && setLoadingEvent(false));
    return () => { active = false; };
  }, [isEditing, eventId, token]);

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const body = {
        name: form.name,
        description: form.description,
        venue: form.venue,
        starts_at: new Date(form.starts_at).toISOString(),
        capacity: Number(form.capacity),
      };
      const result = await apiRequest(isEditing ? `/events/${eventId}` : '/events', {
        method: isEditing ? 'PATCH' : 'POST',
        token,
        body,
      });
      navigate(`/faculty/events/${result.id}`, { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Could not save this event.');
    } finally {
      setSaving(false);
    }
  }

  if (loadingEvent) return <LoadingState label="Loading event details…" fullPage />;

  return (
    <div className="page-container max-w-4xl pb-12 pt-8 sm:pt-12">
      <Link to={isEditing ? `/faculty/events/${eventId}` : '/faculty/events'} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-muted hover:text-ink">← Back to events</Link>
      <PageHeading eyebrow={isEditing ? 'Event settings' : 'New event'} title={isEditing ? 'Edit your event' : 'Make it happen.'} description={isEditing ? 'Update the details attendees will see.' : 'Set the details now. You can start the event when the room is ready.'} />
      <div className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-8">
        <Notice>{error}</Notice>
        <form className="mt-1 grid gap-5 sm:grid-cols-2" onSubmit={submit}>
          <label className="field-label sm:col-span-2">Event name<input className="field-input" value={form.name} onChange={update('name')} maxLength={200} placeholder="e.g. Campus Design Night" required /></label>
          <label className="field-label sm:col-span-2">Description<textarea className="field-input min-h-28 resize-y" value={form.description} onChange={update('description')} maxLength={2000} placeholder="What should students know?" /></label>
          <label className="field-label">Venue<input className="field-input" value={form.venue} onChange={update('venue')} placeholder="Hall 1" required /></label>
          <label className="field-label">Starts at<input className="field-input" type="datetime-local" value={form.starts_at} onChange={update('starts_at')} required /></label>
          <label className="field-label">Capacity<input className="field-input" type="number" min="1" step="1" value={form.capacity} onChange={update('capacity')} required /></label>
          <div className="flex items-end justify-end gap-2 sm:col-span-2">
            <Link className="button-quiet" to={isEditing ? `/faculty/events/${eventId}` : '/faculty/events'}>Cancel</Link>
            <button className="button-primary min-w-36 justify-center" type="submit" disabled={saving}>{saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create event'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
