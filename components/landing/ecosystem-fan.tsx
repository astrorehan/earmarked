import type { CSSProperties, ReactNode } from 'react'
import { BrandImage, Icon } from '@/components/ui'
import { EXPLORER_URL, explorerPath, realms } from '@/lib/budget'
import { LIVE_PROGRAM } from './live-program'

type StackCard = {
  name: string
  role: string
  href: string
  tone: string
  logo: ReactNode
}

const v3Realms = realms(LIVE_PROGRAM.release)
const budgetPackageURL = `${EXPLORER_URL}/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2$source`

const CARDS: StackCard[] = [
  {
    name: 'Onyx Program #1',
    role: 'Live v3 ledger for the Gno Core Q4 Shared Grant.',
    href: explorerPath(v3Realms.treasury, LIVE_PROGRAM.id),
    tone: 'stack-obsidian',
    logo: (
      <svg viewBox="0 0 40 40" width="34" height="34" fill="none" aria-hidden>
        <path d="M20 3L35 14.5L29 36H11L5 14.5L20 3Z" fill="#141816" />
        <path d="M20 3L35 14.5L20 19L5 14.5L20 3Z" fill="#2c3a34" />
        <path d="M20 19L35 14.5L29 36L20 19Z" fill="#0d5c40" />
        <path d="M20 19L11 36H29L20 19Z" fill="#179367" />
      </svg>
    ),
  },
  {
    name: 'Treasury v3',
    role: 'Holds GNOT, enforces the reserve floor, and settles claims.',
    href: explorerPath(v3Realms.treasury),
    tone: 'stack-emerald',
    logo: <BrandImage brand="shared-budget" size={44} />,
  },
  {
    name: 'Maintenance v3',
    role: 'Two matching reviewer votes decide a milestone.',
    href: explorerPath(v3Realms.maintenance),
    tone: 'stack-violet',
    logo: (
      <span className="stack-icon-glyph stack-glyph-violet">
        <Icon name="layers" size={28} />
      </span>
    ),
  },
  {
    name: 'Reimbursements v3',
    role: 'A clerk submits expenses and a separate finance officer decides.',
    href: explorerPath(v3Realms.reimbursements),
    tone: 'stack-amber',
    logo: (
      <span className="stack-icon-glyph stack-glyph-amber">
        <Icon name="receipt" size={28} />
      </span>
    ),
  },
  {
    name: 'Optimistic v3',
    role: 'Priority emergency spending with a Guardian veto window.',
    href: explorerPath(v3Realms.optimistic),
    tone: 'stack-teal',
    logo: (
      <span className="stack-icon-glyph stack-glyph-teal">
        <Icon name="flash" size={28} />
      </span>
    ),
  },
  {
    name: 'Budget v2',
    role: 'Reusable Gno package for ledger accounting and spending limits.',
    href: budgetPackageURL,
    tone: 'stack-forest',
    logo: (
      <span className="stack-icon-glyph stack-glyph-emerald">
        <Icon name="code" size={28} />
      </span>
    ),
  },
]

function arcStyle(index: number, count: number): CSSProperties {
  const offset = index - (count - 1) / 2
  return {
    '--arc': `rotateY(${offset * -10}deg) translateZ(${-Math.abs(offset) * 32}px) translateY(${Math.abs(offset) * 10}px)`,
    zIndex: Math.round(10 - Math.abs(offset)),
  } as CSSProperties
}

export function EcosystemFan() {
  return (
    <section id="built-on" className="ecosystem-section">
      <div className="wrap">
        <div className="section-heading centered">
          <p className="label-mono">/ Built on</p>
          <h2 className="text-title">The Gno.land ecosystem, wired together.</h2>
        </div>
      </div>

      <div className="ecosystem-stage">
        <div className="ecosystem-glow" aria-hidden />
        <ul className="ecosystem-fan">
          {CARDS.map((card, index) => (
            <li key={card.name} className="ecosystem-fan-item" style={arcStyle(index, CARDS.length)}>
              <a href={card.href} className={`ecosystem-card ${card.tone}`}>
                <span className="ecosystem-card-top">
                  <span className="ecosystem-logo-box">{card.logo}</span>
                  <Icon name="external" size={18} className="ecosystem-card-arrow" />
                </span>
                <span className="ecosystem-card-copy">
                  <strong>{card.name}</strong>
                  <small>{card.role}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>

      <p className="ecosystem-footnote mono">
        All five packages are deployed and verified on Onyx testnet.{' '}
        <span>Every reservation, vote, and withdrawal is publicly auditable.</span>
      </p>
    </section>
  )
}
