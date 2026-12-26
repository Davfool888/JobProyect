export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
        <rect
          x="4"
          y="7"
          width="17"
          height="21"
          rx="4"
          fill="currentColor"
          opacity=".35"
          transform="rotate(-10 12 18)"
        />
        <rect x="10" y="4" width="18" height="23" rx="4" fill="currentColor" />
        <path
          d="m14.500 15.500 3.200 3.300 6-6.600"
          fill="none"
          stroke="#fff"
          strokeWidth="2.600"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Job Agent</span>
    </div>
  );
}
