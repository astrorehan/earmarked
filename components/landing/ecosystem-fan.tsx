import type { CSSProperties, ReactNode } from 'react'
import { BrandImage, Icon } from '@/components/ui'
import { ADENA_URL, CURRENT_RELEASE, EXPLORER_URL, explorerPath, realms } from '@/lib/budget'

type StackCard = {
  name: string
  role: string
  href: string
  tone: string
  logo: ReactNode
}

const currentRealms = realms(CURRENT_RELEASE)
const budgetPackageURL = `${EXPLORER_URL}/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/${CURRENT_RELEASE === '3' ? 'v2' : 'v1'}`

const CARDS: StackCard[] = [
  {
    name: 'Gno.land',
    role: 'Deterministic Gno smart contracts and readable public state.',
    href: 'https://gno.land/',
    tone: 'stack-forest',
    logo: <BrandImage brand="gno-land" size={44} />,
  },
  {
    name: 'Onyx',
    role: 'Testnet chain onyx-1 and live realm explorer for every program.',
    href: EXPLORER_URL,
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
    name: `Treasury v${CURRENT_RELEASE}`,
    role: 'Holds GNOT, enforces shared caps & reserve floor, and settles claims.',
    href: explorerPath(currentRealms.treasury),
    tone: 'stack-emerald',
    logo: <BrandImage brand="shared-budget" size={44} />,
  },
  {
    name: 'Policy Realms',
    role: 'Pinned Maintenance, Reimbursements & Optimistic realms calling cross(cur).',
    href: explorerPath(currentRealms.maintenance),
    tone: 'stack-violet',
    logo: (
      <span className="stack-icon-glyph stack-glyph-violet">
        <Icon name="layers" size={28} />
      </span>
    ),
  },
  {
    name: `Budget ${CURRENT_RELEASE === '3' ? 'v2' : 'Core'}`,
    role: 'Generic pure SDK: conserved ledger, EvaluateSpend, and gnoweb SVG bars.',
    href: budgetPackageURL,
    tone: 'stack-amber',
    logo: (
      <span className="stack-icon-glyph stack-glyph-amber">
        <Icon name="code" size={28} />
      </span>
    ),
  },
  {
    name: 'Adena',
    role: 'Browser wallet for signing program funding, votes, and withdrawals.',
    href: ADENA_URL,
    tone: 'stack-cobalt',
    logo: <BrandImage brand="adena" size={44} />,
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
        All four packages are deployed and verified on Onyx testnet.{' '}
        <span>Every reservation, vote, and withdrawal is publicly auditable.</span>
      </p>
    </section>
  )
}
