'use client'

import { useEffect, useState } from 'react'
import { EarmarkedMark } from './brand-mark'

/**
 * Full-viewport boot splash armed by the inline head script (`data-app-loading`) so initial page
 * loads show the animated app icon + loading bar without blocking crawlers, no-JS visitors,
 * or visitors with `prefers-reduced-motion: reduce`.
 */
export function AppLoader() {
  const [phase, setPhase] = useState<'loading' | 'finishing' | 'done'>('loading')

  useEffect(() => {
    const root = document.documentElement
    if (!root.hasAttribute('data-app-loading')) {
      setPhase('done')
      return
    }

    let cancelled = false
    let finishTimer = 0
    let doneTimer = 0

    const dismiss = () => {
      if (cancelled) return
      setPhase('finishing')
      finishTimer = window.setTimeout(() => {
        if (cancelled) return
        root.removeAttribute('data-app-loading')
        setPhase('done')
      }, 360)
    }

    const ready = () => {
      // Brief minimum settle so the progress bar finishes smoothly instead of flashing for 1 frame.
      doneTimer = window.setTimeout(dismiss, 240)
    }

    if (document.readyState === 'complete') {
      ready()
    } else {
      window.addEventListener('load', ready, { once: true })
      // Safety cap so a slow external asset never traps the screen.
      doneTimer = window.setTimeout(dismiss, 1800)
    }

    return () => {
      cancelled = true
      window.removeEventListener('load', ready)
      window.clearTimeout(finishTimer)
      window.clearTimeout(doneTimer)
    }
  }, [])

  if (phase === 'done') return null

  return (
    <div
      className="app-loader"
      data-phase={phase}
      role="status"
      aria-live="polite"
      aria-label="Loading Earmarked"
    >
      <div className="loading-screen-inner">
        <div className="loading-mark-wrap" aria-hidden>
          <EarmarkedMark size={64} className="loading-mark" sheen />
        </div>
        <div className="loading-bar" aria-hidden>
          <span className="loading-bar-fill" />
        </div>
        <span className="sr-only">Loading Earmarked…</span>
      </div>
    </div>
  )
}
