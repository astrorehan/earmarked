import Link from 'next/link'
import type { CSSProperties } from 'react'
import { BrandImage, Icon } from '@/components/ui'
import { LIVE_PROGRAM_URL } from './live-program'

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

export function FinalCta() {
  return (
    <section className="wrap landing-section">
      <div className="final-cta dark-surface">
        <div className="final-cta-watermark" aria-hidden>
          <svg viewBox="0 0 64 64" fill="none">
            <path
              fill="url(#cta-mark-grad)"
              d="M17 23a6 6 0 0 1 6-6h23a2 2 0 0 1 2 2v2a5 5 0 0 1-5 5H29a4 4 0 0 0-4 4v4h-2a6 6 0 0 1-6-6v-5Zm30 18a6 6 0 0 1-6 6H18a2 2 0 0 1-2-2v-2a5 5 0 0 1 5-5h14a4 4 0 0 0 4-4v-4h2a6 6 0 0 1 6 6v5Z"
            />
            <defs>
              <linearGradient id="cta-mark-grad" x1="32" y1="14" x2="32" y2="52" gradientUnits="userSpaceOnUse">
                <stop stopColor="#fbfaf4" stopOpacity="0.09" />
                <stop offset="1" stopColor="#fbfaf4" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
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
              <span className="cta-coin">
                <BrandImage brand="gno-land" size={20} />
              </span>
              <span className="cta-coin">
                <BrandImage brand="adena" size={20} />
              </span>
            </span>
            <Icon name="arrow" size={16} className="cta-coin-arrow" />
            <span className="cta-coin-group">
              <span className="cta-coin cta-coin-violet">
                <Icon name="layers" size={16} />
              </span>
              <span className="cta-coin">
                <BrandImage brand="shared-budget" size={22} />
              </span>
              <span className="cta-coin cta-coin-amber">
                <Icon name="receipt" size={16} />
              </span>
              <span className="cta-coin cta-coin-teal">
                <Icon name="flash" size={16} />
              </span>
            </span>
          </div>

          <h2 className="text-title">Open the v3 treasury.</h2>
          <p>
            Inspect the live program’s three spending policies and protected reserve on Onyx.
            Connect Adena to fund a treasury with your own mix of policies.
          </p>
          <Link href={LIVE_PROGRAM_URL} className="button button-large button-pill final-cta-button">
            Inspect live Program #1 <Icon name="arrow" />
          </Link>
        </div>
      </div>
    </section>
  )
}
