import Image from 'next/image'
import Link from 'next/link'
import { Amount, LedgerOverview } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { DEMO, explorerPath, formatAmount, realms } from '@/lib/budget'

function ReserveVisual() {
  return (
    <div className="bento-cream-sheet">
      <div className="bento-sheet-top">
        <div>
          <p className="bento-sheet-title">Program #{DEMO.program} Ledger</p>
          <p className="bento-sheet-sub mono">Onyx · Block {formatAmount(DEMO.block)} · live check</p>
        </div>
        <span className="status-pill status-pill-sm candy-green">
          <Icon name="flash" size={12} />
          Within cap
        </span>
      </div>
      <div className="bento-sheet-ledger">
        <LedgerOverview balance={DEMO.balance} />
      </div>
    </div>
  )
}

function PoliciesVisual() {
  return (
    <div className="bento-coins-stage">
      <div className="bento-coins-glow" aria-hidden />
      <div className="bento-coins-drift">
        <div className="policy-coin coin-reimbursements">
          <div className="coin-rim">
            <div className="coin-face">
              <span className="candy-tile candy-amber coin-icon-tile">
                <Icon name="receipt" size={28} />
              </span>
              <span className="coin-ratio mono">1 / 1</span>
              <span className="coin-label">Finance</span>
            </div>
          </div>
        </div>
        <div className="policy-coin coin-maintenance">
          <div className="coin-rim">
            <div className="coin-face">
              <span className="candy-tile candy-violet coin-icon-tile">
                <Icon name="layers" size={32} />
              </span>
              <span className="coin-ratio mono">2 / 3</span>
              <span className="coin-label">Reviewers</span>
            </div>
          </div>
        </div>
      </div>
      <div className="bento-coin-pills mono">
        <span>Maintenance · 800,000 cap</span>
        <span>Reimbursements · 500,000 cap</span>
      </div>
    </div>
  )
}

function PayoutVisual() {
  const steps = [
    { id: 'reserve', title: 'Reserved on Maintenance', meta: '600,000 ugnot' },
    { id: 'quorum', title: '2 of 3 reviewer votes', meta: 'Block 1,468,635' },
    { id: 'withdraw', title: 'Withdrawn by recipient', meta: 'Direct transfer' },
  ]

  return (
    <div className="bento-payout-stage">
      <div className="bento-device-card">
        <p className="bento-device-kicker mono">MAINTENANCE · MILESTONE #1</p>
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
          <strong>Milestone paid</strong>
          <small>Maintenance · Program 1</small>
        </span>
        <Amount value={DEMO.maintenance} className="bento-toast-amount" />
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
            One treasury, two approval lanes, and every payout traced on-chain.
          </h2>
          <div className="chapter-header-side">
            <p>
              Fund a program once, let each policy approve its own work under its own caps, and
              track every reservation and claim against the exact same balance.
            </p>
            <Link href="/treasury" className="button button-outline button-pill">
              Open treasury <Icon name="arrow" size={16} />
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
                The treasury checks the shared balance and each policy’s item and period caps in one
                atomic transaction before locking funds.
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
                Two matching votes decide a milestone. A separate finance officer decides an expense.
                Neither lane can override the other’s rules.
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
              sha256 · shared-budget/v1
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
                href={explorerPath(realms(DEMO.release).maintenance, `${DEMO.program}/1`)}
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
          Enforced by Gno.land smart contracts. Treasury holds funds; pinned policies only authorize
          their own lanes.
        </p>
      </div>
    </section>
  )
}
