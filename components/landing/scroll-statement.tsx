'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Ambient } from './ambient'

export function ScrollStatement({
  lead,
  highlight,
}: {
  lead: string
  highlight: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(0)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncReduced = () => setReduced(mq.matches)
    syncReduced()
    mq.addEventListener('change', syncReduced)

    let raf = 0
    const update = () => {
      raf = 0
      const el = trackRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const total = el.offsetHeight - window.innerHeight
      if (total <= 0) {
        setProgress(1)
        return
      }
      const next = Math.min(1, Math.max(0, -rect.top / total))
      setProgress(next)
    }

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })

    return () => {
      mq.removeEventListener('change', syncReduced)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  const leadWords = lead.split(' ').map((word) => ({ word, accent: false }))
  const highlightWords = highlight.split(' ').map((word) => ({ word, accent: true }))
  const words = [...leadWords, ...highlightWords]

  return (
    <div ref={trackRef} className={`statement-track${reduced ? ' statement-static' : ''}`}>
      <div className="statement-pin">
        <Ambient place="statement" style={{ '--statement-progress': reduced ? 1 : progress } as CSSProperties} />
        <p className="statement-copy">
          {/* The animated words are hidden from assistive tech, so the sentence is read from here. */}
          <span className="sr-only">{`${lead} ${highlight}`}</span>
          {words.map((item, i) => {
            const start = i / words.length
            const end = Math.min(1, start + 1.35 / words.length)
            const lit = reduced ? 1 : Math.min(1, Math.max(0, (progress - start) / (end - start)))

            return (
              <span
                key={i}
                className={`statement-word${item.accent ? ' is-accent' : ''}`}
                aria-hidden
              >
                <span className="statement-ghost">{item.word}</span>
                <span className="statement-lit" style={{ opacity: lit }}>
                  {item.word}
                </span>
              </span>
            )
          })}
        </p>
      </div>
    </div>
  )
}
