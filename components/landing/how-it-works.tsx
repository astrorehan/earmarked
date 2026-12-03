import Image from 'next/image'
import Link from 'next/link'
import { Amount } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { explorerPath, formatAmount, realms } from '@/lib/budget'
import { LIVE_FREE_BALANCE, LIVE_PROGRAM, LIVE_PROGRAM_URL, LIVE_SNAPSHOT_LABEL } from './live-program'

const policyCoins = [
  { lane: 'maintenance', label: 'Maintenance', mark: '2 / 3', icon: 'layers', tone: 'violet' },
  { lane: 'reimbursements', label: 'Reimbursements', mark: '1 / 1', icon: 'receipt', tone: 'amber' },
  { lane: 'emergency', label: 'Emergency', mark: 'Veto', icon: 'flash', tone: 'teal' },
] as const

function ReserveVisual() {
  return (
    <div className="bento-cream-sheet">
      <div className="bento-sheet-top">
        <div>
          <p className="bento-sheet-title">Program #{LIVE_PROGRAM.id} ledger</p>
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
          <dt><span className="amount-dot dot-green" aria-hidden /> Free to reserve</dt>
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
  const steps = [
    { id: 'reserve', title: 'Requested on Reimbursements', meta: `${formatAmount(LIVE_PROGRAM.expense.requested)} ugnot requested` },
    { id: 'approve', title: 'Finance officer approved', meta: 'Block 1,552,728' },
    { id: 'withdraw', title: 'Recipient withdrew', meta: 'Block 1,552,729' },
  ]

  return (
    <div className="bento-payout-stage">
      <div className="bento-device-card">
        <p className="bento-device-kicker mono">REIMBURSEMENTS · EXPENSE #{LIVE_PROGRAM.expense.id}</p>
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
          <strong>Expense #{LIVE_PROGRAM.expense.id} paid</strong>
          <small>Reimbursements · v3 Program #1</small>
        </span>
        <Amount value={LIVE_PROGRAM.expense.paid} className="bento-toast-amount" />
      </div>
    </div>
  )
}

export function HowItWorks() {
  return (
    <section id="how" className="dark-chapter dark-surface">
      <div className="chapter-inner">
        <div className="chapter-header">
          <h2 className="text-title">
            Compose Quorum, Dual-Control, and Optimistic Emergency policies.
          </h2>
          <div className="chapter-header-side">
            <p>
              Fund a program once. Each realm approves its own requests, and Treasury accounts for
              every reservation and payout against the same balance.
            </p>
            <Link href={LIVE_PROGRAM_URL} className="button button-outline button-pill">
              Inspect Program #1 <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>

        <div className="bento-grid">
          <article className="bento-card bento-featured">
            <div className="bento-stage">
              <ReserveVisual />
            </div>
            <div className="bento-copy">
              <Icon name="bank" className="bento-icon" size={26} strokeWidth={1.5} />
              <h3>Reserve funds when work is submitted</h3>
              <p>
                Treasury checks the shared balance, reserve floor, and each policy’s item and period
                caps in one transaction before locking funds.
              </p>
            </div>
          </article>

          <article className="bento-card bento-featured">
            <div className="bento-stage">
              <PoliciesVisual />
            </div>
            <div className="bento-copy">
              <Icon name="users" className="bento-icon" size={26} strokeWidth={1.5} />
              <h3>Give each policy its own approval</h3>
              <p>
                Two matching reviewer votes decide a milestone. A separate finance officer decides
                an expense. Emergency proposals can settle after the challenge window if no Guardian vetoes.
              </p>
            </div>
          </article>

          <article className="bento-card bento-evidence">
            <Image
              src="/landing/emerald-dawn.jpg"
              alt=""
              fill
              sizes="(min-width: 768px) 580px, 100vw"
              className="bento-evidence-art"
            />
            <div className="bento-evidence-scrim" aria-hidden />
            <div className="bento-evidence-chip mono">
              <span className="amount-dot dot-green" />
              SHA-256 commitment
            </div>
            <div className="bento-copy">
              <Icon name="shieldKey" className="bento-icon" size={26} strokeWidth={1.5} />
              <h3>Commit to the evidence</h3>
              <p>
                Reviewers verify receipts and milestone proof off-chain. Every on-chain vote and
                decision binds directly to the item’s cryptographic commitment.
              </p>
              <a
                className="bento-evidence-link"
                href={explorerPath(realms(LIVE_PROGRAM.release).maintenance, `${LIVE_PROGRAM.id}/1`)}
              >
                Inspect milestone votes <Icon name="external" size={15} />
              </a>
            </div>
          </article>

          <article className="bento-card bento-featured">
            <div className="bento-stage">
              <PayoutVisual />
            </div>
            <div className="bento-copy">
              <Icon name="wallet" className="bento-icon" size={26} strokeWidth={1.5} />
              <h3>Pay the recipient directly</h3>
              <p>
                After approval, the recipient withdraws straight from Treasury. Rejected or expired
                reservations return immediately to the shared pool.
              </p>
            </div>
          </article>
        </div>

        <p className="chapter-footnote">
          <Icon name="shield" size={16} />
          Gno.land contracts hold the funds and enforce each pinned policy’s authority over its own lane.
        </p>
      </div>
    </section>
  )
}
