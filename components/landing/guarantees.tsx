'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon, PolicyTile, type IconName } from '@/components/ui'
import { explorerPath, formatAmount, realms, transactionLink } from '@/lib/budget'
import { Ambient } from './ambient'
import { LIVE_FREE_BALANCE, LIVE_PROGRAM, LIVE_SNAPSHOT_LABEL, RESERVE_FLOOR_PROOF_URL } from './live-program'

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
    title: 'One balance, protected reserve floor',
    body: 'Every lane draws from the shared balance under its own caps. The Dana Darurat floor protects 100,000 ugnot in live Program #1, and only priority lanes such as Emergency can draw from it.',
    visual: (
      <div className="trust-card-surface trust-ledger-card">
        <p className="label-mono">Onyx v3 Program #{LIVE_PROGRAM.id} · Dana Darurat · {LIVE_SNAPSHOT_LABEL}</p>
        <dl className="trust-dl">
          <div>
            <dt>Free to reserve</dt>
            <dd className="mono">{formatAmount(LIVE_FREE_BALANCE)} ugnot</dd>
          </div>
          <div>
            <dt>Protected floor</dt>
            <dd className="mono">{formatAmount(LIVE_PROGRAM.reserveFloor)} ugnot</dd>
          </div>
          <div className="trust-dl-total">
            <dt>Available balance</dt>
            <dd className="mono">{formatAmount(LIVE_PROGRAM.balance.available)} ugnot</dd>
          </div>
        </dl>
        <a className="trust-match-banner fx-external" href={RESERVE_FLOOR_PROOF_URL}>
          Verify the reserve floor on Onyx <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
  {
    id: 'approval-rules',
    icon: 'users',
    title: 'Distinct approvals and early release',
    body: 'Maintenance uses quorum, Reimbursements uses dual control, and either Guardian can veto an Emergency proposal during its challenge window. A 1–1 reviewer split releases a milestone hold as soon as quorum becomes impossible.',
    visual: (
      <div className="trust-stack">
        <a className="trust-approval-row" href={transactionLink('a4650a5a519b4a9444fe66f03525df7b303895de3fd2dc1c1b16ebf78d1720e4')}>
          <PolicyTile lane="maintenance" />
          <span className="trust-approval-copy">
            <strong>Maintenance quorum</strong>
            <small>1–1 split with no eligible third reviewer</small>
          </span>
          <span className="trust-action-pill candy-violet">Released <Icon name="external" size={12} /></span>
        </a>
        <a className="trust-approval-row" href={transactionLink('a934280a4d1829e4bbc4b70a02035f6034c69405efea638297b4303b75e9e0e0')}>
          <PolicyTile lane="reimbursements" />
          <span className="trust-approval-copy">
            <strong>Reimbursements dual control</strong>
            <small>Finance officer approves the clerk’s expense</small>
          </span>
          <span className="trust-action-pill candy-amber">Approved <Icon name="external" size={12} /></span>
        </a>
        <a className="trust-approval-row" href={transactionLink('c78bb482a04bd6247165e167bab32c41ceee060296508a36cebed1c090a3bbcb')}>
          <PolicyTile lane="emergency" kind="optimistic" />
          <span className="trust-approval-copy">
            <strong>Emergency challenge</strong>
            <small>Guardian veto releases the reservation</small>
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
    body: 'The browser hashes the file and a nonce locally. Reviewer votes and finance decisions must match the SHA-256 commitment bound to the program, lane, and item.',
    visual: (
      <div className="trust-card-surface trust-evidence-card">
        <p className="label-mono">SHA-256 commitment · v3 Program #{LIVE_PROGRAM.id}</p>
        <div className="trust-hash-box mono">
          <span>Maintenance · Milestone #1</span>
          <code>7bceb4c383b2c13439169bd340204e4a84fcb1ea808a18cf2b297ed7aee71b72</code>
        </div>
        <a className="trust-match-banner fx-external" href={explorerPath(realms(LIVE_PROGRAM.release).maintenance, `${LIVE_PROGRAM.id}/1`)}>
          View the recorded commitment on Onyx <Icon name="external" size={14} />
        </a>
      </div>
    ),
  },
  {
    id: 'conservation',
    icon: 'lock',
    title: 'Isolated ledgers, reclaimed deposits',
    body: 'Each program tracks its funds independently. Once it closes and every claim is paid, the sponsor can call PruneClosed to reclaim the storage deposit while the final ledger stays on-chain.',
    visual: (
      <div className="trust-card-surface trust-ledger-card">
        <p className="label-mono">Onyx v3 Program #2 · PruneClosed</p>
        <dl className="trust-dl">
          <div>
            <dt>Final ledger retained</dt>
            <dd className="mono">1,000,000 ugnot</dd>
          </div>
          <div>
            <dt>Storage change</dt>
            <dd className="mono">-23,216 B</dd>
          </div>
          <div className="trust-dl-total">
            <dt>Deposit refunded</dt>
            <dd className="mono">2.32 GNOT</dd>
          </div>
        </dl>
        <a className="trust-match-banner fx-external" href={transactionLink('0012baadaa51ed465e24c53600bc367e83c608ea98cc57f389fe85469ba2715e')}>
          Verify the PruneClosed receipt <Icon name="external" size={14} />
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
    <section id="guarantees" className="wrap landing-section ambient-host">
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
