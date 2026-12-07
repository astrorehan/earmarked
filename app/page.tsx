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
import { LIVE_PROGRAM, LIVE_PROGRAM_URL, RESERVE_FLOOR_PROOF_URL } from '@/components/landing/live-program'
import { HeroStage } from '@/components/landing/phone-stage'
import { ScrollStatement } from '@/components/landing/scroll-statement'
import { TreasuryDiagram } from '@/components/landing/treasury-diagram'
import { WhatIfSection } from '@/components/landing/what-if'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { CURRENT_RELEASE, formatAmount, spendingCheckURL } from '@/lib/budget'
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
          Several teams share one fund, and each team approves spending its own way. Ask whether a request fits
          before anyone signs. No wallet needed.
        </p>

        <Link href={spendingCheckURL('200000')} className="button button-large button-pill hero-cta-primary fx-shine fx-arrow">
          Check a 200,000 ugnot expense <Icon name="arrow" />
        </Link>
      </div>

      <HeroStage />

      <div className="hero-bottom wrap">
        <p className="hero-description">
          Donors can earmark money for one team, and only that team can spend it. A reserve floor keeps part of the
          general fund for emergencies, and whatever is left at the end goes back to the donors pro rata.
        </p>

        <div className="hero-actions">
          <Link href={LIVE_PROGRAM_URL} className="button button-large button-outline button-pill pill-fx">
            Open the live fund (no wallet)
          </Link>
          <Link href="/treasury/playground" className="quiet-link fx-arrow">
            Try the interactive sandbox <Icon name="arrow" size={16} />
          </Link>
        </div>

        <a href={RESERVE_FLOOR_PROOF_URL} className="hero-proof mono">
          <span className="amount-dot dot-green" aria-hidden />
          <span>See Onyx refuse a 150,000 ugnot request that would touch the reserve floor</span>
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
              <PolicyTile lane="operations" kind="escalation" />
            </span>
            <span className="hero-mini-tile">
              <PolicyTile lane="emergency" kind="optimistic" />
            </span>
            <span className="hero-mini-tile">
              <PolicyTile lane="agent" kind="optimistic" />
            </span>
          </div>
          <p className="hero-ecosystem-caption">
            Gno.land Onyx · Adena wallet · Maintenance, Reimbursements, Operations, Emergency and an AI agent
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
        lead="Every team draws from one fund under its own limits and its own approval rule. Earmarked money stays with its team, and a reserve floor sets money aside for emergencies."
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
              Every team’s rules, one shared balance.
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
      'No. Anyone can open a fund, read its teams and verify every payout on Onyx, or play every role in the demo sandbox. Connect Adena only to sign transactions on Onyx.',
  },
  {
    question: 'Who approves a request?',
    answer:
      'Each team has its own rule. Maintenance needs two of three reviewers. Reimbursements has a clerk who submits and a separate finance officer who decides, and who may approve only part of a bill. Operations sends bigger requests to more approvers as the amount grows. Emergency and the AI agent propose, and a guardian can veto during the challenge window; anyone can settle an unvetoed proposal after it.',
  },
  {
    question: 'What does earmarking do?',
    answer:
      `A donor can give money to one team instead of the general fund. Only that team can spend it, and it spends its earmark before touching the general fund. In live Fund #${LIVE_PROGRAM.id}, 530,000 ugnot is free, but 330,000 of it is earmarked for other teams and 100,000 is the reserve floor, so Maintenance can reserve at most 100,000 and a 300,000 request is refused.`,
  },
  {
    question: 'What is the reserve floor?',
    answer:
      `Part of the general fund that routine teams cannot reserve, kept for emergencies. In live Fund #${LIVE_PROGRAM.id} it protects ${formatAmount(LIVE_PROGRAM.reserveFloor)} ugnot, and only Emergency can draw from it. It never blocks money earmarked for a team. Treasury checks the floor, the earmark, the general fund and the team’s limits in the same transaction.`,
  },
  {
    question: 'What happens to unused money?',
    answer:
      'When a fund closes and every hold is resolved, each donor redeems their share of what is left in the bucket they gave to, pro rata. In settled Fund #1, the Reimbursements donor got 100,000 ugnot back and the general fund returned 440,000 ugnot.',
  },
  {
    question: 'Can an AI agent spend from the fund?',
    answer:
      `Only through its own team. In live Fund #${LIVE_PROGRAM.id} the agent team has its own limits (50,000 ugnot per request, 150,000 per period), spends money earmarked for it first, and every proposal waits out a challenge window in which a guardian can veto it. Connect the AI you already use through MCP; it prepares transactions and never holds your keys.`,
  },
  {
    question: 'Can we change teams after the fund opens?',
    answer:
      'Yes, on a timelock. The treasurer can queue a new team, new limits or a new reserve floor, and the change waits out the fund’s delay so donors can see it coming. A team can be frozen at once if something looks wrong, and retired when it is no longer needed. A fund holds up to eight teams, including custom policies.',
  },
  {
    question: 'How are receipts and milestone proofs verified?',
    answer:
      'Files and nonces stay off-chain and are hashed in your browser. Every on-chain vote and decision must repeat the matching SHA-256 commitment, bound to that fund, team and request.',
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
