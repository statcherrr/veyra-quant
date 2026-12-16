export function Loader({ label = "Loading", className = "" }: { label?: string; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-5 py-14 ${className}`}
    >
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="vq-goo" x="-50%" y="-100%" width="200%" height="300%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
            />
          </filter>
        </defs>
      </svg>
      <div className="relative h-14 w-32 text-accent" style={{ filter: "url(#vq-goo)" }}>
        <span className="absolute left-1/2 top-1/2 -ml-4 -mt-4 size-8 rounded-full bg-current" />
        <span className="vq-meta-a absolute left-1/2 top-1/2 -ml-3 -mt-3 size-6 rounded-full bg-current" />
        <span className="vq-meta-b absolute left-1/2 top-1/2 -ml-3 -mt-3 size-6 rounded-full bg-current" />
        <span className="vq-meta-c absolute left-1/2 top-1/2 -ml-2 -mt-2 size-4 rounded-full bg-current" />
      </div>
      <span className="text-sm text-muted">{label}…</span>
    </div>
  );
}
