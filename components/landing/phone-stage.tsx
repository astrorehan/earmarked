import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { Amount } from '@/components/budget-card'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { AMOUNT_STATES, DEMO, formatAmount, LANES, percentageOf, POLICIES, programURL } from '@/lib/budget'

const PHONE_WIDTH = 433
const PHONE_HEIGHT = 882
const SCREEN_X = 21.25
const SCREEN_Y = 19.25
const SCREEN_WIDTH = 389.5
const SCREEN_HEIGHT = 843.5
const SCREEN_RADIUS = 55.75

const LEFT_PCT = (SCREEN_X / PHONE_WIDTH) * 100
const TOP_PCT = (SCREEN_Y / PHONE_HEIGHT) * 100
const WIDTH_PCT = (SCREEN_WIDTH / PHONE_WIDTH) * 100
const HEIGHT_PCT = (SCREEN_HEIGHT / PHONE_HEIGHT) * 100
const RADIUS_H = (SCREEN_RADIUS / SCREEN_WIDTH) * 100
const RADIUS_V = (SCREEN_RADIUS / SCREEN_HEIGHT) * 100

const amountStates = Object.keys(AMOUNT_STATES) as (keyof typeof AMOUNT_STATES)[]
const demoURL = programURL(DEMO.release, DEMO.program)

type FanCardData = {
  key: string
  title: string
  sub: string
  value: string
  meta: string
  x: number
  rot: number
  top: number
  side: 'left' | 'right'
  href?: string
  icon: ReactNode
}

const FAN_CARDS: FanCardData[] = [
  {
    key: 'funded',
    title: 'Program #1',
    sub: 'Sponsor deposit',
    value: '1,000,000',
    meta: 'Block 1,468,589',
    x: -348,
    rot: 2.2,
    top: 86,
    side: 'left',
    href: demoURL,
    icon: (
      <span className="fan-badge fan-badge-emerald">
        <BrandImage brand="shared-budget" size={24} />
      </span>
    ),
  },
  {
    key: 'maintenance',
    title: 'Maintenance',
    sub: '2 of 3 votes',
    value: formatAmount(DEMO.maintenance),
    meta: 'ugnot reserved',
    x: -406,
    rot: -5.5,
    top: 224,
    side: 'left',
    href: programURL(DEMO.release, DEMO.program, { lane: 'maintenance', id: '1' }),
    icon: <PolicyTile lane="maintenance" />,
  },
  {
    key: 'reimbursements',
    title: 'Reimbursements',
    sub: 'Finance officer',
    value: formatAmount(DEMO.reimbursements),
    meta: 'ugnot reserved',
    x: -336,
    rot: 1.4,
    top: 372,
    side: 'left',
    href: programURL(DEMO.release, DEMO.program, { lane: 'reimbursements', id: '1' }),
    icon: <PolicyTile lane="reimbursements" />,
  },
  {
    key: 'available',
    title: 'Available',
    sub: 'Shared balance',
    value: formatAmount(DEMO.balance.available),
    meta: 'ugnot left',
    x: 350,
    rot: 2,
    top: 74,
    side: 'right',
    href: demoURL,
    icon: (
      <span className="fan-badge fan-badge-paper">
        <BrandImage brand="gno-land" size={22} />
      </span>
    ),
  },
  {
    key: 'evidence',
    title: 'Evidence hash',
    sub: 'SHA-256 bound',
    value: 'Verified',
    meta: 'Off-chain proof',
    x: 398,
    rot: -2.4,
    top: 214,
    side: 'right',
    href: programURL(DEMO.release, DEMO.program, { lane: 'maintenance', id: '1' }),
    icon: (
      <span className="candy-tile candy-green">
        <Icon name="shieldKey" size={17} />
      </span>
    ),
  },
  {
    key: 'refund',
    title: 'Refund',
    sub: 'Unused balance',
    value: '100,000',
    meta: 'Settled at close',
    x: 336,
    rot: 4.5,
    top: 360,
    side: 'right',
    href: demoURL,
    icon: (
      <span className="candy-tile candy-ink">
        <Icon name="check" size={17} />
      </span>
    ),
  },
]

function PhoneScreen() {
  return (
    <div className="phone-screen-ui">
      <div className="phone-topbar">
        <span className="phone-brand">
          <BrandImage brand="shared-budget" size={18} />
          <strong>Shared Budget</strong>
        </span>
        <span className="phone-live-chip">
          <span className="amount-dot dot-green" />
          Onyx · v{DEMO.release}
        </span>
      </div>

      <div className="phone-card">
        <div className="phone-card-head">
          <span className="phone-kicker">Available to reserve</span>
          <span className="phone-program-tag mono">Program #{DEMO.program}</span>
        </div>

        <div className="phone-balance-row">
          <strong className="phone-amount mono">{formatAmount(DEMO.balance.available)}</strong>
          <span className="phone-unit">
            <BrandImage brand="gno-land" size={12} />
            ugnot
          </span>
        </div>

        <div className="phone-subrow">
          <span>Total funded</span>
          <span className="mono">{formatAmount(DEMO.balance.funded)} ugnot</span>
        </div>

        <div className="phone-bar" aria-hidden>
          {amountStates.map((state) => {
            const share = percentageOf(DEMO.balance[state], DEMO.balance.funded)
            return share > 0 ? (
              <span key={state} className={`allocation-${state}`} style={{ flexGrow: share }} />
            ) : null
          })}
        </div>

        <div className="phone-legend">
          {amountStates.map((state) => (
            <div key={state} className={`allocation-${state}`}>
              <span className="phone-legend-key">
                <span className="amount-dot" />
                {AMOUNT_STATES[state].label}
              </span>
              <span className="mono">{formatAmount(DEMO.balance[state])}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="phone-section-bar">
        <span className="phone-kicker">/ Policies</span>
        <span className="phone-live-text">2 active holds</span>
      </div>

      <div className="phone-policy-stack">
        {LANES.map((lane) => (
          <div key={lane} className="phone-policy-item" data-lane={lane}>
            <PolicyTile lane={lane} />
            <span className="phone-policy-copy">
              <strong>{POLICIES[lane].title}</strong>
              <small>{POLICIES[lane].rule}</small>
            </span>
            <span className="phone-policy-amount mono">
              <Amount value={DEMO[lane]} />
              <small>ugnot</small>
            </span>
          </div>
        ))}
      </div>

      <div className="phone-cta-bar">
        <Icon name="wallet" size={13} />
        <span>Explore Program #{DEMO.program}</span>
      </div>
    </div>
  )
}

function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div
      className="phone-frame"
      style={{ aspectRatio: `${PHONE_WIDTH}/${PHONE_HEIGHT}` }}
    >
      <div
        className="phone-viewport"
        style={{
          left: `${LEFT_PCT}%`,
          top: `${TOP_PCT}%`,
          width: `${WIDTH_PCT}%`,
          height: `${HEIGHT_PCT}%`,
          borderRadius: `${RADIUS_H}% / ${RADIUS_V}%`,
        }}
      >
        {children}
      </div>

      <svg
        viewBox={`0 0 ${PHONE_WIDTH} ${PHONE_HEIGHT}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="phone-bezel"
        aria-hidden
      >
        <g mask="url(#sb-screen-punch)">
          <path
            d="M2 73C2 32.6832 34.6832 0 75 0H357C397.317 0 430 32.6832 430 73V809C430 849.317 397.317 882 357 882H75C34.6832 882 2 849.317 2 809V73Z"
            className="bezel-edge"
          />
          <path d="M0 171C0 170.448 0.448 170 1 170H3V204H1C0.448 204 0 203.552 0 203V171Z" className="bezel-edge" />
          <path d="M1 234C1 233.448 1.448 233 2 233H3.5V300H2C1.448 300 1 299.552 1 299V234Z" className="bezel-edge" />
          <path d="M1 319C1 318.448 1.448 318 2 318H3.5V385H2C1.448 385 1 384.552 1 384V319Z" className="bezel-edge" />
          <path d="M430 279H432C432.552 279 433 279.448 433 280V384C433 384.552 432.552 385 432 385H430V279Z" className="bezel-edge" />
          <path
            d="M6 74C6 35.3401 37.3401 4 76 4H356C394.66 4 426 35.3401 426 74V808C426 846.66 394.66 878 356 878H76C37.3401 878 6 846.66 6 808V74Z"
            className="bezel-body"
          />
        </g>

        <path
          opacity="0.5"
          d="M174 5H258V5.5C258 6.60457 257.105 7.5 256 7.5H176C174.895 7.5 174 6.60457 174 5.5V5Z"
          className="bezel-edge"
        />

        <path
          d={`M${SCREEN_X} 75C${SCREEN_X} 44.2101 46.2101 ${SCREEN_Y} 77 ${SCREEN_Y}H355C385.79 ${SCREEN_Y} 410.75 44.2101 410.75 75V807C410.75 837.79 385.79 862.75 355 862.75H77C46.2101 862.75 ${SCREEN_X} 837.79 ${SCREEN_X} 807V75Z`}
          className="bezel-rim"
          mask="url(#sb-screen-punch)"
        />

        <path
          d="M154 48.5C154 38.2827 162.283 30 172.5 30H259.5C269.717 30 278 38.2827 278 48.5C278 58.7173 269.717 67 259.5 67H172.5C162.283 67 154 58.7173 154 48.5Z"
          className="bezel-body"
        />
        <circle cx="259.5" cy="48.5" r="10.5" className="bezel-body" />
        <circle cx="259.5" cy="48.5" r="5.5" className="bezel-edge" />

        <defs>
          <mask id="sb-screen-punch" maskUnits="userSpaceOnUse">
            <rect x="0" y="0" width={PHONE_WIDTH} height={PHONE_HEIGHT} fill="white" />
            <rect
              x={SCREEN_X}
              y={SCREEN_Y}
              width={SCREEN_WIDTH}
              height={SCREEN_HEIGHT}
              rx={SCREEN_RADIUS}
              ry={SCREEN_RADIUS}
              fill="black"
            />
          </mask>
        </defs>
      </svg>
    </div>
  )
}

export function HeroStage() {
  return (
    <div className="hero-stage-shell">
      <div className="hero-aura" aria-hidden />

      {FAN_CARDS.map((card, i) => {
        const inner = (
          <>
            {card.icon}
            <span className="fan-card-meta">
              <strong>{card.title}</strong>
              <small>{card.sub}</small>
            </span>
            <span className="fan-card-val">
              <strong>{card.value}</strong>
              <small>{card.meta}</small>
            </span>
          </>
        )

        const style = {
          top: `${card.top}px`,
          '--fan-x': `${card.x}px`,
          '--fan-rot': `${card.rot}deg`,
          animationDelay: `${0.32 + i * 0.08}s`,
        } as CSSProperties

        return card.href ? (
          <Link
            key={card.key}
            href={card.href}
            className={`fan-card fan-card-${card.side}`}
            style={style}
            aria-label={`${card.title}: ${card.value} ${card.meta}`}
          >
            {inner}
          </Link>
        ) : (
          <div key={card.key} className={`fan-card fan-card-${card.side}`} style={style}>
            {inner}
          </div>
        )
      })}

      <Link
        href={demoURL}
        className="hero-phone-anchor"
        aria-label={`Explore Program ${DEMO.program} in the treasury`}
      >
        <div className="hero-phone-rise">
          <PhoneFrame>
            <PhoneScreen />
          </PhoneFrame>
        </div>
      </Link>
    </div>
  )
}
