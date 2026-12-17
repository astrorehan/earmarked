'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon, PolicyTile, type IconName } from '@/components/ui'
import { formatAmount, formatGnot, releaseLabel, SHOWCASES } from '@/lib/budget'
import { Ambient } from './ambient'
import {
  AGENT_VETO_TX_URL,
  EARMARK_PROOF_URL,
  LIVE_CHAIN,
  LIVE_FREE_BALANCE,
  LIVE_LABEL,
  LIVE_PROGRAM,
  LIVE_SNAPSHOT_LABEL,
  MAINTENANCE_VOTE_TX_URL,
  MILESTONE_PROOF_URL,
  PARTIAL_APPROVAL_TX_URL,
  SETTLED_REDEEM_TX_URL,
} from './live-program'

const ADVANCE_MS = 6200

type GuaranteePoint = {
  id: string
  icon: IconName
  title: string
  body: string
  visual: ReactNode
}

const POINTS: GuaranteePoint[] = [
  {
    id: 'earmarks',
    icon: 'shieldKey',
    title: 'Earmarks first, then a reserve floor',
    body: `A team spends money earmarked for it first, then the general fund down to the reserve floor. Money earmarked for another team is off-limits, so in live Fund #${LIVE_PROGRAM.id} Maintenance can reserve only ${formatGnot(LIVE_FREE_BALANCE)} of the ${formatGnot(LIVE_PROGRAM.balance.available)} that is free.`,
    visual: (
      <div className="trust-card-surface trust-ledger-card">
        <p className="label-mono">{LIVE_LABEL} Fund #{LIVE_PROGRAM.id} · Maintenance · {LIVE_SNAPSHOT_LABEL}</p>
        <dl className="trust-dl">
          <div>
            <dt>Earmarked for other teams</dt>
            <dd className="mono">{formatAmount(LIVE_PROGRAM.earmarkedFree)} ugnot</dd>
          </div>
          <div>
            <dt>Protected reserve floor</dt>
            <dd className="mono">{formatAmount(LIVE_PROGRAM.reserveFloor)} ugnot</dd>
          </div>
          <div className="trust-dl-total">
            <dt>Maintenance can reserve</dt>
            <dd className="mono">{formatAmount(LIVE_FREE_BALANCE)} ugnot</dd>
          </div>
        </dl>
        <a className="trust-match-banner fx-external" href={EARMARK_PROOF_URL}>
          See {LIVE_CHAIN} refuse a 0.30 GNOT (300,000 ugnot) request <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
  {
    id: 'approval-rules',
    icon: 'users',
    title: 'Each team approves its own way',
    body: 'Maintenance votes two of three. Reimbursements pairs a submitter with a separate finance approver who can approve in full or in part. Operations sends larger requests to more approvers. A guardian can veto an Emergency or AI agent proposal during its challenge window, Open grants lets anyone apply to a review committee, and Stipends approves a recurring payment once instead of every month.',
    visual: (
      <div className="trust-stack">
        <a className="trust-approval-row" href={MAINTENANCE_VOTE_TX_URL}>
          <PolicyTile lane="maintenance" />
          <span className="trust-approval-copy">
            <strong>Maintenance quorum</strong>
            <small>First of two reviewer votes on a 0.30 GNOT milestone</small>
          </span>
          <span className="trust-action-pill candy-violet">Voted <Icon name="external" size={12} /></span>
        </a>
        <a className="trust-approval-row" href={PARTIAL_APPROVAL_TX_URL}>
          <PolicyTile lane="reimbursements" />
          <span className="trust-approval-copy">
            <strong>Partial approval</strong>
            <small>Reimbursements: 0.20 of a 0.25 GNOT hosting invoice</small>
          </span>
          <span className="trust-action-pill candy-amber">Approved <Icon name="external" size={12} /></span>
        </a>
        <a className="trust-approval-row" href={AGENT_VETO_TX_URL}>
          <PolicyTile lane="agent" kind="optimistic" />
          <span className="trust-approval-copy">
            <strong>AI agent challenge</strong>
            <small>A guardian vetoes a prepayment with no invoice</small>
          </span>
          <span className="trust-action-pill candy-teal">Vetoed <Icon name="external" size={12} /></span>
        </a>
      </div>
    ),
  },
  {
    id: 'evidence',
    icon: 'fileCheck',
    title: 'Private evidence, public commitments',
    body: 'The browser hashes the file and a nonce locally. Every reviewer vote and finance decision must repeat the SHA-256 commitment bound to the fund, team and request.',
    visual: (
      <div className="trust-card-surface trust-evidence-card">
        <p className="label-mono">SHA-256 commitment · Fund #{LIVE_PROGRAM.id}</p>
        <div className="trust-hash-box mono">
          <span>Maintenance · Milestone #{LIVE_PROGRAM.milestone.id}</span>
          <code>{LIVE_PROGRAM.milestone.commitment}</code>
        </div>
        <a className="trust-match-banner fx-external" href={MILESTONE_PROOF_URL}>
          View the recorded commitment on {LIVE_CHAIN} <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
  {
    id: 'refunds',
    icon: 'lock',
    title: 'Leftovers go back to donors',
    body: 'Each bucket keeps its own ledger. When a fund closes, every donor—including plain-transfer deposit addresses—redeems their share of what is left in the bucket they funded, pro rata.',
    visual: (
      <div className="trust-card-surface trust-ledger-card">
        <p className="label-mono">{releaseLabel(SHOWCASES.settled.release)} Fund #{SHOWCASES.settled.program} · Settled · Redeem</p>
        <dl className="trust-dl">
          <div>
            <dt>Reimbursements donor</dt>
            <dd className="mono">100,000 ugnot back</dd>
          </div>
          <div>
            <dt>General fund donor</dt>
            <dd className="mono">440,000 ugnot back</dd>
          </div>
          <div>
            <dt>Deposit address donor</dt>
            <dd className="mono">50,000 ugnot back</dd>
          </div>
          <div className="trust-dl-total">
            <dt>Left in the fund</dt>
            <dd className="mono">0 ugnot</dd>
          </div>
        </dl>
        <a className="trust-match-banner fx-external" href={SETTLED_REDEEM_TX_URL}>
          Verify the donor’s Redeem receipt <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
]

export function GuaranteesSection() {
  const [active, setActive] = useState(0)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const point = POINTS[active] ?? POINTS[0]

  return (
    <section id="guarantees" className="wrap landing-section ambient-host below-fold">
      <Ambient place="guarantees" />
      <div className="guarantees-grid">
        <div className="guarantees-copy">
          <div className="section-heading">
            <p className="label-mono">/ Guarantees</p>
            <h2 className="text-title">What the contracts enforce.</h2>
          </div>

          <ul className="guarantees-list">
            {POINTS.map((item, index) => {
              const isActive = index === active
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`guarantee-tab${isActive ? ' is-active' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => setActive(index)}
                  >
                    {isActive && !reduced && (
                      <span
                        key={`${item.id}-${active}`}
                        className="guarantee-progress"
                        style={{ '--progress-duration': `${ADVANCE_MS}ms` } as CSSProperties}
                        onAnimationEnd={() => setActive((n) => (n + 1) % POINTS.length)}
                        aria-hidden
                      />
                    )}
                    <span className="guarantee-tab-title">
                      <Icon name={item.icon} size={19} />
                      {item.title}
                    </span>
                    <span className="guarantee-tab-collapse" aria-hidden={!isActive}>
                      <span className="guarantee-tab-body-clip">
                        <span className="guarantee-tab-body">{item.body}</span>
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="guarantees-stage dark-surface">
          <div className="guarantees-dots" aria-hidden />
          <div className="guarantees-glow" aria-hidden />
          <div className="guarantees-stage-body">
            <div key={point.id} className="guarantees-stage-enter">
              <div className="guarantees-stage-tilt">{point.visual}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
