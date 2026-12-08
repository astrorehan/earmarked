import { isRequestDeadlocked } from './actions'
import {
  hasDynamicLanes,
  hasEarmarks,
  realms,
  type ItemDetails,
  type Policy,
  type PolicyDetails,
  type PolicyKind,
  type Release,
  type Reservation,
} from './budget'

export type ReviewEligibilityInput = {
  release: Release
  kind: PolicyKind
  policy?: Pick<Policy, 'path' | 'frozen'>
  roles?: PolicyDetails
  item: Pick<Reservation, 'status' | 'canExpire' | 'recipient'>
  details: ItemDetails
  address?: string
  height?: string
  /** Set false while details or roles are still loading or errored. Defaults to true. */
  ready?: boolean
}

export type ItemReviewEligibility = {
  applicantAddress?: string
  canReviewStandard: boolean
  canPartialReimbursement: boolean
  canReviewOpenGrant: boolean
  canPartialOpenGrant: boolean
  canEscalatePetty: boolean
  canEscalateFinance: boolean
  canEscalateReviewer: boolean
  canEscalatePartial: boolean
  deadlocked: boolean
  canReview: boolean
  challengeOpen: boolean
  canVeto: boolean
}

/** True when `address` has already voted on this escalation item as finance officer or reviewer. */
export function hasEscalationVoted(
  details: Pick<ItemDetails, 'financeVoter' | 'voters'>,
  address?: string,
): boolean {
  return Boolean(address && (details.financeVoter === address || details.voters?.includes(address)))
}

/**
 * Pure vote- and veto-eligibility rule shared by ItemDialog and the attention inbox.
 * Guards reimbursements v5+ submittedBy requirement to `kind === 'reimbursements'` so
 * release 5/6 maintenance milestones (which have no submitter field) remain reviewable.
 */
export function evaluateReviewEligibility({
  release,
  kind,
  policy,
  roles,
  item,
  details,
  address,
  height,
  ready = true,
}: ReviewEligibilityInput): ItemReviewEligibility {
  const v5 = hasEarmarks(release)
  const laneFrozen = Boolean(policy?.frozen)
  const openHold = item.status === 'reserved' && !item.canExpire
  const active = openHold && ready
  const reviewerIndex = address ? (roles?.reviewers.indexOf(address) ?? -1) : -1

  // Only reimbursements v5+ record who submitted an expense; milestones have no submitter to wait for.
  const reimbursementV5 =
    kind === 'reimbursements' &&
    (v5 || (release === '4' && policy?.path === realms('4').reimbursements.replace(/\/v4$/, '/v5')))
  const blockedSubmitter = kind === 'reimbursements' && Boolean(address && details.submittedBy === address)

  const canReviewStandard = Boolean(
    active &&
      (kind === 'maintenance' || kind === 'reimbursements') &&
      (!reimbursementV5 || Boolean(details.submittedBy)) &&
      !blockedSubmitter &&
      address !== item.recipient &&
      reviewerIndex >= 0 &&
      details.votes[reviewerIndex] === '' &&
      !details.voters?.includes(address ?? ''),
  )
  const canPartialReimbursement = v5 && kind === 'reimbursements' && canReviewStandard && !laneFrozen

  const applicantAddress = kind === 'open_grants' ? (details.applicant || item.recipient) : undefined
  const canReviewOpenGrant = Boolean(
    active &&
      kind === 'open_grants' &&
      address &&
      address !== applicantAddress &&
      address !== item.recipient &&
      reviewerIndex >= 0 &&
      details.votes[reviewerIndex] === '' &&
      !details.voters?.includes(address),
  )
  const canPartialOpenGrant = canReviewOpenGrant && !laneFrozen

  const tier = details.tier
  const isPetty = Boolean(address && roles?.pettyApprover === address)
  const isFinance = Boolean(address && roles?.financeOfficer === address)
  const alreadyVotedEscalation = hasEscalationVoted(details, address)

  const canEscalatePetty = Boolean(
    active &&
      kind === 'escalation' &&
      tier === 1 &&
      isPetty &&
      address !== item.recipient &&
      address !== details.submittedBy,
  )
  const canEscalateFinance = Boolean(
    active &&
      kind === 'escalation' &&
      (tier === 2 || (tier === 3 && !details.financeVote)) &&
      isFinance &&
      address !== item.recipient &&
      address !== details.submittedBy &&
      !alreadyVotedEscalation,
  )
  const canEscalateReviewer = Boolean(
    active &&
      kind === 'escalation' &&
      tier === 3 &&
      address !== item.recipient &&
      address !== details.submittedBy &&
      reviewerIndex >= 0 &&
      details.votes[reviewerIndex] === '' &&
      !alreadyVotedEscalation,
  )

  const deadlocked = Boolean(
    hasDynamicLanes(release) && active && isRequestDeadlocked(kind, roles, details, item.recipient),
  )
  const canEscalatePartial = !deadlocked && (canEscalatePetty || canEscalateFinance) && !laneFrozen
  const canReview =
    !deadlocked &&
    (canReviewStandard || canReviewOpenGrant || canEscalatePetty || canEscalateFinance || canEscalateReviewer)

  const challengeOpen =
    details.challengeEnd !== undefined &&
    height !== undefined &&
    height !== '0' &&
    BigInt(height) < BigInt(details.challengeEnd)
  const canVeto = Boolean(active && challengeOpen && address && roles?.guardians?.includes(address))

  return {
    applicantAddress,
    canReviewStandard,
    canPartialReimbursement,
    canReviewOpenGrant,
    canPartialOpenGrant,
    canEscalatePetty,
    canEscalateFinance,
    canEscalateReviewer,
    canEscalatePartial,
    deadlocked,
    canReview,
    challengeOpen,
    canVeto,
  }
}
