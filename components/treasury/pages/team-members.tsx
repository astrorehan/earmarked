'use client'

import { Avatar } from '@/components/avatar'
import { Icon } from '@/components/ui'
import { CURRENT_RELEASE, type Release, formatBlocksDuration, policyApprovers, type PolicyDetails } from '@/lib/budget'
import { Address } from '../dialog'
import { People } from '../flow'
import { EmptyState, Skeleton } from '../states'
import { useTreasury, type Team } from '../workspace'
import { teamBudget } from './common'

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
function ApprovalPath({ team, details, release }: { team: Team; details: PolicyDetails; release: Release }) {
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
            ? { title: 'Guardians may block', note: details.challengeBlocks ? `Within ${formatBlocksDuration(details.challengeBlocks, release)}` : 'During the review window' }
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
      <ApprovalPath team={team} details={details} release={program?.release ?? CURRENT_RELEASE} />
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
                ? `Anyone on Gno.land can apply (at most ${details.maxOpen ?? 10} open applications at once${details.openApplications ? `, ${details.openApplications.length} open now` : ''}${details.maxHoldBlocks ? `, review window up to ${formatBlocksDuration(details.maxHoldBlocks, program?.release ?? CURRENT_RELEASE)}` : ''}). ${details.quorum ?? 1} of ${details.reviewers.length} reviewers decide; nobody can review their own application.`
                : team.kind === 'optimistic' && details.challengeBlocks
                  ? `Guardians have ${formatBlocksDuration(details.challengeBlocks, program?.release ?? CURRENT_RELEASE)} to block a proposal. If nobody does, anyone can finalize it and the payee can collect. The requester cannot pay themselves.`
                  : team.kind === 'stipends'
                    ? `An approver proposes a recurring payment and ${details.quorum ?? 1} of ${details.reviewers.length} approvers agree to it once; nobody votes on a schedule that pays them. Each payment then comes due on its own, anyone can run it, and it still has to fit this team's limits. An approver or the treasurer can stop a schedule.`
                    : team.rule}
      </p>
    </>
  )
}
