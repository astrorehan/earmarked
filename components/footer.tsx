import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { ADENA_URL, REPO_URL, TESTNET_RELEASE, explorerPath, realms, versionOf } from '@/lib/budget'
import { NETWORKS } from '@/lib/network'
import { EarmarkedMark } from './brand-mark'
import { Icon } from './ui'

// Where the painting's lights are, as fractions of the art: the three sluice-gate lanterns and the gatehouse window.
const LAMPS = [
  { x: '30.4%', y: '68.4%', delay: '0s' },
  { x: '54%', y: '68.7%', delay: '-1.3s' },
  { x: '76.9%', y: '68.4%', delay: '-2.1s' },
] as const

const FIREFLIES = [
  { x: '8%', y: '78%', d: '7.5s', l: '-1s' },
  { x: '14%', y: '64%', d: '9s', l: '-4s' },
  { x: '22%', y: '86%', d: '8s', l: '-2.5s' },
  { x: '27%', y: '74%', d: '10s', l: '-6s' },
  { x: '36%', y: '81%', d: '7s', l: '-3s' },
  { x: '41%', y: '70%', d: '9.5s', l: '-5.5s' },
  { x: '46%', y: '90%', d: '8.5s', l: '-1.5s' },
  { x: '60%', y: '77%', d: '9s', l: '-7s' },
  { x: '64%', y: '88%', d: '7.5s', l: '-2s' },
  { x: '69%', y: '71%', d: '10.5s', l: '-4.5s' },
  { x: '83%', y: '80%', d: '8s', l: '-6.5s' },
  { x: '88%', y: '66%', d: '9.5s', l: '-3.5s' },
  { x: '93%', y: '85%', d: '7s', l: '-5s' },
] as const

function ReservoirScene() {
  const sources = (theme: 'day' | 'night') =>
    `/landing/footer-${theme}-900.webp 900w, /landing/footer-${theme}-1400.webp 1400w, /landing/footer-${theme}-2172.webp 2172w`
  return (
    <div className="footer-scene" aria-hidden>
      <div className="footer-scene-art">
        {/* The shared reservoir: one fund held by a weir, three gated channels, a keeper's gatehouse. */}
        <img
          className="footer-scene-day"
          src="/landing/footer-day-1400.webp"
          srcSet={sources('day')}
          sizes="(max-width: 52rem) 52rem, 100vw"
          alt=""
          width={2172}
          height={724}
          loading="lazy"
          decoding="async"
        />
        <img
          className="footer-scene-night"
          src="/landing/footer-night-1400.webp"
          srcSet={sources('night')}
          sizes="(max-width: 52rem) 52rem, 100vw"
          alt=""
          width={2172}
          height={724}
          loading="lazy"
          decoding="async"
        />
        <span className="footer-weir" />
        <span className="footer-window" />
        {LAMPS.map((lamp) => (
          <span key={lamp.x} className="footer-lamp" style={{ '--x': lamp.x, '--y': lamp.y, animationDelay: lamp.delay } as CSSProperties} />
        ))}
        <span className="footer-mist" />
        <span className="footer-fireflies">
          {FIREFLIES.map((fly) => (
            <span key={fly.x + fly.y} style={{ '--x': fly.x, '--y': fly.y, '--d': fly.d, animationDelay: fly.l } as CSSProperties} />
          ))}
        </span>
      </div>
    </div>
  )
}

function SiteLink({
  site,
  path,
  className,
  children,
  'aria-label': ariaLabel,
}: {
  site: string
  path: string
  className?: string
  children: ReactNode
  'aria-label'?: string
}) {
  if (site) {
    return (
      <a className={className} href={`${site}${path}`} aria-label={ariaLabel}>
        {children}
      </a>
    )
  }
  return (
    <Link className={className} href={path} aria-label={ariaLabel}>
      {children}
    </Link>
  )
}

/** The site footer. `scene` adds the reservoir painting under the links; the app keeps the compact footer. */
export function Footer({ scene = false, site = '' }: {
  scene?: boolean
  /** The main site's origin when this page is served from the docs host, so its links leave the docs. */
  site?: string
}) {
  return (
    <footer className={`site-footer below-fold${scene ? ' site-footer-scene' : ''}`}>
      <div className="footer-top wrap">
        <div className="footer-brand">
          <SiteLink site={site} path="/" className="brand" aria-label="Earmarked home">
            <EarmarkedMark className="brand-mark" size={32} />
            <span>Earmarked</span>
          </SiteLink>
          <p>A composable treasury for open-source work on Gno.land. One shared fund, every spend earmarked.</p>
          <p className="footer-network mono">
            <span className="amount-dot dot-green" aria-hidden />
            Treasury v{versionOf('mainnet')} · Gno.land mainnet
          </p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <div>
            <p className="label-mono">/ Product</p>
            <SiteLink site={site} path="/treasury">Treasury</SiteLink>
            <SiteLink site={site} path="/check">Spending check</SiteLink>
            <SiteLink site={site} path="/treasury/playground">Sandbox</SiteLink>
          </div>
          <div>
            <p className="label-mono">/ Learn</p>
            <SiteLink site={site} path="/#how">How it works</SiteLink>
            {site ? <Link href="/">Docs</Link> : <a href="/docs">Docs</a>}
            <SiteLink site={site} path="/#guarantees">Guarantees</SiteLink>
            <SiteLink site={site} path="/#faq">FAQ</SiteLink>
            <SiteLink site={site} path="/updates">Updates</SiteLink>
          </div>
          <div>
            <p className="label-mono">/ On chain</p>
            <a href={explorerPath('mainnet', realms('mainnet').treasury)}>
              Treasury on mainnet <Icon name="external" size={13} />
            </a>
            <a href={explorerPath(TESTNET_RELEASE, realms(TESTNET_RELEASE).treasury)}>
              Treasury on Onyx testnet <Icon name="external" size={13} />
            </a>
            <a href={NETWORKS.mainnet.explorerUrl}>
              Gno.land explorer <Icon name="external" size={13} />
            </a>
            <a href={NETWORKS.testnet.faucetUrl}>
              Testnet faucet <Icon name="external" size={13} />
            </a>
          </div>
          <div>
            <p className="label-mono">/ Built on</p>
            <a href="https://gno.land/">
              Gno.land <Icon name="external" size={13} />
            </a>
            <a href={ADENA_URL}>
              Adena <Icon name="external" size={13} />
            </a>
            <a href={REPO_URL}>
              Source on GitHub <Icon name="external" size={13} />
            </a>
          </div>
        </nav>
      </div>
      {scene && <ReservoirScene />}
    </footer>
  )
}
