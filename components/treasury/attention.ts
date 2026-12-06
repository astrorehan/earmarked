import {
  findPolicy,
  formatAmount,
  formatBlocksDuration,
  type PolicyDetails,
  type PolicyKind,
  type ProgramRoles,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import type { Team } from './workspace'

export type AttentionTone = 'violet' | 'amber' | 'green' | 'muted'

/** Something on the program that is waiting for someone to act. */
export type Attention = {
  key: string
  tone: AttentionTone
  title: string
  detail: string
  /** The connected signer can take the next step. */
  yours: boolean
  team?: Team
  item?: Reservation
  open?: 'item' | 'refund' | 'program' | 'policy'
}

const decision: Record<PolicyKind, string> = {
  maintenance: 'reviewer votes',
  reimbursements: 'the finance officer',
  optimistic: 'the challenge window',
  custom: 'a decision',
}

/** How long until a block, in time first and the exact block after, when the current height is known. */
function untilBlock(target: string, height: string, prefix: string) {
  const left = BigInt(target) - BigInt(height)
  if (height === '0' || left <= 0n) return `${prefix} block ${formatAmount(target)}`
  return `${formatBlocksDuration(left.toString())} left · ${prefix.toLowerCase()} block ${formatAmount(target)}`
}

function deciders(roles?: PolicyDetails) {
  return roles?.guardians ?? roles?.reviewers ?? []
}

/**
 * What the program is waiting on, read from the first page of each team's reservations, the sponsor refund and
 * the governance queue. With a signer, items they can act on come first and are marked as theirs.
 */
export function programAttention(workspace: Workspace, teams: Team[], roles: ProgramRoles, signer?: string): Attention[] {
  const { program, activity, refund } = workspace
  const list: Attention[] = []
  const sponsor = Boolean(signer && signer === program.sponsor)
  for (const team of teams) {
    const policy = findPolicy(program, team.lane)
    if (policy && !policy.registered) {
      list.push({
        key: `setup:${team.lane}`,
        tone: 'amber',
        title: `${team.title} needs setup`,
        detail: 'The sponsor configures its roles before the program opens.',
        yours: sponsor,
        team,
        open: 'policy',
      })
    }
    if (policy?.pendingCapsETA && policy.pendingCapsETA !== '0') {
      list.push({
        key: `caps:${team.lane}`,
        tone: 'muted',
        title: `${team.title} cap change queued`,
        detail: untilBlock(policy.pendingCapsETA, workspace.height, 'Can be executed from'),
        yours: sponsor,
        team,
        open: 'policy',
      })
    }
    const laneRoles = roles[team.lane]
    for (const item of activity[team.lane]?.items ?? []) {
      const name = `${team.title} ${team.item.toLowerCase()} #${item.id}`
      if (item.status === 'reserved' && item.canExpire) {
        list.push({
          key: `expire:${team.lane}:${item.id}`,
          tone: 'amber',
          title: `${name} passed its deadline`,
          detail: 'Any connected wallet can expire the hold and free the funds.',
          yours: Boolean(signer),
          team,
          item,
          open: 'item',
        })
      } else if (item.status === 'reserved') {
        const canDecide = Boolean(signer && deciders(laneRoles).includes(signer) &&
          (team.kind === 'optimistic' || item.recipient !== signer))
        list.push({
          key: `decide:${team.lane}:${item.id}`,
          tone: 'violet',
          title: team.kind === 'optimistic' ? `${name} is in its challenge window` : `${name} awaits ${decision[team.kind]}`,
          detail: untilBlock(item.deadline, workspace.height, 'Held until'),
          yours: canDecide,
          team,
          item,
          open: 'item',
        })
      } else if (item.status === 'approved' && !item.paid) {
        list.push({
          key: `claim:${team.lane}:${item.id}`,
          tone: 'green',
          title: `${name} is ready to withdraw`,
          detail: 'Approved and claimable by the recipient.',
          yours: Boolean(signer && signer === item.recipient),
          team,
          item,
          open: 'item',
        })
      }
    }
  }
  if (refund && !refund.paid) {
    list.push({
      key: 'refund',
      tone: 'green',
      title: 'Sponsor refund is ready to withdraw',
      detail: 'Unspent funds returned to the sponsor when the program closed.',
      yours: Boolean(signer && signer === refund.recipient),
      open: 'refund',
    })
  }
  if (program.pendingFloorETA && program.pendingFloorETA !== '0') {
    list.push({
      key: 'floor',
      tone: 'muted',
      title: 'Reserve floor change queued',
      detail: untilBlock(program.pendingFloorETA, workspace.height, 'Can be executed from'),
      yours: sponsor,
      open: 'program',
    })
  }
  if (program.status === 'issuance_closed' && program.activeReservations === '0') {
    list.push({
      key: 'finalize',
      tone: 'amber',
      title: 'Ready to finalize',
      detail: 'Issuance has closed and every hold is resolved. Any connected wallet can finalize the program.',
      yours: Boolean(signer),
      open: 'program',
    })
  }
  const order: Record<AttentionTone, number> = { violet: 0, amber: 1, green: 2, muted: 3 }
  return list.sort((a, b) => Number(b.yours) - Number(a.yours) || order[a.tone] - order[b.tone])
}

/** Every role the address holds on this program, by team. */
export function rolesOf(address: string, workspace: Workspace, teams: Team[], roles: ProgramRoles) {
  const held: { role: string; team?: Team }[] = []
  if (workspace.program.sponsor === address) held.push({ role: 'Sponsor' })
  for (const team of teams) {
    const details = roles[team.lane]
    if (!details) continue
    if (details.submitter === address) {
      held.push({ role: team.kind === 'maintenance' ? 'Coordinator' : team.kind === 'reimbursements' ? 'Clerk' : team.kind === 'optimistic' ? 'Proposer' : 'Submitter', team })
    }
    if (details.guardians) {
      details.guardians.forEach((guardian, index) => {
        if (guardian === address) held.push({ role: `Guardian ${index + 1}`, team })
      })
    } else {
      details.reviewers.forEach((reviewer, index) => {
        if (reviewer !== address) return
        held.push({ role: team.kind === 'reimbursements' ? 'Finance officer' : `Reviewer ${index + 1}`, team })
      })
    }
  }
  return held
}
