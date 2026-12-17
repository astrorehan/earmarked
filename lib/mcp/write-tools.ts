import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import {
  decideItem,
  fundProgram,
  MAX_MEMO_BYTES,
  settleProposal,
  submitItem,
  treasuryAction,
  vetoProposal,
} from '../actions'
import { isBankDenom, isProgramAsset, isTokenAsset, programDenom } from '../assets'
import {
  CURRENT_RELEASE,
  findPolicy,
  formatBlocksDuration,
  hasDynamicLanes,
  hasEarmarks,
  hasMultiAsset,
  hasOpenFunding,
  isExitWindowOpen,
  isMainnet,
  isNonNegativeInt64,
  isPolicyLane,
  isPositiveInt64,
  isRelease,
  knownPolicyKind,
  networkOf,
  realms,
  releasePlace,
  RELEASES,
  type PolicyKind,
  type Release,
  type SpendConstraint,
} from '../budget'
import { depositAddress, validateRefundAddress } from '../deposit'
import { generateNonce, linkProofDigest, normalizePublicLink, proofDigest } from '../evidence'
import { gasForMethod } from '../gas'
import { formatLeftoverPreviewNote, previewPooledLeftovers } from '../leftover-preview'
import {
  getDeposit,
  getDonor,
  getExposure,
  getItemDetails,
  getLatestProgram,
  getOpenApplicationOf,
  getPolicyDetails,
  getProgram,
  getSpendCheck,
  getStipendSchedule,
  getWorkspace,
  OnyxError,
} from '../onyx'
import {
  buildSetupCalls,
  cloneTemplatePlan,
  createBlankTeam,
  getSetupTemplate,
  parseAddressList,
  predictNextProgramId,
  validateSetupPlan,
  type SetupPlan,
  type SetupTeamKind,
  type SetupTeamPlan,
  type SetupTemplateId,
} from '../setup-plan'
import { buildBatchSignUrl } from '../sign-link'
import { evaluatePolicySpend } from '../spending'
import { gnokeyCommand, isAddress, isOnyxRealmPath, type Call } from '../wallet'
import {
  checkReviewEligibility,
  effectiveProgramStatus,
  isItemDeadlocked,
  KEEPER_DUTIES,
  type KeeperDuty,
} from './authority'
import {
  appendSignLine,
  buildTxlinkUrl,
  formatError,
  formatUnsignedCall,
  programUnit,
  readableAmount,
  requireAmount,
  requireItemId,
  requireProgramId,
  requireTeam,
  resolveRelease,
  resolveSignBase,
  SPEND_CONSTRAINT_EXPLANATIONS,
  toolError,
  toolSuccess,
  type ToolResult,
} from './format'

export { buildTxlinkUrl, KEEPER_DUTIES, type KeeperDuty }

/** Keeps pure text evidence payloads comfortably within serverless JSON-RPC limits. */
export const MAX_EVIDENCE_TEXT_BYTES = 262_144

const hex64Pattern = /^[a-f0-9]{64}$/
const methodPattern = /^[A-Z][A-Za-z0-9_]{0,63}$/
const keyNamePattern = /^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$/
const invalidMemoPattern = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|[|\[\]<>]/u

/** The same gas, fee and storage deposit cap the app signs with (lib/gas.ts). */
const gasForCall = gasForMethod

function validateMemo(value: string, label: string, required = false): string {
  if (required && !value.trim()) {
    throw new Error(`${label} is required.`)
  }
  if (new TextEncoder().encode(value).length > MAX_MEMO_BYTES) {
    throw new Error(`${label} can be at most ${MAX_MEMO_BYTES} UTF-8 bytes.`)
  }
  if (invalidMemoPattern.test(value)) {
    throw new Error(`${label} must be a single line of printable text without |, [, ], <, or >.`)
  }
  return value
}

export type PrepareOptions = {
  siteUrl?: string
}

export async function handlePrepareFund(
  args: {
    fund: string
    amount: string
    earmark?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const amount = requireAmount(args.amount)
    const earmark = args.earmark?.trim() ?? ''
    if (earmark && !hasEarmarks(release)) {
      return toolError(`Earmarked funding needs release 5 or 6 (requested release "${release}").`)
    }

    const program = await getProgram(release, id)
    if (program.status !== 'draft' && program.status !== 'active') {
      return toolError(`Fund #${id} is "${program.status}" and cannot be funded.`)
    }
    const opening = program.status === 'draft'
    if (opening && earmark) {
      return toolError('The opening deposit always goes to the general fund. Omit earmark when opening a draft.')
    }
    const asset = programDenom(program)
    if (!asset || !isProgramAsset(asset)) {
      return toolError(`Fund #${id} does not report a valid program asset.`)
    }
    const token = isTokenAsset(asset)

    let call: Call
    let paramNames: string[]
    let targetBucket = program.general
    if (hasEarmarks(release) && !opening) {
      if (earmark) {
        if (!isPolicyLane(earmark, release)) return toolError(`"${earmark}" is not a valid team name for release ${release}.`)
        const policy = findPolicy(program, earmark)
        if (!policy) return toolError(`Team "${earmark}" does not exist in Fund #${id}.`)
        if (policy.retired) return toolError(`Team "${earmark}" is retired and cannot receive earmarked funding.`)
        if (isExitWindowOpen(policy, program.status)) {
          return toolError(
            `Team "${earmark}" has a queued limit change (executable from block ${policy.pendingCapsETA}); deposit after it is applied or canceled.`,
          )
        }
        targetBucket = policy.earmark
      }
      call = {
        realm: realms(release).treasury,
        method: token ? 'FundToken' : 'Fund',
        args: token ? [program.id, earmark, amount] : [program.id, earmark],
        ...(!token && { amount, denom: asset }),
        release,
        program: program.id,
      }
      paramNames = token ? ['programID', 'earmark', 'amount'] : ['programID', 'earmark']
    } else {
      call = fundProgram(program).prepare([amount])
      paramNames = token ? ['programID', 'amount'] : ['programID']
    }

    const leftoverPreview =
      hasEarmarks(release) && !opening && targetBucket
        ? previewPooledLeftovers(targetBucket, amount)
        : null
    const leftoverNote = leftoverPreview ? formatLeftoverPreviewNote(leftoverPreview, asset, earmark) : undefined

    const bucketLabel = opening
      ? 'opening deposit (general fund)'
      : earmark
        ? `earmarked for team "${earmark}"`
        : 'general fund'
    const data = formatUnsignedCall(
      call,
      paramNames,
      args.caller,
      {
        asset,
        ...(hasEarmarks(release) && !opening && { earmark: earmark || 'general' }),
        ...(token && { requiresTokenApproval: true }),
        ...(leftoverPreview && leftoverNote && {
          leftoverPreview: {
            backing: leftoverPreview.backing.toString(),
            contributed: leftoverPreview.live.toString(),
            backingPercent: leftoverPreview.backingPercent,
            immediateRefundEstimate: leftoverPreview.immediateRefund?.toString(),
            note: leftoverNote,
          },
        }),
      },
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned ${call.method} call for Fund #${id} (release ${release}): ` +
        `${readableAmount(amount, asset)} (${bucketLabel}).` +
        (leftoverNote ? ` ${leftoverNote}` : '') +
        (token ? ' Remember to approve the treasury realm on the GRC20 token first if allowance is insufficient.' : ''),
      data.signUrl,
    )

    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareSubmitRequest(
  args: {
    fund: string
    team: string
    recipient: string
    amount: string
    holdBlocks: string
    proofDigest: string
    memo?: string
    itemId?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const recipient = args.recipient.trim()
    if (!isAddress(recipient)) return toolError('Enter a valid payee Gno address (g1...).')
    const amount = requireAmount(args.amount)
    const holdBlocks = requireAmount(args.holdBlocks, 'holdBlocks')
    const digest = args.proofDigest.trim().toLowerCase()
    if (!hex64Pattern.test(digest)) {
      return toolError('Enter a 64-character lowercase hex SHA-256 proofDigest.')
    }
    const memo = validateMemo(args.memo ?? '', 'Memo')

    const program = await getProgram(release, id)
    if (program.status !== 'active') {
      return toolError(`Fund #${id} is "${program.status}" and cannot accept new requests.`)
    }
    const policy = findPolicy(program, team)
    if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
    if (!policy.registered) return toolError(`Team "${team}" is not registered yet.`)
    if (policy.retired) return toolError(`Team "${team}" is retired and cannot accept new requests.`)
    if (policy.frozen) return toolError(`Team "${team}" is frozen and cannot accept new requests until it is unfrozen.`)
    if (hasEarmarks(release) && isExitWindowOpen(policy, program.status)) {
      return toolError(
        `Team "${team}" is paused in its exit window while a limit change is queued (executable from block ${policy.pendingCapsETA}); submit after it is applied or canceled.`,
      )
    }
    if (BigInt(holdBlocks) > BigInt(program.maxHoldBlocks)) {
      return toolError(`holdBlocks (${holdBlocks}) exceeds the fund maxHoldBlocks (${program.maxHoldBlocks}).`)
    }

    const roles = await getPolicyDetails(release, id, team)
    const kind: PolicyKind = roles.kind ?? knownPolicyKind(release, team, policy.path)
    if (kind === 'custom') {
      return toolError(`Team "${team}" uses a custom policy realm (${policy.path}); prepare calls directly against it.`)
    }
    if (kind === 'open_grants') {
      return toolError(
        `Team "${team}" is an open grants lane where the caller applies for themselves (no separate recipient). Call prepare_apply_open_grant instead.`,
      )
    }
    if (kind === 'stipends') {
      return toolError(
        `Team "${team}" pays by recurring schedule, not by one-off request. Call prepare_stipend with action "propose" instead.`,
      )
    }

    // optimistic/v3 panics on holdBlocks <= challenge; v4+ on holdBlocks < challenge + 2.
    const minHold = roles.challengeBlocks ? BigInt(roles.challengeBlocks) + (hasMultiAsset(release) ? 2n : 1n) : 0n
    if (kind === 'optimistic' && roles.challengeBlocks && BigInt(holdBlocks) < minHold) {
      return toolError(`holdBlocks must be at least ${minHold} for this optimistic team.`)
    }

    if (kind === 'escalation' && roles.limits && hasEarmarks(release)) {
      const pettyLimit = BigInt(roles.limits.pettyLimit)
      const standardLimit = BigInt(roles.limits.standardLimit)
      const amt = BigInt(amount)
      const isPetty = Boolean(roles.pettyApprover && recipient === roles.pettyApprover)
      const isFinance = Boolean(roles.financeOfficer && recipient === roles.financeOfficer)
      const eligibleReviewers = roles.reviewers.filter((r) => r !== recipient && r !== roles.submitter)
      const lacksTier3Quorum = roles.quorum !== undefined && eligibleReviewers.length < roles.quorum

      const needsExposure =
        (isPetty && amt <= pettyLimit) ||
        (isFinance && amt <= pettyLimit) ||
        (lacksTier3Quorum && amt <= standardLimit)
      const prior = needsExposure ? BigInt((await getExposure(id, team, recipient, release)).exposure) : 0n
      const exposure = prior + amt
      const tier = exposure <= pettyLimit ? 1 : exposure <= standardLimit ? 2 : 3

      if (tier === 1 && isPetty) {
        return toolError('Petty approver cannot be the recipient for a tier 1 request.')
      }
      if (tier >= 2 && isFinance) {
        return toolError('Finance approver cannot be the recipient for a tier 2 or tier 3 request.')
      }
      if (tier === 3 && lacksTier3Quorum) {
        return toolError('Choose a payee who leaves enough eligible reviewers to meet tier 3 quorum.')
      }
    }

    const spend: {
      allowed: boolean
      bindingConstraint: SpendConstraint | ''
      maxAllowed: string
    } = hasDynamicLanes(release)
      ? await getSpendCheck(release, id, team, amount)
      : (() => {
          const evaluated = evaluatePolicySpend(program, policy, BigInt(amount))
          return {
            allowed: evaluated.allowed,
            bindingConstraint: evaluated.bindingConstraint ?? '',
            maxAllowed: evaluated.maxAllowed.toString(),
          }
        })()
    if (!spend.allowed) {
      const constraint: SpendConstraint | null = spend.bindingConstraint || null
      const info = constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint] : null
      const reason = constraint
        ? `${constraint}${info ? `: ${info.label.toLowerCase()}` : ''}`
        : 'spend limit exceeded'
      return toolError(
        `Team "${team}" cannot take ${readableAmount(amount, programUnit(program))} right now (${reason}). ` +
          `The largest amount that fits is ${readableAmount(spend.maxAllowed, programUnit(program))}. Call check_spend for details.`,
      )
    }

    const legacy = !hasDynamicLanes(release)
    let call: Call
    let paramNames: string[]

    if (hasEarmarks(release) || kind === 'escalation') {
      const submitMethod: Record<Exclude<PolicyKind, 'custom' | 'open_grants' | 'stipends'>, string> = {
        maintenance: 'SubmitMilestone',
        reimbursements: 'SubmitExpense',
        optimistic: 'Propose',
        escalation: 'Submit',
      }
      if (kind === 'reimbursements' && recipient === roles.reviewers[0]) {
        return toolError('Choose a payee other than the finance approver.')
      }
      if (kind === 'optimistic' && roles.submitter === recipient) {
        return toolError('Choose a payee other than the requester.')
      }
      if (
        kind === 'maintenance' &&
        roles.quorum !== undefined &&
        roles.reviewers.filter((r) => r !== recipient).length < roles.quorum
      ) {
        return toolError('Choose a payee who leaves enough eligible reviewers to meet quorum.')
      }
      call = {
        realm: policy.path,
        method: submitMethod[kind],
        args: [program.id, team, recipient, amount, holdBlocks, digest, memo],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'lane', 'recipient', 'amount', 'holdBlocks', 'proofDigest', 'memo']
    } else {
      const values = legacy
        ? [requireItemId(args.itemId ?? ''), recipient, amount, holdBlocks, digest]
        : [recipient, amount, holdBlocks, digest, memo]
      call = submitItem(program, team, roles).prepare(values)
      paramNames = legacy
        ? ['programID', 'itemID', 'recipient', 'amount', 'holdBlocks', 'proofDigest']
        : hasMultiAsset(release)
          ? ['programID', 'lane', 'recipient', 'amount', 'holdBlocks', 'proofDigest', 'memo']
          : ['programID', 'recipient', 'amount', 'holdBlocks', 'proofDigest', 'memo']
    }

    const data = formatUnsignedCall(call, paramNames, args.caller, { team, policyKind: kind }, options.siteUrl)
    const summary = appendSignLine(
      `Prepared unsigned ${call.method} call on "${team}" (${kind}, release ${release}) ` +
        `in Fund #${id}: ${readableAmount(amount, programUnit(program))} to ${recipient}, hold ${holdBlocks} blocks.`,
      data.signUrl,
    )

    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareReview(
  args: {
    fund: string
    team: string
    item: string
    action: 'approve' | 'reject' | 'approve_partial' | 'veto' | 'settle'
    evidence?: string
    approvedAmount?: string
    reason?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const itemId = requireItemId(args.item)

    if (args.action === 'approve_partial' && !hasEarmarks(release)) {
      return toolError(`Partial approval (approve_partial) requires release 5 or 6 (requested release "${release}").`)
    }
    if ((args.action === 'veto' || args.action === 'settle') && !hasDynamicLanes(release)) {
      return toolError(`Action "${args.action}" requires release 3 or newer (requested release "${release}").`)
    }

    const [workspace, details, roles] = await Promise.all([
      getWorkspace(release, id),
      getItemDetails(release, id, team, itemId),
      getPolicyDetails(release, id, team),
    ])
    const { program } = workspace
    const height = BigInt(workspace.height || '0')
    const policy = findPolicy(program, team)
    if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
    const kind: PolicyKind = roles.kind ?? knownPolicyKind(release, team, policy.path)
    if (kind === 'custom') {
      return toolError(`Team "${team}" uses a custom policy realm (${policy.path}).`)
    }

    if (details.vetoedBy) {
      return toolError(`Proposal #${itemId} was vetoed by ${details.vetoedBy} and cannot be reviewed.`)
    }
    if (details.settled) {
      return toolError(`Proposal #${itemId} is already settled.`)
    }
    if (details.reservation.status !== 'reserved') {
      return toolError(`Request #${itemId} on team "${team}" is ${details.reservation.status}, not pending.`)
    }
    const deadline = BigInt(details.reservation.deadline)
    if (details.reservation.canExpire || (height > 0n && height >= deadline)) {
      return toolError(
        `Request #${itemId} passed its deadline at block ${details.reservation.deadline}${height > 0n ? ` (current height is ${workspace.height})` : ''}. Expire it instead.`,
      )
    }
    if (
      policy.frozen &&
      (args.action === 'approve' || args.action === 'approve_partial' || args.action === 'settle')
    ) {
      return toolError(
        `Team "${team}" is frozen; requests cannot be ${args.action === 'settle' ? 'settled' : 'approved'} until it is unfrozen.`,
      )
    }

    if (kind === 'optimistic' && args.action !== 'veto' && args.action !== 'settle') {
      return toolError(`Optimistic team "${team}" supports actions "veto" or "settle" (got "${args.action}").`)
    }
    if (kind !== 'optimistic' && (args.action === 'veto' || args.action === 'settle')) {
      return toolError(`Team "${team}" (${kind}) does not support action "${args.action}".`)
    }
    if (args.action === 'approve_partial' && kind !== 'reimbursements' && kind !== 'escalation' && kind !== 'open_grants') {
      return toolError('Partial approval is only supported on reimbursements, escalation, or open grants teams.')
    }

    const trimmedCaller = args.caller?.trim()
    const validCaller = trimmedCaller && isAddress(trimmedCaller) ? trimmedCaller : undefined

    if (kind === 'escalation' && args.action === 'approve_partial' && (details.tier ?? 1) === 3) {
      if (validCaller && validCaller !== roles.financeOfficer) {
        return toolError(
          `Only the finance approver${roles.financeOfficer ? ` (${roles.financeOfficer})` : ''} can partially approve tier 3 requests.`,
        )
      }
      if (details.financeVote) {
        return toolError(
          `Finance approver already voted on tier 3 request #${itemId}; partial approval is only available before the finance approver votes.`,
        )
      }
    }

    if (validCaller && args.action !== 'settle') {
      if (kind === 'escalation' && details.financeVoter && details.financeVoter === validCaller) {
        return toolError(`Caller ${validCaller} already voted on request #${itemId}.`)
      }
      const eligibility = checkReviewEligibility(
        release,
        kind,
        { ...policy, lane: team },
        roles,
        details,
        validCaller,
        height,
      )
      if (!eligibility.eligible) {
        if (eligibility.blockedReason) {
          return toolError(
            `Caller ${validCaller} cannot ${args.action} request #${itemId} on team "${team}": ${eligibility.blockedReason}`,
          )
        }
        const tier = details.tier ?? 1
        const roleHint =
          kind === 'optimistic'
            ? `not a guardian for optimistic team "${team}"`
            : kind === 'maintenance' || kind === 'open_grants'
              ? `not a registered reviewer for team "${team}"`
              : kind === 'reimbursements'
                ? `not the finance approver for team "${team}"`
                : tier === 1
                  ? `not the petty approver for tier 1 requests on team "${team}"`
                  : tier === 2
                    ? `not the finance approver for tier 2 requests on team "${team}"`
                    : `not the finance approver or a registered reviewer for tier 3 requests on team "${team}"`
        return toolError(`Caller ${validCaller} is ${roleHint}.`)
      }
      if (!eligibility.actions.includes(args.action)) {
        return toolError(
          `Caller ${validCaller} (${eligibility.roleLabel}) cannot perform "${args.action}" on request #${itemId} on team "${team}" (allowed: ${eligibility.actions.join(', ')}).`,
        )
      }
    }

    const multiAsset = hasMultiAsset(release)
    const providedEvidence = args.evidence?.trim().toLowerCase()
    const commitment = details.evidence.toLowerCase()
    if (providedEvidence) {
      if (!hex64Pattern.test(providedEvidence)) {
        return toolError('evidence must be a 64-character lowercase hex SHA-256 commitment.')
      }
      if (commitment && providedEvidence !== commitment) {
        return toolError('Provided evidence commitment does not match the on-chain commitment for this item.')
      }
    }
    const evidenceValue = providedEvidence || commitment

    let call: Call
    let paramNames: string[]

    if (kind === 'optimistic') {
      const challengeEnd = BigInt(details.challengeEnd ?? '0')
      if (args.action === 'veto') {
        if (challengeEnd > 0n && height > 0n && height >= challengeEnd) {
          return toolError(
            `Challenge window ended at block ${details.challengeEnd} (current height is ${workspace.height}); proposal #${itemId} can no longer be vetoed.`,
          )
        }
        const reason = validateMemo(args.reason ?? '', 'Reason')
        if (hasEarmarks(release)) {
          call = {
            realm: policy.path,
            method: 'Veto',
            args: [program.id, team, itemId, reason],
            release,
            program: program.id,
          }
        } else {
          call = vetoProposal(program, details.reservation).prepare([reason])
        }
        paramNames = multiAsset ? ['programID', 'lane', 'itemID', 'reason'] : ['programID', 'itemID', 'reason']
      } else if (args.action === 'settle') {
        if (challengeEnd === 0n || height === 0n || height < challengeEnd) {
          return toolError(
            `Proposal #${itemId} cannot be settled yet: challenge window ends at block ${details.challengeEnd ?? '0'}${height > 0n ? ` (current height is ${workspace.height})` : ''}. Settle opens at block ${details.challengeEnd ?? '0'}.`,
          )
        }
        if (hasEarmarks(release)) {
          call = {
            realm: policy.path,
            method: 'Settle',
            args: [program.id, team, itemId],
            release,
            program: program.id,
          }
        } else {
          call = settleProposal(program, details.reservation).prepare([])
        }
        paramNames = multiAsset ? ['programID', 'lane', 'itemID'] : ['programID', 'itemID']
      } else {
        return toolError(`Optimistic team "${team}" supports actions "veto" or "settle" (got "${args.action}").`)
      }
    } else if (args.action === 'approve_partial') {
      if (!hasEarmarks(release) || (kind !== 'reimbursements' && kind !== 'escalation' && kind !== 'open_grants')) {
        return toolError('Partial approval is only supported on reimbursements, escalation, or open grants teams.')
      }
      if (!evidenceValue) return toolError('No on-chain evidence commitment found for this item.')
      const approvedAmount = requireAmount(args.approvedAmount ?? '', 'approvedAmount')
      if (BigInt(approvedAmount) > BigInt(details.reservation.amount)) {
        return toolError(`approvedAmount (${approvedAmount}) exceeds the reserved amount (${details.reservation.amount}).`)
      }
      const reason = validateMemo(
        args.reason ?? '',
        'Reason',
        BigInt(approvedAmount) < BigInt(details.reservation.amount),
      )
      const method = kind === 'open_grants' ? 'ApprovePartial' : kind === 'escalation' ? 'ReviewPartial' : 'DecidePartial'
      call = {
        realm: policy.path,
        method,
        args: [program.id, team, itemId, evidenceValue, approvedAmount, reason],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'lane', 'itemID', 'evidence', 'amount', 'reason']
    } else if (args.action === 'approve' || args.action === 'reject') {
      if (!evidenceValue) return toolError('No on-chain evidence commitment found for this item.')
      const approve = args.action === 'approve'
      if (kind === 'open_grants') {
        if (approve) {
          call = {
            realm: policy.path,
            method: 'Approve',
            args: [program.id, team, itemId, evidenceValue],
            release,
            program: program.id,
          }
          paramNames = ['programID', 'lane', 'itemID', 'evidence']
        } else {
          const reason = validateMemo(args.reason ?? '', 'Reason')
          call = {
            realm: policy.path,
            method: 'Reject',
            args: [program.id, team, itemId, evidenceValue, reason],
            release,
            program: program.id,
          }
          paramNames = ['programID', 'lane', 'itemID', 'evidence', 'reason']
        }
      } else {
        if (hasEarmarks(release) || kind === 'escalation') {
          const method = kind === 'maintenance' ? 'Vote' : kind === 'escalation' ? 'Review' : 'Decide'
          call = {
            realm: policy.path,
            method,
            args: [program.id, team, itemId, evidenceValue, String(approve)],
            release,
            program: program.id,
          }
        } else {
          call = decideItem(program, details.reservation, evidenceValue, approve, kind).prepare([evidenceValue])
        }
        paramNames = multiAsset
          ? ['programID', 'lane', 'itemID', 'evidence', 'approve']
          : ['programID', 'itemID', 'evidence', 'approve']
      }
    } else {
      return toolError(`Team "${team}" (${kind}) does not support action "${args.action}".`)
    }

    const data = formatUnsignedCall(
      call,
      paramNames,
      args.caller,
      {
        team,
        item: itemId,
        policyKind: kind,
        action: args.action,
      },
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned ${call.method} (${args.action}) call for item #${itemId} on "${team}" (${kind}, release ${release}) ` +
        `in Fund #${id}.` +
        (kind !== 'optimistic' && !providedEvidence
          ? ' Verify the receipt with verify_evidence before signing.'
          : ''),
      data.signUrl,
    )

    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareWithdraw(
  args: {
    fund: string
    team: string
    item: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const rawTeam = args.team.trim()
    const isRefund = rawTeam === 'refund'
    if (isRefund && hasEarmarks(release)) {
      return toolError(`Release ${release} uses pro-rata Redeem instead of refund/0 Withdraw. Use prepare_redeem instead.`)
    }
    const team = isRefund ? 'refund' : requireTeam(rawTeam, release)
    const rawItem = args.item.trim()
    const itemId = isRefund
      ? (isNonNegativeInt64(rawItem) ? rawItem : (() => { throw new Error('Enter item "0" for a refund withdrawal.') })())
      : requireItemId(rawItem)

    const program = await getProgram(release, id)
    let extra: Record<string, unknown> = { team, item: itemId }
    let summaryDetail = ''

    if (!isRefund) {
      const policy = findPolicy(program, team)
      if (!policy) {
        return toolError(`Team "${team}" does not exist in Fund #${id}.`)
      }
      if (!policy.registered) {
        return toolError(`Team "${team}" is not registered yet.`)
      }
      let details: Awaited<ReturnType<typeof getItemDetails>>
      try {
        details = await getItemDetails(release, id, team, itemId)
      } catch (error) {
        if (error instanceof OnyxError && error.status === 404) {
          return toolError(
            error.message.includes('pruned')
              ? error.message
              : `Request #${itemId} on team "${team}" in Fund #${id} does not exist.`,
          )
        }
        throw error
      }
      const { reservation } = details
      if (!reservation) {
        return toolError(`Request #${itemId} on team "${team}" in Fund #${id} does not exist.`)
      }
      if (reservation.paid) {
        return toolError(`Claim #${itemId} on team "${team}" in Fund #${id} has already been paid.`)
      }
      if (reservation.status !== 'approved') {
        return toolError(
          `Request #${itemId} on team "${team}" is ${reservation.status}, not approved, so it cannot be withdrawn.`,
        )
      }
      const trimmedCaller = args.caller?.trim()
      if (trimmedCaller && isAddress(trimmedCaller) && trimmedCaller !== reservation.recipient) {
        return toolError(
          `Claim #${itemId} on team "${team}" is payable only to its recipient (${reservation.recipient}), not ${trimmedCaller}.`,
        )
      }
      const asset = programDenom(program) ?? 'ugnot'
      extra = {
        team,
        item: itemId,
        amount: reservation.amount,
        recipient: reservation.recipient,
        asset,
      }
      summaryDetail = `: ${readableAmount(reservation.amount, programUnit(program))} to ${reservation.recipient}`
    }

    const call = treasuryAction(
      program,
      'Withdraw approved claim',
      `Withdraw approved claim #${itemId} from ${team} in Fund #${id}.`,
      'Withdraw',
      [program.id, team, itemId],
    ).prepare([])
    const data = formatUnsignedCall(
      call,
      ['programID', 'lane', 'itemID'],
      args.caller,
      extra,
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned Withdraw call for Fund #${id} (release ${release}), ${team} #${itemId}${summaryDetail}.`,
      data.signUrl,
    )
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareRedeem(
  args: {
    fund: string
    earmark?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasEarmarks(release)) {
      return toolError(
        `Redeem needs release 5 or 6 (requested release "${release}"). Use prepare_withdraw with team "refund" and item "0" on earlier releases.`,
      )
    }
    const id = requireProgramId(args.fund)
    const earmark = args.earmark?.trim() ?? ''
    if (earmark && !isPolicyLane(earmark, release)) {
      return toolError(`"${earmark}" is not a valid earmark team name for release ${release}.`)
    }
    const program = await getProgram(release, id)
    const policy = earmark ? findPolicy(program, earmark) : undefined
    if (earmark && !policy) {
      return toolError(`Team "${earmark}" does not exist in Fund #${id}.`)
    }

    const bucketView = earmark ? policy!.earmark : program.general
    const bucket = earmark || 'general'
    const bucketLabel = earmark ? `earmark "${earmark}"` : 'general fund'
    const earlyExitEligible = Boolean(
      earmark &&
        program.status !== 'closed' &&
        (policy!.retired || isExitWindowOpen(policy!, program.status)),
    )

    if (earlyExitEligible && BigInt(bucketView?.balance.reserved ?? '0') > 0n) {
      return toolError(
        `Cannot redeem from ${bucketLabel} in Fund #${id} yet: ${bucketView!.balance.reserved} is still reserved. Open holds must finish before an early exit.`,
      )
    }

    if (!bucketView || !bucketView.redeemable) {
      if (!earmark) {
        if (program.status !== 'closed') {
          return toolError(
            `The general fund in Fund #${id} is not redeemable while the fund is "${program.status}". It becomes redeemable after the fund is closed (FinalizeClose).`,
          )
        }
        return toolError(`The general fund in Fund #${id} has no refundable balance left to redeem.`)
      }
      if (program.status === 'closed' || earlyExitEligible) {
        return toolError(`Earmark "${earmark}" in Fund #${id} has no refundable balance left to redeem.`)
      }
      return toolError(
        `Earmark "${earmark}" in Fund #${id} is not redeemable right now. Earmarks become redeemable when the fund is closed, the team is retired, or a cap-change exit window is open.`,
      )
    }

    const trimmedCaller = args.caller?.trim()
    let estimate: string | undefined
    if (trimmedCaller && isAddress(trimmedCaller)) {
      const receipt = await getDonor(id, trimmedCaller, release)
      const stake = receipt.stakes.find((s) => s.earmark === earmark)
      if (!stake || BigInt(stake.contributed) === 0n) {
        if (stake && BigInt(stake.redeemed) > 0n) {
          return toolError(
            `Caller ${trimmedCaller} has no live stake left in ${bucketLabel} of Fund #${id} (already redeemed ${stake.redeemed}).`,
          )
        }
        return toolError(
          `Caller ${trimmedCaller} has no live stake in ${bucketLabel} of Fund #${id}. Call get_donor_receipt to check your stakes.`,
        )
      }
      if (program.status !== 'closed' && BigInt(stake.estimate) === 0n) {
        return toolError(
          `Caller ${trimmedCaller} has nothing to redeem right now from ${bucketLabel} in Fund #${id} (estimated payout is 0).`,
        )
      }
      estimate = stake.estimate
    }

    const call: Call = {
      realm: realms(release).treasury,
      method: 'Redeem',
      args: [program.id, earmark],
      release,
      program: program.id,
    }
    const data = formatUnsignedCall(
      call,
      ['programID', 'earmark'],
      args.caller,
      {
        earmark: bucket,
        ...(estimate !== undefined && { estimate }),
      },
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned Redeem call for Fund #${id} (release ${release}), bucket "${bucket}"` +
        (estimate !== undefined ? ` (estimated payout: ${readableAmount(estimate, programUnit(program))}).` : '.'),
      data.signUrl,
    )
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareKeeper(
  args: {
    fund: string
    duty: KeeperDuty
    team?: string
    item?: string
    schedule?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    const id = requireProgramId(args.fund)
    const duty = args.duty
    if (!KEEPER_DUTIES.includes(duty)) {
      return toolError(`Choose a valid keeper duty: ${KEEPER_DUTIES.join(', ')}.`)
    }

    const workspace = await getWorkspace(release, id)
    const { program } = workspace
    const height = BigInt(workspace.height || '0')
    const status = effectiveProgramStatus(program, height)
    const treasuryRealm = realms(release).treasury
    const multiAsset = hasMultiAsset(release)

    let call: Call
    let paramNames: string[]
    let summaryBase: string
    const extra: Record<string, unknown> = { duty, height: workspace.height }

    switch (duty) {
      case 'expire': {
        if (!args.team?.trim() || !args.item?.trim()) {
          return toolError('expire requires both team and item.')
        }
        const team = requireTeam(args.team, release)
        const itemId = requireItemId(args.item)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        const details = await getItemDetails(release, id, team, itemId)
        const { reservation } = details
        if (reservation.status !== 'reserved') {
          return toolError(`Request #${itemId} on team "${team}" is ${reservation.status}, not pending.`)
        }
        const deadline = BigInt(reservation.deadline)
        const due = reservation.canExpire || (height > 0n && height >= deadline)
        if (!due) {
          return toolError(`Deadline is block ${reservation.deadline}; current height is ${workspace.height}.`)
        }
        call = {
          realm: treasuryRealm,
          method: 'Expire',
          args: [program.id, team, itemId],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane', 'itemID']
        extra.team = team
        extra.item = itemId
        summaryBase = `Prepared unsigned Expire call for Fund #${id} (release ${release}), team "${team}" item #${itemId}.`
        break
      }

      case 'settle': {
        if (!hasDynamicLanes(release)) {
          return toolError(`Settle requires release 3 or newer (requested release "${release}").`)
        }
        if (!args.team?.trim() || !args.item?.trim()) {
          return toolError('settle requires both team and item.')
        }
        const team = requireTeam(args.team, release)
        const itemId = requireItemId(args.item)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        const [details, roles] = await Promise.all([
          getItemDetails(release, id, team, itemId),
          getPolicyDetails(release, id, team),
        ])
        const kind = roles.kind ?? knownPolicyKind(release, team, policy.path)
        if (kind !== 'optimistic') {
          return toolError(`Settle only applies to optimistic teams ("${team}" is ${kind}).`)
        }
        if (details.vetoedBy) {
          return toolError(`Proposal #${itemId} was vetoed by ${details.vetoedBy} and cannot be settled.`)
        }
        if (details.settled) {
          return toolError(`Proposal #${itemId} is already settled.`)
        }
        if (details.reservation.status !== 'reserved') {
          return toolError(`Proposal #${itemId} is ${details.reservation.status}, not pending.`)
        }
        if (policy.frozen) {
          return toolError(`Team "${team}" is frozen; proposals cannot be settled until it is unfrozen.`)
        }
        const deadline = BigInt(details.reservation.deadline)
        if (details.reservation.canExpire || (height > 0n && height >= deadline)) {
          return toolError(
            `Proposal #${itemId} passed its deadline at block ${details.reservation.deadline} (current height is ${workspace.height}). Expire it instead.`,
          )
        }
        const challengeEnd = BigInt(details.challengeEnd ?? '0')
        if (challengeEnd === 0n || height === 0n || height < challengeEnd) {
          return toolError(`Challenge window ends at block ${details.challengeEnd ?? '0'}; current height is ${workspace.height}.`)
        }
        call = {
          realm: policy.path,
          method: 'Settle',
          args: multiAsset ? [program.id, team, itemId] : [program.id, itemId],
          release,
          program: program.id,
        }
        paramNames = multiAsset ? ['programID', 'lane', 'itemID'] : ['programID', 'itemID']
        extra.team = team
        extra.item = itemId
        summaryBase = `Prepared unsigned Settle call for Fund #${id} (release ${release}), team "${team}" proposal #${itemId}.`
        break
      }

      case 'resolve_deadlock': {
        if (!hasDynamicLanes(release)) {
          return toolError(`ResolveDeadlock requires release 3 or newer (requested release "${release}").`)
        }
        if (!args.team?.trim() || !args.item?.trim()) {
          return toolError('resolve_deadlock requires both team and item.')
        }
        const team = requireTeam(args.team, release)
        const itemId = requireItemId(args.item)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        const [details, roles] = await Promise.all([
          getItemDetails(release, id, team, itemId),
          getPolicyDetails(release, id, team),
        ])
        const kind = roles.kind ?? knownPolicyKind(release, team, policy.path)
        if (kind !== 'maintenance' && kind !== 'escalation' && kind !== 'open_grants') {
          return toolError(`ResolveDeadlock only applies to maintenance, escalation, or open grants teams ("${team}" is ${kind}).`)
        }
        if (details.reservation.status !== 'reserved') {
          return toolError(`Request #${itemId} on team "${team}" is ${details.reservation.status}, not pending.`)
        }
        const deadline = BigInt(details.reservation.deadline)
        if (details.reservation.canExpire || (height > 0n && height >= deadline)) {
          return toolError(
            `Request #${itemId} reached its deadline at block ${details.reservation.deadline} (current height is ${workspace.height}). Expire it instead.`,
          )
        }
        if (kind === 'escalation' && details.tier !== 3) {
          return toolError(`Only tier 3 escalation requests can deadlock (request #${itemId} is tier ${details.tier ?? 1}).`)
        }
        if (!isItemDeadlocked(kind, roles, details)) {
          return toolError(`Request #${itemId} on team "${team}" can still reach quorum and is not deadlocked.`)
        }
        call = {
          realm: policy.path,
          method: 'ResolveDeadlock',
          args: multiAsset ? [program.id, team, itemId] : [program.id, itemId],
          release,
          program: program.id,
        }
        paramNames = multiAsset ? ['programID', 'lane', 'itemID'] : ['programID', 'itemID']
        extra.team = team
        extra.item = itemId
        summaryBase = `Prepared unsigned ResolveDeadlock call for Fund #${id} (release ${release}), team "${team}" item #${itemId}.`
        break
      }

      case 'execute_caps': {
        if (!hasMultiAsset(release)) {
          return toolError(`ExecutePolicyCaps requires release 4 or newer (requested release "${release}").`)
        }
        if (!args.team?.trim()) return toolError('execute_caps requires team.')
        const team = requireTeam(args.team, release)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        if (status !== 'active') {
          return toolError(`Fund #${id} is ${status}; queued cap changes require an active fund.`)
        }
        if (policy.retired) {
          return toolError(`Team "${team}" is retired and cannot apply cap changes.`)
        }
        if (!policy.pendingCapsETA || policy.pendingCapsETA === '0') {
          return toolError(`No limit change is queued for team "${team}".`)
        }
        const eta = BigInt(policy.pendingCapsETA)
        if (height === 0n || height < eta) {
          return toolError(`Limit change is timelocked until block ${policy.pendingCapsETA}; current height is ${workspace.height}.`)
        }
        call = {
          realm: treasuryRealm,
          method: 'ExecutePolicyCaps',
          args: [program.id, team],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane']
        extra.team = team
        summaryBase = hasEarmarks(release)
          ? `Prepared unsigned ExecutePolicyCaps call for Fund #${id} (release ${release}), team "${team}" to apply the new limits and unpause the team.`
          : `Prepared unsigned ExecutePolicyCaps call for Fund #${id} (release ${release}), team "${team}".`
        break
      }

      case 'execute_unfreeze': {
        if (!hasEarmarks(release)) {
          return toolError(`ExecuteUnfreezeLane requires release 5 or 6 (requested release "${release}").`)
        }
        if (!args.team?.trim()) return toolError('execute_unfreeze requires team.')
        const team = requireTeam(args.team, release)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        if (status !== 'active' && status !== 'issuance_closed') {
          return toolError(`Fund #${id} is ${status}; unfreezing requires an active or issuance-closed fund.`)
        }
        if (!policy.frozen) {
          return toolError(`Team "${team}" is not frozen.`)
        }
        if (!policy.pendingUnfreezeETA || policy.pendingUnfreezeETA === '0') {
          return toolError(`No unfreeze is queued for team "${team}".`)
        }
        const eta = BigInt(policy.pendingUnfreezeETA)
        if (height === 0n || height < eta) {
          return toolError(`Unfreeze is timelocked until block ${policy.pendingUnfreezeETA}; current height is ${workspace.height}.`)
        }
        call = {
          realm: treasuryRealm,
          method: 'ExecuteUnfreezeLane',
          args: [program.id, team],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane']
        extra.team = team
        summaryBase = `Prepared unsigned ExecuteUnfreezeLane call for Fund #${id} (release ${release}), team "${team}".`
        break
      }

      case 'execute_add_policy': {
        if (!hasEarmarks(release)) {
          return toolError(`ExecuteAddPolicy requires release 5 or 6 (requested release "${release}").`)
        }
        if (!args.team?.trim()) return toolError('execute_add_policy requires team.')
        const team = requireTeam(args.team, release)
        if (status !== 'active') {
          return toolError(`Fund #${id} is ${status}; adding a queued team requires an active fund.`)
        }
        const pending = (program.pendingPolicies ?? []).find((p) => p.lane === team)
        if (!pending) {
          return toolError(`No queued team addition found for "${team}" in Fund #${id}.`)
        }
        const eta = BigInt(pending.eta)
        if (height === 0n || height < eta) {
          return toolError(`Adding team "${team}" is timelocked until block ${pending.eta}; current height is ${workspace.height}.`)
        }
        call = {
          realm: treasuryRealm,
          method: 'ExecuteAddPolicy',
          args: [program.id, team],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane']
        extra.team = team
        summaryBase = `Prepared unsigned ExecuteAddPolicy call for Fund #${id} (release ${release}), team "${team}".`
        break
      }

      case 'execute_reserve_floor': {
        if (!hasMultiAsset(release)) {
          return toolError(`ExecuteReserveFloor requires release 4 or newer (requested release "${release}").`)
        }
        if (status !== 'active') {
          return toolError(`Fund #${id} is ${status}; reserve floor changes require an active fund.`)
        }
        if (!program.pendingFloorETA || program.pendingFloorETA === '0') {
          return toolError(`No reserve floor change is queued for Fund #${id}.`)
        }
        const eta = BigInt(program.pendingFloorETA)
        if (height === 0n || height < eta) {
          return toolError(`Reserve floor change is timelocked until block ${program.pendingFloorETA}; current height is ${workspace.height}.`)
        }
        call = {
          realm: treasuryRealm,
          method: 'ExecuteReserveFloor',
          args: [program.id],
          release,
          program: program.id,
        }
        paramNames = ['programID']
        summaryBase = `Prepared unsigned ExecuteReserveFloor call for Fund #${id} (release ${release}).`
        break
      }

      case 'execute_limits': {
        if (!hasEarmarks(release)) {
          return toolError(`ExecuteLimits requires release 5 or 6 (requested release "${release}").`)
        }
        if (!args.team?.trim()) return toolError('execute_limits requires team.')
        const team = requireTeam(args.team, release)
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        const roles = await getPolicyDetails(release, id, team)
        if (roles.kind !== 'escalation' || !roles.limits) {
          return toolError(`ExecuteLimits only applies to escalation teams ("${team}" is ${roles.kind ?? 'unknown'}).`)
        }
        if (!roles.limits.pendingETA || roles.limits.pendingETA === '0') {
          return toolError(`No tier limit change is queued for team "${team}".`)
        }
        if (roles.limits.pendingBy && roles.limits.pendingBy !== program.sponsor) {
          return toolError(
            `Pending tier limits for team "${team}" were queued by a previous sponsor (${roles.limits.pendingBy}) and cannot be executed; only the current sponsor (${program.sponsor}) can cancel them.`,
          )
        }
        const eta = BigInt(roles.limits.pendingETA)
        if (height === 0n || height < eta) {
          return toolError(`Tier limit change is timelocked until block ${roles.limits.pendingETA}; current height is ${workspace.height}.`)
        }
        call = {
          realm: policy.path,
          method: 'ExecuteLimits',
          args: [program.id, team],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane']
        extra.team = team
        summaryBase = `Prepared unsigned ExecuteLimits call for Fund #${id} (release ${release}), team "${team}".`
        break
      }

      case 'finalize_close': {
        if (status === 'closed') {
          return toolError(`Fund #${id} is already closed.`)
        }
        if (status !== 'issuance_closed') {
          return toolError(
            status === 'active'
              ? `Fund #${id} is still active until block ${program.issueEndHeight}; current height is ${workspace.height}. Close issuance or wait for the issuance window to end first.`
              : `Fund #${id} is ${status} and cannot be finalized.`,
          )
        }
        if (program.activeReservations !== '0') {
          return toolError(
            `Fund #${id} still has ${program.activeReservations} active reservation(s) that must finish before finalization.`,
          )
        }
        call = {
          realm: treasuryRealm,
          method: 'FinalizeClose',
          args: [program.id],
          release,
          program: program.id,
        }
        paramNames = ['programID']
        summaryBase = `Prepared unsigned FinalizeClose call for Fund #${id} (release ${release}).`
        break
      }

      case 'pay_due': {
        if (!hasOpenFunding(release)) return toolError('Stipends teams need release 6.')
        const scheduleArg = args.schedule?.trim() || args.item?.trim()
        if (!args.team?.trim() || !scheduleArg) return toolError('pay_due requires team and schedule.')
        const team = requireTeam(args.team, release)
        const scheduleId = scheduleArg
        if (!isPositiveInt64(scheduleId)) return toolError('Enter a valid positive schedule ID.')
        const policy = findPolicy(program, team)
        if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
        const schedule = await getStipendSchedule(release, id, team, scheduleId)
        if (schedule.status !== 'active') {
          return toolError(`Schedule #${scheduleId} is ${schedule.status}; only an approved (active) schedule pays out.`)
        }
        if (!schedule.dueNow) {
          return toolError(`The next payment on schedule #${scheduleId} is due at block ${schedule.nextDueHeight}; current height is ${workspace.height}.`)
        }
        if (status !== 'active') return toolError(`Fund #${id} is ${status}; scheduled payments only run while it is active.`)
        if (policy.retired) return toolError(`Team "${team}" is retired, so no further payments can run.`)
        if (policy.frozen) return toolError(`Team "${team}" is frozen; the payment can run once it is unfrozen.`)
        const spend = await getSpendCheck(release, id, team, schedule.amount)
        if (!spend.allowed) {
          const constraint = spend.bindingConstraint || null
          const info = constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint] : null
          return toolError(
            `Payment ${BigInt(schedule.paidCount) + 1n} on schedule #${scheduleId} is due but does not fit right now` +
              `${constraint ? ` (${constraint}${info ? `: ${info.label.toLowerCase()}` : ''})` : ''}. ` +
              'It stays due; run it again once the fund or the team has room.',
          )
        }
        call = {
          realm: policy.path,
          method: 'PayDue',
          args: [program.id, team, scheduleId],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane', 'scheduleID']
        extra.team = team
        extra.schedule = scheduleId
        extra.payment = `${BigInt(schedule.paidCount) + 1n} of ${schedule.totalPayments}`
        extra.recipient = schedule.recipient
        extra.amount = schedule.amount
        summaryBase = `Prepared unsigned PayDue call for Fund #${id} (release ${release}), team "${team}" schedule #${scheduleId}: ` +
          `payment ${extra.payment}, ${readableAmount(schedule.amount, programUnit(program))} to ${schedule.recipient}. The payee then withdraws it from the treasury.`
        break
      }
    }

    const data = formatUnsignedCall(call, paramNames, args.caller, extra, options.siteUrl)
    const summary = appendSignLine(summaryBase, data.signUrl)
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareApplyOpenGrant(
  args: {
    fund: string
    team: string
    amount: string
    holdBlocks: string
    proofDigest?: string
    link?: string
    memo?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(`Open grants require release 6 (requested release "${release}"). Pass release "6".`)
    }
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const amount = requireAmount(args.amount)
    const holdBlocks = requireAmount(args.holdBlocks, 'holdBlocks')
    const hasLink = Boolean(args.link?.trim())
    const hasDigest = Boolean(args.proofDigest?.trim())
    if (hasLink === hasDigest) {
      return toolError('Pass exactly one of link (a public https link to the application) or proofDigest (from prepare_evidence).')
    }
    let digest: string
    let memo: string
    if (hasLink) {
      // The link is both the memo and the evidence: reviewers open it and recompute the fingerprint with no secret.
      const link = normalizePublicLink(args.link!)
      if (args.memo?.trim() && args.memo.trim() !== link) {
        return toolError('With link, leave memo empty: the link itself becomes the public memo so reviewers can open it.')
      }
      digest = await linkProofDigest(link)
      memo = validateMemo(link, 'Memo')
    } else {
      digest = args.proofDigest!.trim().toLowerCase()
      if (!hex64Pattern.test(digest)) {
        return toolError('Enter a 64-character lowercase hex SHA-256 proofDigest.')
      }
      memo = validateMemo(args.memo ?? '', 'Memo')
    }

    const program = await getProgram(release, id)
    if (program.status !== 'active') {
      return toolError(`Fund #${id} is "${program.status}" and cannot accept new applications.`)
    }
    const policy = findPolicy(program, team)
    if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
    if (!policy.registered) return toolError(`Team "${team}" is not registered yet.`)
    if (policy.retired) return toolError(`Team "${team}" is retired and cannot accept new applications.`)
    if (policy.frozen) return toolError(`Team "${team}" is frozen and cannot accept new applications until it is unfrozen.`)
    if (isExitWindowOpen(policy, program.status)) {
      return toolError(
        `Team "${team}" is paused in its exit window while a limit change is queued (executable from block ${policy.pendingCapsETA}); apply after it is applied or canceled.`,
      )
    }
    if (BigInt(holdBlocks) > BigInt(program.maxHoldBlocks)) {
      return toolError(`holdBlocks (${holdBlocks}) exceeds the fund maxHoldBlocks (${program.maxHoldBlocks}).`)
    }

    const roles = await getPolicyDetails(release, id, team)
    const kind: PolicyKind = roles.kind ?? knownPolicyKind(release, team, policy.path)
    if (kind !== 'open_grants') {
      return toolError(`Team "${team}" is ${kind}, not an open grants team. Use prepare_submit_request instead.`)
    }
    if (roles.maxHoldBlocks && BigInt(holdBlocks) > BigInt(roles.maxHoldBlocks)) {
      return toolError(`holdBlocks (${holdBlocks}) exceeds this open grants lane's maxHoldBlocks (${roles.maxHoldBlocks}).`)
    }
    if (roles.maxOpen !== undefined && roles.openApplications !== undefined && roles.openApplications.length >= roles.maxOpen) {
      return toolError(`Team "${team}" already has ${roles.openApplications.length}/${roles.maxOpen} open applications.`)
    }

    const trimmedCaller = args.caller?.trim()
    if (trimmedCaller && isAddress(trimmedCaller)) {
      if (roles.quorum !== undefined && roles.reviewers.filter((r) => r !== trimmedCaller).length < roles.quorum) {
        return toolError('Applying as this reviewer would leave fewer than quorum eligible committee members.')
      }
      const openItemId = await getOpenApplicationOf(id, team, trimmedCaller, release).catch(() => '0')
      if (openItemId && openItemId !== '0') {
        return toolError(`Caller ${trimmedCaller} already has open application #${openItemId} on "${team}" (one open application per address).`)
      }
    }

    const spend = await getSpendCheck(release, id, team, amount)
    if (!spend.allowed) {
      const constraint: SpendConstraint | null = spend.bindingConstraint || null
      const info = constraint ? SPEND_CONSTRAINT_EXPLANATIONS[constraint] : null
      const reason = constraint
        ? `${constraint}${info ? `: ${info.label.toLowerCase()}` : ''}`
        : 'spend limit exceeded'
      return toolError(
        `Team "${team}" cannot reserve ${readableAmount(amount, programUnit(program))} right now (${reason}). ` +
          `The largest amount that fits is ${readableAmount(spend.maxAllowed, programUnit(program))}. Call check_spend for details.`,
      )
    }

    const call: Call = {
      realm: policy.path,
      method: 'Apply',
      args: [program.id, team, amount, holdBlocks, digest, memo],
      release,
      program: program.id,
    }
    const data = formatUnsignedCall(
      call,
      ['programID', 'lane', 'amount', 'holdBlocks', 'proofDigest', 'memo'],
      args.caller,
      { team, policyKind: 'open_grants' },
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned Apply call on open grants lane "${team}" (release ${release}) in Fund #${id}: ` +
        `${readableAmount(amount, programUnit(program))}, hold ${holdBlocks} blocks. Caller becomes the applicant and payee.`,
      data.signUrl,
    )
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export const STIPEND_ACTIONS = ['propose', 'approve', 'reject', 'stop'] as const
export type StipendAction = (typeof STIPEND_ACTIONS)[number]

/** Most payments one schedule may promise from the MCP; matches the app's form. */
const MAX_STIPEND_PAYMENTS = 520n

export async function handlePrepareStipend(
  args: {
    fund: string
    team: string
    action: StipendAction
    schedule?: string
    recipient?: string
    amountPerPayment?: string
    everyBlocks?: string
    payments?: string
    memo?: string
    reason?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(`Stipends teams require release 6 (requested release "${release}"). Pass release "6".`)
    }
    if (!STIPEND_ACTIONS.includes(args.action)) {
      return toolError(`Choose an action: ${STIPEND_ACTIONS.join(', ')}. To run a payment that is due, call prepare_keeper with duty "pay_due".`)
    }
    const id = requireProgramId(args.fund)
    const team = requireTeam(args.team, release)
    const program = await getProgram(release, id)
    const policy = findPolicy(program, team)
    if (!policy) return toolError(`Team "${team}" does not exist in Fund #${id}.`)
    if (!policy.registered) return toolError(`Team "${team}" is not set up yet.`)
    const roles = await getPolicyDetails(release, id, team)
    const kind: PolicyKind = roles.kind ?? knownPolicyKind(release, team, policy.path)
    if (kind !== 'stipends') {
      return toolError(`Team "${team}" is ${kind}, not a stipends team. Use prepare_submit_request or prepare_apply_open_grant instead.`)
    }
    const caller = args.caller?.trim()
    const callerAddress = caller && isAddress(caller) ? caller : undefined
    const unit = programUnit(program)
    let call: Call
    let paramNames: string[]
    let summary: string
    const extra: Record<string, unknown> = { team, policyKind: 'stipends', action: args.action }

    if (args.action === 'propose') {
      if (program.status !== 'active') return toolError(`Fund #${id} is "${program.status}"; schedules can only be proposed while it is active.`)
      if (roles.schedulesPruned) return toolError(`Team "${team}" had its schedule records cleared.`)
      const recipient = args.recipient?.trim() ?? ''
      if (!isAddress(recipient)) return toolError('Enter a valid payee Gno address (g1...) as recipient.')
      const amount = requireAmount(args.amountPerPayment ?? '', 'amountPerPayment')
      const everyBlocks = requireAmount(args.everyBlocks ?? '', 'everyBlocks')
      const payments = requireAmount(args.payments ?? '', 'payments')
      if (BigInt(payments) > MAX_STIPEND_PAYMENTS) return toolError(`payments can be at most ${MAX_STIPEND_PAYMENTS}.`)
      if (BigInt(amount) > BigInt(policy.itemCap)) {
        return toolError(`Each payment (${readableAmount(amount, unit)}) is above team "${team}"'s limit per request (${readableAmount(policy.itemCap, unit)}), so no payment could ever run.`)
      }
      const memo = validateMemo(args.memo ?? '', 'Memo')
      if (callerAddress && !roles.reviewers.includes(callerAddress)) {
        return toolError(`Only an approver of team "${team}" can propose a schedule. Approvers: ${roles.reviewers.join(', ')}.`)
      }
      if (roles.quorum !== undefined && roles.reviewers.filter((approver) => approver !== recipient).length < roles.quorum) {
        return toolError('This payee is an approver and would leave too few other approvers to reach the votes needed.')
      }
      call = {
        realm: policy.path,
        method: 'ProposeSchedule',
        args: [program.id, team, recipient, amount, everyBlocks, payments, memo],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'lane', 'recipient', 'amountPerPayment', 'everyBlocks', 'payments', 'memo']
      summary = `Prepared unsigned ProposeSchedule call on stipends team "${team}" in Fund #${id}: ${readableAmount(amount, unit)} to ${recipient} ` +
        `every ${everyBlocks} blocks (${formatBlocksDuration(everyBlocks, release)}), ${payments} payments. ` +
        `${roles.quorum ?? 1} of ${roles.reviewers.length} approvers must agree; each payment then comes due on its own and anyone can run it with prepare_keeper duty "pay_due".`
    } else {
      const scheduleId = args.schedule?.trim() ?? ''
      if (!isPositiveInt64(scheduleId)) return toolError(`${args.action} requires a schedule ID.`)
      const schedule = await getStipendSchedule(release, id, team, scheduleId)
      extra.schedule = scheduleId
      if (args.action === 'stop') {
        if (schedule.status !== 'pending' && schedule.status !== 'active') {
          return toolError(`Schedule #${scheduleId} is already ${schedule.status}.`)
        }
        if (callerAddress && callerAddress !== program.sponsor && !roles.reviewers.includes(callerAddress)) {
          return toolError(`Only an approver of team "${team}" or the treasurer can stop a schedule.`)
        }
        const reason = validateMemo(args.reason ?? '', 'Reason', true)
        call = {
          realm: policy.path,
          method: 'StopSchedule',
          args: [program.id, team, scheduleId, reason],
          release,
          program: program.id,
        }
        paramNames = ['programID', 'lane', 'scheduleID', 'reason']
        summary = `Prepared unsigned StopSchedule call for schedule #${scheduleId} on team "${team}" in Fund #${id}. ` +
          `${schedule.paidCount} of ${schedule.totalPayments} payments were made; no further payments will run.`
      } else {
        if (schedule.status !== 'pending') {
          return toolError(`Schedule #${scheduleId} is ${schedule.status}; votes only count while it is pending.`)
        }
        if (program.status !== 'active') return toolError(`Fund #${id} is "${program.status}"; schedule votes need an active fund.`)
        if (callerAddress) {
          const seat = roles.reviewers.indexOf(callerAddress)
          if (seat < 0) return toolError(`${callerAddress} is not an approver of team "${team}".`)
          if (callerAddress === schedule.recipient) return toolError('The payee cannot vote on their own schedule.')
          if (schedule.votes[seat] !== '' || schedule.voters.includes(callerAddress)) {
            return toolError(`${callerAddress} already voted on schedule #${scheduleId}.`)
          }
        }
        const method = args.action === 'approve' ? 'ApproveSchedule' : 'RejectSchedule'
        call = { realm: policy.path, method, args: [program.id, team, scheduleId], release, program: program.id }
        paramNames = ['programID', 'lane', 'scheduleID']
        const approvals = schedule.votes.filter((vote) => vote === 'approved').length
        summary = `Prepared unsigned ${method} call for schedule #${scheduleId} on team "${team}" in Fund #${id}: ` +
          `${readableAmount(schedule.amount, unit)} to ${schedule.recipient} every ${schedule.everyBlocks} blocks, ${schedule.totalPayments} payments ` +
          `(${approvals} of ${roles.quorum ?? 1} approvals so far).`
      }
    }

    const data = formatUnsignedCall(call, paramNames, args.caller, extra, options.siteUrl)
    return toolSuccess(appendSignLine(summary, data.signUrl), data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareDeposit(
  args: {
    fund: string
    action: 'sweep' | 'return' | 'rescue'
    earmark?: string
    refundTo: string
    denom?: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(`Plain-transfer deposit actions require release 6 (requested release "${release}"). Pass release "6".`)
    }
    const id = requireProgramId(args.fund)
    const rawEarmark = args.earmark?.trim() ?? ''
    const earmark = rawEarmark ? requireTeam(rawEarmark, release) : ''
    const refundTo = args.refundTo.trim()
    const refundError = validateRefundAddress(refundTo, release)
    if (refundError) return toolError(refundError)

    const program = await getProgram(release, id)
    const asset = programDenom(program) ?? 'ugnot'
    if (args.action !== 'rescue' && isTokenAsset(asset)) {
      return toolError(
        `Fund #${id} holds a GRC20 token (${asset}). Deposit addresses only support native bank coins; use prepare_fund (FundToken) instead.`,
      )
    }
    const lanePolicy = earmark ? findPolicy(program, earmark) : undefined
    if (args.action === 'return' && earmark && !lanePolicy) {
      return toolError(`Team "${earmark}" does not exist in Fund #${id}.`)
    }

    const deposit = await getDeposit(id, earmark, refundTo, release).catch(() => undefined)
    const addr = deposit?.address || depositAddress(id, earmark, refundTo, release)
    const depositRealm = realms(release).deposit
    const unit = programUnit(program)
    const bucketLabel = earmark ? `earmark "${earmark}"` : 'general fund'

    let call: Call
    let paramNames: string[]
    let summaryBase: string
    let exitWindowOnlyRefund = false

    if (args.action === 'sweep') {
      if (deposit && BigInt(deposit.waiting) === 0n) {
        return toolError(
          `No ${asset} is waiting at deposit address ${addr} for Fund #${id} (${bucketLabel}). Send native ${asset} there first.`,
        )
      }
      // deposit.Sweep panics while the bucket waits (a draft fund or a queued cap change), so the coins stay put.
      if (deposit?.state === 'wait') {
        return toolError(
          `Deposit address ${addr} cannot be swept into Fund #${id} (${bucketLabel}) yet: ${deposit.reason || 'the bucket is not taking deposits right now'}. The coins stay at the address until it can.`,
        )
      }
      call = {
        realm: depositRealm,
        method: 'Sweep',
        args: [program.id, earmark, refundTo],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'earmark', 'refundTo']
      summaryBase =
        deposit?.state === 'refund'
          ? `Prepared unsigned deposit.Sweep call for Fund #${id} (${bucketLabel}, release ${release}): refunds ${readableAmount(deposit.waiting, unit)} back to ${refundTo} (${deposit.reason || 'bucket closed'}).`
          : `Prepared unsigned deposit.Sweep call for Fund #${id} (${bucketLabel}, release ${release})${deposit ? `: sweeps ${readableAmount(deposit.waiting, unit)} into the fund` : ''}.`
    } else if (args.action === 'return') {
      if (deposit && (!deposit.redeemable || BigInt(deposit.contributed) === 0n)) {
        return toolError(
          BigInt(deposit.contributed) === 0n
            ? `Deposit address ${addr} has no live stake left in Fund #${id} (${bucketLabel}).`
            : `Deposit address ${addr} is not redeemable right now (${deposit.reason || deposit.state}).`,
        )
      }
      exitWindowOnlyRefund = Boolean(
        program.status !== 'closed' &&
          lanePolicy &&
          !lanePolicy.retired &&
          lanePolicy.pendingCapsETA &&
          lanePolicy.pendingCapsETA !== '0',
      )
      if (exitWindowOnlyRefund) {
        const trimmedCaller = args.caller?.trim()
        if (trimmedCaller && isAddress(trimmedCaller) && trimmedCaller !== refundTo) {
          return toolError(
            `During an exit window on team "${earmark}", only the refund address (${refundTo}) may call deposit.Return to leave early, not ${trimmedCaller}.`,
          )
        }
      }
      call = {
        realm: depositRealm,
        method: 'Return',
        args: [program.id, earmark, refundTo],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'earmark', 'refundTo']
      summaryBase =
        `Prepared unsigned deposit.Return call for Fund #${id} (${bucketLabel}, release ${release}): ` +
        `redeems pro-rata leftover share and forwards it to ${refundTo}` +
        (deposit?.contributed && deposit.contributed !== '0' ? ` (live stake: ${readableAmount(deposit.contributed, unit)})` : '') +
        (exitWindowOnlyRefund
          ? `. During this exit window, only the refund address (${refundTo}) can sign this early exit.`
          : '.')
    } else if (args.action === 'rescue') {
      const denom = args.denom?.trim() ?? ''
      if (!denom || !isBankDenom(denom) || denom.startsWith('grc20:')) {
        return toolError('Enter a valid native bank coin denom to rescue (for example, uatom).')
      }
      if (denom === asset) {
        return toolError(`Cannot rescue the fund's own coin (${asset}); use action "sweep" instead.`)
      }
      call = {
        realm: depositRealm,
        method: 'Rescue',
        args: [program.id, earmark, refundTo, denom],
        release,
        program: program.id,
      }
      paramNames = ['programID', 'earmark', 'refundTo', 'denom']
      summaryBase = `Prepared unsigned deposit.Rescue call for Fund #${id} (${bucketLabel}, release ${release}): forwards stray ${denom} from ${addr} to ${refundTo}.`
    } else {
      return toolError('Choose deposit action "sweep", "return", or "rescue".')
    }

    const data = formatUnsignedCall(
      call,
      paramNames,
      exitWindowOnlyRefund ? (args.caller?.trim() || refundTo) : args.caller,
      {
        action: args.action,
        earmark: earmark || 'general',
        refundTo,
        depositAddress: addr,
        ...(exitWindowOnlyRefund && { requiredSigner: refundTo }),
        ...(deposit && { deposit }),
      },
      options.siteUrl,
    )
    const summary = appendSignLine(summaryBase, data.signUrl)
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareRegisterToken(
  args: {
    regKey: string
    release?: string
    caller?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(`RegisterFromRegistry requires release 6 (requested release "${release}"). Pass release "6".`)
    }
    const regKey = args.regKey.trim()
    // The sign page refuses values over 256 characters, so a longer key could never become a sign link.
    if (!regKey || regKey.length > 256 || !/^[a-zA-Z0-9_./:-]+$/.test(regKey) || !regKey.includes('.')) {
      return toolError('Enter a valid grc20reg token key, like gno.land/r/gnoland/wugnot.wugnot.')
    }
    const call: Call = {
      realm: realms(release).treasury,
      method: 'RegisterFromRegistry',
      args: [regKey],
      release,
    }
    const data = formatUnsignedCall(
      call,
      ['regKey'],
      args.caller,
      { regKey, registry: 'gno.land/r/nt/grc20reg/v0' },
      options.siteUrl,
    )
    const summary = appendSignLine(
      `Prepared unsigned RegisterFromRegistry call on treasury/v6 for "${regKey}". Anyone may call; idempotent. Use the returned key as grc20:<key> when creating a fund.`,
      data.signUrl,
    )
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export type PrepareCreateFundTeamInput = {
  lane?: string
  kind?: SetupTeamKind
  periodCap?: string
  itemCap?: string
  canBreachFloor?: boolean
  coordinator?: string
  clerk?: string
  requester?: string
  pettyApprover?: string
  financeOfficer?: string
  proposer?: string
  guardian1?: string
  guardian2?: string
  reviewers?: string[]
  quorum?: number
  pettyLimit?: string
  standardLimit?: string
  challengeDays?: number
  maxOpen?: number
  maxHoldDays?: number
}

function normalizeReviewersInput(reviewers?: string[]): string[] | undefined {
  if (!reviewers) return undefined
  return reviewers.flatMap((entry) => parseAddressList(entry))
}

function mergeTeamWithTemplate(
  base: SetupTeamPlan,
  input: PrepareCreateFundTeamInput,
): SetupTeamPlan {
  const lane = input.lane?.trim() || base.lane
  const periodCap = input.periodCap !== undefined ? String(input.periodCap).trim() : base.periodCap
  const itemCap = input.itemCap !== undefined ? String(input.itemCap).trim() : base.itemCap
  const canBreachFloor = input.canBreachFloor ?? base.canBreachFloor
  const reviewers = normalizeReviewersInput(input.reviewers)

  switch (base.kind) {
    case 'maintenance':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        coordinator: input.coordinator?.trim() ?? base.coordinator,
        reviewers: reviewers ?? base.reviewers,
        quorum: input.quorum ?? base.quorum,
      }
    case 'reimbursements':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        clerk: input.clerk?.trim() ?? base.clerk,
        financeOfficer: input.financeOfficer?.trim() ?? base.financeOfficer,
      }
    case 'escalation':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        requester: input.requester?.trim() ?? base.requester,
        pettyApprover: input.pettyApprover?.trim() ?? base.pettyApprover,
        financeOfficer: input.financeOfficer?.trim() ?? base.financeOfficer,
        reviewers: reviewers ?? base.reviewers,
        quorum: input.quorum ?? base.quorum,
        pettyLimit: input.pettyLimit !== undefined ? String(input.pettyLimit).trim() : base.pettyLimit,
        standardLimit: input.standardLimit !== undefined ? String(input.standardLimit).trim() : base.standardLimit,
      }
    case 'optimistic':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        proposer: input.proposer?.trim() ?? base.proposer,
        guardian1: input.guardian1?.trim() ?? base.guardian1,
        guardian2: input.guardian2?.trim() ?? base.guardian2,
        challengeDays: input.challengeDays ?? base.challengeDays,
      }
    case 'open_grants':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        reviewers: reviewers ?? base.reviewers,
        quorum: input.quorum ?? base.quorum,
        maxOpen: input.maxOpen ?? base.maxOpen,
        maxHoldDays: input.maxHoldDays ?? base.maxHoldDays,
      }
    case 'stipends':
      return {
        ...base,
        lane,
        periodCap,
        itemCap,
        canBreachFloor,
        approvers: reviewers ?? base.approvers,
        quorum: input.quorum ?? base.quorum,
      }
  }
}

export async function handlePrepareCreateFund(
  args: {
    template: SetupTemplateId
    title?: string
    asset?: string
    reserveFloor?: string
    periodDays?: number
    issueDays?: number
    maxHoldDays?: number
    govDelayDays?: number
    initialDeposit?: string
    teams: PrepareCreateFundTeamInput[]
    release?: string
    caller?: string
    predictedProgramId?: string
  },
  options: PrepareOptions = {},
): Promise<ToolResult> {
  try {
    const release = resolveRelease(args.release)
    if (!hasOpenFunding(release)) {
      return toolError(`prepare_create_fund creates release 6 atomic batches (requested release "${release}"). Pass release "mainnet" for Gno.land mainnet or "6" for the Onyx testnet.`)
    }
    const template = getSetupTemplate(args.template)
    if (!template) {
      return toolError(`Unknown template "${args.template}".`)
    }

    const basePlan = cloneTemplatePlan(template.id)
    const maxHoldDays = args.maxHoldDays ?? basePlan.maxHoldDays
    const usedLanes: string[] = []
    const resolvedTeams: SetupTeamPlan[] = args.teams.map((entry, index) => {
      const requestedLane = entry.lane?.trim().toLowerCase()
      const matched =
        (requestedLane ? basePlan.teams.find((t) => t.lane === requestedLane) : undefined) ??
        (!entry.kind ? basePlan.teams[index] : undefined)
      let base: SetupTeamPlan
      if (matched && (!entry.kind || entry.kind === matched.kind)) {
        base = matched
      } else if (entry.kind) {
        base = createBlankTeam(entry.kind, usedLanes, maxHoldDays)
      } else {
        throw new Error(`Team #${index + 1} (${requestedLane || 'unnamed'}) does not match a template team; specify its kind (maintenance, reimbursements, escalation, optimistic, open_grants, or stipends).`)
      }
      const merged = mergeTeamWithTemplate(base, entry)
      usedLanes.push(merged.lane)
      return merged
    })

    const plan: SetupPlan = {
      ...basePlan,
      title: args.title?.trim() || basePlan.title,
      asset: args.asset?.trim() || basePlan.asset,
      reserveFloor: args.reserveFloor !== undefined ? String(args.reserveFloor).trim() : basePlan.reserveFloor,
      periodDays: args.periodDays ?? basePlan.periodDays,
      issueDays: args.issueDays ?? basePlan.issueDays,
      maxHoldDays,
      govDelayDays: args.govDelayDays ?? basePlan.govDelayDays,
      // On mainnet the opening deposit is real GNOT: only an amount the caller passed is attached, never the template's.
      initialDeposit: args.initialDeposit !== undefined
        ? String(args.initialDeposit).trim()
        : isMainnet(release) ? '0' : basePlan.initialDeposit,
      teams: resolvedTeams,
    }

    const validation = validateSetupPlan(plan, release)
    if (!validation.valid) {
      const details = Object.entries(validation.errors)
        .map(([field, message]) => `${field}: ${message}`)
        .join(' ')
      return toolError(`Fund setup plan has validation errors. ${details}`)
    }

    const predictedProgramId = args.predictedProgramId?.trim()
      ? requireProgramId(args.predictedProgramId)
      : predictNextProgramId((await getLatestProgram(release)).id)

    const built = buildSetupCalls(plan, predictedProgramId, release)
    const trimmedCaller = args.caller?.trim()
    const signer = trimmedCaller && isAddress(trimmedCaller) ? trimmedCaller : undefined
    const signUrl = buildBatchSignUrl(built.calls, {
      ...(signer && { signer }),
      base: resolveSignBase({ siteUrl: options.siteUrl }),
    })
    if (!signUrl) {
      return toolError('Could not encode this setup batch into a sign link.')
    }

    const signerLabel = trimmedCaller || '<your-address>'
    const gnokeyCommands = built.calls.map((call) => gnokeyCommand(call, signerLabel))
    const data = {
      release,
      template: template.id,
      predictedProgramId,
      opensFund: built.opensFund,
      messageCount: built.budget.messageCount,
      storageDepositCapUgnot: built.budget.maxStorageDepositUgnot,
      gasFeeUgnot: built.budget.gasFeeUgnot,
      openingDepositRaw: built.budget.openingDepositRaw,
      signUrl,
      summaryLines: built.summaryLines,
      calls: built.calls.map((call) => ({
        realm: call.realm,
        method: call.method,
        args: call.args,
        ...(call.amount !== undefined && { amount: call.amount }),
        ...(call.denom !== undefined && { denom: call.denom }),
      })),
      gnokeyCommands,
      gnokeyCommandsNote:
        'Each gnokey command is its own transaction, so this list is not atomic: if one fails, the ones before it stay on chain and the fund is left half set up. Prefer the signUrl, which signs every call as one atomic transaction.',
    }

    const summary = appendSignLine(
      `Prepared atomic fund setup on ${releasePlace(release)} for “${plan.title}” (predicted Fund #${predictedProgramId}, ${built.budget.messageCount} messages in 1 signature, ${readableAmount(built.budget.gasFeeUgnot, 'ugnot')} gas fee, up to ${readableAmount(built.budget.maxStorageDepositUgnot, 'ugnot')} refundable storage deposit cap). ` +
        (built.opensFund
          ? `Opening deposit: ${readableAmount(built.budget.openingDepositRaw, plan.asset)}${isMainnet(release) ? ' (real GNOT on mainnet)' : ''}. `
          : 'No opening deposit: it is saved as a configured draft that opens when someone funds it. ') +
        built.summaryLines.join(' '),
      signUrl,
    )
    return toolSuccess(summary, data)
  } catch (error) {
    return toolError(formatError(error))
  }
}

export async function handlePrepareEvidence(args: {
  content: string
  nonce?: string
}): Promise<ToolResult> {
  try {
    const content = args.content
    const bytes = new TextEncoder().encode(content)
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_EVIDENCE_TEXT_BYTES) {
      return toolError(`Evidence text must be between 1 byte and ${MAX_EVIDENCE_TEXT_BYTES} UTF-8 bytes.`)
    }
    const rawNonce = args.nonce?.trim()
    let nonce: string
    if (rawNonce) {
      if (!hex64Pattern.test(rawNonce)) {
        return toolError('nonce must be 64 lowercase hex characters (32 bytes).')
      }
      nonce = rawNonce
    } else {
      nonce = generateNonce()
    }
    const digest = await proofDigest(new Blob([bytes]), nonce)
    const reminder =
      'Keep the exact text and nonce for reviewers so they can run verify_evidence before approving.'
    const summary =
      `Prepared salted SHA-256 proof digest for ${bytes.byteLength} UTF-8 bytes: ${digest}. ${reminder}`
    return toolSuccess(summary, {
      nonce,
      proofDigest: digest,
      byteLength: bytes.byteLength,
      reminder,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}

export type GnokeyRunResult = {
  exitCode: number
  stdout: string
  stderr: string
}

export type GnokeyRunner = (
  bin: string,
  args: string[],
  stdinText: string,
) => Promise<GnokeyRunResult>

export type SignerConfig = {
  agentKey: string
  /**
   * Master key (name or g1 address) when agentKey is a gnokey session key. The chain then signs for the master
   * but only within the session's allowed paths, spend limit and expiry; gnokey passes it as -master.
   */
  agentMaster?: string
  passwordFile?: string
  gnokeyBin?: string
  gnokeyHome?: string
  rpcUrl?: string
  /** The chain `rpcUrl` serves. Without it, `rpcUrl` is used for whichever chain a call names. */
  rpcChainId?: string
  runner?: GnokeyRunner
}

function defaultGnokeyRunner(bin: string, args: string[], stdinText: string): Promise<GnokeyRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        child.kill('SIGTERM')
        reject(new Error('gnokey timed out after 30 seconds.'))
      }
    }, 30_000)

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ exitCode: code ?? 1, stdout, stderr })
    })
    child.stdin.on('error', () => {})
    child.stdin.write(stdinText)
    child.stdin.end()
  })
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text
  return text.replaceAll(secret, '[REDACTED]')
}

function extractTxHash(output: string): string | null {
  const match = /\b(?:0x)?([a-fA-F0-9]{64})\b/.exec(output)
  return match ? match[1].toLowerCase() : null
}

function buildGnokeyArgv(
  params: {
    realm: string
    method: string
    args: string[]
    send?: string
    simulate: 'only' | 'test'
    agentKey: string
    agentMaster?: string
    rpcUrl: string
    chainId: string
    gnokeyHome?: string
  },
): string[] {
  const { gasFee, gasWanted, maxDeposit } = gasForCall(params.method)
  return [
    'maketx',
    'call',
    ...(params.gnokeyHome ? ['-home', params.gnokeyHome] : []),
    '-remote',
    params.rpcUrl,
    '-chainid',
    params.chainId,
    '-pkgpath',
    params.realm,
    '-func',
    params.method,
    ...params.args.flatMap((arg) => ['-args', arg]),
    '-gas-fee',
    `${gasFee}ugnot`,
    '-gas-wanted',
    String(gasWanted),
    '-max-deposit',
    maxDeposit,
    ...(params.send ? ['-send', params.send] : []),
    '-broadcast=true',
    '-simulate',
    params.simulate,
    '-insecure-password-stdin',
    ...(params.agentMaster ? ['-master', params.agentMaster] : []),
    params.agentKey,
  ]
}

/** Every treasury and policy realm of the Earmarked releases on one chain: the only realms the agent key may call there. */
function earmarkedRealmPaths(release: Release): Set<string> {
  const chain = networkOf(release)
  const paths = new Set<string>()
  for (const version of RELEASES) {
    if (networkOf(version) !== chain) continue
    for (const path of Object.values(realms(version))) if (path) paths.add(path)
  }
  return paths
}

export async function handleSignAndBroadcast(
  args: {
    realm: string
    method: string
    args: string[]
    amount?: string
    denom?: string
    confirm?: boolean
    /** The fund's release, which names the chain: "mainnet" for Gno.land mainnet, "1"-"6" for the Onyx testnet. */
    release?: string
  },
  config: SignerConfig,
): Promise<ToolResult> {
  try {
    const release = args.release?.trim() || CURRENT_RELEASE
    if (!isRelease(release)) {
      return toolError('Choose release "mainnet" for Gno.land mainnet or "1"-"6" for the Onyx testnet.')
    }
    const chain = networkOf(release)
    const agentKey = config.agentKey.trim()
    if (!agentKey || !keyNamePattern.test(agentKey)) {
      return toolError('EARMARKED_AGENT_KEY must name a valid local gnokey key.')
    }
    const agentMaster = config.agentMaster?.trim() || undefined
    if (agentMaster && !keyNamePattern.test(agentMaster) && !isAddress(agentMaster)) {
      return toolError('EARMARKED_AGENT_MASTER must name a local gnokey key or a g1 address.')
    }
    const realm = args.realm.trim()
    if (!isOnyxRealmPath(realm)) {
      return toolError('Enter a valid realm path (gno.land/r/...).')
    }
    if (!earmarkedRealmPaths(release).has(realm)) {
      return toolError('The agent signer only calls Earmarked realms. Use a prepare_* tool to build the call.')
    }
    const method = args.method.trim()
    if (!methodPattern.test(method)) {
      return toolError('Enter a valid exported Gno function name.')
    }

    let send: string | undefined
    if (args.amount !== undefined && args.amount.trim() !== '') {
      const amount = requireAmount(args.amount)
      const denom = args.denom?.trim() || 'ugnot'
      if (!isBankDenom(denom) || denom.startsWith('grc20:')) {
        return toolError('Attached coins must use a valid bank denom (for example, ugnot).')
      }
      send = `${amount}${denom}`
    }

    const passwordFile = config.passwordFile?.trim()
    if (!passwordFile) {
      return toolError(
        'Set EARMARKED_AGENT_PASSWORD_FILE to a readable file containing the gnokey key password.',
      )
    }
    let password: string
    try {
      const raw = await readFile(passwordFile, 'utf8')
      password = raw.replace(/\r?\n$/, '')
    } catch {
      return toolError('Could not read EARMARKED_AGENT_PASSWORD_FILE.')
    }

    const bin = config.gnokeyBin?.trim() || 'gnokey'
    // A configured node only applies to the chain it was set for.
    const rpcUrl = (config.rpcChainId === undefined || config.rpcChainId === chain.chainId ? config.rpcUrl?.trim() : '') || chain.rpcUrl
    const runner = config.runner ?? defaultGnokeyRunner
    const stdinText = `${password}\n`

    const simArgv = buildGnokeyArgv({
      realm,
      method,
      args: args.args,
      send,
      simulate: 'only',
      agentKey,
      agentMaster,
      rpcUrl,
      chainId: chain.chainId,
      gnokeyHome: config.gnokeyHome,
    })

    const simResult = await runner(bin, simArgv, stdinText)
    const simulation = {
      exitCode: simResult.exitCode,
      stdout: redactSecret(simResult.stdout.trim(), password),
      stderr: redactSecret(simResult.stderr.trim(), password),
    }

    if (simResult.exitCode !== 0) {
      return toolError(
        `Simulation failed for ${realm}.${method} (exit ${simResult.exitCode}). Transaction was not broadcast.\n` +
          (simulation.stderr || simulation.stdout || 'No output from gnokey.'),
      )
    }

    if (args.confirm !== true) {
      const summary =
        `Simulation succeeded for ${realm}.${method} with key "${agentKey}"` +
        (agentMaster ? ` (session key of ${agentMaster}). ` : '. ') +
        'Not broadcast because confirm is not true. Re-run with confirm: true to broadcast.'
      return toolSuccess(summary, {
        simulated: true,
        broadcasted: false,
        agentKey,
        ...(agentMaster && { agentMaster }),
        realm,
        method,
        args: args.args,
        ...(send && { send }),
        simulation,
      })
    }

    const broadcastArgv = buildGnokeyArgv({
      realm,
      method,
      args: args.args,
      send,
      simulate: 'test',
      agentKey,
      agentMaster,
      rpcUrl,
      chainId: chain.chainId,
      gnokeyHome: config.gnokeyHome,
    })
    const castResult = await runner(bin, broadcastArgv, stdinText)
    const broadcast = {
      exitCode: castResult.exitCode,
      stdout: redactSecret(castResult.stdout.trim(), password),
      stderr: redactSecret(castResult.stderr.trim(), password),
    }
    if (castResult.exitCode !== 0) {
      return toolError(
        `Broadcast failed for ${realm}.${method} (exit ${castResult.exitCode}).\n` +
          (broadcast.stderr || broadcast.stdout || 'No output from gnokey.'),
      )
    }
    const txHash = extractTxHash(`${broadcast.stdout}\n${broadcast.stderr}`)
    const summary =
      `Broadcasted ${realm}.${method} with key "${agentKey}"` +
      (agentMaster ? ` (session key of ${agentMaster})` : '') +
      ` on ${chain.chainId}` +
      (txHash ? ` (tx ${txHash}).` : '.')
    return toolSuccess(summary, {
      simulated: true,
      broadcasted: true,
      txHash,
      agentKey,
      ...(agentMaster && { agentMaster }),
      realm,
      method,
      args: args.args,
      ...(send && { send }),
      simulation,
      broadcast,
    })
  } catch (error) {
    return toolError(formatError(error))
  }
}
