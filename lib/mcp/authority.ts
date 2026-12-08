import { fundPeople, programAttention, rolesOf } from '../../components/treasury/attention'
import type { Team } from '../../components/treasury/workspace'
import { canFundProgram } from '../actions'
import {
  canOpenProgram,
  findPolicy,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  isExitWindowOpen,
  knownPolicyKind,
  policyApprovers,
  policyInfo,
  programPolicies,
  realms,
  type DonorReceipt,
  type ItemDetails,
  type LanePolicy,
  type PolicyDetails,
  type PolicyKind,
  type Program,
  type ProgramRoles,
  type ProgramStatus,
  type Release,
  type Reservation,
  type ActivityPage,
  type Workspace,
} from '../budget'
import { getActivity, getDonor, getItemDetails, getPolicyDetails, getSpendCheck, getWorkspace } from '../onyx'
import { evaluatePolicySpend } from '../spending'
import { isAddress, type Call } from '../wallet'
import {
  formatError,
  formatUnsignedCall,
  programUnit,
  readableAmount,
  requireProgramId,
  resolveRelease,
  SPEND_CONSTRAINT_EXPLANATIONS,
  toolError,
  toolSuccess,
  type PreparedCallData,
  type ToolResult,
} from './format'

export const KEEPER_DUTIES = [
  'expire',
  'settle',
  'resolve_deadlock',
  'execute_caps',
  'execute_unfreeze',
  'execute_add_policy',
  'execute_reserve_floor',
  'execute_limits',
  'finalize_close',
  'pay_due',
] as const

export type KeeperDuty = (typeof KEEPER_DUTIES)[number]

/** Effective program status at `height`, matching contracts/treasury/treasury.gno statusAt(). */
export function effectiveProgramStatus(program: Program, height: bigint): ProgramStatus {
  if (
    program.status === 'active' &&
    height > 0n &&
    BigInt(program.issueEndHeight) > 0n &&
    height >= BigInt(program.issueEndHeight)
  ) {
    return 'issuance_closed'
  }
  return program.status
}

/** Exact deadlock check matching maintenance, escalation, and open_grants contracts. */
export function isItemDeadlocked(
  kind: PolicyKind,
  roles: PolicyDetails,
  details: ItemDetails & { reservation: Reservation },
): boolean {
  const recipient = details.reservation.recipient
  if (kind === 'maintenance' || kind === 'open_grants') {
    const quorum = roles.quorum ?? (kind === 'open_grants' ? 1 : 2)
    const applicant = details.applicant || recipient
    const voters = new Set((details.voters ?? []).filter(Boolean))
    let approvals = 0
    let rejections = 0
    let remaining = 0
    for (let i = 0; i < roles.reviewers.length; i++) {
      const vote = details.votes[i] ?? ''
      if (vote === 'approved') approvals++
      else if (vote === 'rejected') rejections++
      else if (roles.reviewers[i] !== recipient && roles.reviewers[i] !== applicant && !voters.has(roles.reviewers[i])) {
        remaining++
      }
    }
    return approvals + remaining < quorum && rejections + remaining < quorum
  }
  if (kind === 'escalation') {
    if (details.tier !== 3) return false
    const quorum = roles.quorum ?? 2
    // The finance approver's Tier 3 vote also counts as having voted (escalation.gno voted()).
    const voters = new Set([...(details.voters ?? []), details.financeVoter ?? ''].filter(Boolean))
    let approvals = 0
    let rejections = 0
    let remaining = 0
    for (const vote of details.votes) {
      if (vote === 'approved') approvals++
      else if (vote === 'rejected') rejections++
    }
    for (let i = 0; i < roles.reviewers.length; i++) {
      if (i < details.votes.length && details.votes[i]) continue
      const reviewer = roles.reviewers[i]
      if (reviewer !== recipient && reviewer !== details.submittedBy && !voters.has(reviewer)) {
        remaining++
      }
    }
    const financeVote = details.financeVote ?? ''
    const financeApprover = roles.financeOfficer ?? ''
    const financeCanApprove =
      financeVote === 'approved' ||
      (financeVote === '' &&
        financeApprover !== '' &&
        financeApprover !== recipient &&
        financeApprover !== details.submittedBy &&
        !voters.has(financeApprover))
    const approvalPossible = financeCanApprove && approvals + remaining >= quorum
    return !approvalPossible && rejections + remaining < quorum
  }
  return false
}

export function buildTeams(program: Program, rolesByLane: ProgramRoles): Team[] {
  return programPolicies(program).map((policy) => {
    const laneRoles = rolesByLane[policy.lane]
    const kind: PolicyKind = laneRoles?.kind ?? knownPolicyKind(program.release, policy.lane, policy.path)
    const info = policyInfo(policy.lane, kind)
    return {
      lane: policy.lane,
      kind,
      title: info.title,
      item: info.item,
      rule: info.rule,
    }
  })
}

export function submitterRoleName(kind: PolicyKind): string {
  switch (kind) {
    case 'maintenance':
      return 'coordinator'
    case 'reimbursements':
      return 'submitter'
    case 'optimistic':
      return 'proposer'
    case 'escalation':
      return 'requester'
    case 'open_grants':
      return 'applicant'
    default:
      return 'requester'
  }
}

type ReviewEligibility = {
  eligible: boolean
  actions: ('approve' | 'approve_partial' | 'reject' | 'veto')[]
  roleLabel: string
  blockedReason?: string
}

export function checkReviewEligibility(
  release: Release,
  kind: PolicyKind,
  policy: LanePolicy,
  roles: PolicyDetails,
  details: ItemDetails & { reservation: Reservation },
  address: string,
  height: bigint,
): ReviewEligibility {
  const { reservation } = details
  if (reservation.status !== 'reserved') {
    return { eligible: false, actions: [], roleLabel: '', blockedReason: `Request is ${reservation.status}.` }
  }
  if (reservation.canExpire || (height > 0n && height >= BigInt(reservation.deadline))) {
    return { eligible: false, actions: [], roleLabel: '', blockedReason: 'Request reached its deadline.' }
  }

  const frozen = Boolean(policy.frozen)
  const voters = new Set([
    ...(details.voters ?? []),
    ...(kind === 'escalation' && details.financeVoter ? [details.financeVoter] : []),
  ].filter(Boolean))

  if (kind === 'optimistic') {
    const isGuardian = (roles.guardians ?? []).includes(address)
    if (!isGuardian) return { eligible: false, actions: [], roleLabel: '' }
    const challengeEnd = BigInt(details.challengeEnd ?? '0')
    if (challengeEnd > 0n && height > 0n && height >= challengeEnd) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Guardian',
        blockedReason: 'Challenge window has ended; anyone may settle.',
      }
    }
    return { eligible: true, actions: ['veto'], roleLabel: 'Guardian' }
  }

  if (kind === 'maintenance') {
    const seatIndex = roles.reviewers.indexOf(address)
    if (seatIndex < 0) return { eligible: false, actions: [], roleLabel: '' }
    if (isItemDeadlocked(kind, roles, details)) {
      return { eligible: false, actions: [], roleLabel: 'Approver', blockedReason: 'Milestone is deadlocked.' }
    }
    if (address === reservation.recipient) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Approver',
        blockedReason: 'Recipient cannot review their own milestone.',
      }
    }
    if (voters.has(address)) {
      return { eligible: false, actions: [], roleLabel: 'Approver', blockedReason: 'Already voted.' }
    }
    if (details.votes[seatIndex]) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Approver',
        blockedReason: 'This reviewer seat already voted.',
      }
    }
    return {
      eligible: true,
      actions: frozen ? ['reject'] : ['approve', 'reject'],
      roleLabel: 'Approver',
      ...(frozen && { blockedReason: 'Team is frozen; only rejection is allowed.' }),
    }
  }

  if (kind === 'open_grants') {
    const seatIndex = roles.reviewers.indexOf(address)
    if (seatIndex < 0) return { eligible: false, actions: [], roleLabel: '' }
    if (isItemDeadlocked(kind, roles, details)) {
      return { eligible: false, actions: [], roleLabel: 'Reviewer', blockedReason: 'Application is deadlocked.' }
    }
    const applicant = details.applicant || reservation.recipient
    if (address === applicant || address === reservation.recipient) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Reviewer',
        blockedReason: 'Applicant cannot review their own application.',
      }
    }
    if (voters.has(address)) {
      return { eligible: false, actions: [], roleLabel: 'Reviewer', blockedReason: 'Already voted.' }
    }
    if (details.votes[seatIndex]) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Reviewer',
        blockedReason: 'This reviewer seat already voted.',
      }
    }
    return {
      eligible: true,
      actions: frozen ? ['reject'] : ['approve', 'approve_partial', 'reject'],
      roleLabel: 'Reviewer',
      ...(frozen && { blockedReason: 'Team is frozen; only rejection is allowed.' }),
    }
  }

  if (kind === 'reimbursements') {
    if (roles.reviewers[0] !== address) return { eligible: false, actions: [], roleLabel: '' }
    if (details.votes[0]) {
      return { eligible: false, actions: [], roleLabel: 'Finance approver', blockedReason: 'Expense already decided.' }
    }
    if (address === reservation.recipient) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Finance approver',
        blockedReason: 'Finance approver cannot decide an expense paid to themselves.',
      }
    }
    if (details.submittedBy && address === details.submittedBy) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Finance approver',
        blockedReason: 'Finance approver cannot decide an expense they submitted.',
      }
    }
    const actions: ('approve' | 'approve_partial' | 'reject')[] = frozen
      ? ['reject']
      : hasEarmarks(release)
        ? ['approve', 'approve_partial', 'reject']
        : ['approve', 'reject']
    return {
      eligible: true,
      actions,
      roleLabel: 'Finance approver',
      ...(frozen && { blockedReason: 'Team is frozen; only rejection is allowed.' }),
    }
  }

  if (kind === 'escalation') {
    const tier = details.tier ?? 1
    if (tier === 1) {
      if (roles.pettyApprover !== address) return { eligible: false, actions: [], roleLabel: '' }
      if (address === reservation.recipient) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Petty approver',
          blockedReason: 'Recipient cannot review their own request.',
        }
      }
      if (details.submittedBy && address === details.submittedBy) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Petty approver',
          blockedReason: 'Requester cannot review their own request.',
        }
      }
      return {
        eligible: true,
        actions: frozen ? ['reject'] : ['approve', 'approve_partial', 'reject'],
        roleLabel: 'Petty approver',
        ...(frozen && { blockedReason: 'Team is frozen; only rejection is allowed.' }),
      }
    }
    if (tier === 2) {
      if (roles.financeOfficer !== address) return { eligible: false, actions: [], roleLabel: '' }
      if (address === reservation.recipient) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Finance approver',
          blockedReason: 'Recipient cannot review their own request.',
        }
      }
      if (details.submittedBy && address === details.submittedBy) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Finance approver',
          blockedReason: 'Requester cannot review their own request.',
        }
      }
      return {
        eligible: true,
        actions: frozen ? ['reject'] : ['approve', 'approve_partial', 'reject'],
        roleLabel: 'Finance approver',
        ...(frozen && { blockedReason: 'Team is frozen; only rejection is allowed.' }),
      }
    }
    // Tier 3
    if (isItemDeadlocked(kind, roles, details)) {
      return { eligible: false, actions: [], roleLabel: 'Reviewer', blockedReason: 'Request is deadlocked.' }
    }
    if (roles.financeOfficer === address) {
      if (address === reservation.recipient) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Finance approver',
          blockedReason: 'Recipient cannot review their own request.',
        }
      }
      if (details.submittedBy && address === details.submittedBy) {
        return {
          eligible: false,
          actions: [],
          roleLabel: 'Finance approver',
          blockedReason: 'Requester cannot review their own request.',
        }
      }
      if (details.financeVote) {
        return { eligible: false, actions: [], roleLabel: 'Finance approver', blockedReason: 'Finance approver already voted.' }
      }
      if (voters.has(address)) {
        return { eligible: false, actions: [], roleLabel: 'Finance approver', blockedReason: 'Already voted.' }
      }
      return {
        eligible: true,
        actions: frozen ? ['reject'] : ['approve', 'approve_partial', 'reject'],
        roleLabel: 'Finance approver',
        ...(frozen && { blockedReason: 'Team is frozen; approvals cannot finalize until unfrozen.' }),
      }
    }
    const seatIndex = roles.reviewers.indexOf(address)
    if (seatIndex < 0) return { eligible: false, actions: [], roleLabel: '' }
    if (address === reservation.recipient) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Reviewer',
        blockedReason: 'Recipient cannot review their own request.',
      }
    }
    if (details.submittedBy && address === details.submittedBy) {
      return {
        eligible: false,
        actions: [],
        roleLabel: 'Reviewer',
        blockedReason: 'Requester cannot review their own request.',
      }
    }
    if (voters.has(address)) {
      return { eligible: false, actions: [], roleLabel: 'Reviewer', blockedReason: 'Already voted.' }
    }
    if (details.votes[seatIndex]) {
      return { eligible: false, actions: [], roleLabel: 'Reviewer', blockedReason: 'This reviewer seat already voted.' }
    }
    return {
      eligible: true,
      actions: frozen ? ['reject'] : ['approve', 'reject'],
      roleLabel: 'Reviewer',
      ...(frozen && { blockedReason: 'Team is frozen; approvals cannot finalize until unfrozen.' }),
    }
  }

  return { eligible: false, actions: [], roleLabel: '' }
}

type LoadedFundContext = {
  release: Release
  id: string
  workspace: Workspace
  height: bigint
  status: ProgramStatus
  policies: LanePolicy[]
  rolesByLane: ProgramRoles
  teams: Team[]
  itemDetailsByKey: Map<string, ItemDetails & { reservation: Reservation }>
  donorReceipt: DonorReceipt | null
}

// 50 pages of 6 is 300 items per team, far past any fund on Onyx today. Past it, the newest items go unread.
const MAX_ACTIVITY_PAGES = 50

/**
 * The workspace read returns only the first page of each team's items, oldest first, so anything due on a
 * later page (an expired hold, a settle-ready proposal, an unpaid claim) would go unseen. Read every page.
 */
export async function withAllActivity(
  release: Release,
  id: string,
  workspace: Workspace,
  readPage: (release: Release, id: string, lane: string, offset: number) => Promise<ActivityPage> =
    (release, id, lane, offset) => getActivity(release, id, lane, offset, 'all'),
): Promise<Workspace> {
  const partial = Object.entries(workspace.activity).filter(([, page]) => page && page.next !== null)
  if (partial.length === 0) return workspace
  const activity = { ...workspace.activity }
  await Promise.all(
    partial.map(async ([lane, page]) => {
      const items = [...page.items]
      const seen = new Set(items.map((item) => item.id))
      let next = page.next
      for (let pages = 0; next !== null && pages < MAX_ACTIVITY_PAGES; pages++) {
        const more = await readPage(release, id, lane, next)
        for (const item of more.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id)
            items.push(item)
          }
        }
        next = more.next
      }
      activity[lane] = { items, next }
    }),
  )
  return { ...workspace, activity }
}

export type ActivityLoader = (release: Release, id: string, workspace: Workspace) => Promise<Workspace>

async function loadFundContext(
  release: Release,
  id: string,
  address?: string,
  loadActivity: ActivityLoader = withAllActivity,
): Promise<LoadedFundContext> {
  const workspace = await loadActivity(release, id, await getWorkspace(release, id))
  const { program } = workspace
  const height = BigInt(workspace.height || '0')
  const status = effectiveProgramStatus(program, height)
  const policies = programPolicies(program)

  const [roleEntries, donorReceipt] = await Promise.all([
    Promise.all(
      policies.map(async (policy) => {
        if (!policy.registered) return [policy.lane, undefined] as const
        try {
          return [policy.lane, await getPolicyDetails(release, id, policy.lane)] as const
        } catch {
          return [policy.lane, undefined] as const
        }
      }),
    ),
    address && hasEarmarks(release)
      ? getDonor(id, address, release).catch(() => null)
      : Promise.resolve(null),
  ])

  const rolesByLane: ProgramRoles = {}
  for (const [lane, details] of roleEntries) {
    if (details) rolesByLane[lane] = details
  }
  const teams = buildTeams(program, rolesByLane)

  // Fetch item details for open, non-expired reserved items so review/settle/deadlock checks are exact.
  const openItems: { lane: string; item: Reservation }[] = []
  for (const team of teams) {
    const policy = findPolicy(program, team.lane)
    if (!policy?.registered || team.kind === 'custom') continue
    for (const item of workspace.activity[team.lane]?.items ?? []) {
      const expired = item.canExpire || (height > 0n && height >= BigInt(item.deadline))
      if (item.status === 'reserved' && !expired) {
        openItems.push({ lane: team.lane, item })
      }
    }
  }

  const detailEntries = await Promise.all(
    openItems.map(async ({ lane, item }) => {
      try {
        const details = await getItemDetails(release, id, lane, item.id)
        return [`${lane}:${item.id}`, details] as const
      } catch {
        return [`${lane}:${item.id}`, null] as const
      }
    }),
  )
  const itemDetailsByKey = new Map<string, ItemDetails & { reservation: Reservation }>()
  for (const [key, details] of detailEntries) {
    if (details) itemDetailsByKey.set(key, details)
  }

  return {
    release,
    id,
    workspace,
    height,
    status,
    policies,
    rolesByLane,
    teams,
    itemDetailsByKey,
    donorReceipt,
  }
}

export async function handleGetAuthority(args: {
  fund: string
  address: string
  release?: string
}): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const address = args.address.trim()
    if (!isAddress(address)) {
      return toolError('Enter a valid Gno address (g1...).')
    }

    const ctx = await loadFundContext(release, id, address)
    const { workspace, height, status, policies, rolesByLane, teams, itemDetailsByKey, donorReceipt } = ctx
    const { program, refund } = workspace
    const unit = programUnit(program)
    const amountText = (amount: string) => readableAmount(amount, unit)

    const appRoles = rolesOf(address, workspace, teams, rolesByLane)
    const people = fundPeople(workspace, teams, rolesByLane)
    const personRecord = people.find((p) => p.address === address)

    const isSponsor = program.sponsor === address
    const isPendingSponsor = program.pendingSponsor === address
    const isDonor = Boolean(donorReceipt && donorReceipt.stakes.length > 0)

    const openRecipientByLane = new Map<string, Reservation[]>()
    const claimablePayouts: {
      team: string
      item: string
      amount: string
      memo?: string
    }[] = []

    for (const team of teams) {
      for (const item of workspace.activity[team.lane]?.items ?? []) {
        if (item.recipient !== address) continue
        if (item.status === 'reserved' || (item.status === 'approved' && !item.paid)) {
          const existing = openRecipientByLane.get(team.lane) ?? []
          existing.push(item)
          openRecipientByLane.set(team.lane, existing)
        }
        if (item.status === 'approved' && !item.paid) {
          claimablePayouts.push({
            team: team.lane,
            item: item.id,
            amount: item.amount,
            ...(item.memo && { memo: item.memo }),
          })
        }
      }
    }
    if (refund && !refund.paid && refund.recipient === address && !hasEarmarks(release)) {
      claimablePayouts.push({
        team: 'refund',
        item: '0',
        amount: refund.amount,
      })
    }

    // Per-team roles and spend allowance for teams where address can submit.
    const teamAuthorities = await Promise.all(
      policies.map(async (policy) => {
        const laneRoles = rolesByLane[policy.lane]
        const kind: PolicyKind = laneRoles?.kind ?? knownPolicyKind(release, policy.lane, policy.path)
        const held: string[] = []
        const isOpenGrants = kind === 'open_grants'
        const isSubmitter = isOpenGrants || Boolean(laneRoles && laneRoles.submitter === address)
        if (!isOpenGrants && isSubmitter) held.push(submitterRoleName(kind))
        if (laneRoles) {
          if (kind === 'escalation') {
            if (laneRoles.pettyApprover === address) held.push('petty_approver')
            if (laneRoles.financeOfficer === address) held.push('finance_approver')
            if (laneRoles.reviewers.includes(address)) held.push('reviewer')
          } else if (kind === 'optimistic') {
            if ((laneRoles.guardians ?? []).includes(address)) held.push('guardian')
          } else if (kind === 'reimbursements') {
            if (laneRoles.reviewers[0] === address) held.push('finance_approver')
          } else if (kind === 'maintenance') {
            if (laneRoles.reviewers.includes(address)) held.push('approver')
          } else if (kind === 'open_grants') {
            if (laneRoles.reviewers.includes(address)) held.push('reviewer')
          } else if (kind === 'stipends') {
            if (laneRoles.reviewers.includes(address)) held.push('approver')
          }
        }
        const openAsRecipient = openRecipientByLane.get(policy.lane) ?? []
        if (openAsRecipient.length > 0) held.push(isOpenGrants ? 'applicant' : 'recipient')

        const exitWindow = hasEarmarks(release) && isExitWindowOpen(policy, status)
        const capChangeReady = Boolean(
          exitWindow && policy.pendingCapsETA && height > 0n && height >= BigInt(policy.pendingCapsETA),
        )
        let submitAllowance: {
          allowedNow: boolean
          maxAmount: string
          bindingConstraint: string | null
          reason: string
        } | undefined

        if (isSubmitter) {
          const hasOpenApplication =
            isOpenGrants &&
            openAsRecipient.some(
              (i) => i.status === 'reserved' && !i.canExpire && !(height > 0n && height >= BigInt(i.deadline)),
            )
          const openAtCap =
            isOpenGrants &&
            laneRoles?.maxOpen !== undefined &&
            laneRoles.openApplications !== undefined &&
            laneRoles.openApplications.length >= laneRoles.maxOpen
          const eligibleCommittee =
            isOpenGrants && laneRoles
              ? laneRoles.reviewers.filter((r) => r !== address).length
              : undefined
          const lacksCommitteeQuorum =
            isOpenGrants &&
            laneRoles?.quorum !== undefined &&
            eligibleCommittee !== undefined &&
            eligibleCommittee < laneRoles.quorum

          if (status !== 'active') {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: null,
              reason: `Fund #${id} is ${status} and is not accepting new requests.`,
            }
          } else if (!policy.registered) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: null,
              reason: `Team "${policy.lane}" is not registered yet.`,
            }
          } else if (policy.retired) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: 'lane_retired',
              reason: SPEND_CONSTRAINT_EXPLANATIONS.lane_retired.explanation,
            }
          } else if (policy.frozen) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: 'lane_frozen',
              reason: SPEND_CONSTRAINT_EXPLANATIONS.lane_frozen.explanation,
            }
          } else if (exitWindow) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: 'exit_window',
              reason: SPEND_CONSTRAINT_EXPLANATIONS.exit_window.explanation,
            }
          } else if (hasOpenApplication) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: null,
              reason: `You already have an open application on "${policy.lane}" (one open application per address).`,
            }
          } else if (openAtCap) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: null,
              reason: `Team "${policy.lane}" already has ${laneRoles!.openApplications!.length}/${laneRoles!.maxOpen} open applications.`,
            }
          } else if (lacksCommitteeQuorum) {
            submitAllowance = {
              allowedNow: false,
              maxAmount: '0',
              bindingConstraint: null,
              reason: `Applying as a reviewer on "${policy.lane}" would leave fewer than ${laneRoles!.quorum} eligible committee reviewers.`,
            }
          } else if (hasDynamicLanes(release)) {
            try {
              const check = await getSpendCheck(release, id, policy.lane, '1')
              const constraint = check.bindingConstraint || null
              submitAllowance = {
                allowedNow: check.allowed,
                maxAmount: check.maxAllowed,
                bindingConstraint: constraint,
                reason: check.allowed
                  ? `Can submit requests up to ${check.maxAllowed} raw units right now.`
                  : (constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint]?.explanation : undefined) ??
                    'Cannot spend right now.',
              }
            } catch {
              const local = evaluatePolicySpend(program, policy, 1n)
              submitAllowance = {
                allowedNow: local.allowed,
                maxAmount: local.maxAllowed.toString(),
                bindingConstraint: local.bindingConstraint,
                reason: local.allowed
                  ? `Can submit requests up to ${local.maxAllowed.toString()} raw units right now.`
                  : (local.bindingConstraint
                      ? SPEND_CONSTRAINT_EXPLANATIONS[local.bindingConstraint]?.explanation
                      : undefined) ?? 'Cannot spend right now.',
              }
            }
          } else {
            const local = evaluatePolicySpend(program, policy, 1n)
            submitAllowance = {
              allowedNow: local.allowed,
              maxAmount: local.maxAllowed.toString(),
              bindingConstraint: local.bindingConstraint,
              reason: local.allowed
                ? `Can submit requests up to ${local.maxAllowed.toString()} raw units right now.`
                : (local.bindingConstraint
                    ? SPEND_CONSTRAINT_EXPLANATIONS[local.bindingConstraint]?.explanation
                    : undefined) ?? 'Cannot spend right now.',
            }
          }
        }

        // Pending items this address can review on this team.
        const reviewableItems: {
          item: string
          amount: string
          recipient: string
          deadline: string
          actions: ('approve' | 'approve_partial' | 'reject' | 'veto')[]
          role: string
          tier?: number
          challengeEnd?: string
          note?: string
        }[] = []

        if (laneRoles && policyApprovers(laneRoles).includes(address)) {
          for (const item of workspace.activity[policy.lane]?.items ?? []) {
            const details = itemDetailsByKey.get(`${policy.lane}:${item.id}`)
            if (!details) continue
            const eligibility = checkReviewEligibility(release, kind, policy, laneRoles, details, address, height)
            if (eligibility.eligible) {
              reviewableItems.push({
                item: item.id,
                amount: item.amount,
                recipient: item.recipient,
                deadline: item.deadline,
                actions: eligibility.actions,
                role: eligibility.roleLabel,
                ...(details.tier !== undefined && { tier: details.tier }),
                ...(details.challengeEnd && { challengeEnd: details.challengeEnd }),
                ...(eligibility.blockedReason && { note: eligibility.blockedReason }),
              })
            }
          }
        }

        return {
          team: policy.lane,
          kind,
          registered: policy.registered,
          frozen: Boolean(policy.frozen),
          retired: Boolean(policy.retired),
          inExitWindow: exitWindow,
          ...(exitWindow && policy.pendingCapsETA && {
            capChangeExecutableAtBlock: policy.pendingCapsETA,
            capChangeReady,
          }),
          roles: held,
          ...(laneRoles?.quorum !== undefined && { quorum: laneRoles.quorum, reviewerCount: laneRoles.reviewers.length }),
          ...(laneRoles?.limits && { tierLimits: laneRoles.limits }),
          ...(laneRoles?.challengeBlocks && { challengeBlocks: laneRoles.challengeBlocks }),
          ...(laneRoles?.maxOpen !== undefined && { maxOpen: laneRoles.maxOpen }),
          ...(laneRoles?.openApplications !== undefined && { openApplications: laneRoles.openApplications }),
          ...(laneRoles?.maxHoldBlocks && { maxHoldBlocks: laneRoles.maxHoldBlocks }),
          ...(submitAllowance && { submitAllowance }),
          reviewableItems,
          openRecipientItemIds: openAsRecipient.map((i) => i.id),
        }
      }),
    )

    const redeemableRefunds = (donorReceipt?.stakes ?? [])
      .filter((s) => s.redeemable)
      .map((s) => ({
        earmark: s.earmark || 'general',
        estimate: s.estimate,
        contributed: s.contributed,
        shareBps: s.shareBps,
      }))

    const sponsorActions: string[] = []
    if (isSponsor) {
      if (status === 'draft') {
        sponsorActions.push('add_policy', 'remove_policy', 'configure_unregistered_teams', 'cancel_draft')
        if (canOpenProgram(program)) sponsorActions.push('open_fund')
      }
      if (status === 'active') {
        sponsorActions.push(
          'queue_reserve_floor',
          'queue_policy_caps',
          'close_issuance',
          'rotate_policy_roles',
          'propose_sponsor_transfer',
        )
        if (hasEarmarks(release)) {
          sponsorActions.push('queue_add_policy', 'freeze_lane', 'queue_unfreeze_lane', 'retire_policy')
          if (teamAuthorities.some((t) => t.kind === 'escalation')) sponsorActions.push('queue_escalation_limits')
        }
        if (policies.some((p) => !p.registered)) sponsorActions.push('configure_unregistered_teams')
      }
      if (status === 'issuance_closed') {
        if (hasEarmarks(release)) sponsorActions.push('freeze_lane', 'queue_unfreeze_lane', 'retire_policy')
        sponsorActions.push('rotate_policy_roles', 'propose_sponsor_transfer')
      }
      if (
        status === 'closed' &&
        !program.pruned &&
        program.activeReservations === '0' &&
        (program.unpaidClaims === undefined || program.unpaidClaims === '0')
      ) {
        sponsorActions.push('prune_closed')
      }
    }

    // Build concrete contract-enforced hard limits for this address.
    const hardLimits: string[] = []
    if (status === 'draft') {
      hardLimits.push('Fund is a draft: no spending requests can be submitted until all teams are configured and the sponsor opens the fund.')
    } else if (status === 'issuance_closed') {
      hardLimits.push('Issuance is closed: no new spending requests or deposits are accepted.')
    } else if (status === 'closed') {
      hardLimits.push('Fund is closed: no new spending requests, deposits, or governance changes are allowed.')
    }

    for (const ta of teamAuthorities) {
      if (ta.roles.length === 0 && ta.kind !== 'open_grants') continue
      if (ta.retired) {
        hardLimits.push(`Team "${ta.team}" is retired permanently: no new requests or earmarked deposits are allowed (pending requests can still finish, and earmark donors can redeem once open holds clear).`)
      }
      if (ta.frozen) {
        hardLimits.push(`Team "${ta.team}" is frozen: new requests and approvals are blocked until unfrozen; rejections, cancellations, expiries, withdrawals, and redemptions still work.`)
      }
      if (ta.inExitWindow) {
        hardLimits.push(
          ta.capChangeReady
            ? `Team "${ta.team}" is paused with a ready limit change (executable since block ${ta.capChangeExecutableAtBlock}): new requests and earmarked deposits are blocked, and earmark donors may exit until someone executes or cancels the change.`
            : `Team "${ta.team}" is paused for a queued limit change (executable from block ${ta.capChangeExecutableAtBlock}): new requests and earmarked deposits are blocked, and earmark donors may exit until the change is executed or canceled.`,
        )
      }
      if (ta.kind === 'maintenance') {
        if (ta.roles.includes('coordinator')) {
          hardLimits.push(`On "${ta.team}" (maintenance): the coordinator cannot be a reviewer or vote on milestones, cannot name a recipient that leaves fewer than ${ta.quorum ?? 2} eligible reviewers, and can cancel a milestone only before the first vote.`)
        }
        if (ta.roles.includes('approver')) {
          hardLimits.push(`On "${ta.team}" (maintenance): an approver cannot vote on a milestone where they are the recipient, cannot vote twice, and cannot overwrite a seat that already voted.`)
        }
      } else if (ta.kind === 'reimbursements') {
        if (ta.roles.includes('submitter')) {
          hardLimits.push(`On "${ta.team}" (reimbursements): the submitter cannot decide expenses, cannot name the finance approver as recipient, and can cancel only before a decision.`)
        }
        if (ta.roles.includes('finance_approver')) {
          hardLimits.push(`On "${ta.team}" (reimbursements): the finance approver cannot decide an expense where they are the recipient or the submitter (even after role rotation).`)
        }
      } else if (ta.kind === 'optimistic') {
        if (ta.roles.includes('proposer')) {
          hardLimits.push(`On "${ta.team}" (optimistic): the proposer cannot be the recipient, cannot be a guardian, and must set holdBlocks to at least ${BigInt(ta.challengeBlocks ?? '0') + (hasMultiAsset(release) ? 2n : 1n)} blocks.`)
        }
        if (ta.roles.includes('guardian')) {
          hardLimits.push(`On "${ta.team}" (optimistic): guardians can veto only before a proposal's challenge window ends (even if named as recipient) and cannot approve early; anyone may settle once the window passes.`)
        }
      } else if (ta.kind === 'escalation') {
        if (ta.tierLimits) {
          hardLimits.push(
            `On "${ta.team}" (escalation): cumulative period exposure per recipient selects the tier (anti-splitting): Tier 1 <= ${ta.tierLimits.pettyLimit} (petty approver), Tier 2 <= ${ta.tierLimits.standardLimit} (finance approver), Tier 3 > ${ta.tierLimits.standardLimit} (finance approver plus ${ta.quorum ?? 2} of ${ta.reviewerCount ?? 0} reviewers).`,
          )
        }
        if (ta.roles.includes('requester')) {
          hardLimits.push(`On "${ta.team}" (escalation): the requester cannot approve their own requests, cannot name the petty approver as Tier 1 recipient or the finance approver as Tier 2/3 recipient, cannot leave fewer than ${ta.quorum ?? 2} eligible Tier 3 reviewers, and can cancel only before any vote.`)
        }
        if (
          ta.roles.includes('petty_approver') ||
          ta.roles.includes('finance_approver') ||
          ta.roles.includes('reviewer')
        ) {
          hardLimits.push(`On "${ta.team}" (escalation): no approver or reviewer can decide a request where they are the recipient or submitting requester, and no seat or address can vote twice. Only the finance approver can partially approve Tier 3 requests.`)
        }
      } else if (ta.kind === 'open_grants') {
        hardLimits.push(
          `On "${ta.team}" (open grants): any address may apply for itself (one open application per address, up to ${ta.maxOpen ?? 0} open in the lane${ta.maxHoldBlocks ? `, max hold ${ta.maxHoldBlocks} blocks` : ''}). Applicants can cancel only before any vote; reviewers (${ta.quorum ?? 1} of ${ta.reviewerCount ?? 0}) cannot vote on their own application, and partial approvals settle at the smallest amount agreed by quorum.`,
        )
      }
    }

    if (isDonor) {
      hardLimits.push('Donor refunds (Redeem) are only available when the fund is closed, an earmarked team is retired with no open holds, or an earmarked team is in a cap-change exit window with no open holds.')
    }
    if (claimablePayouts.length > 0 || openRecipientByLane.size > 0) {
      hardLimits.push('Only the named recipient of an approved, unpaid claim can call Withdraw.')
    }
    if (!isSponsor) {
      hardLimits.push('Only the fund sponsor can configure teams, rotate roles, freeze or retire teams, queue governance changes, close issuance, or prune a closed fund.')
    }

    const canFund = canFundProgram(program, address)
    const pendingReviewCount = teamAuthorities.reduce((sum, t) => sum + t.reviewableItems.length, 0)
    const submitTeams = teamAuthorities.filter((t) => t.submitAllowance)

    const roleLabels = [
      ...(isSponsor ? ['sponsor'] : []),
      ...(isPendingSponsor ? ['pending sponsor'] : []),
      ...appRoles.filter((r) => r.role !== 'Treasurer').map((r) => `${r.role}${r.team ? ` (${r.team.lane})` : ''}`),
      ...(isDonor ? ['donor'] : []),
      ...(personRecord?.payee ? ['recipient'] : []),
    ]

    const summaryParts = [
      roleLabels.length
        ? `${address} holds roles in Fund #${id} (release ${release}, ${status}): ${roleLabels.join(', ')}.`
        : `${address} holds no assigned roles in Fund #${id} (release ${release}, ${status}).`,
      submitTeams.length
        ? `Can submit on: ${submitTeams
            .map((t) =>
              t.submitAllowance!.allowedNow
                ? `${t.team} (up to ${readableAmount(t.submitAllowance!.maxAmount, programUnit(program))})`
                : `${t.team} (blocked: ${t.submitAllowance!.bindingConstraint ?? 'status'})`,
            )
            .join(', ')}.`
        : '',
      pendingReviewCount > 0 ? `${pendingReviewCount} item(s) awaiting review.` : '',
      claimablePayouts.length > 0 ? `${claimablePayouts.length} claimable payout(s).` : '',
      redeemableRefunds.length > 0 ? `${redeemableRefunds.length} redeemable donor refund(s).` : '',
      canFund ? 'Can add money to this fund.' : '',
      status === 'active' || status === 'issuance_closed'
        ? 'Like anyone, it can run due keeper duties (see get_next_actions).'
        : '',
    ].filter(Boolean)

    return toolSuccess(summaryParts.join(' '), {
      release,
      fund: id,
      address,
      status,
      height: workspace.height,
      roles: {
        sponsor: isSponsor,
        pendingSponsor: isPendingSponsor,
        donor: isDonor,
        appRoles: appRoles.map((r) => ({ role: r.role, ...(r.team && { team: r.team.lane }) })),
        teams: teamAuthorities.map((t) => ({ team: t.team, kind: t.kind, roles: t.roles })),
      },
      canDoNow: {
        canFund,
        canAcceptSponsorTransfer: isPendingSponsor,
        sponsorActions,
        submit: submitTeams.map((t) => ({
          team: t.team,
          kind: t.kind,
          role: submitterRoleName(t.kind),
          ...t.submitAllowance!,
        })),
        pendingReviews: teamAuthorities.flatMap((t) =>
          t.reviewableItems.map((r) => ({ team: t.team, kind: t.kind, ...r })),
        ),
        claimablePayouts,
        redeemableRefunds,
        canPerformDueKeeperDuties: status === 'active' || status === 'issuance_closed',
      },
      teams: teamAuthorities,
      hardLimits,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export type NextActionEntry = {
  kind:
    | 'review'
    | 'withdraw'
    | 'redeem'
    | 'expire'
    | 'settle'
    | 'resolve_deadlock'
    | 'execute_caps'
    | 'execute_unfreeze'
    | 'execute_add_policy'
    | 'execute_reserve_floor'
    | 'execute_limits'
    | 'finalize_close'
    | 'pay_due'
    | 'vote_schedule'
  duty?: KeeperDuty
  what: string
  why: string
  who: string
  team?: string
  item?: string
  /** Stipends: the recurring payment schedule this action is about. */
  schedule?: string
  timing: {
    currentHeight: string
    dueAtBlock?: string
    expiresAtBlock?: string
    blocksRemaining?: string
    blocksPastDue?: string
  }
  call: PreparedCallData
}

export type UpcomingDutyEntry = {
  kind:
    | 'expire'
    | 'settle'
    | 'execute_caps'
    | 'execute_unfreeze'
    | 'execute_add_policy'
    | 'execute_reserve_floor'
    | 'execute_limits'
    | 'finalize_close'
    | 'pay_due'
  duty: KeeperDuty
  what: string
  why: string
  who: 'anyone'
  team?: string
  item?: string
  schedule?: string
  timing: {
    currentHeight: string
    dueAtBlock?: string
    blocksUntilDue?: string
  }
}

function buildReviewCall(
  program: Program,
  policy: LanePolicy,
  kind: PolicyKind,
  item: Reservation,
  evidence: string,
  action: 'approve' | 'reject' | 'veto',
): { call: Call; params: string[] } {
  const multiAsset = hasMultiAsset(program.release)
  if (kind === 'optimistic') {
    const args = multiAsset ? [program.id, item.lane, item.id, ''] : [program.id, item.id, '']
    const params = multiAsset ? ['programID', 'lane', 'itemID', 'reason'] : ['programID', 'itemID', 'reason']
    return {
      call: { realm: policy.path, method: 'Veto', args, release: program.release, program: program.id },
      params,
    }
  }
  if (kind === 'open_grants') {
    if (action === 'approve') {
      return {
        call: {
          realm: policy.path,
          method: 'Approve',
          args: [program.id, item.lane, item.id, evidence],
          release: program.release,
          program: program.id,
        },
        params: ['programID', 'lane', 'itemID', 'evidence'],
      }
    }
    return {
      call: {
        realm: policy.path,
        method: 'Reject',
        args: [program.id, item.lane, item.id, evidence, ''],
        release: program.release,
        program: program.id,
      },
      params: ['programID', 'lane', 'itemID', 'evidence', 'reason'],
    }
  }
  const method = kind === 'maintenance' ? 'Vote' : kind === 'escalation' ? 'Review' : 'Decide'
  const approve = String(action === 'approve')
  const args = multiAsset
    ? [program.id, item.lane, item.id, evidence, approve]
    : [program.id, item.id, evidence, approve]
  const params = multiAsset
    ? ['programID', 'lane', 'itemID', 'evidence', 'approve']
    : ['programID', 'itemID', 'evidence', 'approve']
  return {
    call: { realm: policy.path, method, args, release: program.release, program: program.id },
    params,
  }
}

function incrementRole(counts: Record<string, number>, role: string) {
  counts[role] = (counts[role] ?? 0) + 1
}

export type FundNextActionsResult = {
  release: Release
  fund: string
  address?: string
  status: ProgramStatus
  height: string
  workspace: Workspace
  teams: Team[]
  rolesByLane: ProgramRoles
  itemDetailsByKey: Map<string, ItemDetails & { reservation: Reservation }>
  donorReceipt: DonorReceipt | null
  actions: NextActionEntry[]
  upcoming: UpcomingDutyEntry[]
  waitingByRole: Record<string, number>
  attentionCount: number
}

/**
 * Pure chain-backed computation of every action due now (for `rawAddress` plus permissionless keeper duties),
 * upcoming timelocked/window duties, and waiting role counts for one fund.
 * Shared by the MCP `get_next_actions` tool and the `/api/feed/address` Atom feed.
 */
export async function computeFundNextActions(
  release: Release,
  id: string,
  rawAddress?: string,
  options: { siteUrl?: string; loadActivity?: ActivityLoader } = {},
): Promise<FundNextActionsResult> {
  const ctx = await loadFundContext(release, id, rawAddress, options.loadActivity)
  const { workspace, height, status, policies, rolesByLane, teams, itemDetailsByKey, donorReceipt } = ctx
  const { program, refund } = workspace
  const unit = programUnit(program)
  const amountText = (amount: string) => readableAmount(amount, unit)
  const treasuryRealm = realms(release).treasury
  const multiAsset = hasMultiAsset(release)

  // Reuse the app's attention list for parity.
  const appAttention = programAttention(workspace, teams, rolesByLane, rawAddress, itemDetailsByKey)

  const actions: NextActionEntry[] = []
  const upcoming: UpcomingDutyEntry[] = []
  const waitingByRole: Record<string, number> = {}

    for (const policy of policies) {
      const laneRoles = rolesByLane[policy.lane]
      const kind: PolicyKind = laneRoles?.kind ?? knownPolicyKind(release, policy.lane, policy.path)

      if (!policy.registered) {
        incrementRole(waitingByRole, 'Treasurer')
      }

      // 1. Per-team timelocked ExecutePolicyCaps (anyone may call once ETA passed on v5, Active, !retired)
      if (policy.pendingCapsETA && policy.pendingCapsETA !== '0' && !policy.retired && status === 'active') {
        const eta = BigInt(policy.pendingCapsETA)
        if (height > 0n && height >= eta) {
          const call: Call = {
            realm: treasuryRealm,
            method: 'ExecutePolicyCaps',
            args: [program.id, policy.lane],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'execute_caps',
            duty: 'execute_caps',
            what: hasEarmarks(release)
              ? `Apply ready limit change to unpause team "${policy.lane}"`
              : `Apply queued limit change for team "${policy.lane}"`,
            why: hasEarmarks(release)
              ? `Team "${policy.lane}" is paused for new requests and earmarked deposits until this limit change (period ${policy.pendingPeriodCap}, item ${policy.pendingItemCap}) is executed or canceled. Ready since block ${policy.pendingCapsETA}; anyone can execute it to unpause the team.`
              : `The timelock for new caps (period ${policy.pendingPeriodCap}, item ${policy.pendingItemCap}) ended at block ${policy.pendingCapsETA}. Anyone can execute it.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: policy.pendingCapsETA,
              blocksPastDue: (height - eta).toString(),
            },
            call: formatUnsignedCall(call, ['programID', 'lane'], rawAddress, undefined, options.siteUrl),
          })
        } else {
          upcoming.push({
            kind: 'execute_caps',
            duty: 'execute_caps',
            what: hasEarmarks(release)
              ? `Apply queued limit change to unpause team "${policy.lane}"`
              : `Apply queued limit change for team "${policy.lane}"`,
            why: hasEarmarks(release)
              ? `Team "${policy.lane}" is paused (exit window open for earmark donors) until this limit change is applied from block ${policy.pendingCapsETA} or canceled.`
              : `Timelocked until block ${policy.pendingCapsETA}.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: policy.pendingCapsETA,
              ...(height > 0n && { blocksUntilDue: (eta - height).toString() }),
            },
          })
        }
      }

      // 2. Per-team timelocked ExecuteUnfreezeLane (anyone may call once ETA passed, Active or IssuanceClosed, frozen)
      if (
        hasEarmarks(release) &&
        policy.frozen &&
        policy.pendingUnfreezeETA &&
        policy.pendingUnfreezeETA !== '0' &&
        (status === 'active' || status === 'issuance_closed')
      ) {
        const eta = BigInt(policy.pendingUnfreezeETA)
        if (height > 0n && height >= eta) {
          const call: Call = {
            realm: treasuryRealm,
            method: 'ExecuteUnfreezeLane',
            args: [program.id, policy.lane],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'execute_unfreeze',
            duty: 'execute_unfreeze',
            what: `Unfreeze team "${policy.lane}"`,
            why: `The unfreeze delay ended at block ${policy.pendingUnfreezeETA}. Anyone can execute it.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: policy.pendingUnfreezeETA,
              blocksPastDue: (height - eta).toString(),
            },
            call: formatUnsignedCall(call, ['programID', 'lane'], rawAddress, undefined, options.siteUrl),
          })
        } else {
          upcoming.push({
            kind: 'execute_unfreeze',
            duty: 'execute_unfreeze',
            what: `Unfreeze team "${policy.lane}"`,
            why: `Timelocked until block ${policy.pendingUnfreezeETA}.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: policy.pendingUnfreezeETA,
              ...(height > 0n && { blocksUntilDue: (eta - height).toString() }),
            },
          })
        }
      }

      // 3. Escalation timelocked ExecuteLimits (anyone may call once pendingETA passed)
      // A change queued by a previous sponsor can never run; only the current sponsor can cancel it.
      if (
        kind === 'escalation' &&
        laneRoles?.limits?.pendingETA &&
        laneRoles.limits.pendingETA !== '0' &&
        (!laneRoles.limits.pendingBy || laneRoles.limits.pendingBy === program.sponsor)
      ) {
        const eta = BigInt(laneRoles.limits.pendingETA)
        if (height > 0n && height >= eta) {
          const call: Call = {
            realm: policy.path,
            method: 'ExecuteLimits',
            args: [program.id, policy.lane],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'execute_limits',
            duty: 'execute_limits',
            what: `Apply queued tier limits for team "${policy.lane}"`,
            why: `The timelock for Tier 1 (${laneRoles.limits.pendingPetty}) and Tier 2 (${laneRoles.limits.pendingStandard}) limits ended at block ${laneRoles.limits.pendingETA}. Anyone can execute it.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: laneRoles.limits.pendingETA,
              blocksPastDue: (height - eta).toString(),
            },
            call: formatUnsignedCall(call, ['programID', 'lane'], rawAddress, undefined, options.siteUrl),
          })
        } else {
          upcoming.push({
            kind: 'execute_limits',
            duty: 'execute_limits',
            what: `Apply queued tier limits for team "${policy.lane}"`,
            why: `Timelocked until block ${laneRoles.limits.pendingETA}.`,
            who: 'anyone',
            team: policy.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: laneRoles.limits.pendingETA,
              ...(height > 0n && { blocksUntilDue: (eta - height).toString() }),
            },
          })
        }
      }

      // Stipends: payments that are due (anyone), upcoming payments, and schedule votes for this approver.
      if (kind === 'stipends' && laneRoles?.schedules && policy.registered) {
        const lanePaused = policy.frozen || policy.retired || (hasEarmarks(release) && isExitWindowOpen(policy, status))
        for (const schedule of laneRoles.schedules) {
          const scheduleLabel = `schedule #${schedule.id} in team "${policy.lane}"`
          if (schedule.status === 'active' && status === 'active' && !lanePaused) {
            const nextPayment = (BigInt(schedule.paidCount) + 1n).toString()
            const dueAt = BigInt(schedule.nextDueHeight)
            const what = `Run payment ${nextPayment} of ${schedule.totalPayments} on ${scheduleLabel}`
            if (schedule.dueNow || (height > 0n && height >= dueAt)) {
              const call: Call = {
                realm: policy.path,
                method: 'PayDue',
                args: [program.id, policy.lane, schedule.id],
                release,
                program: program.id,
              }
              actions.push({
                kind: 'pay_due',
                duty: 'pay_due',
                what,
                why: `Schedule #${schedule.id} pays ${amountText(schedule.amount)} to ${schedule.recipient} every ${schedule.everyBlocks} blocks${schedule.memo ? ` ("${schedule.memo}")` : ''}. ` +
                  `This payment was due at block ${schedule.nextDueHeight}. Anyone can run it; it must still fit the team's limits, and the payee then withdraws it.`,
                who: 'anyone',
                team: policy.lane,
                schedule: schedule.id,
                timing: {
                  currentHeight: workspace.height,
                  dueAtBlock: schedule.nextDueHeight,
                  ...(height > 0n && height >= dueAt && { blocksPastDue: (height - dueAt).toString() }),
                },
                call: formatUnsignedCall(call, ['programID', 'lane', 'scheduleID'], rawAddress, undefined, options.siteUrl),
              })
            } else {
              upcoming.push({
                kind: 'pay_due',
                duty: 'pay_due',
                what,
                why: `Due at block ${schedule.nextDueHeight}; ${amountText(schedule.amount)} to ${schedule.recipient}.`,
                who: 'anyone',
                team: policy.lane,
                schedule: schedule.id,
                timing: {
                  currentHeight: workspace.height,
                  dueAtBlock: schedule.nextDueHeight,
                  ...(height > 0n && { blocksUntilDue: (dueAt - height).toString() }),
                },
              })
            }
          }
          if (schedule.status === 'pending') {
            const seat = rawAddress ? laneRoles.reviewers.indexOf(rawAddress) : -1
            const canVote = seat >= 0 && rawAddress !== schedule.recipient && schedule.votes[seat] === '' &&
              !schedule.voters.includes(rawAddress ?? '') && status === 'active'
            if (canVote) {
              const call: Call = {
                realm: policy.path,
                method: 'ApproveSchedule',
                args: [program.id, policy.lane, schedule.id],
                release,
                program: program.id,
              }
              const approvals = schedule.votes.filter((vote) => vote === 'approved').length
              actions.push({
                kind: 'vote_schedule',
                what: `Vote on recurring payment ${scheduleLabel}`,
                why: `Schedule #${schedule.id} would pay ${amountText(schedule.amount)} to ${schedule.recipient} every ${schedule.everyBlocks} blocks, ` +
                  `${schedule.totalPayments} times${schedule.memo ? ` ("${schedule.memo}")` : ''}. ${approvals} of ${laneRoles.quorum ?? 1} approvals so far. ` +
                  'The call below approves; use method RejectSchedule with the same arguments to vote against.',
                who: 'you',
                team: policy.lane,
                schedule: schedule.id,
                timing: { currentHeight: workspace.height },
                call: formatUnsignedCall(call, ['programID', 'lane', 'scheduleID'], rawAddress, undefined, options.siteUrl),
              })
            } else {
              incrementRole(waitingByRole, 'Approver')
            }
          }
        }
      }

      // 4. Per-item duties & role-gated actions
      for (const item of workspace.activity[policy.lane]?.items ?? []) {
        const deadline = BigInt(item.deadline)
        const expired = item.canExpire || (height > 0n && height >= deadline)

        if (item.status === 'reserved' && expired) {
          // Keeper duty: Expire (anyone)
          const call: Call = {
            realm: treasuryRealm,
            method: 'Expire',
            args: [program.id, policy.lane, item.id],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'expire',
            duty: 'expire',
            what: `Expire ${policy.lane} ${kind === 'open_grants' ? 'grant application' : 'request'} #${item.id}`,
            why: `Deadline block ${item.deadline} has passed. Anyone can expire it to release ${amountText(item.amount)} back to the fund.`,
            who: 'anyone',
            team: policy.lane,
            item: item.id,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: item.deadline,
              ...(height > 0n && { blocksPastDue: (height - deadline).toString() }),
            },
            call: formatUnsignedCall(call, ['programID', 'lane', 'itemID'], rawAddress, undefined, options.siteUrl),
          })
          continue
        }

        if (item.status === 'reserved') {
          const details = itemDetailsByKey.get(`${policy.lane}:${item.id}`)
          const blocksUntilDeadline = height > 0n && deadline > height ? (deadline - height).toString() : undefined

          // Check Optimistic Settle
          if (kind === 'optimistic' && details && !details.vetoedBy && !details.settled) {
            const challengeEnd = BigInt(details.challengeEnd ?? '0')
            if (challengeEnd > 0n && height > 0n && height >= challengeEnd) {
              if (!policy.frozen) {
                const args = multiAsset ? [program.id, policy.lane, item.id] : [program.id, item.id]
                const params = multiAsset ? ['programID', 'lane', 'itemID'] : ['programID', 'itemID']
                const call: Call = {
                  realm: policy.path,
                  method: 'Settle',
                  args,
                  release,
                  program: program.id,
                }
                actions.push({
                  kind: 'settle',
                  duty: 'settle',
                  what: `Settle ${policy.lane} proposal #${item.id}`,
                  why: `Challenge window ended at block ${details.challengeEnd} with no veto. Anyone can settle before deadline block ${item.deadline}.`,
                  who: 'anyone',
                  team: policy.lane,
                  item: item.id,
                  timing: {
                    currentHeight: workspace.height,
                    dueAtBlock: details.challengeEnd,
                    expiresAtBlock: item.deadline,
                    ...(blocksUntilDeadline && { blocksRemaining: blocksUntilDeadline }),
                    blocksPastDue: (height - challengeEnd).toString(),
                  },
                  call: formatUnsignedCall(call, params, rawAddress, undefined, options.siteUrl),
                })
              }
              continue
            } else if (challengeEnd > 0n) {
              upcoming.push({
                kind: 'settle',
                duty: 'settle',
                what: `Settle ${policy.lane} proposal #${item.id}`,
                why: `Challenge window is open until block ${details.challengeEnd}.`,
                who: 'anyone',
                team: policy.lane,
                item: item.id,
                timing: {
                  currentHeight: workspace.height,
                  dueAtBlock: details.challengeEnd,
                  ...(height > 0n && challengeEnd > height && { blocksUntilDue: (challengeEnd - height).toString() }),
                },
              })
            }
          }

          // Check Deadlock on Maintenance, Escalation Tier 3, or Open Grants (ResolveDeadlock exists from release 3).
          if (
            hasDynamicLanes(release) &&
            (kind === 'maintenance' || kind === 'escalation' || kind === 'open_grants') &&
            laneRoles &&
            details &&
            isItemDeadlocked(kind, laneRoles, details)
          ) {
            const args = multiAsset ? [program.id, policy.lane, item.id] : [program.id, item.id]
            const params = multiAsset ? ['programID', 'lane', 'itemID'] : ['programID', 'itemID']
            const call: Call = {
              realm: policy.path,
              method: 'ResolveDeadlock',
              args,
              release,
              program: program.id,
            }
            actions.push({
              kind: 'resolve_deadlock',
              duty: 'resolve_deadlock',
              what: `Resolve deadlock on ${policy.lane} ${kind === 'open_grants' ? 'grant application' : 'request'} #${item.id}`,
              why: `Remaining eligible reviewers can no longer reach quorum. Anyone can resolve the deadlock and release ${amountText(item.amount)} back to the fund.`,
              who: 'anyone',
              team: policy.lane,
              item: item.id,
              timing: {
                currentHeight: workspace.height,
                expiresAtBlock: item.deadline,
                ...(blocksUntilDeadline && { blocksRemaining: blocksUntilDeadline }),
              },
              call: formatUnsignedCall(call, params, rawAddress, undefined, options.siteUrl),
            })
            continue
          }

          // Otherwise item is awaiting a role's review
          const waitingRole =
            kind === 'optimistic'
              ? 'Guardian'
              : kind === 'reimbursements'
                ? 'Finance approver'
                : kind === 'open_grants'
                  ? 'Review committee'
                  : kind === 'escalation'
                    ? details?.tier === 1
                      ? 'Petty approver'
                      : details?.tier === 2
                        ? 'Finance approver'
                        : 'Tier 3 reviewers'
                    : 'Approver'
          if (kind === 'escalation' && details?.tier === 3) {
            // Tier 3 needs the finance approver and a reviewer quorum; count whichever is still missing.
            const approvals = details.votes.filter((vote) => vote === 'approved').length
            if (!details.financeVote) incrementRole(waitingByRole, 'Finance approver')
            if (approvals < (laneRoles?.quorum ?? 2)) incrementRole(waitingByRole, 'Tier 3 reviewers')
          } else {
            incrementRole(waitingByRole, waitingRole)
          }

          if (rawAddress && laneRoles && details) {
            const eligibility = checkReviewEligibility(release, kind, policy, laneRoles, details, rawAddress, height)
            if (eligibility.eligible && (kind === 'optimistic' || details.evidence)) {
              const primaryAction: 'approve' | 'reject' | 'veto' =
                kind === 'optimistic'
                  ? 'veto'
                  : eligibility.actions.includes('approve')
                    ? 'approve'
                    : 'reject'
              const { call, params } = buildReviewCall(
                program,
                policy,
                kind,
                item,
                details.evidence,
                primaryAction,
              )
              const why =
                kind === 'optimistic'
                  ? `Proposal #${item.id} (${amountText(item.amount)} to ${item.recipient}) is in its challenge window until block ${details.challengeEnd}. Veto if it should be blocked.`
                  : primaryAction === 'reject'
                    ? `Team "${policy.lane}" is frozen, so ${kind === 'open_grants' ? 'grant application' : 'request'} #${item.id} (${amountText(item.amount)} to ${item.recipient}) cannot be approved; you may reject it before deadline block ${item.deadline}.`
                    : `${kind === 'open_grants' ? 'Grant application' : 'Request'} #${item.id} (${amountText(item.amount)} to ${item.recipient}) is waiting for your ${eligibility.roleLabel.toLowerCase()} decision before block ${item.deadline}. Call verify_evidence before approving (or use prepare_review to reject${eligibility.actions.includes('approve_partial') ? ' or partially approve' : ''}).`

              actions.push({
                kind: 'review',
                what:
                  kind === 'optimistic'
                    ? `Review or veto ${policy.lane} proposal #${item.id}`
                    : `Review ${policy.lane} ${kind === 'open_grants' ? 'grant application' : 'request'} #${item.id}`,
                why,
                who: 'you',
                team: policy.lane,
                item: item.id,
                timing: (() => {
                  // A guardian's window closes at challengeEnd, well before the hold deadline.
                  const expiresAtBlock = kind === 'optimistic' && details.challengeEnd ? details.challengeEnd : item.deadline
                  const expiresAt = BigInt(expiresAtBlock)
                  const blocksRemaining = height > 0n && expiresAt > height ? (expiresAt - height).toString() : undefined
                  return { currentHeight: workspace.height, expiresAtBlock, ...(blocksRemaining && { blocksRemaining }) }
                })(),
                call: formatUnsignedCall(call, params, rawAddress, undefined, options.siteUrl),
              })
            }
          }
          continue
        }

        if (item.status === 'approved' && !item.paid) {
          incrementRole(waitingByRole, 'Recipient')
          if (rawAddress && item.recipient === rawAddress) {
            const call: Call = {
              realm: treasuryRealm,
              method: 'Withdraw',
              args: [program.id, policy.lane, item.id],
              release,
              program: program.id,
            }
            actions.push({
              kind: 'withdraw',
              what: `Withdraw approved payout for ${policy.lane} #${item.id}`,
              why: `Request #${item.id} is approved for ${amountText(item.amount)} and payable to your address.`,
              who: 'you',
              team: policy.lane,
              item: item.id,
              timing: { currentHeight: workspace.height },
              call: formatUnsignedCall(call, ['programID', 'lane', 'itemID'], rawAddress, undefined, options.siteUrl),
            })
          }
        }
      }
    }

    // 5. Legacy v1-v4 sponsor refund withdrawal
    if (refund && !refund.paid && !hasEarmarks(release)) {
      incrementRole(waitingByRole, 'Treasurer')
      if (rawAddress && refund.recipient === rawAddress) {
        const call: Call = {
          realm: treasuryRealm,
          method: 'Withdraw',
          args: [program.id, 'refund', '0'],
          release,
          program: program.id,
        }
        actions.push({
          kind: 'withdraw',
          what: `Withdraw sponsor refund for Fund #${id}`,
          why: `Fund #${id} closed with ${amountText(refund.amount)} ready to withdraw to the sponsor.`,
          who: 'you',
          team: 'refund',
          item: '0',
          timing: { currentHeight: workspace.height },
          call: formatUnsignedCall(call, ['programID', 'lane', 'itemID'], rawAddress, undefined, options.siteUrl),
        })
      }
    }

    // 6. Release 5 donor redemptions
    if (hasEarmarks(release)) {
      // Count redeemable buckets waiting on donors
      const redeemableBuckets = [
        ...(program.general?.redeemable ? ['general'] : []),
        ...policies.filter((p) => p.earmark?.redeemable).map((p) => p.lane),
      ]
      for (const _bucket of redeemableBuckets) {
        incrementRole(waitingByRole, 'Donor')
      }
      if (rawAddress && donorReceipt) {
        for (const stake of donorReceipt.stakes) {
          if (!stake.redeemable) continue
          const bucketName = stake.earmark || 'general'
          const call: Call = {
            realm: treasuryRealm,
            method: 'Redeem',
            args: [program.id, stake.earmark],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'redeem',
            what: `Redeem donor refund from ${bucketName === 'general' ? 'general fund' : `team "${bucketName}"`}`,
            why: `Your pro-rata refund (estimated ${amountText(stake.estimate)}) is redeemable now.`,
            who: 'you',
            ...(stake.earmark && { team: stake.earmark }),
            timing: { currentHeight: workspace.height },
            call: formatUnsignedCall(call, ['programID', 'earmark'], rawAddress, undefined, options.siteUrl),
          })
        }
      }
    }

    // 7. Fund-level timelocked ExecuteReserveFloor (anyone, Active)
    if (program.pendingFloorETA && program.pendingFloorETA !== '0' && status === 'active') {
      const eta = BigInt(program.pendingFloorETA)
      if (height > 0n && height >= eta) {
        const call: Call = {
          realm: treasuryRealm,
          method: 'ExecuteReserveFloor',
          args: [program.id],
          release,
          program: program.id,
        }
        actions.push({
          kind: 'execute_reserve_floor',
          duty: 'execute_reserve_floor',
          what: `Apply queued reserve floor change (${program.pendingFloor})`,
          why: `The reserve floor timelock ended at block ${program.pendingFloorETA}. Anyone can execute it.`,
          who: 'anyone',
          timing: {
            currentHeight: workspace.height,
            dueAtBlock: program.pendingFloorETA,
            blocksPastDue: (height - eta).toString(),
          },
          call: formatUnsignedCall(call, ['programID'], rawAddress, undefined, options.siteUrl),
        })
      } else {
        upcoming.push({
          kind: 'execute_reserve_floor',
          duty: 'execute_reserve_floor',
          what: `Apply queued reserve floor change (${program.pendingFloor})`,
          why: `Timelocked until block ${program.pendingFloorETA}.`,
          who: 'anyone',
          timing: {
            currentHeight: workspace.height,
            dueAtBlock: program.pendingFloorETA,
            ...(height > 0n && { blocksUntilDue: (eta - height).toString() }),
          },
        })
      }
    }

    // 8. Fund-level timelocked ExecuteAddPolicy (anyone, Active, v5)
    if (hasEarmarks(release) && status === 'active') {
      for (const pending of program.pendingPolicies ?? []) {
        const eta = BigInt(pending.eta)
        if (height > 0n && height >= eta) {
          const call: Call = {
            realm: treasuryRealm,
            method: 'ExecuteAddPolicy',
            args: [program.id, pending.lane],
            release,
            program: program.id,
          }
          actions.push({
            kind: 'execute_add_policy',
            duty: 'execute_add_policy',
            what: `Add queued team "${pending.lane}"`,
            why: `The safety delay for adding team "${pending.lane}" ended at block ${pending.eta}. Anyone can execute it.`,
            who: 'anyone',
            team: pending.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: pending.eta,
              blocksPastDue: (height - eta).toString(),
            },
            call: formatUnsignedCall(call, ['programID', 'lane'], rawAddress, undefined, options.siteUrl),
          })
        } else {
          upcoming.push({
            kind: 'execute_add_policy',
            duty: 'execute_add_policy',
            what: `Add queued team "${pending.lane}"`,
            why: `Timelocked until block ${pending.eta}.`,
            who: 'anyone',
            team: pending.lane,
            timing: {
              currentHeight: workspace.height,
              dueAtBlock: pending.eta,
              ...(height > 0n && { blocksUntilDue: (eta - height).toString() }),
            },
          })
        }
      }
    }

    // 9. FinalizeClose (anyone, when status is issuance_closed and activeReservations === '0')
    if (status === 'issuance_closed') {
      if (program.activeReservations === '0') {
        const call: Call = {
          realm: treasuryRealm,
          method: 'FinalizeClose',
          args: [program.id],
          release,
          program: program.id,
        }
        actions.push({
          kind: 'finalize_close',
          duty: 'finalize_close',
          what: `Finalize close of Fund #${id}`,
          why: 'Issuance is closed and no active reservations remain. Anyone can finalize close so refunds become redeemable.',
          who: 'anyone',
          timing: {
            currentHeight: workspace.height,
            ...(program.issueEndHeight !== '0' && { dueAtBlock: program.issueEndHeight }),
          },
          call: formatUnsignedCall(call, ['programID'], rawAddress, undefined, options.siteUrl),
        })
      } else {
        upcoming.push({
          kind: 'finalize_close',
          duty: 'finalize_close',
          what: `Finalize close of Fund #${id}`,
          why: `Waiting for ${program.activeReservations} active reservation(s) to finish before finalization.`,
          who: 'anyone',
          timing: { currentHeight: workspace.height },
        })
      }
    }

  // When no address is given, actions already contain only who === 'anyone' duties.
  const filteredActions = rawAddress ? actions : actions.filter((entry) => entry.who === 'anyone')

  return {
    release,
    fund: id,
    ...(rawAddress && { address: rawAddress }),
    status,
    height: workspace.height,
    workspace,
    teams,
    rolesByLane,
    itemDetailsByKey,
    donorReceipt,
    actions: filteredActions,
    upcoming,
    waitingByRole,
    attentionCount: appAttention.length,
  }
}

export async function handleGetNextActions(
  args: { fund: string; address?: string; release?: string },
  options: { siteUrl?: string } = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const rawAddress = args.address?.trim() || undefined
    if (rawAddress && !isAddress(rawAddress)) {
      return toolError('Enter a valid Gno address (g1...).')
    }

    const result = await computeFundNextActions(release, id, rawAddress, options)
    const { status, height, actions: filteredActions, upcoming, waitingByRole, attentionCount } = result

    const waitingSummary = Object.entries(waitingByRole)
      .map(([role, count]) => `${count} waiting on ${role}`)
      .join(', ')

    const summaryParts = [
      filteredActions.length === 0
        ? rawAddress
          ? `No actions due right now for ${rawAddress} in Fund #${id} (release ${release}, block ${height}).`
          : `No permissionless keeper duties due right now in Fund #${id} (release ${release}, block ${height}).`
        : `Found ${filteredActions.length} action${filteredActions.length === 1 ? '' : 's'} due now in Fund #${id} (release ${release}, block ${height}): ${filteredActions
            .map((a) => `${a.what} [${a.who}]`)
            .join('; ')}.`,
      upcoming.length > 0 ? `${upcoming.length} upcoming keeper ${upcoming.length === 1 ? 'duty' : 'duties'} not yet due.` : '',
      waitingSummary ? `Waiting by role: ${waitingSummary}.` : '',
    ].filter(Boolean)

    return toolSuccess(summaryParts.join(' '), {
      release,
      fund: id,
      ...(rawAddress && { address: rawAddress }),
      status,
      height,
      actions: filteredActions,
      upcoming,
      waitingByRole,
      attentionCount,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}
