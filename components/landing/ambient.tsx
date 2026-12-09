import type { CSSProperties } from 'react'

/**
 * The hero's green morning light carried down the page: a green pool and a warmer one behind a section, drifting
 * slowly. Each place sets where its two pools sit in landing.css. The host needs `position` and `isolation`.
 */
export function Ambient({ place, style }: { place: 'use-cases' | 'statement' | 'what-if' | 'guarantees' | 'faq'; style?: CSSProperties }) {
  return (
    <div className={`ambient ambient-${place}`} style={style} aria-hidden>
      <span className="ambient-green" />
      <span className="ambient-warm" />
    </div>
  )
}
