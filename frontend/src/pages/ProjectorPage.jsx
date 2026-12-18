import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Notice from '../components/Notice.jsx';

export default function ProjectorPage() {
  const { eventId } = useParams();
  const { token } = useAuth();
  const [event, setEvent] = useState(null);
  const [qrToken, setQrToken] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState('');

  const refreshToken = useCallback(async () => {
    try {
      const result = await apiRequest(`/events/${eventId}/qr-token`, { token });
      setQrToken(result.token);
      setCountdown(result.expiresInSeconds);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Could not refresh the event QR.');
    }
  }, [eventId, token]);

  useEffect(() => {
    let active = true;
    apiRequest(`/events/${eventId}`, { token })
      .then((result) => { if (active) setEvent(result); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Could not load this event.'); });
    refreshToken();
    const refreshTimer = window.setInterval(refreshToken, 15_000);
    const countdownTimer = window.setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.clearInterval(countdownTimer);
    };
  }, [eventId, token, refreshToken]);

  return (
    <main className="projector-screen">
      <header className="projector-topbar">
        <Link to={`/faculty/events/${eventId}`} className="projector-back">← Event controls</Link>
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.16em] text-white/50"><span className="live-dot" /> Live QR</div>
      </header>
      <div className="projector-content">
        <p className="projector-kicker">CampusCheck · student check-in</p>
        <h1>{event?.name || 'Your event'}</h1>
        <p className="projector-instruction">Open your camera and scan to check in</p>
        <div className="projector-code">
          {qrToken ? <QRCodeSVG value={qrToken} size={320} level="H" includeMargin /> : <div className="projector-loading"><span className="projector-spinner" /> Preparing your code…</div>}
        </div>
        <p className="projector-refresh">Code refreshes in <strong>{countdown}s</strong></p>
        <Notice>{error}</Notice>
        {error && <button type="button" className="mt-4 rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10" onClick={refreshToken}>Retry QR</button>}
      </div>
      <footer className="projector-footer"><span>CampusCheck</span><span>Secure rotating QR</span></footer>
    </main>
  );
}
