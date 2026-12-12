export function MapIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <path d="m6 7 4 3m4-1 2.5-3m-2 8 3 3m-8-3-3 3" />
      <circle cx="12" cy="12" r="3.5" />
      <circle cx="4.5" cy="5.5" r="2.3" />
      <circle cx="18" cy="4.5" r="2.3" />
      <circle cx="19" cy="18.5" r="2.6" />
      <circle cx="5" cy="18.5" r="2.2" />
    </svg>
  )
}
