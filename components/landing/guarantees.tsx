'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon, PolicyTile, type IconName } from '@/components/ui'
import { DEMO, explorerPath, realms } from '@/lib/budget'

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
    id: 'shared-cap',
    icon: 'shieldKey',
    title: 'One balance, zero overspend',
    body: 'Maintenance and Reimbursements draw from the same available pool. Even if an expense fits its lane cap, Treasury rejects it when shared funds are gone.',
    visual: (
      <div className="trust-stack">
        <div className="trust-approval-row">
          <PolicyTile lane="maintenance" />
          <span className="trust-approval-copy">
            <strong>Maintenance #1</strong>
            <small>600,000 ugnot · 2 of 3 votes</small>
          </span>
          <span className="trust-action-pill candy-green">Reserved</span>
        </div>
        <div className="trust-approval-row">
          <PolicyTile lane="reimbursements" />
          <span className="trust-approval-copy">
            <strong>Expense #1</strong>
            <small>300,000 ugnot · Finance officer</small>
          </span>
          <span className="trust-action-pill candy-amber">Reserved</span>
        </div>
        <div className="trust-approval-row is-blocked">
          <span className="candy-tile candy-red">
            <Icon name="alert" size={17} />
          </span>
          <span className="trust-approval-copy">
            <strong>Proposed expense · 200,000 ugnot</strong>
            <small className="mono">shared balance exceeded</small>
          </span>
          <span className="trust-blocked-tag mono">Onyx simulation</span>
        </div>
      </div>
    ),
  },
  {
    id: 'expiry',
    icon: 'refresh',
    title: 'Expiry and refunds built in',
    body: 'From the deadline block, anyone can call Expire to release a pending hold. After issuance closes and all holds resolve, finalization creates a refund claim that the sponsor can withdraw.',
    visual: (
      <div className="trust-card-surface">
        <ol className="mini-timeline">
          <li className="mini-step">
            <span className="mini-step-line" aria-hidden />
            <span className="mini-step-dot candy-green">
              <Icon name="tick" size={14} strokeWidth={2.4} />
            </span>
            <span className="mini-step-body">
              <strong>Reserved 100,000 ugnot</strong>
              <small className="mono">Milestone #2 · Hold window active</small>
            </span>
          </li>
          <li className="mini-step">
            <span className="mini-step-line" aria-hidden />
            <span className="mini-step-dot candy-amber">
              <Icon name="clock" size={14} strokeWidth={2.1} />
            </span>
            <span className="mini-step-body">
              <strong>Observer releases the overdue hold</strong>
              <small className="mono">Block 1,468,693 · Expire</small>
            </span>
          </li>
          <li className="mini-step">
            <span className="mini-step-dot candy-green">
              <Icon name="tick" size={14} strokeWidth={2.4} />
            </span>
            <span className="mini-step-body">
              <strong>Sponsor withdraws the refund</strong>
              <small className="mono">100,000 ugnot · Block 1,468,695</small>
            </span>
          </li>
        </ol>
      </div>
    ),
  },
  {
    id: 'evidence',
    icon: 'fileCheck',
    title: 'Votes reference the submitted evidence',
    body: 'Reviewers can check the file and nonce privately. Each Vote or Decide call must supply the commitment recorded for that item.',
    visual: (
      <div className="trust-card-surface trust-evidence-card">
        <p className="label-mono">Commitment · shared-budget/v1</p>
        <div className="trust-hash-box mono">
          <span>program=1 · lane=maintenance · item=1</span>
          <code>b260d4489a2c90e3b0dab275bbe18d268ec24ceb5b9e7a314d3a7f720e6a29bd</code>
        </div>
        <a className="trust-match-banner" href={explorerPath(realms(DEMO.release).maintenance, `${DEMO.program}/1`)}>
          View the recorded commitment on Onyx <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
  {
    id: 'conservation',
    icon: 'lock',
    title: 'Isolated ledgers, direct payouts',
    body: 'Every program maintains funded = available + reserved + claimable + paid. Approved recipients keep their withdrawal rights even after the program closes.',
    visual: (
      <div className="trust-card-surface trust-ledger-card">
        <p className="label-mono">Program #1 · Settled invariant</p>
        <dl className="trust-dl">
          <div>
            <dt>Maintenance payout</dt>
            <dd className="mono">600,000 ugnot</dd>
          </div>
          <div>
            <dt>Reimbursement payout</dt>
            <dd className="mono">300,000 ugnot</dd>
          </div>
          <div>
            <dt>Sponsor refund</dt>
            <dd className="mono">100,000 ugnot</dd>
          </div>
          <div className="trust-dl-total">
            <dt>Total conserved</dt>
            <dd className="mono">1,000,000 ugnot</dd>
          </div>
        </dl>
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
    <section id="guarantees" className="wrap landing-section">
      <div className="guarantees-grid">
        <div className="guarantees-copy">
          <div className="section-heading">
            <p className="label-mono">/ Guarantees</p>
            <h2 className="text-title">Enforced by realms, not by promise.</h2>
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
                    {isActive && <span className="guarantee-tab-body">{item.body}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="guarantees-stage dark-surface">
          <div className="guarantees-dots" aria-hidden />
          <div className="guarantees-glow" aria-hidden />
          <div className="guarantees-stage-bar mono">
            <span>
              / 0{active + 1} — {point.title}
            </span>
            <span>
              {active + 1} / {POINTS.length}
            </span>
          </div>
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
