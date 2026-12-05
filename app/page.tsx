import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { RECORDED_CHECK_KEYS } from '@/components/check/recorded'
import { Footer } from '@/components/footer'
import { Header } from '@/components/header'
import { Ambient } from '@/components/landing/ambient'
import { BlurInWords } from '@/components/landing/blur-in-words'
import { EcosystemFan } from '@/components/landing/ecosystem-fan'
import { FinalCta } from '@/components/landing/final-cta'
import { GuaranteesSection } from '@/components/landing/guarantees'
import { HowItWorks } from '@/components/landing/how-it-works'
import { LIVE_PROGRAM_URL, RESERVE_FLOOR_PROOF_URL } from '@/components/landing/live-program'
import { HeroStage } from '@/components/landing/phone-stage'
import { ScrollStatement } from '@/components/landing/scroll-statement'
import { TreasuryDiagram } from '@/components/landing/treasury-diagram'
import { WhatIfSection } from '@/components/landing/what-if'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { CURRENT_RELEASE, spendingCheckURL } from '@/lib/budget'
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
          <span className="chip-extra"> · Treasury v{CURRENT_RELEASE} · Gno.land</span>
        </span>

        <BlurInWords
          lines={['Can the fund cover', 'this expense?']}
          className="text-display hero-title"
        />

        <p className="hero-description">
          Two committees share one fund. Maintenance approves milestones and Reimbursements approves expenses.
          Try the recorded check without a wallet.
        </p>

        <Link href={spendingCheckURL('200000')} className="button button-large button-pill hero-cta-primary fx-shine fx-arrow">
          Check a 200,000 ugnot expense <Icon name="arrow" />
        </Link>
      </div>

      <HeroStage />

      <div className="hero-bottom wrap">
        <p className="hero-description">
          Fund one pool with a protected emergency reserve floor (Dana Darurat).
          Independent policy realms govern spending through Quorum, Dual-Control, and Optimistic Challenge-Veto.
        </p>

        <div className="hero-actions">
          <Link href={LIVE_PROGRAM_URL} className="button button-large button-outline button-pill pill-fx">
            Inspect live v3 program (no wallet)
          </Link>
          <Link href="/treasury?mode=sandbox" className="quiet-link fx-arrow">
            Try the interactive sandbox <Icon name="arrow" size={16} />
          </Link>
        </div>

        <a href={RESERVE_FLOOR_PROOF_URL} className="hero-proof mono">
          <span className="amount-dot dot-green" aria-hidden />
          <span>See the reserve floor block a 150,000 ugnot expense on Onyx</span>
          <Icon name="external" size={14} className="hero-proof-arrow" />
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
            <span className="hero-mini-tile">
              <PolicyTile lane="emergency" kind="optimistic" />
            </span>
          </div>
          <p className="hero-ecosystem-caption">
            Gno.land Onyx · Adena wallet · Maintenance, Reimbursements, and Emergency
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
        lead="Pluggable policies share one funded pool. Each lane has its own approval rules, and Dana Darurat sets aside funds for emergencies."
        highlight="Everyone sees what’s available."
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
            <h2 className="text-title" id="shared-balance-title">
              Three paradigms, one shared balance.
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
      'Anyone can read programs and verify payouts on Onyx or test approvals and withdrawals in the interactive sandbox. Connect Adena to sign transactions on Onyx.',
  },
  {
    question: 'Who approves a request?',
    answer:
      'Maintenance requires a 2-of-3 quorum. Under Reimbursements’ dual control, a clerk submits the expense and a separate finance officer decides. In Optimistic Challenge-Veto, either Guardian can veto during the challenge window. Anyone can settle an unvetoed proposal after the window closes and before the hold expires.',
  },
  {
    question: 'What is Dana Darurat?',
    answer:
      'The Protected Reserve Floor sets aside part of the shared balance for priority lanes. In live v3 Program #1, it protects 100,000 ugnot for Emergency. Treasury checks the floor, the shared balance, and each policy’s item and period caps in the same transaction.',
  },
  {
    question: 'What happens when reviewers reach a deadlock?',
    answer:
      'If the milestone recipient is also a reviewer, only two reviewers are eligible to vote. A 1–1 split releases the hold immediately because neither side can reach quorum. Anyone can call Expire on a still-pending hold from its deadline block.',
  },
  {
    question: 'Can we rotate roles or add our own policy?',
    answer:
      'Sponsors can rotate Maintenance reviewers, Reimbursements clerks and finance officers, and Emergency Guardians. Recorded votes keep their original signers. A sponsor can register up to eight versioned policy realms before opening a program, including custom policies that use the same treasury guardrails.',
  },
  {
    question: 'How are receipts and milestone proofs verified?',
    answer:
      'Files and nonces stay off-chain and are hashed locally in your browser. Every on-chain Vote and Decide call must supply the matching SHA-256 commitment bound to that program, lane, and item ID.',
  },
  {
    question: 'What happens to unused funds?',
    answer:
      'Once issuance closes and all holds resolve, anyone can finalize the program. The sponsor can then withdraw the remaining funds.',
  },
  {
    question: 'Can sponsors reclaim storage deposits?',
    answer:
      'After a program closes and all claims are paid, the sponsor can call PruneClosed to clear settled records while keeping the final ledger. Onyx v3 Program #2 freed 23,216 bytes and refunded 2.32 GNOT.',
  },
  {
    question: 'Which network is this on?',
    answer:
      'Earmarked runs on the Gno.land Onyx testnet (chain onyx-1). Use test GNOT from the Gno Faucet to fund a program and pay for transactions.',
  },
]

export default async function LandingPage({ searchParams }: PageProps<'/'>) {
  const query = await searchParams
  // Spending checks used to live on this page. Old shared links keep working on /check.
  if (RECORDED_CHECK_KEYS.some((key) => query[key] !== undefined)) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      for (const item of [value ?? []].flat()) params.append(key, item)
    }
    redirect(`/check?${params}`)
  }
  return (
    <>
      <Header />
      <main id="main" className="landing-main">
        <Hero />
        <SharedBalance />
        <WhatIfSection />
        <HowItWorks />
        <GuaranteesSection />
        <EcosystemFan />
        <section id="faq" className="wrap landing-section faq-section ambient-host">
          <Ambient place="faq" />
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
      <Footer scene />
    </>
  )
}
