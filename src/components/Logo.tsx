/** Original mark: four cells, echoing the question bar that is the app's signature. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 font-bold text-text">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="var(--c-accent)" />
        <g fill="var(--c-on-accent)">
          <rect x="7" y="7" width="8" height="8" rx="2" />
          <rect x="17" y="7" width="8" height="8" rx="2" opacity=".55" />
          <rect x="7" y="17" width="8" height="8" rx="2" opacity=".55" />
          <rect x="17" y="17" width="8" height="8" rx="2" />
        </g>
      </svg>
      <span className="text-lg tracking-tight">Hall 40</span>
    </span>
  );
}
