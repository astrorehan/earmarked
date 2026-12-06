'use client'

import Link from 'next/link'
import { Avatar } from '@/components/avatar'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { addPolicy, submitItem } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { explorerPath, formatAmount, formatBlocksDuration, hasDynamicLanes, MAX_POLICIES, type PolicyDetails } from '@/lib/budget'
import { Activity } from '../activity'
import { Address } from '../dialog'
import { People } from '../flow'
import { EmptyState, Skeleton } from '../states'
import { useTreasury, type Team } from '../workspace'
import { closedBudgetNote, NoTeams, PanelHeading, periodTimeLeft, ProgramMeta, ProgramPage, TeamCard, teamBudget, teamRoom } from './common'

export function TeamsPage() {
  const { program, teams, href, signer, sponsorRealm, requestAction } = useTreasury()
  const canAdd = Boolean(program && signer === program.sponsor && !sponsorRealm && hasDynamicLanes(program.release) &&
    program.status === 'draft' && teams.length < MAX_POLICIES)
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
      ) : undefined}
    >
      {(workspace) => teams.length > 0 ? (
        <div className="dash-team-grid dash-team-grid-wide">
          {teams.map((team) => (
            <TeamCard key={team.lane} team={team} workspace={workspace} href={href(`/treasury/teams/${encodeURIComponent(team.lane)}`)} />
          ))}
        </div>
      ) : <div className="dashboard-panel"><NoTeams /></div>}
    </ProgramPage>
  )
}

function memberRows(team: Team, details: PolicyDetails) {
  const rows: { role: string; address: string; note?: string }[] = [
    { role: 'Requester', address: details.submitter, note: `Asks for money, one ${team.item.toLowerCase()} at a time` },
  ]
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
  const approvers = details.guardians ?? details.reviewers
  const decide = team.kind === 'maintenance'
    ? { title: `${details.quorum ?? 2} of ${approvers.length} approve`, note: 'Nobody approves their own' }
    : team.kind === 'reimbursements'
      ? { title: 'Finance approves', note: 'Once, and never pays themselves' }
      : team.kind === 'optimistic'
        ? { title: 'Guardians may block', note: details.challengeBlocks ? `Within ${formatBlocksDuration(details.challengeBlocks)}` : 'During the review window' }
        : { title: 'The rule decides', note: team.rule }
  return (
    <ol className="team-path" aria-label="How a request moves through this team">
      <li>
        <People addresses={[details.submitter]} size={30} />
        <strong>Asks</strong>
        <small>The requester files it</small>
      </li>
      <li>
        <People addresses={approvers} size={30} />
        <strong>{decide.title}</strong>
        <small>{decide.note}</small>
      </li>
      <li>
        <span className="team-path-payee" aria-hidden><Icon name="wallet" size={16} /></span>
        <strong>Gets paid</strong>
        <small>The payee collects</small>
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
      return <EmptyState icon="users" title="No members yet."><p>The treasurer picks this team&apos;s people before the fund opens.</p></EmptyState>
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
            : team.kind === 'optimistic' && details.challengeBlocks
              ? `A proposal is paid after a ${formatBlocksDuration(details.challengeBlocks)} review window unless a guardian blocks it. The requester cannot pay themselves.`
              : team.rule}
      </p>
    </>
  )
}

export function TeamPage({ lane }: { lane: string }) {
  const { program, teams, workspace, href, openPolicy, address, roles, revision, openItem, openRefund, signer, requestAction } = useTreasury()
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
  const active = program?.status === 'active'
  const submits = Boolean(signer && details?.submitter === signer && active)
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
              <Icon name="plus" size={16} /> New {team.item.toLowerCase()}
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
                  {policy?.path && (
                    <a href={explorerPath(policy.path, current.program.id)} className="quiet-link" target="_blank" rel="noreferrer">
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
                  {policy?.pendingCapsETA && policy.pendingCapsETA !== '0' && (
                    <div className="dash-facts-wide">
                      <dt>Budget change queued</dt>
                      <dd>
                        {readable(policy.pendingPeriodCap ?? '0')} per period · {readable(policy.pendingItemCap ?? '0')} per request
                        <small className="muted" title={`From block ${formatAmount(policy.pendingCapsETA)}`}>
                          {' '}· {BigInt(policy.pendingCapsETA) > BigInt(current.height) && current.height !== '0'
                            ? `takes effect in ${formatBlocksDuration((BigInt(policy.pendingCapsETA) - BigInt(current.height)).toString())}`
                            : 'can take effect now'}
                        </small>
                      </dd>
                    </div>
                  )}
                </dl>
                <p className="dash-rule muted">
                  {policy?.canBreachFloor
                    ? 'This team may use the emergency reserve, so only what the shared fund has left limits it.'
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
