'use client'

import Link from 'next/link'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { canTeamAcceptRequests, policyExplorerSuffix, submitItem } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { explorerPath, formatAmount, formatBlocksDuration, hasEarmarks } from '@/lib/budget'
import { Activity } from '../activity'
import { PolicyTags, TeamEarmarkSummary } from '../earmarks'
import { EmptyState } from '../states'
import { StipendSchedules } from '../stipend-schedules'
import { useTreasury, type Team } from '../workspace'
import { closedBudgetNote, PanelHeading, periodTimeLeft, ProgramMeta, ProgramPage, teamBudget, teamRoom } from './common'
import { TeamMembers } from './team-members'

export function TeamPage({ lane }: { lane: string }) {
  const { program, teams, workspace, href, openPolicy, address, roles, revision, openItem, openRefund, signer, sponsorRealm, requestAction } = useTreasury()
  const team = teams.find((entry) => entry.lane === lane)
  if (program && !team) {
    return (
      <ProgramPage eyebrow="Teams" title="Team not found">
        {() => (
          <div className="dashboard-panel">
            <EmptyState icon="search" title={`This fund has no “${lane}” team.`}>
              <Link href={href('/treasury/teams')} className="quiet-link fx-arrow">See all teams <Icon name="arrow" size={15} /></Link>
            </EmptyState>
          </div>
        )}
      </ProgramPage>
    )
  }
  const details = team ? roles[team.lane] : undefined
  const policyObj = program && team ? teamBudget(program, team).policy : undefined
  const active = program?.status === 'active'
  const submits = Boolean(
    program && team &&
    (team.kind === 'open_grants' || (signer && details?.submitter === signer) ||
      (team.kind === 'stipends' && signer && details?.reviewers.includes(signer) && !details.schedulesPruned)) &&
    canTeamAcceptRequests(program, policyObj, team.kind),
  )
  return (
    <ProgramPage
      eyebrow={team ? <>Team · {team.rule}</> : 'Team'}
      title={team ? <span className="dash-team-title"><PolicyTile lane={team.lane} kind={team.kind} />{team.title}</span> : 'Team'}
      meta={<ProgramMeta />}
      actions={team && (
        <>
          {active && (
            <Link href={href('/treasury/check', { checkLane: team.lane })} className="button button-outline button-small">
              <Icon name="fileCheck" size={16} /> Check a spend
            </Link>
          )}
          <button type="button" className="button button-outline button-small" aria-haspopup="dialog" onClick={() => openPolicy(team.lane)}>
            <Icon name="settings" size={16} /> Team rules
          </button>
          {submits && program && details && (
            <button type="button" className="button button-small" aria-haspopup="dialog" onClick={() => requestAction(submitItem(program, team.lane, details))}>
              <Icon name="plus" size={16} />{' '}
              {team.kind === 'open_grants' ? 'Apply for a grant' : team.kind === 'stipends' ? 'Propose a recurring payment' : `New ${team.item.toLowerCase()}`}
            </button>
          )}
        </>
      )}
    >
      {(current) => {
        if (!team || !workspace) return null
        const unit = programAssetUnit(current.program)
        const { policy, open, cap, used, share } = teamBudget(current.program, team)
        const room = policy ? teamRoom(current.program, policy) : undefined
        const timeLeft = periodTimeLeft(current.program, current.height)
        const readable = (value: string) => (
          <span className="mono" title={`${formatAmount(value)} ${unit}`}>{formatReadableAmount(value, unit)}</span>
        )
        return (
          <div className="dash-stack">
            <div className="dash-team-layout">
              <section className="dashboard-panel dash-budget" data-lane={team.kind} data-tile={policyTile(team.lane, team.kind).color} aria-labelledby="team-budget-title">
                <PanelHeading id="team-budget-title" title={open ? "This period's budget" : 'Budget'}>
                  {policy && !policy.registered && <Status tone="amber">Needs setting up</Status>}
                  {policy && <PolicyTags policy={policy} height={current.height} status={current.program.status} release={current.program.release} />}
                  {policy?.path && (
                    <a href={explorerPath(current.program.release, policy.path, policyExplorerSuffix(current.program, policy, team.lane))} className="quiet-link" target="_blank" rel="noreferrer">
                      Rules on Onyx <Icon name="external" size={15} />
                    </a>
                  )}
                </PanelHeading>
                {open ? (
                  <>
                    <div className="dash-budget-main">
                      <span className="label-mono">Can ask for now</span>
                      <CoinAmount value={room?.max ?? '0'} unit={unit} className="dash-budget-left" />
                      {room && <small className="dash-team-why" data-limited={room.limit !== 'period_cap' || undefined}>{room.note}</small>}
                    </div>
                    <progress className="policy-meter" value={share} max={100} aria-label="Share of this period's budget already used" />
                  </>
                ) : (
                  <p className="dash-closed-note"><Icon name="lock" size={16} /> {closedBudgetNote(current.program)}</p>
                )}
                <dl className="dash-facts">
                  <div><dt>Budget per period</dt><dd>{readable(cap)}</dd></div>
                  {open && <div><dt>Used this period</dt><dd>{readable(used)}</dd></div>}
                  <div><dt>Limit per request</dt><dd>{readable(policy?.itemCap ?? '0')}</dd></div>
                  <div>
                    <dt>Each period lasts</dt>
                    <dd>{formatBlocksDuration(current.program.periodBlocks, current.program.release)}{open && timeLeft ? <small className="muted"> · this one ends in {timeLeft}</small> : null}</dd>
                  </div>
                  {current.program.status === 'active' && policy?.pendingCapsETA && policy.pendingCapsETA !== '0' && (
                    <div className="dash-facts-wide">
                      <dt>Budget change queued</dt>
                      <dd>
                        {readable(policy.pendingPeriodCap ?? '0')} per period · {readable(policy.pendingItemCap ?? '0')} per request
                        <small className="muted" title={`From block ${formatAmount(policy.pendingCapsETA)}`}>
                          {' '}· {current.height === '0'
                            ? `from block ${formatAmount(policy.pendingCapsETA)}`
                            : BigInt(policy.pendingCapsETA) > BigInt(current.height)
                              ? `can be applied in ${formatBlocksDuration((BigInt(policy.pendingCapsETA) - BigInt(current.height)).toString(), current.program.release)}`
                              : 'ready to apply now'}
                          {hasEarmarks(current.program.release) && '. The team is paused until it is applied or canceled.'}
                        </small>
                      </dd>
                    </div>
                  )}
                </dl>
                <p className="dash-rule muted">
                  {policy?.canBreachFloor
                    ? 'This team may dip into the emergency reserve. Its own budget and request limit still apply.'
                    : BigInt(current.program.reserveFloor ?? '0') > 0n
                      ? 'This team cannot touch the emergency reserve.'
                      : 'Every request also has to fit what the shared fund has left.'}
                </p>
              </section>
              <section className="dashboard-panel" aria-labelledby="team-members-title">
                <PanelHeading id="team-members-title" title="Members" />
                <TeamMembers team={team} />
              </section>
            </div>
            {team.kind === 'escalation' && details?.limits && (
              <section className="dashboard-panel" aria-labelledby="escalation-matrix-title">
                <PanelHeading id="escalation-matrix-title" title="Approval matrix" />
                <table className="matrix-table">
                  <thead>
                    <tr>
                      <th>Tier</th>
                      <th>Period exposure</th>
                      <th>Who must approve</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Tier 1 · Petty</strong></td>
                      <td className="mono">Up to {formatReadableAmount(details.limits.pettyLimit, unit)}</td>
                      <td>Petty approver</td>
                    </tr>
                    <tr>
                      <td><strong>Tier 2 · Standard</strong></td>
                      <td className="mono">Up to {formatReadableAmount(details.limits.standardLimit, unit)}</td>
                      <td>Finance approver</td>
                    </tr>
                    <tr>
                      <td><strong>Tier 3 · Major</strong></td>
                      <td className="mono">Over {formatReadableAmount(details.limits.standardLimit, unit)}</td>
                      <td>Finance approver and {details.quorum ?? 2} of {details.reviewers.length} reviewers</td>
                    </tr>
                  </tbody>
                </table>
                <p className="dash-rule muted">
                  Anti-splitting rule: open and approved requests to the same payee in the current period add up to their period exposure. Splitting one large payout into several smaller requests still triggers the higher tier.
                </p>
                {details.limits.pendingETA !== '0' && (
                  <p className="dash-rule muted">
                    Queued limits change (block {formatAmount(details.limits.pendingETA)}): Tier 1 up to{' '}
                    <span className="mono">{formatReadableAmount(details.limits.pendingPetty, unit)}</span>, Tier 2 up to{' '}
                    <span className="mono">{formatReadableAmount(details.limits.pendingStandard, unit)}</span>.
                    {details.limits.pendingBy && details.limits.pendingBy !== current.program.sponsor && (
                      <> It was queued by a previous treasurer, so it can't take effect. The current treasurer can cancel it or queue new limits.</>
                    )}
                  </p>
                )}
              </section>
            )}
            {team.kind === 'stipends' && details && policy?.registered && (
              <section className="dashboard-panel" aria-labelledby="team-schedules-title">
                <PanelHeading id="team-schedules-title" title="Recurring payments" />
                <StipendSchedules
                  program={current.program}
                  lane={team.lane}
                  details={details}
                  height={current.height}
                  address={signer}
                  sponsor={Boolean(signer && signer === current.program.sponsor && !sponsorRealm)}
                  onAction={requestAction}
                  heading={false}
                />
              </section>
            )}
            {policy && (
              <TeamEarmarkSummary
                program={current.program}
                policy={policy}
                height={current.height}
                signer={signer}
                href={href}
                onAction={requestAction}
              />
            )}
            <section className="dashboard-panel activity-section" aria-labelledby="team-requests-title">
              <PanelHeading id="team-requests-title" title="Requests" />
              <Activity
                key={`${current.program.release}:${current.program.id}:${team.lane}`}
                workspace={current}
                revision={revision}
                address={address}
                initialLane={team.lane}
                lockLane
                policy={roles}
                onItem={openItem}
                onRefund={openRefund}
                onPolicy={openPolicy}
              />
            </section>
          </div>
        )
      }}
    </ProgramPage>
  )
}
