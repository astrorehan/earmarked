import Link from 'next/link'
import type { CSSProperties } from 'react'
import { EarmarkedMark } from '@/components/brand-mark'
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
          <EarmarkedMark tone="ghost" size={496} />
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
                <BrandImage brand="earmarked" size={22} />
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
