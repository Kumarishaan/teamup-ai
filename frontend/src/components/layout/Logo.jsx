export function Logo({ compact = false }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <circle cx="11" cy="13" r="4" fill="#fff" />
        <circle cx="21" cy="13" r="4" fill="#fff" opacity=".75" />
        <path d="M5 25c1-4 4-6 6-6s5 2 6 6M15 25c1-4 4-6 6-6s5 2 6 6" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      {!compact && <span className="text-lg">TeamUp <span className="text-primary">AI</span></span>}
      {compact && <span className="text-base">TeamUp <span className="text-primary">AI</span></span>}
    </span>
  );
}
