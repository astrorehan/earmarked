import {
  findPolicy,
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

const waitingOn: Record<PolicyKind, string> = {
  maintenance: 'needs approval',
  reimbursements: 'needs the finance approver',
  optimistic: 'is in its review window',
  custom: 'needs a decision',
}

/** How long until a block, as time. Undefined when the height is unknown, empty once the block has passed. */
function untilBlock(target: string, height: string) {
  if (height === '0') return undefined
  const left = BigInt(target) - BigInt(height)
  return left > 0n ? formatBlocksDuration(left.toString()) : ''
}

function whenQueued(target: string, height: string) {
  const left = untilBlock(target, height)
  return left === undefined ? 'Queued' : left ? `Can take effect in ${left}` : 'Can take effect now'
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
        title: `${team.title} needs setting up`,
        detail: 'The treasurer picks who asks and who approves before the fund opens.',
        yours: sponsor,
        team,
        open: 'policy',
      })
    }
    if (policy?.pendingCapsETA && policy.pendingCapsETA !== '0') {
      list.push({
        key: `caps:${team.lane}`,
        tone: 'muted',
        title: `${team.title} budget change is queued`,
        detail: whenQueued(policy.pendingCapsETA, workspace.height),
        yours: sponsor,
        team,
        open: 'policy',
      })
    }
    const laneRoles = roles[team.lane]
    for (const item of activity[team.lane]?.items ?? []) {
      const name = `${team.title} ${team.item.toLowerCase()} #${item.id}`
      const memo = item.memo ? `“${item.memo}” · ` : ''
      if (item.status === 'reserved' && item.canExpire) {
        list.push({
          key: `expire:${team.lane}:${item.id}`,
          tone: 'amber',
          title: `${name} ran out of time`,
          detail: `${memo}Anyone can close it and return the money to the fund.`,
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
          title: `${name} ${waitingOn[team.kind]}`,
          detail: (() => {
            const left = untilBlock(item.deadline, workspace.height)
            return `${memo}${left === undefined ? 'Waiting for a decision' : left ? `${left} left to decide` : 'Time is up'}`
          })(),
          yours: canDecide,
          team,
          item,
          open: 'item',
        })
      } else if (item.status === 'approved' && !item.paid) {
        list.push({
          key: `claim:${team.lane}:${item.id}`,
          tone: 'green',
          title: `${name} is ready to collect`,
          detail: `${memo}Approved. The payee can collect it now.`,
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
      title: 'Leftover money is ready to collect',
      detail: 'The fund closed and set aside what was not spent for the treasurer.',
      yours: Boolean(signer && signer === refund.recipient),
      open: 'refund',
    })
  }
  if (program.pendingFloorETA && program.pendingFloorETA !== '0') {
    list.push({
      key: 'floor',
      tone: 'muted',
      title: 'Emergency reserve change is queued',
      detail: whenQueued(program.pendingFloorETA, workspace.height),
      yours: sponsor,
      open: 'program',
    })
  }
  if (program.status === 'issuance_closed' && program.activeReservations === '0') {
    list.push({
      key: 'finalize',
      tone: 'amber',
      title: 'Ready to finalize',
      detail: 'The fund stopped taking requests and every request is settled. Anyone can finalize it.',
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
  if (workspace.program.sponsor === address) held.push({ role: 'Treasurer' })
  for (const team of teams) {
    const details = roles[team.lane]
    if (!details) continue
    if (details.submitter === address) {
      held.push({ role: 'Requester', team })
    }
    if (details.guardians) {
      details.guardians.forEach((guardian, index) => {
        if (guardian === address) held.push({ role: `Guardian ${index + 1}`, team })
      })
    } else {
      details.reviewers.forEach((reviewer, index) => {
        if (reviewer !== address) return
        held.push({ role: team.kind === 'reimbursements' ? 'Finance approver' : `Approver ${index + 1}`, team })
      })
    }
  }
  return held
}
