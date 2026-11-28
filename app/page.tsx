import Image from 'next/image'
import Link from 'next/link'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { BlurInWords } from '@/components/landing/blur-in-words'
import { EcosystemFan } from '@/components/landing/ecosystem-fan'
import { FinalCta } from '@/components/landing/final-cta'
import { GuaranteesSection } from '@/components/landing/guarantees'
import { HowItWorks } from '@/components/landing/how-it-works'
import { OnChainDemo } from '@/components/landing/on-chain-demo'
import { HeroStage } from '@/components/landing/phone-stage'
import { ScrollStatement } from '@/components/landing/scroll-statement'
import { TreasuryDiagram } from '@/components/landing/treasury-diagram'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { DEMO, formatAmount, transactionLink } from '@/lib/budget'
import './landing.css'

function Hero() {
  return (
    <section className="hero">
      <div className="hero-sky-wrap" aria-hidden>
        <Image
          src="/landing/hero-sky.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="hero-sky-image"
        />
      </div>

      <div className="hero-top wrap">
        <span className="network-chip label-mono">
          <span className="live-ping" aria-hidden>
            <span className="live-ping-ring" />
            <span className="live-ping-core" />
          </span>
          <span>Deployed on Onyx testnet</span>
          <span className="chip-extra"> · Treasury v{DEMO.release} · Gno.land</span>
        </span>

        <BlurInWords
          lines={['One treasury.', 'Two policies.']}
          className="text-display hero-title"
        />
      </div>

      <HeroStage />

      <div className="hero-bottom wrap">
        <p className="hero-description">
          Fund open-source maintenance and reimburse expenses from one shared budget. Every
          reservation is cap-checked on-chain, every approval binds to evidence, and unused funds
          return automatically.
        </p>

        <div className="hero-actions">
          <Link href="/treasury" className="button button-large button-pill hero-cta-primary">
            Open the app <Icon name="arrow" />
          </Link>
          <a href="#how" className="button button-large button-outline button-pill">
            How it works
          </a>
        </div>

        <a href={transactionLink(DEMO.reserveTx)} className="hero-proof mono">
          <span className="amount-dot dot-green" aria-hidden />
          <span>
            Block {formatAmount(DEMO.block)}: 900,000 of 1,000,000 ugnot reserved across both lanes
          </span>
          <Icon name="arrow" size={14} className="hero-proof-arrow" />
        </a>

        <div className="hero-ecosystem-strip">
          <div className="hero-tile-row" aria-hidden>
            <span className="hero-mini-tile">
              <BrandImage brand="gno-land" size={22} />
            </span>
            <span className="hero-mini-tile">
              <BrandImage brand="adena" size={22} />
            </span>
            <span className="hero-tile-divider" />
            <span className="hero-mini-tile">
              <PolicyTile lane="maintenance" />
            </span>
            <span className="hero-mini-tile">
              <PolicyTile lane="reimbursements" />
            </span>
          </div>
          <p className="hero-ecosystem-caption">
            Runs natively on Gno.land Onyx with Adena wallet
          </p>
        </div>
      </div>
    </section>
  )
}

function SharedBalance() {
  return (
    <section className="shared-balance" aria-labelledby="shared-balance-title">
      <ScrollStatement
        lead="Two teams can reserve funds from one shared pool. Maintenance runs on reviewer votes; expenses run on finance sign-off."
        highlight="Everyone sees what’s left."
      />
      <div className="wrap">
        <div className="flow-poster">
          <Image
            src="/landing/pastel-field.jpg"
            alt=""
            fill
            sizes="(min-width: 1152px) 1152px, 100vw"
            className="flow-poster-bg"
          />
          <div className="flow-poster-head">
            <p className="label-mono">/ Two policies, one ledger</p>
            <h2 className="text-title" id="shared-balance-title">
              Different approval rules, one shared balance.
            </h2>
          </div>
          <TreasuryDiagram />
        </div>
      </div>
    </section>
  )
}

const questions = [
  {
    question: 'Do I need a wallet to try it?',
    answer:
      'Anyone can read programs, inspect reservations, check period usage, and follow payouts on Onyx. Connect Adena to sponsor a program or sign a transaction as a participant.',
  },
  {
    question: 'Who approves a request?',
    answer:
      'Maintenance requires two matching votes from its three configured reviewers. Reimbursements requires a decision from the program’s separate finance officer, who cannot approve an expense payable to themselves.',
  },
  {
    question: 'Can two teams overspend the same treasury?',
    answer:
      'No. Maintenance and Reimbursements draw from the exact same available balance. Each reservation checks the item cap, the period cap, and the remaining shared balance atomically in one transaction.',
  },
  {
    question: 'How are receipts and milestone proofs verified?',
    answer:
      'Files and nonces stay off-chain and are hashed locally in your browser. Every on-chain Vote and Decide call must supply the matching SHA-256 commitment bound to that program, lane, and item ID.',
  },
  {
    question: 'What happens to unused funds?',
    answer:
      'Rejected or expired requests release their reservations back to the shared pool. After issuance closes and pending requests resolve, the sponsor can withdraw the remainder while recipients keep their approved claims.',
  },
  {
    question: 'Which network is this on?',
    answer:
      'Shared Budget runs on the Gno.land Onyx testnet (chain onyx-1). Use test GNOT from the Gno Faucet to fund a program and pay for transactions.',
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
        <GuaranteesSection />
        <EcosystemFan />
        <section id="faq" className="wrap landing-section faq-section">
          <div className="section-heading faq-heading">
            <p className="label-mono">/ FAQ</p>
            <h2 className="text-title">Questions, answered plainly.</h2>
          </div>
          <div className="faq-list">
            {questions.map(({ question, answer }) => (
              <details name="faq" key={question}>
                <summary>
                  <span>{question}</span>
                  <Icon name="chevron" size={18} className="faq-chevron" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <FinalCta />
      </main>
      <Footer />
    </>
  )
}
