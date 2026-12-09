import Link from 'next/link'
import { Icon, PolicyTile } from '@/components/ui'
import type { PolicyKind, PolicyLane } from '@/lib/budget'
import type { SetupTemplateId } from '@/lib/setup-plan'
import { Ambient } from './ambient'
import { FUND_7_URL } from './live-program'

type UseCaseCard = {
  templateId: SetupTemplateId
  audience: string
  question: string
  body: string
  cta: string
  tiles: readonly { lane: PolicyLane; kind: PolicyKind }[]
  proof?: {
    label: string
    href: string
  }
}

const USE_CASES: readonly UseCaseCard[] = [
  {
    templateId: 'hackathon-prize-pool',
    audience: 'Hackathon organizers',
    question: 'Running a hackathon?',
    body: "Builders apply in the open and a judging committee approves each award, in full or in part. Month 3 and month 6 payouts wait for the judges' milestone review. Sponsors can earmark their money for one team, and whatever is left goes back to them pro rata.",
    proof: {
      label: 'Fund #7 was set up from this template in one signature.',
      href: FUND_7_URL,
    },
    cta: 'Start from the hackathon template',
    tiles: [
      { lane: 'open_grants', kind: 'open_grants' },
      { lane: 'maintenance', kind: 'maintenance' },
    ],
  },
  {
    templateId: 'hackathon-team',
    audience: 'Hackathon teams',
    question: 'Building as a team?',
    body: "One team fund instead of one teammate's wallet. A cost someone fronted is paid back once a second teammate approves it, prize money can be earmarked for the split, and when you close the fund, what's left goes back to whoever chipped in.",
    cta: 'Start a team fund',
    tiles: [
      { lane: 'reimbursements', kind: 'reimbursements' },
      { lane: 'stipends', kind: 'stipends' },
    ],
  },
  {
    templateId: 'oss-project-budget',
    audience: 'Open-source maintainers',
    question: 'Maintaining open source?',
    body: 'Two of three maintainers approve each milestone payout. Maintainer stipends are approved once, then paid every period, and anyone can run the payment.',
    cta: 'Start an open-source budget',
    tiles: [
      { lane: 'maintenance', kind: 'maintenance' },
      { lane: 'stipends', kind: 'stipends' },
    ],
  },
  {
    templateId: 'gno-grant-program',
    audience: 'DAOs and grant programs',
    question: 'Running a DAO or a grant program?',
    body: 'Fund it straight from the GovDAO treasury, let anyone on Gno.land apply while a committee decides, and give an AI agent its own capped team that a guardian can veto.',
    cta: 'Start a grant program',
    tiles: [
      { lane: 'open_grants', kind: 'open_grants' },
      { lane: 'optimistic', kind: 'optimistic' },
    ],
  },
]

export function UseCasesSection() {
  return (
    <section
      id="use-cases"
      className="wrap landing-section use-cases-section ambient-host"
      aria-labelledby="use-cases-title"
    >
      <Ambient place="use-cases" />
      <div className="section-heading use-cases-head">
        <p className="label-mono">/ Who it&apos;s for</p>
        <h2 id="use-cases-title" className="text-title">
          Money more than one person puts in.
        </h2>
        <p className="use-cases-lead">
          Pick the situation you&apos;re in. Each one opens the setup wizard with a template you can change before you
          sign once.
        </p>
      </div>

      <div className="use-cases-grid">
        {USE_CASES.map((item) => (
          <article key={item.templateId} className="use-case-card">
            <div className="use-case-card-top">
              <p className="label-mono use-case-audience">{item.audience}</p>
              <div className="use-case-tiles" aria-hidden>
                {item.tiles.map((tile) => (
                  <PolicyTile key={`${tile.lane}-${tile.kind}`} lane={tile.lane} kind={tile.kind} />
                ))}
              </div>
            </div>
            <h3 className="use-case-title">{item.question}</h3>
            <p className="use-case-body">{item.body}</p>
            <div className="use-case-footer">
              {item.proof && (
                <Link href={item.proof.href} className="use-case-proof quiet-link fx-arrow">
                  <span className="amount-dot dot-green" aria-hidden />
                  <span>
                    {item.proof.label} <Icon name="arrow" size={14} className="use-case-proof-arrow" />
                  </span>
                </Link>
              )}
              <Link
                href={`/treasury?setup=${item.templateId}`}
                className="button button-outline button-pill pill-fx fx-arrow use-case-cta"
              >
                {item.cta} <Icon name="arrow" size={16} />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
