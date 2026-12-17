import {
  findPolicy,
  formatAmount,
  formatBlocksDuration,
  hasEarmarks,
  isExitWindowOpen,
  isMainnet,
  isSettleReady,
  hasMultiAsset,
  networkOf,
  policyApprovers,
  policyInfo,
  TESTNET_RELEASE,
  type ItemDetails,
  type PolicyDetails,
  type PolicyKind,
  type ProgramRoles,
  type Release,
  type Reservation,
  type Workspace,
} from '@/lib/budget'
import { evaluateReviewEligibility } from '@/lib/review-eligibility'
import type { ProgramFailure, Team } from './workspace'

export type OnyxStatusState = {
  tone: 'green' | 'amber' | 'red'
  label: string
  title: string
}

/** Derives the workspace header's chain status pill from the fund read's failure/error state. */
export function onyxStatusPill({
  failure,
  error,
  hasProgram,
  height,
  release = TESTNET_RELEASE,
}: {
  failure?: ProgramFailure
  error?: string
  hasProgram: boolean
  height?: string
  release?: Release
}): OnyxStatusState {
  const chain = networkOf(release).short
  if (failure === 'unavailable') {
    return {
      tone: 'red',
      label: `${chain} unavailable`,
      title: error ?? `${chain} is temporarily unavailable.`,
    }
  }
  if (hasProgram && error) {
    return {
      tone: 'amber',
      label: `${chain} is slow`,
      title: height && height !== '0'
        ? `${chain} did not answer the last refresh. Showing block ${formatAmount(height)}.`
        : `${chain} did not answer the last refresh.`,
    }
  }
  const place = isMainnet(release) ? 'Gno.land mainnet' : 'Onyx testnet'
  return {
    tone: 'green',
    label: `Live on ${chain}`,
    title: height && height !== '0'
      ? `Read from ${place} at block ${formatAmount(height)}`
      : place,
  }
}

export function isOpenGrantsFund(teams: Pick<Team, 'kind'>[]) {
  return teams.length > 0 && teams.every((team) => team.kind === 'open_grants')
}

export type AttentionTone = 'violet' | 'amber' | 'green' | 'muted'

/** Something on the program that is waiting for someone to act. */
export type Attention = {
  key: string
  tone: AttentionTone
  title: string
  detail: string
  /** The connected signer's own address or role is needed for the next step. */
  yours: boolean
  /** Permissionless keeper duty that any wallet can run (settle, expire, deadlock, ready queued changes, finalize). */
  anyone?: boolean
  team?: Team
  item?: Reservation
  open?: 'item' | 'refund' | 'program' | 'policy'
}

export type ItemDetailsLookup =
  | ReadonlyMap<string, ItemDetails>
  | Partial<Record<string, ItemDetails>>

function lookupItemDetails(
  itemDetails: ItemDetailsLookup | undefined,
  lane: string,
  id: string,
): ItemDetails | undefined {
  if (!itemDetails) return undefined
  const key = `${lane}:${id}`
  return itemDetails instanceof Map ? itemDetails.get(key) : (itemDetails as Partial<Record<string, ItemDetails>>)[key]
}

/** Splits attention entries into personal items ("Needs you"), permissionless duties ("Anyone can do this"), and others. */
export function partitionAttention(items: Attention[]): {
  yours: Attention[]
  anyone: Attention[]
  other: Attention[]
} {
  const yours: Attention[] = []
  const anyone: Attention[] = []
  const other: Attention[] = []
  for (const item of items) {
    if (item.yours) yours.push(item)
    else if (item.anyone) anyone.push(item)
    else other.push(item)
  }
  return { yours, anyone, other }
}

const waitingOn: Record<PolicyKind, string> = {
  maintenance: 'needs approval',
  reimbursements: 'needs the finance approver',
  optimistic: 'pays out unless a guardian blocks it',
  escalation: 'needs tier approval',
  open_grants: 'needs committee review',
  stipends: 'paid by its schedule',
  custom: 'needs a decision',
}

/** How long until a block, as time. Undefined when the height is unknown, empty once the block has passed. */
function untilBlock(target: string, height: string, release: Release) {
  if (height === '0') return undefined
  const left = BigInt(target) - BigInt(height)
  return left > 0n ? formatBlocksDuration(left.toString(), release) : ''
}

function whenQueued(target: string, height: string, release: Release) {
  const left = untilBlock(target, height, release)
  return left === undefined ? 'Queued' : left ? `Can take effect in ${left}` : 'Can take effect now'
}

/**
 * What the program is waiting on, read from each team's reservations, the sponsor refund and
 * the governance queue. Personal items (`yours: true`) are strictly separated from permissionless
 * keeper duties (`anyone: true`). When `itemDetails` is omitted, review items are never marked
 * `yours` unless eligibility is known without vote state (optimistic guardians during the review window).
 */
export function programAttention(
  workspace: Workspace,
  teams: Team[],
  roles: ProgramRoles,
  signer?: string,
  itemDetails?: ItemDetailsLookup,
): Attention[] {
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
        anyone: false,
        team,
        open: 'policy',
      })
    }
    if (program.status === 'active' && !policy?.retired && policy?.pendingCapsETA && policy.pendingCapsETA !== '0') {
      const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(policy.pendingCapsETA)
      if (hasEarmarks(program.release)) {
        list.push({
          key: `caps:${team.lane}`,
          tone: 'amber',
          title: ready
            ? `${team.title} is paused for a ready budget change`
            : `${team.title} is paused for a queued budget change`,
          detail: ready
            ? 'New requests and earmarked deposits are paused. Anyone can apply the new limits to unpause this team, or the treasurer can cancel them.'
            : `${whenQueued(policy.pendingCapsETA, workspace.height, program.release)}. New requests and earmarked deposits are paused while earmark donors can exit.`,
          yours: ready ? false : sponsor,
          anyone: ready,
          team,
          open: 'policy',
        })
      } else {
        list.push({
          key: `caps:${team.lane}`,
          tone: ready ? 'amber' : 'muted',
          title: `${team.title} budget change is queued`,
          detail: whenQueued(policy.pendingCapsETA, workspace.height, program.release),
          yours: ready ? false : sponsor,
          anyone: ready,
          team,
          open: 'policy',
        })
      }
    }
    if (
      (program.status === 'active' || program.status === 'issuance_closed') &&
      policy?.frozen &&
      policy.pendingUnfreezeETA &&
      policy.pendingUnfreezeETA !== '0'
    ) {
      const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(policy.pendingUnfreezeETA)
      const permissionless = hasEarmarks(program.release)
      list.push({
        key: `unfreeze:${team.lane}`,
        tone: ready ? 'amber' : 'muted',
        title: `${team.title} unfreeze is queued`,
        detail: whenQueued(policy.pendingUnfreezeETA, workspace.height, program.release),
        yours: ready && permissionless ? false : sponsor,
        anyone: ready && permissionless,
        team,
        open: 'policy',
      })
    }
    const laneRoles = roles[team.lane]
    if (team.kind === 'stipends' && laneRoles?.schedules && policy?.registered) {
      const paused = policy.frozen || policy.retired || (hasEarmarks(program.release) && isExitWindowOpen(policy, program.status))
      for (const schedule of laneRoles.schedules) {
        const memo = schedule.memo ? `“${schedule.memo}” · ` : ''
        if (schedule.status === 'active' && schedule.dueNow && program.status === 'active' && !paused) {
          list.push({
            key: `pay-due:${team.lane}:${schedule.id}`,
            tone: 'amber',
            title: `${team.title} schedule #${schedule.id}: payment ${BigInt(schedule.paidCount) + 1n} of ${schedule.totalPayments} is due`,
            detail: `${memo}Anyone can run it now; the payee then collects it.`,
            yours: false,
            anyone: true,
            team,
            open: 'policy',
          })
        }
        if (schedule.status === 'pending' && program.status === 'active' && signer) {
          const seat = laneRoles.reviewers.indexOf(signer)
          const canVote = seat >= 0 && signer !== schedule.recipient && schedule.votes[seat] === '' && !schedule.voters.includes(signer)
          if (canVote) {
            list.push({
              key: `schedule-vote:${team.lane}:${schedule.id}`,
              tone: 'violet',
              title: `${team.title} schedule #${schedule.id} needs your vote`,
              detail: `${memo}A recurring payment is waiting for approvers to agree.`,
              yours: true,
              anyone: false,
              team,
              open: 'policy',
            })
          }
        }
      }
    }
    for (const item of activity[team.lane]?.items ?? []) {
      const name = `${team.title} ${team.item.toLowerCase()} #${item.id}`
      const memo = item.memo ? `“${item.memo}” · ` : ''
      if (item.status === 'reserved' && item.canExpire) {
        list.push({
          key: `expire:${team.lane}:${item.id}`,
          tone: 'amber',
          title: `${name} ran out of time`,
          detail: `${memo}Anyone can close it and return the money to the fund.`,
          yours: false,
          anyone: true,
          team,
          item,
          open: 'item',
        })
      } else if (team.kind === 'optimistic' && isSettleReady(item, workspace.height) && policy?.frozen) {
        // Finalizing is blocked while the team is frozen; the unfreeze entry above says what unblocks it.
        list.push({
          key: `settle-frozen:${team.lane}:${item.id}`,
          tone: 'muted',
          title: `${name} is waiting for the unfreeze`,
          detail: `${memo}No guardian blocked it, but nobody can finalize it while ${team.title} is frozen.`,
          yours: false,
          anyone: false,
          team,
          item,
          open: 'item',
        })
      } else if (team.kind === 'optimistic' && isSettleReady(item, workspace.height)) {
        list.push({
          key: `settle:${team.lane}:${item.id}`,
          tone: 'amber',
          title: `${name} is ready to finalize`,
          detail: `${memo}No guardian blocked it in the review window. Anyone can finalize it now${(() => {
            const left = untilBlock(item.deadline, workspace.height, program.release)
            return left ? `, within ${left}.` : '.'
          })()}`,
          yours: false,
          anyone: true,
          team,
          item,
          open: 'item',
        })
      } else if (item.status === 'reserved') {
        const details = lookupItemDetails(itemDetails, team.lane, item.id)
        const eligibility = details
          ? evaluateReviewEligibility({
              release: program.release,
              kind: team.kind,
              policy,
              roles: laneRoles,
              item,
              details: details.challengeEnd || !item.challengeEnd
                ? details
                : { ...details, challengeEnd: item.challengeEnd },
              address: signer,
              height: workspace.height,
            })
          : undefined
        if (eligibility?.deadlocked) {
          list.push({
            key: `deadlock:${team.lane}:${item.id}`,
            tone: 'amber',
            title: `${name} is deadlocked`,
            detail: `${memo}Remaining reviewers can no longer reach quorum. Anyone can release the funds back to the treasury.`,
            yours: false,
            anyone: true,
            team,
            item,
            open: 'item',
          })
          continue
        }
        const canDecide = eligibility
          ? team.kind === 'optimistic'
            ? eligibility.canVeto
            : eligibility.canReview
          : team.kind === 'optimistic'
            ? Boolean(
                signer &&
                  laneRoles?.guardians?.includes(signer) &&
                  !isSettleReady(item, workspace.height),
              )
            : false
        list.push({
          key: `decide:${team.lane}:${item.id}`,
          tone: 'violet',
          title: `${name} ${waitingOn[team.kind]}`,
          detail: (() => {
            const left = untilBlock(item.deadline, workspace.height, program.release)
            if (team.kind === 'optimistic') {
              // With the review window's end known, say how long guardians have; otherwise say what holds in both phases.
              const review = item.challengeEnd ? untilBlock(item.challengeEnd, workspace.height, program.release) : undefined
              if (review) return `${memo}Guardians can block it for ${review}. Then anyone can finalize it.`
              const time = left === undefined ? '' : left ? ` ${left} left.` : ' Time is up.'
              return `${memo}Guardians can block it during the review window. After that, anyone can finalize it.${time}`
            }
            return `${memo}${left === undefined ? 'Waiting for a decision' : left ? `${left} left to decide` : 'Time is up'}`
          })(),
          yours: canDecide,
          anyone: false,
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
          anyone: false,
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
      anyone: false,
      open: 'refund',
    })
  }
  if (program.pendingSponsor) {
    list.push({
      key: 'sponsor-transfer',
      tone: 'violet',
      title: 'Treasurer transfer is waiting to be accepted',
      detail: 'The incoming treasurer can accept the role in fund settings.',
      yours: Boolean(signer && signer === program.pendingSponsor),
      anyone: false,
      open: 'program',
    })
  }
  if (program.status === 'active' && program.pendingFloorETA && program.pendingFloorETA !== '0') {
    const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(program.pendingFloorETA)
    const permissionless = hasMultiAsset(program.release)
    list.push({
      key: 'floor',
      tone: ready ? 'amber' : 'muted',
      title: 'Reserve floor change is queued',
      detail: whenQueued(program.pendingFloorETA, workspace.height, program.release),
      yours: ready && permissionless ? false : sponsor,
      anyone: ready && permissionless,
      open: 'program',
    })
  }
  if (program.status === 'active') {
    const permissionless = hasEarmarks(program.release)
    for (const queued of program.pendingPolicies ?? []) {
      const ready = workspace.height !== '0' && BigInt(workspace.height) >= BigInt(queued.eta)
      list.push({
        key: `pending-policy:${queued.lane}`,
        tone: ready ? 'amber' : 'muted',
        title: `${policyInfo(queued.lane).title} is queued to be added`,
        detail: whenQueued(queued.eta, workspace.height, program.release),
        yours: ready && permissionless ? false : sponsor,
        anyone: ready && permissionless,
        open: 'program',
      })
    }
  }
  if (program.status === 'issuance_closed' && program.activeReservations === '0') {
    list.push({
      key: 'finalize',
      tone: 'amber',
      title: 'Ready to finalize',
      detail: 'The fund stopped taking requests and every request is settled. Anyone can finalize it.',
      yours: false,
      anyone: true,
      open: 'program',
    })
  }
  const order: Record<AttentionTone, number> = { violet: 0, amber: 1, green: 2, muted: 3 }
  return list.sort((a, b) => Number(b.yours) - Number(a.yours) || order[a.tone] - order[b.tone])
}

export type HeldRole = { role: string; team?: Team }

/** One person the fund names, with every role they hold and what the requests read so far pay them. */
export type Person = {
  address: string
  roles: HeldRole[]
  /** Requests that are waiting or approved and pay this address; declined, canceled and expired ones pay nobody. */
  payee?: { requests: number; paid: bigint; waiting: bigint }
}

/**
 * Everyone the fund names, once each: the treasurer, each team's requester and approvers or guardians, and the
 * payees of the requests read so far. The treasurer leads, then whoever holds the most roles, then payees.
 */
export function fundPeople(workspace: Workspace, teams: Team[], roles: ProgramRoles): Person[] {
  const addresses = new Set([workspace.program.sponsor])
  for (const team of teams) {
    const details = roles[team.lane]
    if (!details) continue
    addresses.add(details.submitter)
    for (const address of policyApprovers(details)) addresses.add(address)
  }
  const paying = teams
    .flatMap((team) => workspace.activity[team.lane]?.items ?? [])
    .filter((item) => item.status === 'reserved' || item.status === 'approved')
  for (const item of paying) addresses.add(item.recipient)
  const total = (items: Reservation[]) => items.reduce((sum, item) => sum + BigInt(item.amount), 0n)
  const people = [...addresses].filter(Boolean).map((address): Person => {
    const theirs = paying.filter((item) => item.recipient === address)
    return {
      address,
      roles: rolesOf(address, workspace, teams, roles),
      ...(theirs.length > 0 && {
        payee: {
          requests: theirs.length,
          paid: total(theirs.filter((item) => item.paid)),
          waiting: total(theirs.filter((item) => !item.paid)),
        },
      }),
    }
  })
  const sponsor = workspace.program.sponsor
  return people.sort((a, b) =>
    Number(b.address === sponsor) - Number(a.address === sponsor) || b.roles.length - a.roles.length)
}

/** Every role the address holds on this program, by team. */
export function rolesOf(address: string, workspace: Workspace, teams: Team[], roles: ProgramRoles) {
  const held: HeldRole[] = []
  if (workspace.program.sponsor === address) held.push({ role: 'Treasurer' })
  for (const team of teams) {
    const details = roles[team.lane]
    if (!details) continue
    if (details.submitter === address) {
      held.push({ role: 'Requester', team })
    }
    if (team.kind === 'escalation') {
      if (details.pettyApprover === address) held.push({ role: 'Petty approver', team })
      if (details.financeOfficer === address) held.push({ role: 'Finance approver', team })
      details.reviewers.forEach((reviewer, index) => {
        if (reviewer === address) held.push({ role: `Reviewer ${index + 1}`, team })
      })
    } else if (details.guardians) {
      details.guardians.forEach((guardian, index) => {
        if (guardian === address) held.push({ role: `Guardian ${index + 1}`, team })
      })
    } else if (team.kind === 'open_grants') {
      details.reviewers.forEach((reviewer, index) => {
        if (reviewer === address) held.push({ role: `Reviewer ${index + 1}`, team })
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
