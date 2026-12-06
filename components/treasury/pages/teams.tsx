'use client'

import Link from 'next/link'
import { CoinAmount } from '@/components/budget-card'
import { Icon, PolicyTile, policyTile, Status } from '@/components/ui'
import { addPolicy, submitItem } from '@/lib/actions'
import { formatReadableAmount, programAssetUnit } from '@/lib/assets'
import { explorerPath, formatAmount, formatBlocksDuration, hasDynamicLanes, MAX_POLICIES, type PolicyDetails } from '@/lib/budget'
import { Activity } from '../activity'
import { Address } from '../dialog'
import { EmptyState, Skeleton } from '../states'
import { useTreasury, type Team } from '../workspace'
import { closedBudgetNote, NoTeams, PanelHeading, ProgramMeta, ProgramPage, TeamCard, teamBudget } from './common'

export function TeamsPage() {
  const { program, teams, href, signer, sponsorRealm, requestAction } = useTreasury()
  const canAdd = Boolean(program && signer === program.sponsor && !sponsorRealm && hasDynamicLanes(program.release) &&
    program.status === 'draft' && teams.length < MAX_POLICIES)
  return (
    <ProgramPage
      eyebrow={program?.title || (program ? `Program #${program.id}` : undefined)}
      title="Spending teams"
      description="Each team spends from the shared fund under its own approval rule, item cap and period cap. Treasury checks every limit in the same transaction."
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

const submitterRole = { maintenance: 'Coordinator', reimbursements: 'Clerk', optimistic: 'Proposer', custom: 'Submitter' } as const

function memberRows(team: Team, details: PolicyDetails) {
  const rows: { role: string; address: string; note?: string }[] = [
    { role: submitterRole[team.kind], address: details.submitter, note: `Submits ${team.item.toLowerCase()}s` },
  ]
  if (details.guardians) {
    details.guardians.forEach((guardian, index) => rows.push({ role: `Guardian ${index + 1}`, address: guardian, note: 'Can veto during the challenge window' }))
  } else {
    details.reviewers.forEach((reviewer, index) => rows.push(team.kind === 'reimbursements'
      ? { role: 'Finance officer', address: reviewer, note: 'Approves or rejects expenses' }
      : { role: `Reviewer ${index + 1}`, address: reviewer, note: 'Votes on milestones' }))
  }
  return rows
}

export function TeamMembers({ team }: { team: Team }) {
  const { roles, rolesLoading, rolesError, signer, program } = useTreasury()
  const details = roles[team.lane]
  const policy = program && teamBudget(program, team).policy
  if (!details) {
    if (rolesLoading) return <Skeleton label="Reading team members…" />
    if (policy && !policy.registered) {
      return <EmptyState icon="users" title="No members yet."><p>The sponsor assigns this team&apos;s roles before the program opens.</p></EmptyState>
    }
    return <EmptyState icon="users" title="Members could not be read.">{rolesError && <p>{rolesError}</p>}</EmptyState>
  }
  return (
    <>
      <dl className="dash-members">
        {memberRows(team, details).map(({ role, address, note }) => (
          <div key={`${role}:${address}`} className="dash-member" data-you={address === signer || undefined}>
            <dt>
              <strong>{role}</strong>
              {address === signer && <span className="dash-yours">You</span>}
              {note && <small>{note}</small>}
            </dt>
            <dd><Address address={address} copyLabel={`Copy ${role} address`} short /></dd>
          </div>
        ))}
      </dl>
      <p className="dash-rule muted">
        {team.kind === 'maintenance' && details.quorum
          ? `${details.quorum} of ${details.reviewers.length} reviewer votes settle a milestone. A reviewer cannot vote on their own milestone.`
          : team.kind === 'reimbursements'
            ? 'The finance officer decides each expense once and cannot be its recipient.'
            : team.kind === 'optimistic' && details.challengeBlocks
              ? `Proposals settle after a ${formatBlocksDuration(details.challengeBlocks)} challenge window (${formatAmount(details.challengeBlocks)} blocks) unless a guardian vetoes. The proposer cannot pay themselves.`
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
            <EmptyState icon="search" title={`This program has no “${lane}” team.`}>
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
            <Icon name="settings" size={16} /> Team policy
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
        const { policy, open, cap, used, left, share } = teamBudget(current.program, team)
        const readable = (value: string) => (
          <span className="mono" title={`${formatAmount(value)} ${unit}`}>{formatReadableAmount(value, unit)}</span>
        )
        return (
          <div className="dash-stack">
            <div className="dash-team-layout">
              <section className="dashboard-panel dash-budget" data-lane={team.kind} data-tile={policyTile(team.lane, team.kind).color} aria-labelledby="team-budget-title">
                <PanelHeading id="team-budget-title" title={open ? `Period ${formatAmount(current.program.period)} budget` : 'Budget'}>
                  {policy && !policy.registered && <Status tone="amber">Setup needed</Status>}
                  {policy?.path && (
                    <a href={explorerPath(policy.path, current.program.id)} className="quiet-link" target="_blank" rel="noreferrer">
                      Policy on Onyx <Icon name="external" size={15} />
                    </a>
                  )}
                </PanelHeading>
                {open ? (
                  <>
                    <div className="dash-budget-main">
                      <span className="label-mono">Left to commit</span>
                      <CoinAmount value={left} unit={unit} className="dash-budget-left" />
                    </div>
                    <progress className="policy-meter" value={share} max={100} aria-label="Period cap used" />
                  </>
                ) : (
                  <p className="dash-closed-note"><Icon name="lock" size={16} /> {closedBudgetNote(current.program)}</p>
                )}
                <dl className="dash-facts">
                  <div><dt>Period cap</dt><dd>{readable(cap)}</dd></div>
                  {open && <div><dt>Used this period</dt><dd>{readable(used)}</dd></div>}
                  <div><dt>Item cap</dt><dd>{readable(policy?.itemCap ?? '0')}</dd></div>
                  <div><dt>Period length</dt><dd>{formatBlocksDuration(current.program.periodBlocks)}</dd></div>
                  {policy?.pendingCapsETA && policy.pendingCapsETA !== '0' && (
                    <div className="dash-facts-wide">
                      <dt>Queued caps</dt>
                      <dd>
                        <span className="mono">{formatAmount(policy.pendingPeriodCap ?? '0')}</span> period ·{' '}
                        <span className="mono">{formatAmount(policy.pendingItemCap ?? '0')}</span> item, from block{' '}
                        <span className="mono">{formatAmount(policy.pendingCapsETA)}</span>
                      </dd>
                    </div>
                  )}
                </dl>
                <p className="dash-rule muted">
                  {policy?.canBreachFloor
                    ? 'This team can draw on the protected reserve floor, so only the shared balance limits it.'
                    : BigInt(current.program.reserveFloor ?? '0') > 0n
                      ? 'This team cannot touch the protected reserve floor.'
                      : 'Every request also has to fit the shared balance.'}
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
