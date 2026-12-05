import { useId } from 'react'

const TILE = 'M19 1h24.17a4 4 0 0 1 2.83 1.17L61.83 18A4 4 0 0 1 63 20.83V45a18 18 0 0 1-18 18H19A18 18 0 0 1 1 45V19A18 18 0 0 1 19 1Z'

/**
 * The Earmarked mark drawn inline, so its parts can be styled and animated: a green tile with its top corner folded
 * down (an earmarked page), and an E whose middle bar is set apart (the earmarked lane).
 */
export function EarmarkedMark({
  size = 32,
  className,
  tone = 'color',
  sheen = false,
}: {
  size?: number
  className?: string
  /** `color` is the full-colour mark. `ghost` draws only light outlines and fills for watermarks on dark panels. */
  tone?: 'color' | 'ghost'
  /** Adds a light band (`.mark-sheen`), clipped to the tile and parked off it, for a stylesheet to sweep across. */
  sheen?: boolean
}) {
  const id = useId().replace(/:/g, '')
  const ghost = tone === 'ghost'
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden
      data-tone={tone}
    >
      <defs>
        <linearGradient id={`${id}-face`} x2="0" y2="1">
          {ghost ? (
            <>
              <stop stopColor="#fbfaf4" stopOpacity="0.1" />
              <stop offset="1" stopColor="#fbfaf4" stopOpacity="0" />
            </>
          ) : (
            <>
              <stop stopColor="#28af80" />
              <stop offset="0.52" stopColor="#00865c" />
              <stop offset="1" stopColor="#007a52" />
            </>
          )}
        </linearGradient>
        <linearGradient id={`${id}-edge`} x2="0" y2="1">
          <stop stopColor="#fffaf5" stopOpacity={ghost ? 0.3 : 0.84} />
          <stop offset="0.55" stopColor="#fffaf5" stopOpacity={ghost ? 0.05 : 0.07} />
          <stop offset="1" stopColor={ghost ? '#fffaf5' : '#003c29'} stopOpacity={ghost ? 0 : 0.26} />
        </linearGradient>
        <linearGradient id={`${id}-flap`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e4fbef" stopOpacity={ghost ? 0.32 : 1} />
          <stop offset="1" stopColor="#8fe0b9" stopOpacity={ghost ? 0.1 : 1} />
        </linearGradient>
        {sheen && (
          <>
            <clipPath id={`${id}-clip`}>
              <path d={TILE} />
            </clipPath>
            <linearGradient id={`${id}-sheen`} x2="1" y2="0">
              <stop stopColor="#fffaf5" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fffaf5" stopOpacity={ghost ? 0.2 : 0.42} />
              <stop offset="1" stopColor="#fffaf5" stopOpacity="0" />
            </linearGradient>
          </>
        )}
      </defs>
      <g className="mark-tile">
        <path fill={`url(#${id}-face)`} d={TILE} />
        <path
          stroke={`url(#${id}-edge)`}
          strokeWidth="2"
          d="M19 2h24.17a3 3 0 0 1 2.12.88L61.12 18.7a3 3 0 0 1 .88 2.12V45a17 17 0 0 1-17 17H19A17 17 0 0 1 2 45V19A17 17 0 0 1 19 2Z"
        />
      </g>
      <g className="mark-flap">
        <path fill="#003c29" fillOpacity={ghost ? 0 : 0.28} d="M45.5 3.5 62.5 20.5H51.5a6 6 0 0 1-6-6Z" />
        <path fill={`url(#${id}-flap)`} d="M44.2 1.6 62.4 19.8H50.2a6 6 0 0 1-6-6Z" />
      </g>
      <path
        className="mark-letter"
        fill="#fffaf5"
        fillOpacity={ghost ? 0.14 : 1}
        d="M17 22a4 4 0 0 1 4-4h16.5a3.5 3.5 0 0 1 0 7H24v14h19.5a3.5 3.5 0 0 1 0 7H21a4 4 0 0 1-4-4Z"
      />
      <rect className="mark-lane" x="28" y="28.5" width="13" height="7" rx="3.5" fill="#c9f7df" fillOpacity={ghost ? 0.22 : 1} />
      {sheen && (
        <g clipPath={`url(#${id}-clip)`}>
          <rect className="mark-sheen" x="-30" y="-8" width="22" height="80" fill={`url(#${id}-sheen)`} />
        </g>
      )}
    </svg>
  )
}
