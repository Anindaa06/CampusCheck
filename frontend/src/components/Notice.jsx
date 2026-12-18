export default function Notice({ children, tone = 'error', onDismiss }) {
  if (!children) return null;
  const styles = tone === 'success'
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : 'border-rose-200 bg-rose-50 text-rose-800';

  return (
    <div className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${styles}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {onDismiss && <button type="button" onClick={onDismiss} className="font-bold opacity-70 hover:opacity-100" aria-label="Dismiss message">×</button>}
    </div>
  );
}
