export default function LoadingState({ label = 'Loading…', fullPage = false }) {
  return (
    <div className={`flex items-center gap-3 text-sm font-semibold text-muted ${fullPage ? 'min-h-[55vh] justify-center' : 'py-10'}`} role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-forest/20 border-t-forest" />
      {label}
    </div>
  );
}
