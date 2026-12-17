import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { formatAmount, percentageOf, policyInfo, versionOf } from '@/lib/budget'
import { LIVE_CHAIN, LIVE_LABEL, LIVE_PROGRAM, LIVE_PROGRAM_URL } from './live-program'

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

// Everything free sits in a team's earmark or the general fund; the floor is the general money no routine team may use.
const freeAboveFloor = (BigInt(LIVE_PROGRAM.balance.available) - BigInt(LIVE_PROGRAM.reserveFloor)).toString()

const availableAmounts = [
  { state: 'available', label: 'Free balance', amount: freeAboveFloor },
  { state: 'reserve-floor', label: 'Protected floor', amount: LIVE_PROGRAM.reserveFloor },
]

const allocation = [
  ...availableAmounts,
  { state: 'reserved', amount: LIVE_PROGRAM.balance.reserved },
  { state: 'paid', amount: LIVE_PROGRAM.balance.paid },
]

// Per-team figures from the same snapshot as LIVE_PROGRAM.
const policyRows = [
  { lane: 'maintenance', kind: 'maintenance', rule: '2-of-3 quorum', value: formatAmount('300000'), status: 'ugnot held' },
  { lane: 'reimbursements', kind: 'reimbursements', rule: 'Finance approver', value: formatAmount('400000'), status: 'ugnot earmarked' },
  { lane: 'emergency', kind: 'optimistic', rule: 'Guardian veto', value: 'Priority', status: 'Floor access' },
] as const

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
  icon: ReactNode
}

const FAN_CARDS: FanCardData[] = [
  {
    key: 'funded',
    title: `Fund #${LIVE_PROGRAM.id}`,
    sub: 'Donor deposits',
    value: formatAmount(LIVE_PROGRAM.balance.funded),
    meta: 'ugnot funded',
    x: -348,
    rot: 2.2,
    top: 86,
    side: 'left',
    icon: (
      <span className="fan-badge fan-badge-emerald">
        <BrandImage brand="earmarked" size={24} />
      </span>
    ),
  },
  {
    key: 'maintenance',
    title: 'Maintenance',
    sub: '2-of-3 quorum',
    value: formatAmount('300000'),
    meta: 'ugnot held',
    x: -406,
    rot: -5.5,
    top: 224,
    side: 'left',
    icon: <PolicyTile lane="maintenance" />,
  },
  {
    key: 'reimbursements',
    title: 'Reimbursements',
    sub: 'Finance approver',
    value: formatAmount('400000'),
    meta: 'ugnot earmarked',
    x: -336,
    rot: 1.4,
    top: 372,
    side: 'left',
    icon: <PolicyTile lane="reimbursements" />,
  },
  {
    key: 'available',
    title: 'Available',
    sub: 'Free right now',
    value: formatAmount(LIVE_PROGRAM.balance.available),
    meta: 'ugnot available',
    x: 350,
    rot: 2,
    top: 74,
    side: 'right',
    icon: (
      <span className="fan-badge fan-badge-paper">
        <BrandImage brand="gno-land" size={22} />
      </span>
    ),
  },
  {
    key: 'reserve',
    title: 'Protected floor',
    sub: 'For emergencies',
    value: formatAmount(LIVE_PROGRAM.reserveFloor),
    meta: 'ugnot protected',
    x: 398,
    rot: -2.4,
    top: 214,
    side: 'right',
    icon: (
      <span className="candy-tile candy-teal">
        <Icon name="lock" size={17} />
      </span>
    ),
  },
  {
    key: 'emergency',
    title: 'Emergency',
    sub: 'Guardian veto',
    value: 'Priority',
    meta: 'Floor access',
    x: 336,
    rot: 4.5,
    top: 360,
    side: 'right',
    icon: <PolicyTile lane="emergency" kind="optimistic" />,
  },
]

function PhoneScreen() {
  return (
    <div className="phone-screen-ui">
      <div className="phone-topbar">
        <span className="phone-brand">
          <BrandImage brand="earmarked" size={18} />
          <strong>Earmarked</strong>
        </span>
        <span className="phone-live-chip">
          <span className="amount-dot dot-green" />
          {LIVE_LABEL} · v{versionOf(LIVE_PROGRAM.release)}
        </span>
      </div>

      <div className="phone-card">
        <strong className="phone-program-name">{LIVE_PROGRAM.title}</strong>
        <div className="phone-card-head">
          <span className="phone-kicker">Available balance</span>
          <span className="phone-program-tag mono">Fund #{LIVE_PROGRAM.id}</span>
        </div>

        <div className="phone-balance-row">
          <strong className="phone-amount mono">{formatAmount(LIVE_PROGRAM.balance.available)}</strong>
          <span className="phone-unit">
            <BrandImage brand="gno-land" size={12} />
            ugnot
          </span>
        </div>

        <div className="phone-subrow">
          <span>Total funded</span>
          <span className="mono">{formatAmount(LIVE_PROGRAM.balance.funded)} ugnot</span>
        </div>
        <div className="phone-subrow">
          <span>{LIVE_CHAIN} snapshot</span>
          <span className="mono">Block {formatAmount(LIVE_PROGRAM.snapshotHeight)}</span>
        </div>

        <div className="phone-bar" aria-hidden>
          {allocation.map(({ state, amount }) => (
            <span
              key={state}
              className={`allocation-${state}`}
              style={{ flexGrow: percentageOf(amount, LIVE_PROGRAM.balance.funded) }}
            />
          ))}
        </div>

        <div className="phone-legend">
          {availableAmounts.map(({ state, label, amount }) => (
            <div key={state} className={`allocation-${state}`}>
              <span className="phone-legend-key">
                <span className="amount-dot" aria-hidden />
                {label}
              </span>
              <span className="mono">{formatAmount(amount)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="phone-section-bar">
        <span className="phone-kicker">/ Teams</span>
        <span className="phone-live-text">{LIVE_PROGRAM.teams} teams</span>
      </div>

      <div className="phone-policy-stack">
        {policyRows.map(({ lane, kind, rule, value, status }) => (
          <div key={lane} className="phone-policy-item" data-lane={lane}>
            <PolicyTile lane={lane} kind={kind} />
            <span className="phone-policy-copy">
              <strong>{policyInfo(lane, kind).title}</strong>
              <small>{rule}</small>
            </span>
            <span className="phone-policy-amount mono">
              {value}
              <small>{status}</small>
            </span>
          </div>
        ))}
      </div>

      <div className="phone-cta-bar">
        <span>Open live Fund #{LIVE_PROGRAM.id}</span>
        <Icon name="arrow" size={13} />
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
        const style = {
          top: `${card.top}px`,
          '--fan-x': `${card.x}px`,
          '--fan-rot': `${card.rot}deg`,
          animationDelay: `${0.32 + i * 0.08}s`,
        } as CSSProperties

        return (
          <Link
            key={card.key}
            href={LIVE_PROGRAM_URL}
            className={`fan-card fan-card-${card.side}`}
            style={style}
          >
            {card.icon}
            <span className="fan-card-meta">
              <strong>{card.title}</strong>
              <small>{card.sub}</small>
            </span>
            <span className="fan-card-val">
              <strong>{card.value}</strong>
              <small>{card.meta}</small>
            </span>
          </Link>
        )
      })}

      <Link
        href={LIVE_PROGRAM_URL}
        className="hero-phone-anchor"
        aria-label={`Open live Fund #${LIVE_PROGRAM.id}, ${LIVE_PROGRAM.title}`}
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
