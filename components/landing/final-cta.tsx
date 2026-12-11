'use client'

// The closing panel. When it scrolls into view the Earmarked mark rises out of the green horizon, folds its page
// corner down and lights its lane, and a short green light keeps running around the panel's border.
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
import { BrandImage, Icon } from '@/components/ui'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from './live-program'

const METEORS = [
  { left: '8%', delay: '0.2s', duration: '4.6s' },
  { left: '16%', delay: '1.8s', duration: '5.4s' },
  { left: '24%', delay: '0.7s', duration: '4.1s' },
  { left: '33%', delay: '2.5s', duration: '5.8s' },
  { left: '42%', delay: '1.1s', duration: '4.9s' },
  { left: '51%', delay: '3.0s', duration: '5.2s' },
  { left: '60%', delay: '0.5s', duration: '4.4s' },
  { left: '68%', delay: '2.1s', duration: '6.0s' },
  { left: '77%', delay: '1.4s', duration: '4.7s' },
  { left: '86%', delay: '2.8s', duration: '5.3s' },
  { left: '93%', delay: '0.9s', duration: '4.3s' },
] as const

// The orbiting light is four dashes of one closed path whose leading ends meet: a faint tail, two brighter lengths
// and a white head. The stylesheet sets their lengths and offsets.
const ORBIT = ['orbit-tail', 'orbit-mid', 'orbit-body', 'orbit-head'] as const

/** Index for the staggered entrance of the coin row. */
const coin = (index: number) => ({ '--i': index }) as CSSProperties

export function FinalCta() {
  const ref = useRef<HTMLDivElement>(null)
  // Server HTML shows the finished panel. Once the script runs, a panel that is still out of sight is "armed" (its
  // mark and coins wait hidden) and plays its entrance the first time most of it is on screen.
  const [reveal, setReveal] = useState<'armed' | 'shown'>()
  const [live, setLive] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => {
      setLive(entry.isIntersecting)
      if (entry.intersectionRatio >= 0.3) setReveal('shown')
      else setReveal((current) => current ?? 'armed')
    }, { threshold: [0, 0.3] })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <section className="wrap landing-section below-fold">
      <div ref={ref} className="final-cta-frame" data-reveal={reveal} data-live={live || undefined}>
        <div className="final-cta dark-surface">
          <div className="final-cta-watermark" aria-hidden>
            <EarmarkedMark tone="ghost" size={496} sheen />
          </div>
          <div className="final-cta-horizon" aria-hidden />
          <div className="final-cta-meteors" aria-hidden>
            {METEORS.map((m, idx) => (
              <span
                key={idx}
                className="meteor"
                style={
                  {
                    left: m.left,
                    animationDelay: m.delay,
                    animationDuration: m.duration,
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <div className="final-cta-inner">
            <div className="cta-coin-row" aria-hidden>
              <span className="cta-coin-group">
                <span className="cta-coin" style={coin(0)}>
                  <BrandImage brand="gno-land" size={20} />
                </span>
                <span className="cta-coin" style={coin(1)}>
                  <BrandImage brand="adena" size={20} />
                </span>
              </span>
              <Icon name="arrow" size={16} className="cta-coin-arrow" />
              <span className="cta-coin-group">
                <span className="cta-coin cta-coin-violet" style={coin(3)}>
                  <Icon name="layers" size={16} />
                </span>
                <span className="cta-coin cta-coin-brand" style={coin(2)}>
                  <BrandImage brand="earmarked" size={22} />
                </span>
                <span className="cta-coin cta-coin-amber" style={coin(4)}>
                  <Icon name="receipt" size={16} />
                </span>
                <span className="cta-coin cta-coin-teal" style={coin(5)}>
                  <Icon name="flash" size={16} />
                </span>
              </span>
            </div>

            <h2 className="text-title">Open the live fund.</h2>
            <p>
              See {LIVE_PROGRAM.teams} teams, their earmarks and the reserve floor on Onyx, no wallet needed.
              Connect Adena to start a fund with your own teams, or connect an AI agent via MCP.
            </p>
            <Link href={LIVE_PROGRAM_URL} className="button button-large button-pill final-cta-button fx-shine fx-arrow">
              Open live Fund #{LIVE_PROGRAM.id} <Icon name="arrow" />
            </Link>
          </div>
        </div>

        <svg className="final-cta-orbit" aria-hidden>
          {ORBIT.map((part) => (
            <rect key={part} className={part} x="0" y="0" width="100%" height="100%" rx="44" pathLength="100" />
          ))}
        </svg>
      </div>
    </section>
  )
}
