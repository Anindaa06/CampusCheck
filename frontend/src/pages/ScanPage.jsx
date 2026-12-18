import { useEffect, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest, ApiError } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import Notice from '../components/Notice.jsx';

const resultCopy = {
  checked_in: { title: 'You’re checked in!', detail: 'You’re on the list. Have a great time.', tone: 'success', mark: '✓' },
  already_checked_in: { title: 'Already checked in', detail: 'You’re all set. We’ve already got your check-in.', tone: 'success', mark: '✓' },
  expired: { title: 'That code expired', detail: 'Ask the event host to show the latest QR code.', tone: 'warning', mark: '↻' },
  full: { title: 'This event is full', detail: 'The event has reached its check-in capacity.', tone: 'warning', mark: '!' },
  error: { title: 'Could not check in', detail: 'Please try again or ask the event host for help.', tone: 'error', mark: '!' },
};

export default function ScanPage() {
  const { token } = useAuth();
  const [searchParams] = useSearchParams();
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [decodedToken, setDecodedToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const eventId = searchParams.get('eventId');

  useEffect(() => {
    if (!scanning) return undefined;
    const scanner = new Html5Qrcode('student-qr-reader');
    let disposed = false;
    scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 248, height: 248 }, aspectRatio: 1 },
      (value) => {
        if (disposed) return;
        setDecodedToken(value);
        setCameraError('');
        setScanning(false);
      },
      () => {},
    ).catch((error) => {
      if (disposed) return;
      setCameraError(error.message || 'Camera access is unavailable. Check your browser permissions.');
      setScanning(false);
    });

    return () => {
      disposed = true;
      if (scanner.isScanning) {
        scanner.stop().then(() => scanner.clear()).catch(() => {});
      } else {
        try { scanner.clear(); } catch { /* Scanner may not have started. */ }
      }
    };
  }, [scanning]);

  function beginScan() {
    setCameraError('');
    setDecodedToken('');
    setResult(null);
    setScanning(true);
  }

  async function confirmCheckin() {
    setSubmitting(true);
    setResult(null);
    try {
      const response = await apiRequest('/checkin', {
        method: 'POST',
        token,
        body: { token: decodedToken },
      });
      setResult(response.status === 'already_checked_in' ? 'already_checked_in' : 'checked_in');
    } catch (error) {
      if (error instanceof ApiError && (error.status === 400 || error.status === 410)) setResult('expired');
      else if (error instanceof ApiError && error.status === 409 && /capacity/i.test(error.message)) setResult('full');
      else if (error instanceof ApiError && error.status === 409) setResult('expired');
      else setResult('error');
    } finally {
      setSubmitting(false);
    }
  }

  const scanResult = result ? resultCopy[result] : null;

  return (
    <div className="page-container max-w-5xl pb-12 pt-8 sm:pt-12">
      <Link to="/student" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-muted hover:text-ink"><span aria-hidden="true">←</span> Back to events</Link>
      <div className="grid items-start gap-7 lg:grid-cols-[0.85fr_1.15fr]">
        <section>
          <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-forest">Student check-in</p>
          <h1 className="text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl">Scan in.<br /><span className="text-forest">Be there.</span></h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-muted sm:text-base">Point your camera at the event QR. We’ll show you the code before sending your check-in.</p>
          {eventId && <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-bold text-muted ring-1 ring-line"><span className="h-2 w-2 rounded-full bg-forest" /> Event selected</p>}
          <div className="mt-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            {[
              ['01', 'Open your camera'],
              ['02', 'Scan the host’s QR'],
              ['03', 'Confirm your check-in'],
            ].map(([step, label]) => <div key={step} className="flex items-center gap-3 text-sm font-semibold text-ink"><span className="grid h-8 w-8 place-items-center rounded-xl bg-mint text-xs font-black text-forest">{step}</span>{label}</div>)}
          </div>
        </section>

        <section className="rounded-[2rem] border border-line bg-white p-4 shadow-card sm:p-6">
          {scanResult ? (
            <div className={`result-panel result-${scanResult.tone}`}>
              <span className="result-mark">{scanResult.mark}</span>
              <h2 className="mt-5 text-2xl font-black tracking-tight">{scanResult.title}</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 opacity-75">{scanResult.detail}</p>
              <div className="mt-7 flex flex-wrap gap-2">
                {(result === 'expired' || result === 'full' || result === 'error') && <button className="button-primary" type="button" onClick={beginScan}>Scan again</button>}
                <Link className="button-quiet" to="/student">Back to events</Link>
              </div>
            </div>
          ) : decodedToken ? (
            <div className="flex min-h-[24rem] flex-col items-center justify-center px-4 py-8 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-mint text-3xl text-forest">✓</div>
              <p className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-forest">QR code detected</p>
              <h2 className="mt-2 text-2xl font-black">Ready to check in?</h2>
              <p className="mt-2 max-w-xs break-all text-xs text-muted">{decodedToken.slice(0, 20)}…</p>
              <button type="button" className="button-primary mt-7 w-full max-w-xs justify-center py-3.5" onClick={confirmCheckin} disabled={submitting}>
                {submitting ? <><span className="button-spinner" /> Checking you in…</> : 'Confirm check-in'}
              </button>
              <button type="button" className="mt-4 text-sm font-bold text-muted hover:text-ink" onClick={() => setDecodedToken('')}>Scan a different code</button>
            </div>
          ) : (
            <>
              <div className="scan-frame relative overflow-hidden rounded-[1.5rem] bg-ink">
                <div id="student-qr-reader" className="qr-reader min-h-[19rem] sm:min-h-[24rem]" />
                {!scanning && <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink px-6 text-center text-white">
                  <div className="scan-target mb-5"><span /></div>
                  <h2 className="text-xl font-extrabold">Your camera goes here</h2>
                  <p className="mt-2 max-w-xs text-sm leading-5 text-white/55">We only use it to read this event’s QR code.</p>
                </div>}
              </div>
              <Notice>{cameraError}</Notice>
              <button type="button" className="button-primary mt-4 w-full justify-center py-3.5" onClick={beginScan} disabled={scanning}>
                {scanning ? <><span className="button-spinner" /> Camera is ready — point at the code</> : 'Open camera'}
              </button>
              <p className="mt-3 text-center text-[11px] text-muted">Your QR token is checked securely and expires quickly.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
