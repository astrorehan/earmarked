/** The detached middle bar represents the earmarked lane and can move independently. */
export function EarmarkedMark({
  size = 32,
  className,
}: {
  size?: number
  className?: string
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="var(--primary)"
      aria-hidden
    >
      <path d="M8 13a7 7 0 0 1 7-7h32a6.5 6.5 0 0 1 0 13H21v26h29a6.5 6.5 0 0 1 0 13H15a7 7 0 0 1-7-7Z" />
      <rect className="mark-lane" x="28" y="25.5" width="23" height="13" rx="6.5" />
    </svg>
  )
}
