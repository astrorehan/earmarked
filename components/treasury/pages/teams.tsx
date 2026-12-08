'use client'

import Link from 'next/link'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import {
  addPolicy,
  cancelPendingPolicy,
  canTeamAcceptRequests,
  executeAddPolicy,
  policyExplorerSuffix,
  queueAddPolicy,
  submitItem,
} from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import {
  explorerPath,
  formatAmount,
  formatBlocksDuration,
  hasDynamicLanes,
  hasEarmarks,
  MAX_POLICIES,
  policyApprovers,
  policyInfo,
  type PolicyDetails,
} from '@/lib/budget'
import { Activity } from '../activity'
import { StipendSchedules } from '../details'
import { Address } from '../dialog'
import { PolicyTags, TeamEarmarkSummary } from '../earmarks'
import { People } from '../flow'
import { EmptyState, Skeleton } from '../states'
import { useTreasury, type Team } from '../workspace'
import { closedBudgetNote, NoTeams, PanelHeading, periodTimeLeft, ProgramMeta, ProgramPage, TeamCard, teamBudget, teamRoom } from './common'

export function TeamsPage() {
  const { program, teams, href, signer, sponsorRealm, requestAction } = useTreasury()
  const sponsor = Boolean(program && signer === program.sponsor && !sponsorRealm)
  const pending = program?.pendingPolicies ?? []
  const canAdd = Boolean(sponsor && program && hasDynamicLanes(program.release) &&
    program.status === 'draft' && teams.length < MAX_POLICIES)
  const canQueueAdd = Boolean(sponsor && program && hasEarmarks(program.release) &&
    program.status === 'active' && (teams.length + pending.length) < MAX_POLICIES)
  return (
    <ProgramPage
      eyebrow={program?.title || (program ? `Fund #${program.id}` : undefined)}
      title="Spending teams"
      description="Each team spends from the shared fund with its own budget, its own limit per request and its own way of approving. Onyx checks every limit before any money moves."
      meta={<ProgramMeta />}
      actions={canAdd && program ? (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={() => requestAction(addPolicy(program))}>
          <Icon name="plus" size={16} /> Add a team
        </button>
      ) : canQueueAdd && program ? (
        <button type="button" className="button button-small" aria-haspopup="dialog" onClick={() => requestAction(queueAddPolicy(program))}>
          <Icon name="plus" size={16} /> {program.govDelay === '0' ? 'Add a team' : 'Queue a team'}
        </button>
      ) : undefined}
    >
      {(workspace) => {
        const queued = workspace.program.pendingPolicies ?? []
        const unit = programAssetUnit(workspace.program)
        return (
          <div className="dash-stack">
            {teams.length > 0 ? (
              <div className="dash-team-grid dash-team-grid-wide">
                {teams.map((team) => (
                  <TeamCard key={team.lane} team={team} workspace={workspace} href={href(`/treasury/teams/${encodeURIComponent(team.lane)}`)} />
                ))}
              </div>
            ) : <div className="dashboard-panel"><NoTeams /></div>}
            {queued.length > 0 && (
              <section className="dashboard-panel" aria-labelledby="queued-teams-title">
                <PanelHeading id="queued-teams-title" title="Queued teams" />
                <ul className="stake-list">
                  {queued.map((entry) => {
                    const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(entry.eta)
                    return (
                      <li key={entry.lane} className="stake-row">
                        <div className="stake-head">
                          <strong>{policyInfo(entry.lane).title}</strong>
                          <Status tone={ready ? 'green' : 'amber'}>
                            {ready ? 'Ready to add' : `Block ${formatAmount(entry.eta)}`}
                          </Status>
                        </div>
                        <p className="muted">
                          {formatReadableAmount(entry.periodCap, unit)} per period · {formatReadableAmount(entry.itemCap, unit)} per request
                          {entry.canBreachFloor ? ' · may use emergency reserve' : ''}
                        </p>
                        <div className="dialog-shortcuts">
                          {ready && signer && workspace.program.status === 'active' && (
                            <button
                              type="button"
                              className="button button-small"
                              aria-haspopup="dialog"
                              onClick={() => requestAction(executeAddPolicy(workspace.program, entry.lane))}
                            >
                              Add team now
                            </button>
                          )}
                          {sponsor && (
                            <button
                              type="button"
                              className="quiet-link"
                              aria-haspopup="dialog"
                              onClick={() => requestAction(cancelPendingPolicy(workspace.program, entry.lane))}
                            >
                              Cancel queued team
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>
        )
      }}
    </ProgramPage>
  )
}

function memberRows(team: Team, details: PolicyDetails) {
  if (team.kind === 'stipends') {
    return details.reviewers.map((approver, index) => ({
      role: `Approver ${index + 1}`,
      address: approver,
      note: 'Proposes recurring payments and votes once on each schedule',
    }))
  }
  if (team.kind === 'open_grants') {
    return details.reviewers.map((reviewer, index) => ({
      role: `Reviewer ${index + 1}`,
      address: reviewer,
      note: 'Votes to approve in full or in part, or reject applications',
    }))
  }
  const rows: { role: string; address: string; note?: string }[] = [
    { role: 'Requester', address: details.submitter, note: `Asks for money, one ${team.item.toLowerCase()} at a time` },
  ]
  if (team.kind === 'escalation') {
    if (details.pettyApprover) {
      rows.push({ role: 'Petty approver', address: details.pettyApprover, note: 'Decides Tier 1 (petty) requests' })
    }
    if (details.financeOfficer) {
      rows.push({ role: 'Finance approver', address: details.financeOfficer, note: 'Decides Tier 2 and votes with reviewers on Tier 3' })
    }
    details.reviewers.forEach((reviewer, index) =>
      rows.push({ role: `Reviewer ${index + 1}`, address: reviewer, note: 'Votes on Tier 3 (major) requests' }))
    return rows
  }
  if (details.guardians) {
    details.guardians.forEach((guardian, index) => rows.push({ role: `Guardian ${index + 1}`, address: guardian, note: 'Can block a request during its review window' }))
  } else {
    details.reviewers.forEach((reviewer, index) => rows.push(team.kind === 'reimbursements'
      ? { role: 'Finance approver', address: reviewer, note: 'Approves or turns down each expense' }
      : { role: `Approver ${index + 1}`, address: reviewer, note: 'Approves milestones together with the others' }))
  }
  return rows
}

/** Who moves a request through this team: the requester, the people who approve or may block it, then the payee. */
function ApprovalPath({ team, details }: { team: Team; details: PolicyDetails }) {
  const approvers = policyApprovers(details)
  const decide = team.kind === 'maintenance'
    ? { title: `${details.quorum ?? 2} of ${details.reviewers.length} approve`, note: 'Nobody approves their own' }
    : team.kind === 'reimbursements'
      ? { title: 'Finance approves', note: 'Once, and never pays themselves' }
      : team.kind === 'escalation'
        ? { title: '3-tier matrix', note: 'Tier set by period exposure' }
        : team.kind === 'open_grants'
          ? { title: `${details.quorum ?? 1} of ${details.reviewers.length} review`, note: 'Approve full/partial or reject; no self-review' }
          : team.kind === 'stipends'
            ? { title: `${details.quorum ?? 1} of ${details.reviewers.length} agree once`, note: 'Per schedule; nobody votes on their own pay' }
            : team.kind === 'optimistic'
            ? { title: 'Guardians may block', note: details.challengeBlocks ? `Within ${formatBlocksDuration(details.challengeBlocks)}` : 'During the review window' }
            : { title: 'The rule decides', note: team.rule }
  return (
    <ol className="team-path" aria-label="How a request moves through this team">
      <li>
        {team.kind === 'open_grants'
          ? <span className="team-path-payee" aria-hidden><Icon name="globe" size={16} /></span>
          : <People addresses={team.kind === 'stipends' ? details.reviewers : [details.submitter]} size={30} />}
        <strong>{team.kind === 'open_grants' ? 'Anyone applies' : team.kind === 'stipends' ? 'Proposes a schedule' : 'Asks'}</strong>
        <small>
          {team.kind === 'open_grants'
            ? 'One open application per wallet'
            : team.kind === 'stipends' ? 'An approver sets payee, amount and interval' : 'The requester files it'}
        </small>
      </li>
      <li>
        <People addresses={approvers} size={30} />
        <strong>{decide.title}</strong>
        <small>{decide.note}</small>
      </li>
      <li>
        <span className="team-path-payee" aria-hidden><Icon name="wallet" size={16} /></span>
        <strong>{team.kind === 'stipends' ? 'Paid on schedule' : 'Gets paid'}</strong>
        <small>
          {team.kind === 'open_grants'
            ? 'The applicant collects'
            : team.kind === 'stipends' ? 'Anyone runs a due payment; the payee collects' : 'The payee collects'}
        </small>
      </li>
    </ol>
  )
}

export function TeamMembers({ team }: { team: Team }) {
  const { roles, rolesLoading, rolesError, signer, program } = useTreasury()
  const details = roles[team.lane]
  const policy = program && teamBudget(program, team).policy
  if (!details) {
    if (rolesLoading) return <Skeleton label="Reading team members…" />
    if (policy && !policy.registered) {
      return (
        <EmptyState icon="users" title="No members yet.">
          <p>
            {program?.status === 'active'
              ? 'The treasurer picks this team’s people before it can take requests.'
              : 'The treasurer picks this team’s people before the fund opens.'}
          </p>
        </EmptyState>
      )
    }
    return <EmptyState icon="users" title="Members could not be read.">{rolesError && <p>{rolesError}</p>}</EmptyState>
  }
  return (
    <>
      <ApprovalPath team={team} details={details} />
      <dl className="dash-members">
        {memberRows(team, details).map(({ role, address, note }) => (
          <div key={`${role}:${address}`} className="dash-member" data-you={address === signer || undefined}>
            <dt>
              <Avatar address={address} size={30} />
              <span className="dash-member-role">
                <strong>{role}</strong>
                {address === signer && <span className="dash-yours">You</span>}
                {note && <small>{note}</small>}
              </span>
            </dt>
            <dd><Address address={address} copyLabel={`Copy ${role} address`} short /></dd>
          </div>
        ))}
      </dl>
      <p className="dash-rule muted">
        {team.kind === 'maintenance' && details.quorum
          ? `${details.quorum} of ${details.reviewers.length} approvers must say yes before a milestone is paid. Nobody can approve a milestone that pays them.`
          : team.kind === 'reimbursements'
            ? 'The finance approver decides each expense once and can never be the one it pays.'
            : team.kind === 'escalation' && details.limits
              ? `Who approves depends on the payee's total this period: the petty approver for small amounts, the finance approver above that, and finance plus ${details.quorum ?? 2} of ${details.reviewers.length} reviewers for the largest. Nobody can approve a request that pays them.`
              : team.kind === 'open_grants'
                ? `Anyone on Gno.land can apply (at most ${details.maxOpen ?? 10} open applications at once${details.openApplications ? `, ${details.openApplications.length} open now` : ''}${details.maxHoldBlocks ? `, review window up to ${formatBlocksDuration(details.maxHoldBlocks)}` : ''}). ${details.quorum ?? 1} of ${details.reviewers.length} reviewers decide; nobody can review their own application.`
                : team.kind === 'optimistic' && details.challengeBlocks
                  ? `Guardians have ${formatBlocksDuration(details.challengeBlocks)} to block a proposal. If nobody does, anyone can finalize it and the payee can collect. The requester cannot pay themselves.`
                  : team.kind === 'stipends'
                    ? `An approver proposes a recurring payment and ${details.quorum ?? 1} of ${details.reviewers.length} approvers agree to it once; nobody votes on a schedule that pays them. Each payment then comes due on its own, anyone can run it, and it still has to fit this team's limits. An approver or the treasurer can stop a schedule.`
                    : team.rule}
      </p>
    </>
  )
}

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
                    <a href={explorerPath(policy.path, policyExplorerSuffix(current.program, policy, team.lane))} className="quiet-link" target="_blank" rel="noreferrer">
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
                    <dd>{formatBlocksDuration(current.program.periodBlocks)}{open && timeLeft ? <small className="muted"> · this one ends in {timeLeft}</small> : null}</dd>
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
                              ? `can be applied in ${formatBlocksDuration((BigInt(policy.pendingCapsETA) - BigInt(current.height)).toString())}`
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
