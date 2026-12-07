'use client'

import Link from 'next/link'
import { CoinAmount, LedgerOverview } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { programAssetUnit } from '@/lib/assets'
import { explorerPath, policyApprovers, realms, type ProgramRoles, type Workspace } from '@/lib/budget'
import { planTotals } from '@/lib/plan'
import { programAttention } from '../attention'
import { DonorReceiptPanel, EarmarksPanel } from '../earmarks'
import { MoneyFlow, type FlowStep } from '../flow'
import { usePlan } from '../plan-store'
import { EmptyState } from '../states'
import { useTreasury, type Team } from '../workspace'
import {
  AttentionList,
  NewRequestButton,
  NoTeams,
  PanelHeading,
  ProgramActions,
  ProgramMeta,
  ProgramPage,
  RequestRows,
  recentRequests,
  TeamCard,
  useNewRequest,
} from './common'

/** The four steps of the fund's loop with the people and figures behind each, read from Onyx and the plan. */
function flowSteps(workspace: Workspace, teams: Team[], roles: ProgramRoles, planned: bigint, planSource: string, href: (path?: string) => string): FlowStep[] {
  const { program } = workspace
  const unit = programAssetUnit(program)
  const requests = teams.flatMap((team) => workspace.activity[team.lane]?.items ?? [])
  const thisPeriod = requests.filter((item) => item.period === program.period)
  const waiting = requests.filter((item) => item.status === 'reserved').length
  const ready = requests.filter((item) => item.status === 'approved' && !item.paid).length
  const details = teams.map((team) => roles[team.lane]).filter((entry) => entry !== undefined)
  return [
    {
      key: 'plan', icon: 'table', title: 'Plan', who: 'The treasurer sets what each team expects to spend',
      people: [program.sponsor],
      metric: planned > 0n
        ? <><CoinAmount value={planned.toString()} unit={unit} /> <span>{planSource === 'example' ? 'in the example plan' : 'planned this period'}</span></>
        : <span>No plan yet</span>,
      href: href('/treasury/plan'), linkLabel: 'Open the plan',
    },
    {
      key: 'ask', icon: 'handCoins', title: 'Ask', who: 'A team member asks for money, with a receipt',
      people: details.map((entry) => entry.submitter),
      metric: <span><strong>{thisPeriod.length}</strong> {thisPeriod.length === 1 ? 'request' : 'requests'} this period</span>,
      href: href('/treasury/requests'), linkLabel: 'See requests',
    },
    {
      key: 'approve', icon: 'checklist', title: 'Approve', who: "Each team's own rule decides, not one admin",
      people: details.flatMap((entry) => policyApprovers(entry)),
      metric: <span><strong>{waiting}</strong> waiting for approval</span>,
      href: href('/treasury/teams'), linkLabel: 'Team rules',
    },
    {
      key: 'collect', icon: 'wallet', title: 'Collect', who: 'The payee takes approved money straight from the fund',
      people: requests.filter((item) => item.status === 'approved').map((item) => item.recipient),
      metric: <><CoinAmount value={program.balance.paid} unit={unit} /> <span>paid{ready > 0 ? ` · ${ready} ready to collect` : ''}</span></>,
      href: href('/treasury/transactions'), linkLabel: 'Payments',
    },
  ]
}

export function OverviewPage() {
  const { program, teams, roles, signer, href, programActions, programKey, workspace, revision, requestAction } = useTreasury()
  const active = program?.status === 'active'
  const plan = usePlan(programKey, workspace, teams, roles)
  const request = useNewRequest()
  // A guest has nothing to sign here, so the check is the page's main action until a wallet brings its own.
  const checkClass = programActions.length > 0 ? 'button button-outline button-small' : 'button button-small'
  return (
    <ProgramPage
      eyebrow="Shared fund"
      title={program?.title || `Fund #${program?.id ?? ''}`}
      description={program && teams.length > 0
        ? `One shared fund for ${teams.length} ${teams.length === 1 ? 'team' : 'teams'}. Each team has its own budget and its own way of approving spending, and everyone sees the same numbers.`
        : undefined}
      meta={<ProgramMeta />}
      actions={
        <ProgramActions
          extra={
            <>
              {active && (
                <Link href={href('/treasury/check')} className={checkClass}>
                  <Icon name="fileCheck" size={16} /> Check a spend
                </Link>
              )}
              {request && !request.canAsk && <NewRequestButton request={request} />}
            </>
          }
          // A requester's own next step is asking, so it takes the filled button.
          main={request?.canAsk ? <NewRequestButton request={request} /> : undefined}
        />
      }
    >
      {(workspace) => {
        const unit = programAssetUnit(workspace.program)
        const attention = programAttention(workspace, teams, roles, signer)
        const requests = recentRequests(workspace, teams)
        const period = Number(workspace.program.period)
        const planned = planTotals(plan.matched.lines.filter(({ line }) => line.period === period)).planned
        return (
          <div className="dash-stack">
            {teams.length > 0 && (
              <MoneyFlow steps={flowSteps(workspace, teams, roles, planned, plan.source, href)} />
            )}
            <div className="dash-overview-grid">
              <section className="dashboard-panel overview-panel dash-balance" aria-labelledby="balance-title">
                <PanelHeading id="balance-title" title="Fund balance">
                  <a href={explorerPath(realms(workspace.program.release).treasury, workspace.program.id)} className="quiet-link" target="_blank" rel="noreferrer">
                    View on Onyx <Icon name="external" size={15} />
                  </a>
                </PanelHeading>
                <LedgerOverview
                  balance={workspace.program.balance}
                  reserveFloor={workspace.program.reserveFloor}
                  generalAvailable={workspace.program.release === '5' ? workspace.program.general?.balance.available : undefined}
                  unit={unit}
                />
              </section>
              <section className="dashboard-panel dash-attention" aria-labelledby="attention-title">
                <PanelHeading id="attention-title" title="Needs attention">
                  {attention.length > 0 && <span className="dash-count">{attention.length}</span>}
                </PanelHeading>
                {!signer && attention.length > 0 && (
                  <p className="dash-hint muted">Connect a wallet to see which of these are yours.</p>
                )}
                <AttentionList
                  items={attention}
                  limit={5}
                  empty={
                    <EmptyState icon="check" title="Nothing is waiting.">
                      <p>No request needs a decision and no payment is waiting to be collected.</p>
                    </EmptyState>
                  }
                />
                <div className="dash-panel-foot">
                  {signer ? (
                    <Link href={href('/treasury/for-me')} className="quiet-link fx-arrow">Everything waiting for you <Icon name="arrow" size={15} /></Link>
                  ) : (
                    <Link href="/treasury/playground" className="quiet-link fx-arrow">Try every role in the demo <Icon name="arrow" size={15} /></Link>
                  )}
                </div>
              </section>
            </div>

            <EarmarksPanel workspace={workspace} teams={teams} signer={signer} href={href} onAction={requestAction} />

            {workspace.program.release === '5' && signer && (
              <DonorReceiptPanel
                program={workspace.program}
                teams={teams}
                donorAddress={signer}
                signer={signer}
                revision={revision}
                onAction={requestAction}
                title="Your contributions"
                compact
              />
            )}

            <section className="dash-section" aria-labelledby="teams-title">
              <div className="dash-section-head">
                <h2 id="teams-title">Teams</h2>
                {teams.length > 0 && <span className="label-mono">This period</span>}
              </div>
              {teams.length > 0 ? (
                <div className="dash-team-grid">
                  {teams.map((team) => (
                    <TeamCard key={team.lane} team={team} workspace={workspace} href={href(`/treasury/teams/${encodeURIComponent(team.lane)}`)} />
                  ))}
                </div>
              ) : <div className="dashboard-panel"><NoTeams /></div>}
            </section>

            <section className="dashboard-panel" aria-labelledby="recent-title">
              <PanelHeading id="recent-title" title="Recent requests">
                <Link href={href('/treasury/requests')} className="quiet-link fx-arrow">
                  All requests <Icon name="arrow" size={15} />
                </Link>
              </PanelHeading>
              <RequestRows
                rows={requests.slice(0, 6)}
                unit={unit}
                empty={
                  <EmptyState icon="layers" title={workspace.program.pruned ? 'Old request records were cleared.' : 'No requests yet.'}>
                    <p>{workspace.program.pruned
                      ? 'The final ledger is kept on Onyx. Transactions still lists every payout.'
                      : 'Requests appear here once a team asks for money.'}</p>
                  </EmptyState>
                }
              />
            </section>
          </div>
        )
      }}
    </ProgramPage>
  )
}
