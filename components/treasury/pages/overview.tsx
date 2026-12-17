'use client'

import Link from 'next/link'
import { CoinAmount, LedgerOverview } from '@/components/budget-card'
import { Icon } from '@/components/ui'
import { programAssetUnit } from '@/lib/assets'
import { chainName, explorerPath, hasEarmarks, policyApprovers, programPolicies, realms, type ProgramRoles, type Workspace } from '@/lib/budget'
import { planTotals } from '@/lib/plan'
import { programAttention } from '../attention'
import { DonorReceiptPanel, EarmarksPanel } from '../earmarks'
import { MoneyFlow, type FlowStep } from '../flow'
import { MapIcon } from '../map-icon'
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

/** The four on-chain steps of the fund's loop with the people and figures behind each, read from Onyx. */
function flowSteps(
  workspace: Workspace,
  teams: Team[],
  roles: ProgramRoles,
  href: (path?: string, extra?: Record<string, string>) => string,
): FlowStep[] {
  const { program } = workspace
  const unit = programAssetUnit(program)
  const requests = teams.flatMap((team) => workspace.activity[team.lane]?.items ?? [])
  const thisPeriod = requests.filter((item) => item.period === program.period)
  const waiting = requests.filter((item) => item.status === 'reserved').length
  const ready = requests.filter((item) => item.status === 'approved' && !item.paid).length
  const details = teams.map((team) => roles[team.lane]).filter((entry) => entry !== undefined)
  const earmarksEnabled = hasEarmarks(program.release)
  const earmarkedFunded = earmarksEnabled
    ? programPolicies(program).reduce((sum, policy) => sum + BigInt(policy.earmark?.balance.funded ?? '0'), 0n)
    : 0n
  const allOpenGrants = teams.length > 0 && teams.every((team) => team.kind === 'open_grants')
  const hasOpenGrants = teams.some((team) => team.kind === 'open_grants')
  const allStipends = teams.length > 0 && teams.every((team) => team.kind === 'stipends')
  return [
    {
      key: 'fund',
      icon: 'coins',
      title: 'Fund',
      who: earmarksEnabled
        ? 'Donors deposit general or earmarked funds on-chain'
        : 'The treasurer deposits funds on-chain',
      people: [program.sponsor],
      metric: (
        <>
          <CoinAmount value={program.balance.funded} unit={unit} />{' '}
          <span>{earmarkedFunded > 0n ? 'general + earmarked' : 'funded'}</span>
        </>
      ),
      href: earmarksEnabled ? href('/treasury/members', { by: 'donors' }) : href('/treasury/members'),
      linkLabel: earmarksEnabled ? 'Earmarks & donors' : 'Members',
    },
    {
      key: 'ask',
      icon: 'handCoins',
      title: 'Ask',
      who: allOpenGrants
        ? 'Anyone submits a grant application with proof'
        : allStipends
          ? 'An approver proposes a recurring payment, agreed once; each one then comes due on schedule'
          : hasOpenGrants
          ? 'A team member or grant applicant submits a request with proof'
          : 'A team member submits a request with proof',
      people: details.map((entry) => entry.submitter).filter(Boolean),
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
      key: 'collect', icon: 'wallet', title: 'Collect', who: 'The payee collects approved funds straight from the treasury',
      people: requests.filter((item) => item.status === 'approved').map((item) => item.recipient),
      metric: <><CoinAmount value={program.balance.paid} unit={unit} /> <span>paid{ready > 0 ? ` · ${ready} ready to collect` : ''}</span></>,
      href: href('/treasury/transactions'), linkLabel: 'Payments',
    },
  ]
}

export function OverviewPage() {
  const { program, teams, roles, signer, href, programActions, programKey, workspace, revision, requestAction, id, validId, failure } = useTreasury()
  const active = program?.status === 'active'
  const plan = usePlan(programKey, workspace, teams, roles)
  const request = useNewRequest()
  // A guest has nothing to sign here unless the fund is open grants; otherwise Check a spend stays primary.
  const checkClass = programActions.length > 0 || request?.primary ? 'button button-outline button-small' : 'button button-small'
  return (
    <ProgramPage
      eyebrow="Shared fund"
      title={
        program?.title ||
        (program ? `Fund #${program.id}` : failure && failure !== 'unavailable' ? 'Fund not found' : validId ? `Fund #${id}` : 'Fund')
      }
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
              {request && !request.primary && <NewRequestButton request={request} />}
            </>
          }
          // Open grants and a requester's own next step take the filled button.
          main={request?.primary ? <NewRequestButton request={request} /> : undefined}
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
              <MoneyFlow
                steps={flowSteps(workspace, teams, roles, href)}
                note={
                  <Link href={href('/treasury/plan')} className="quiet-link fx-arrow">
                    Optional off-chain plan
                    {planned > 0n && (
                      <> · <CoinAmount value={planned.toString()} unit={unit} /></>
                    )}{' '}
                    <Icon name="arrow" size={14} />
                  </Link>
                }
              />
            )}
            <div className="dash-overview-grid">
              <section className="dashboard-panel overview-panel dash-balance" aria-labelledby="balance-title">
                <PanelHeading id="balance-title" title="Fund balance">
                  <Link href={href('/treasury/map')} className="quiet-link">
                    <MapIcon size={15} /> Open map
                  </Link>
                  <a href={explorerPath(workspace.program.release, realms(workspace.program.release).treasury, workspace.program.id)} className="quiet-link" target="_blank" rel="noreferrer">
                    View on {chainName(workspace.program.release)} <Icon name="external" size={15} />
                  </a>
                </PanelHeading>
                <LedgerOverview
                  balance={workspace.program.balance}
                  reserveFloor={workspace.program.reserveFloor}
                  generalAvailable={hasEarmarks(workspace.program.release) ? workspace.program.general?.balance.available : undefined}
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

            {hasEarmarks(workspace.program.release) && signer && (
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
                      ? `The final ledger is kept on ${chainName(workspace.program.release)}. Transactions still lists every payout.`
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
