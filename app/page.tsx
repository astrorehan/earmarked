import Link from 'next/link'
import { Amount, LedgerOverview, PolicyRow } from '@/components/budget-card'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import {
  ADENA_URL,
  AMOUNT_STATES,
  DEMO,
  EXPLORER_URL,
  formatAmount,
  LANES,
  POLICIES,
  programURL,
  realms,
  explorerPath,
  transactionLink,
} from '@/lib/budget'
import './landing.css'

const demoURL = programURL(DEMO.release, DEMO.program)

function Hero() {
  return (
    <section className="hero">
      <div className="hero-field" aria-hidden />
      <div className="hero-layout wrap">
        <div className="hero-copy">
          <span className="network-chip label-mono">
            <span className="amount-dot dot-green" /> Deployed on Onyx testnet
          </span>
          <h1 className="text-display hero-title">
            <span>One treasury.</span>
            <span>Two policies.</span>
          </h1>
          <p className="hero-description">
            Fund open-source maintenance and reimburse expenses from one shared budget.
          </p>
          <div className="hero-actions">
            <Link href="/treasury" className="button button-large button-pill">
              Open the app <Icon name="arrow" />
            </Link>
            <a href="#how" className="button button-large button-outline button-pill">
              How it works
            </a>
          </div>
        </div>
        <figure className="hero-demo">
          <div className="hero-stage">
            <Link
              className="snapshot-preview"
              href={demoURL}
              aria-label={`Explore Program ${DEMO.program} in the treasury`}
            >
              <span className="vault-mark" aria-hidden>
                <BrandImage brand="shared-budget" size={62} />
              </span>
              <div className="snapshot-console">
                <div className="snapshot-heading">
                  <span className="snapshot-identity">
                    <strong>Program #{DEMO.program} · v{DEMO.release}</strong>
                    <small className="label-mono">Onyx snapshot</small>
                  </span>
                  <Icon name="external" size={17} className="snapshot-arrow" />
                </div>
                <div className="snapshot-balance">
                  <LedgerOverview balance={DEMO.balance} />
                </div>
              </div>
            </Link>
            <div className="hero-policies">
              {LANES.map((lane) => (
                <Link
                  className="hero-policy"
                  data-lane={lane}
                  href={programURL(DEMO.release, DEMO.program, { lane, id: '1' })}
                  aria-label={`Inspect the ${POLICIES[lane].title} reservation`}
                  key={lane}
                >
                  <PolicyRow lane={lane} previewAmount={DEMO[lane]} />
                </Link>
              ))}
            </div>
          </div>
          <figcaption>
            <a href={transactionLink(DEMO.reserveTx)} className="hero-proof mono">
              Block {formatAmount(DEMO.block)} <span aria-hidden>·</span> View reservation{' '}
              <Icon name="external" size={14} />
            </a>
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

function SharedBalance() {
  return (
    <section className="wrap shared-balance" aria-labelledby="shared-balance-title">
      <h2 className="text-title statement" id="shared-balance-title">
        Two teams can reserve funds.
        <span className="statement-highlight">Everyone sees what’s left.</span>
      </h2>
      <div className="flow-panel" data-reveal>
        <div className="flow" aria-label="Maintenance and Reimbursements share a treasury">
          <div className="flow-node">
            <PolicyTile lane="maintenance" />
            <span>
              <strong>Maintenance</strong>
              <small>{POLICIES.maintenance.rule}</small>
            </span>
          </div>
          <span className="flow-line" aria-hidden />
          <div className="flow-node flow-core">
            <BrandImage brand="shared-budget" size={45} />
            <span>
              <strong>Shared treasury</strong>
              <small>GNOT on Onyx</small>
            </span>
          </div>
          <span className="flow-line" aria-hidden />
          <div className="flow-node">
            <PolicyTile lane="reimbursements" />
            <span>
              <strong>Reimbursements</strong>
              <small>{POLICIES.reimbursements.rule}</small>
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

function OnChainDemo() {
  return (
    <section id="live" className="wrap landing-section">
      <div className="section-heading split-heading">
        <div>
          <p className="label-mono">/ On-chain demo</p>
          <h2 className="text-title">Follow the funds.</h2>
        </div>
        <p>
          At block <span className="mono">{formatAmount(DEMO.block)}</span>, two reservations had
          committed 900,000 of Program 1’s 1,000,000 ugnot. Explore the program to see its final
          payouts and refund.
        </p>
      </div>
      <div className="stat-grid">
        {(Object.keys(AMOUNT_STATES) as (keyof typeof AMOUNT_STATES)[]).map((key) => (
          <div className={`stat-card candy-${AMOUNT_STATES[key].color}`} key={key} data-reveal>
            <p className="label-mono">{AMOUNT_STATES[key].label}</p>
            <div>
              <Amount value={DEMO.balance[key]} />
              <p className="mono">ugnot</p>
            </div>
          </div>
        ))}
      </div>
      <div className="section-actions">
        <Link href={demoURL} className="button button-outline">
          Explore Program 1 <Icon name="arrow" size={16} />
        </Link>
        <a href={transactionLink(DEMO.reserveTx)} className="quiet-link">
          View reservation transaction <Icon name="external" size={15} />
        </a>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how" className="dark-chapter dark-surface">
      <div className="chapter-inner">
        <div className="section-heading split-heading">
          <h2 className="text-title">From reservation to payout.</h2>
          <div>
            <p>
              Fund a program, let each policy approve its own work, and track every claim against
              the same treasury.
            </p>
            <Link href="/treasury" className="button button-outline button-pill">
              Open treasury <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
        <div className="bento-grid">
          <article className="bento-card" data-reveal>
            <Icon name="bank" className="bento-icon" size={23} />
            <h3>Reserve funds when work is submitted</h3>
            <p>
              The treasury checks the shared balance and each policy’s item and period caps in one
              transaction.
            </p>
            <div className="bento-visual visual-reserve">
              <div className="visual-card">
                <LedgerOverview balance={DEMO.balance} />
              </div>
            </div>
          </article>
          <article className="bento-card" data-reveal>
            <Icon name="users" className="bento-icon" size={23} />
            <h3>Give each policy its own approval</h3>
            <p>
              Two matching votes decide a milestone. A separate finance officer decides an expense.
            </p>
            <div className="bento-visual visual-policies">
              <div className="visual-card">
                {LANES.map((lane) => (
                  <PolicyRow key={lane} lane={lane} previewAmount={DEMO[lane]} />
                ))}
              </div>
            </div>
          </article>
          <article className="bento-card bento-evidence" data-reveal>
            <Icon name="shield" className="bento-icon" size={23} />
            <h3>Commit to the evidence</h3>
            <p>
              Reviewers check receipts and milestone proof off-chain. Each on-chain decision refers
              to the item’s evidence commitment.
            </p>
            <a className="quiet-link" href={explorerPath(realms(DEMO.release).maintenance, `${DEMO.program}/1`)}>
              Inspect milestone votes <Icon name="external" size={15} />
            </a>
          </article>
          <article className="bento-card" data-reveal>
            <Icon name="wallet" className="bento-icon" size={23} />
            <h3>Pay the recipient directly</h3>
            <p>
              After approval, the recipient can withdraw. Rejected or expired reservations return to
              the treasury.
            </p>
            <div className="bento-visual visual-payout">
              <div className="visual-card payout-card">
                <span className="candy-tile candy-green">
                  <Icon name="check" />
                </span>
                <span>
                  <strong>Milestone paid</strong>
                  <small>Maintenance · Program 1</small>
                </span>
                <Amount value={DEMO.maintenance} />
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}

const questions = [
  {
    question: 'Do I need a wallet to try it?',
    answer:
      'Anyone can read programs, inspect reservations, and follow payouts on Onyx. Connect Adena to sponsor a program or sign a transaction as a participant.',
  },
  {
    question: 'Who approves a request?',
    answer:
      'Maintenance requires two matching votes from its three configured reviewers. Reimbursements requires a decision from the program’s separate finance officer.',
  },
  {
    question: 'What happens to unused funds?',
    answer:
      'Rejected or expired requests release their reservations. After issuance closes and pending requests resolve, the sponsor can withdraw the remainder. Recipients keep their approved claims.',
  },
  {
    question: 'Which network is this on?',
    answer:
      'Shared Budget runs on the Gno.land Onyx testnet. Use test GNOT from the Gno Faucet to fund a program and pay for transactions.',
  },
]

export default function LandingPage() {
  return (
    <>
      <Header />
      <main id="main">
        <Hero />
        <SharedBalance />
        <OnChainDemo />
        <HowItWorks />
        <section className="wrap landing-section">
          <div className="section-heading centered">
            <p className="label-mono">/ Built on</p>
            <h2 className="text-title">The Gno.land ecosystem.</h2>
          </div>
          <div className="partner-grid">
            <a href="https://gno.land/" className="partner-card" data-reveal>
              <span className="partner-logo">
                <BrandImage brand="gno-land" size={44} />
              </span>
              <span>
                <strong>Gno.land</strong>
                <small>Smart contracts and public state</small>
              </span>
              <Icon name="external" size={17} />
            </a>
            <a href={EXPLORER_URL} className="partner-card" data-reveal>
              <span className="partner-logo">
                <BrandImage brand="gno-land" size={44} />
              </span>
              <span>
                <strong>Onyx</strong>
                <small>Testnet and realm explorer</small>
              </span>
              <Icon name="external" size={17} />
            </a>
            <a href={ADENA_URL} className="partner-card" data-reveal>
              <span className="partner-logo">
                <BrandImage brand="adena" size={43} />
              </span>
              <span>
                <strong>Adena</strong>
                <small>Browser wallet for Gno.land</small>
              </span>
              <Icon name="external" size={17} />
            </a>
          </div>
        </section>
        <section id="faq" className="wrap landing-section faq-section">
          <div className="section-heading">
            <p className="label-mono">/ FAQ</p>
            <h2 className="text-title">Questions about the treasury.</h2>
          </div>
          <div className="faq-list">
            {questions.map(({ question, answer }) => (
              <details name="faq" key={question}>
                <summary>
                  {question}
                  <Icon name="plus" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="wrap landing-section">
          <div className="final-cta dark-surface" data-reveal>
            <BrandImage brand="shared-budget" size={58} />
            <h2 className="text-title">Open the shared treasury.</h2>
            <p>Browse an Onyx program or connect Adena to create your own.</p>
            <Link href="/treasury" className="button button-large">
              Open the app <Icon name="arrow" />
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
