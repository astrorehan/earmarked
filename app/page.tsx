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
import { LIVE_FREE_BALANCE, LIVE_PROGRAM, LIVE_PROGRAM_URL, RESERVE_FLOOR_PROOF_URL } from '@/components/landing/live-program'
import { HeroStage } from '@/components/landing/phone-stage'
import { ScrollStatement } from '@/components/landing/scroll-statement'
import { TreasuryDiagram } from '@/components/landing/treasury-diagram'
import { WhatIfSection } from '@/components/landing/what-if'
import { BrandImage, Icon, PolicyTile } from '@/components/ui'
import { CURRENT_RELEASE, formatAmount, formatGnot } from '@/lib/budget'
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
          lines={['Budgets the chain', 'enforces.']}
          className="text-display hero-title"
        />

        <p className="hero-description">
          One shared fund on Gno.land. Each team is a realm with its own rule and caps; donors earmark GNOT, and the
          chain refuses overspends before anything moves.
        </p>

        <div className="hero-actions">
          <Link href={LIVE_PROGRAM_URL} className="button button-large button-pill hero-cta-primary fx-shine fx-arrow">
            Open live Fund #{LIVE_PROGRAM.id} <Icon name="arrow" />
          </Link>
          <Link href="/ai" className="button button-large button-outline button-pill pill-fx">
            Connect your AI
          </Link>
        </div>
      </div>

      <HeroStage />

      <div className="hero-bottom wrap">
        <p className="hero-description">
          Built for Gno DAOs, co-funded grants and bounded AI agents. Donors earmark GNOT directly or via a
          plain-transfer deposit address—send from any wallet or DAO realm, and leftovers return pro rata at close.
        </p>

        <div className="hero-actions">
          <Link href="/treasury/playground" className="button button-large button-outline button-pill pill-fx">
            Try the interactive sandbox
          </Link>
          <Link href={LIVE_PROGRAM_URL} className="quiet-link fx-arrow">
            Inspect live Fund #{LIVE_PROGRAM.id} (no wallet) <Icon name="arrow" size={16} />
          </Link>
        </div>

        <a href={RESERVE_FLOOR_PROOF_URL} className="hero-proof mono">
          <span className="amount-dot dot-green" aria-hidden />
          <span>See Onyx refuse a 0.15 GNOT (150,000 ugnot) request that would touch the reserve floor</span>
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
            Gno.land Onyx · Adena wallet · Maintenance, Reimbursements, Operations, Emergency, AI agent, Open grants &amp; Stipends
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
        lead="One shared fund for Gno DAOs, co-funded grants and bounded AI agents. Each team spends under its own realm rule, earmarks stay ring-fenced, and a reserve floor holds funds for emergencies."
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
      'No. Anyone can open a fund, inspect its teams and verify every payout on Onyx, or play every role in the sandbox. Connect Adena only to sign transactions on Onyx.',
  },
  {
    question: 'Who approves a request?',
    answer:
      'Each team has its own on-chain rule. Maintenance needs two of three reviewers. Reimbursements pairs a submitter who files infrastructure or ops reimbursements with a separate finance approver who decides, in full or in part. Operations escalates bigger requests to more approvers and catches split payments. Emergency and the AI agent propose, a guardian can veto during the challenge window, and anyone settles an unvetoed proposal after it. Open grants lets anyone on Gno.land apply while a review committee decides—and nobody reviews their own application. Stipends approves a recurring payment once, and each installment then comes due on its own for anyone to run.',
  },
  {
    question: 'What does earmarking do?',
    answer:
      `A donor can earmark GNOT for one team instead of the general fund. Only that team can spend it, and it draws from its earmark before touching general funds. In live Fund #${LIVE_PROGRAM.id}, ${formatGnot(LIVE_PROGRAM.balance.available)} (${formatAmount(LIVE_PROGRAM.balance.available)} ugnot) is free, but ${formatGnot(LIVE_PROGRAM.earmarkedFree)} is earmarked for other teams and ${formatGnot(LIVE_PROGRAM.reserveFloor)} is the reserve floor, so Maintenance can reserve at most ${formatGnot(LIVE_FREE_BALANCE)} and a 0.30 GNOT request is refused.`,
  },
  {
    question: 'How do deposit addresses work?',
    answer:
      'Release 6 gives each fund, earmark and refund address its own deposit address. Send GNOT to it with a regular bank transfer from any wallet or DAO realm. Once anyone sweeps it in, it counts as your earmarked gift, and when the fund closes your share of what is left goes back to your refund address.',
  },
  {
    question: 'What is the reserve floor?',
    answer:
      `Part of the general fund that routine teams cannot reserve, kept for emergencies. In live Fund #${LIVE_PROGRAM.id} it protects ${formatGnot(LIVE_PROGRAM.reserveFloor)} (${formatAmount(LIVE_PROGRAM.reserveFloor)} ugnot), and only Emergency can draw from it. It never blocks money earmarked for a team. Treasury checks the floor, the earmark, the general fund and the team’s caps in the same transaction.`,
  },
  {
    question: 'What happens to unused money?',
    answer:
      'When a fund closes and every hold is resolved, each donor redeems their share of what is left in the bucket they funded, pro rata. In settled Fund #1, the Reimbursements donor received 0.10 GNOT (100,000 ugnot) back, the general fund returned 0.44 GNOT (440,000 ugnot), and a deposit address sent 0.05 GNOT (50,000 ugnot) back to its refund address.',
  },
  {
    question: 'Can an AI agent spend from the fund?',
    answer:
      `Only through its own team. In live Fund #${LIVE_PROGRAM.id} the agent team has its own caps (0.05 GNOT per request, 0.15 GNOT per period), draws from its earmark first, and every proposal waits out a challenge window in which a guardian can veto it. Connect your AI through MCP; it proposes under caps and never holds a human’s key. With a gnokey session key, the chain also limits which realm the agent may call, how much it may spend and until when.`,
  },
  {
    question: 'Can we change teams after the fund opens?',
    answer:
      'Yes, on a timelock. The treasurer can queue a new team, new caps or a new reserve floor, and the change waits out the safety delay so donors can see it coming. A team can be frozen at once if something looks wrong, and retired when it is no longer needed. A fund holds up to eight teams, including custom policy realms.',
  },
  {
    question: 'How are proofs and commitments verified?',
    answer:
      'Files and nonces stay off-chain and are hashed in your browser. Every on-chain vote and decision must repeat the matching SHA-256 commitment, bound to that fund, team and request.',
  },
  {
    question: 'Which network is this on?',
    answer:
      'Earmarked runs on the Gno.land Onyx testnet (chain onyx-1), built for the treasury rules in the draft Gno.land Constitution. Use test GNOT from the Gno Faucet to fund a program and pay for transactions.',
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
