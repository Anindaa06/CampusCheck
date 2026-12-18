const toneByStatus = {
  LIVE: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  ENDED: 'bg-slate-100 text-slate-600 ring-slate-200',
  DRAFT: 'bg-amber-100 text-amber-800 ring-amber-200',
};

export default function StatusPill({ status }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] ring-1 ring-inset ${toneByStatus[status] || 'bg-slate-100 text-slate-600 ring-slate-200'}`}>
      {status === 'LIVE' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" />}
      {status || 'UNKNOWN'}
    </span>
  );
}
