'use client'

// How it works: one request's path through the treasury, told as four steps beside a sticky stage. As each step
// reaches the middle of the screen the stage swaps to its picture: the ledger that reserves, the policy coins that
// approve, the evidence commitment, and the payout. Phones show each picture inline above its step.
import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Amount } from '@/components/budget-card'
import { Icon, type IconName } from '@/components/ui'
import { formatAmount } from '@/lib/budget'
import { LIVE_FREE_BALANCE, LIVE_PROGRAM, LIVE_PROGRAM_URL, LIVE_SNAPSHOT_LABEL, MILESTONE_PROOF_URL } from './live-program'

const policyCoins = [
  { lane: 'maintenance', label: 'Maintenance', mark: '2 / 3', icon: 'layers', tone: 'violet' },
  { lane: 'reimbursements', label: 'Reimbursements', mark: 'Approver', icon: 'receipt', tone: 'amber' },
  { lane: 'operations', label: 'Operations', mark: 'Tiers', icon: 'checklist', tone: 'slate' },
  { lane: 'emergency', label: 'Emergency & AI', mark: 'Veto', icon: 'flash', tone: 'teal' },
  { lane: 'open-grants', label: 'Open grants', mark: 'Open', icon: 'globe', tone: 'green' },
  { lane: 'stipends', label: 'Stipends', mark: 'Monthly', icon: 'clock', tone: 'indigo' },
] as const

function ReserveVisual() {
  return (
    <div className="bento-cream-sheet">
      <div className="bento-sheet-top">
        <div>
          <p className="bento-sheet-title">Fund #{LIVE_PROGRAM.id} ledger</p>
          <p className="bento-sheet-sub mono">Onyx · v{LIVE_PROGRAM.release} · {LIVE_SNAPSHOT_LABEL}</p>
        </div>
        <span className="status-pill status-pill-sm candy-green">
          <Icon name="check" size={12} />
          Active
        </span>
      </div>
      <dl className="bento-sheet-ledger">
        <div className="bento-sheet-balance">
          <dt className="label-mono">Available balance</dt>
          <dd><Amount value={LIVE_PROGRAM.balance.available} /> <small className="mono">ugnot</small></dd>
        </div>
        <div className="bento-sheet-breakdown">
          <dt><span className="amount-dot dot-green" aria-hidden /> Earmarked for teams</dt>
          <dd className="mono">{formatAmount(LIVE_PROGRAM.earmarkedFree)} ugnot</dd>
        </div>
        <div className="bento-sheet-breakdown">
          <dt><span className="amount-dot dot-green" aria-hidden /> General, free to reserve</dt>
          <dd className="mono">{formatAmount(LIVE_FREE_BALANCE)} ugnot</dd>
        </div>
        <div className="bento-sheet-breakdown bento-sheet-floor">
          <dt><Icon name="lock" size={13} /> Protected reserve floor</dt>
          <dd className="mono">{formatAmount(LIVE_PROGRAM.reserveFloor)} ugnot</dd>
        </div>
      </dl>
    </div>
  )
}

function PoliciesVisual() {
  return (
    <div className="bento-coins-stage">
      <div className="bento-coins-glow" aria-hidden />
      <div className="bento-coins-drift">
        {policyCoins.map(({ lane, label, mark, icon, tone }) => (
          <div key={lane} className={`policy-coin coin-${lane}`}>
            <div className="coin-rim">
              <div className="coin-face">
                <span className={`candy-tile candy-${tone} coin-icon-tile`}>
                  <Icon name={icon} size={28} />
                </span>
                <span className="coin-ratio mono">{mark}</span>
              </div>
            </div>
            <span className="coin-label">{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function PayoutVisual() {
  const { agentPayout } = LIVE_PROGRAM
  const steps = [
    { id: 'reserve', title: 'The AI agent proposed it', meta: `${formatAmount(agentPayout.amount)} ugnot · block ${formatAmount(agentPayout.proposedHeight)}` },
    { id: 'approve', title: 'No veto, so a keeper settled it', meta: `Block ${formatAmount(agentPayout.settledHeight)}` },
    { id: 'withdraw', title: 'The payee collected it', meta: `Block ${formatAmount(agentPayout.paidHeight)}` },
  ]

  return (
    <div className="bento-payout-stage">
      <div className="bento-device-card">
        <p className="bento-device-kicker mono">AI AGENT · PROPOSAL #{agentPayout.id}</p>
        <ol className="mini-timeline">
          {steps.map((step, idx) => (
            <li key={step.id} className="mini-step">
              {idx < steps.length - 1 && <span className="mini-step-line" aria-hidden />}
              <span className="mini-step-dot candy-green">
                <Icon name="tick" size={14} strokeWidth={2.4} />
              </span>
              <span className="mini-step-body">
                <strong>{step.title}</strong>
                <small className="mono">{step.meta}</small>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="bento-payout-toast">
        <span className="candy-tile candy-green">
          <Icon name="check" size={18} />
        </span>
        <span className="bento-toast-copy">
          <strong>Proposal #{agentPayout.id} paid</strong>
          <small>AI agent · Fund #{LIVE_PROGRAM.id}</small>
        </span>
        <Amount value={agentPayout.amount} className="bento-toast-amount" />
      </div>
    </div>
  )
}

function EvidenceVisual() {
  return (
    <div className="money-path-evidence">
      <img src="/landing/emerald-dawn.webp" alt="" className="bento-evidence-art" loading="lazy" decoding="async" />
      <div className="bento-evidence-scrim" aria-hidden />
      <div className="money-path-commit">
        <div className="money-path-commit-file">
          <Icon name="fileCheck" size={22} />
          <span>
            <strong>Milestone proof</strong>
            <small className="mono">file + nonce · stays off-chain</small>
          </span>
        </div>
        <span className="money-path-commit-arrow" aria-hidden />
        <div className="money-path-commit-hash">
          <span className="bento-evidence-chip mono"><span className="amount-dot dot-green" /> SHA-256 commitment</span>
          <dl>
            <div><dt>Fund</dt><dd className="mono">#{LIVE_PROGRAM.id}</dd></div>
            <div><dt>Team</dt><dd className="mono">maintenance</dd></div>
            <div><dt>Request</dt><dd className="mono">#{LIVE_PROGRAM.milestone.id}</dd></div>
          </dl>
        </div>
      </div>
    </div>
  )
}

type Step = {
  id: string
  kicker: string
  icon: IconName
  title: string
  body: string
  tint: string
  visual: ReactNode
  link?: ReactNode
}

const STEPS: Step[] = [
  {
    id: 'reserve',
    kicker: 'Reserve',
    icon: 'bank',
    title: 'Reserve money when a request comes in',
    body: 'In one transaction, Treasury checks the team’s earmark, the general fund, the reserve floor and the team’s limits per request and per period, then holds the money.',
    tint: '#0f7a52',
    visual: <ReserveVisual />,
  },
  {
    id: 'approve',
    kicker: 'Approve',
    icon: 'users',
    title: 'Give each team its own approval',
    body: 'Maintenance needs two of three reviewers. Reimbursements pairs a submitter with a separate finance approver who decides in full or in part. Operations escalates larger requests across tiers. Emergency and AI agent proposals settle after the challenge window unless a guardian vetoes. Open grants lets anyone apply while a committee reviews. Stipends approves a recurring payment once, then pays each installment as it comes due.',
    tint: '#6d45c2',
    visual: <PoliciesVisual />,
  },
  {
    id: 'evidence',
    kicker: 'Prove',
    icon: 'shieldKey',
    title: 'Commit to the evidence',
    body: 'Reviewers verify milestone and reimbursement proofs off-chain. Every on-chain vote and decision binds directly to the item’s cryptographic commitment.',
    tint: '#1f8f7a',
    visual: <EvidenceVisual />,
    link: (
      <a className="bento-evidence-link fx-external" href={MILESTONE_PROOF_URL}>
        Inspect milestone votes <Icon name="external" size={15} />
      </a>
    ),
  },
  {
    id: 'pay',
    kicker: 'Pay',
    icon: 'wallet',
    title: 'Pay the recipient directly',
    body: 'After approval, the payee withdraws straight from Treasury. Rejected or expired holds go straight back to the bucket they came from.',
    tint: '#c97a1c',
    visual: <PayoutVisual />,
  },
]

export function HowItWorks() {
  const [active, setActive] = useState(0)
  const steps = useRef<(HTMLLIElement | null)[]>([])

  useEffect(() => {
    // A step is current while it crosses the middle band of the screen.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step))
      }
    }, { rootMargin: '-42% 0px -48% 0px' })
    for (const step of steps.current) if (step) observer.observe(step)
    return () => observer.disconnect()
  }, [])

  return (
    <section id="how" className="dark-chapter dark-surface below-fold">
      <div className="chapter-inner">
        <div className="chapter-header">
          <h2 className="text-title">
            Give every team its own budget and its own way to approve.
          </h2>
          <div className="chapter-header-side">
            <p>
              Fund it once, or let donors earmark money for one team. Each team’s policy approves its own
              requests, and Treasury accounts for every hold and payout in the same ledger.
            </p>
            <Link href={LIVE_PROGRAM_URL} className="button button-outline button-pill pill-fx">
              Open live Fund #{LIVE_PROGRAM.id} <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>

        <div className="money-path" style={{ '--money-path-progress': (active + 1) / STEPS.length, '--money-path-tint': STEPS[active].tint } as CSSProperties}>
          <ol className="money-path-steps" role="list">
            {STEPS.map((step, index) => (
              <li
                key={step.id}
                ref={(element) => { steps.current[index] = element }}
                data-step={index}
                className="money-path-step"
                data-state={index < active ? 'past' : index === active ? 'on' : 'next'}
              >
                <span className="money-path-step-num mono" aria-hidden>{String(index + 1).padStart(2, '0')}</span>
                <div className="money-path-step-visual" aria-hidden>{step.visual}</div>
                <div className="money-path-step-copy">
                  <p className="money-path-kicker label-mono"><Icon name={step.icon} size={15} /> {step.kicker}</p>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {step.link}
                </div>
              </li>
            ))}
          </ol>

          <div className="money-path-stage" aria-hidden>
            <div className="money-path-frame">
              <div className="money-path-frame-glow" />
              {STEPS.map((step, index) => (
                <div
                  key={step.id}
                  className="money-path-layer"
                  data-state={index < active ? 'past' : index === active ? 'on' : 'next'}
                >
                  {step.visual}
                </div>
              ))}
              <div className="money-path-frame-meta mono">
                <span>{String(active + 1).padStart(2, '0')}</span> / {String(STEPS.length).padStart(2, '0')} · {STEPS[active].kicker}
              </div>
            </div>
          </div>
        </div>

        <p className="chapter-footnote">
          <Icon name="shield" size={16} />
          Gno.land contracts hold the funds and enforce each pinned policy’s authority over its own lane.
        </p>
      </div>
    </section>
  )
}
