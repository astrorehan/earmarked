import assert from 'node:assert/strict'
import test from 'node:test'
import { realms, type ItemDetails, type PolicyDetails, type Reservation } from '../lib/budget'
import { evaluateReviewEligibility } from '../lib/review-eligibility'

const coordinator = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const finance = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const petty = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const r1 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const r2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const r3 = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const payee = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'
const guardian = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const digest = 'ab'.repeat(32)
const v6 = realms('6')

function openItem(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: '1',
    lane: 'maintenance',
    recipient: payee,
    amount: '1000000',
    status: 'reserved',
    period: '0',
    deadline: '500',
    canExpire: false,
    paid: false,
    ...overrides,
  }
}

test('F01 regression: maintenance v6 reviewer eligibility does not require submittedBy', () => {
  const roles: PolicyDetails = {
    kind: 'maintenance',
    submitter: coordinator,
    reviewers: [r1, r2, r3],
    quorum: 2,
  }
  const details: ItemDetails = {
    evidence: digest,
    // Maintenance milestones never set submittedBy on chain.
    votes: ['approved', '', ''],
    voters: [r1, '', ''],
  }
  const policy = { path: v6.maintenance, frozen: false }

  // Unvoted reviewer r2 on v6 CAN vote.
  const r2Result = evaluateReviewEligibility({
    release: '6',
    kind: 'maintenance',
    policy,
    roles,
    item: openItem(),
    details,
    address: r2,
  })
  assert.equal(r2Result.canReviewStandard, true)
  assert.equal(r2Result.canReview, true)

  // Maintenance v5 without submittedBy also remains reviewable.
  const v5Result = evaluateReviewEligibility({
    release: '5',
    kind: 'maintenance',
    policy: { path: realms('5').maintenance, frozen: false },
    roles,
    item: openItem(),
    details,
    address: r2,
  })
  assert.equal(v5Result.canReviewStandard, true)
  assert.equal(v5Result.canReview, true)

  // Reviewer who is the recipient CANNOT vote.
  const recipientResult = evaluateReviewEligibility({
    release: '6',
    kind: 'maintenance',
    policy,
    roles,
    item: openItem({ recipient: r2 }),
    details,
    address: r2,
  })
  assert.equal(recipientResult.canReviewStandard, false)
  assert.equal(recipientResult.canReview, false)

  // Reviewer who already voted on their seat CANNOT vote again.
  const alreadyVotedSeat = evaluateReviewEligibility({
    release: '6',
    kind: 'maintenance',
    policy,
    roles,
    item: openItem(),
    details,
    address: r1,
  })
  assert.equal(alreadyVotedSeat.canReviewStandard, false)
  assert.equal(alreadyVotedSeat.canReview, false)

  // Reviewer rotated into an unvoted seat after already voting in another seat CANNOT vote again.
  const rotatedRoles: PolicyDetails = { ...roles, reviewers: [r2, r1, r3] }
  const alreadyVotedRotated = evaluateReviewEligibility({
    release: '6',
    kind: 'maintenance',
    policy,
    roles: rotatedRoles,
    item: openItem(),
    details,
    address: r1,
  })
  assert.equal(alreadyVotedRotated.canReviewStandard, false)
  assert.equal(alreadyVotedRotated.canReview, false)
})

test('F01 regression: reimbursements v6 enforces submittedBy presence and blocks submitter self-approval', () => {
  const roles: PolicyDetails = {
    kind: 'reimbursements',
    submitter: coordinator,
    reviewers: [finance],
  }
  const policy = { path: v6.reimbursements, frozen: false }
  const item = openItem({ lane: 'reimbursements' })

  // Missing submittedBy on v6 -> CANNOT vote.
  const missingSubmitter = evaluateReviewEligibility({
    release: '6',
    kind: 'reimbursements',
    policy,
    roles,
    item,
    details: { evidence: digest, votes: [''], voters: [''] },
    address: finance,
  })
  assert.equal(missingSubmitter.canReviewStandard, false)
  assert.equal(missingSubmitter.canReview, false)

  // Finance officer who submitted the expense -> CANNOT vote.
  const selfSubmitted = evaluateReviewEligibility({
    release: '6',
    kind: 'reimbursements',
    policy,
    roles,
    item,
    details: { evidence: digest, submittedBy: finance, votes: [''], voters: [''] },
    address: finance,
  })
  assert.equal(selfSubmitted.canReviewStandard, false)
  assert.equal(selfSubmitted.canReview, false)

  // Finance officer when someone else submitted -> CAN vote (and partially approve when not frozen).
  const eligible = evaluateReviewEligibility({
    release: '6',
    kind: 'reimbursements',
    policy,
    roles,
    item,
    details: { evidence: digest, submittedBy: coordinator, votes: [''], voters: [''] },
    address: finance,
  })
  assert.equal(eligible.canReviewStandard, true)
  assert.equal(eligible.canReview, true)
  assert.equal(eligible.canPartialReimbursement, true)

  // Frozen team disables partial approval while keeping rejection review enabled.
  const frozen = evaluateReviewEligibility({
    release: '6',
    kind: 'reimbursements',
    policy: { path: v6.reimbursements, frozen: true },
    roles,
    item,
    details: { evidence: digest, submittedBy: coordinator, votes: [''], voters: [''] },
    address: finance,
  })
  assert.equal(frozen.canReview, true)
  assert.equal(frozen.canPartialReimbursement, false)

  // Release 4 legacy reimbursements (v4 path) does not require submittedBy; v4 with v5 path does.
  const v4Legacy = evaluateReviewEligibility({
    release: '4',
    kind: 'reimbursements',
    policy: { path: realms('4').reimbursements, frozen: false },
    roles,
    item,
    details: { evidence: digest, votes: [''] },
    address: finance,
  })
  assert.equal(v4Legacy.canReviewStandard, true)

  const v4WithV5Path = evaluateReviewEligibility({
    release: '4',
    kind: 'reimbursements',
    policy: { path: realms('4').reimbursements.replace(/\/v4$/, '/v5'), frozen: false },
    roles,
    item,
    details: { evidence: digest, votes: [''] },
    address: finance,
  })
  assert.equal(v4WithV5Path.canReviewStandard, false)
})

test('open_grants, escalation tiers, and optimistic veto eligibility match contract rules', () => {
  const grantRoles: PolicyDetails = {
    kind: 'open_grants',
    submitter: '',
    reviewers: [r1, r2, r3],
    quorum: 2,
  }
  const grantItem = openItem({ lane: 'docs', recipient: r1 })
  const grantDetails: ItemDetails = {
    evidence: digest,
    applicant: r1,
    votes: ['', 'approved', ''],
    voters: ['', r2, ''],
  }
  assert.equal(
    evaluateReviewEligibility({
      release: '6',
      kind: 'open_grants',
      policy: { path: v6.openGrants },
      roles: grantRoles,
      item: grantItem,
      details: grantDetails,
      address: r1,
    }).canReview,
    false,
  )
  assert.equal(
    evaluateReviewEligibility({
      release: '6',
      kind: 'open_grants',
      policy: { path: v6.openGrants },
      roles: grantRoles,
      item: grantItem,
      details: grantDetails,
      address: r2,
    }).canReview,
    false,
  )
  const r3Grant = evaluateReviewEligibility({
    release: '6',
    kind: 'open_grants',
    policy: { path: v6.openGrants },
    roles: grantRoles,
    item: grantItem,
    details: grantDetails,
    address: r3,
  })
  assert.equal(r3Grant.canReviewOpenGrant, true)
  assert.equal(r3Grant.canPartialOpenGrant, true)
  assert.equal(r3Grant.canReview, true)

  // Escalation tiers
  const escRoles: PolicyDetails = {
    kind: 'escalation',
    submitter: coordinator,
    pettyApprover: petty,
    financeOfficer: finance,
    reviewers: [r1, r2],
    quorum: 2,
  }
  const escPolicy = { path: v6.escalation }
  const escItem = openItem({ lane: 'operations' })

  // Tier 1: petty only
  const t1Details: ItemDetails = { evidence: digest, tier: 1, submittedBy: coordinator, votes: ['', ''], voters: ['', ''] }
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t1Details, address: petty }).canReview, true)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t1Details, address: finance }).canReview, false)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t1Details, address: r1 }).canReview, false)

  // Tier 2: finance only
  const t2Details: ItemDetails = { evidence: digest, tier: 2, submittedBy: coordinator, votes: ['', ''], voters: ['', ''] }
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t2Details, address: finance }).canReview, true)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t2Details, address: petty }).canReview, false)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t2Details, address: r1 }).canReview, false)

  // Tier 3: finance + unvoted reviewers; already voted excluded
  const t3Details: ItemDetails = {
    evidence: digest,
    tier: 3,
    submittedBy: coordinator,
    financeVote: 'approved',
    financeVoter: finance,
    votes: ['approved', ''],
    voters: [r1, ''],
  }
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t3Details, address: finance }).canReview, false)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t3Details, address: r1 }).canReview, false)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t3Details, address: r2 }).canReview, true)
  assert.equal(evaluateReviewEligibility({ release: '6', kind: 'escalation', policy: escPolicy, roles: escRoles, item: escItem, details: t3Details, address: petty }).canReview, false)

  // Optimistic guardian veto window
  const optRoles: PolicyDetails = { kind: 'optimistic', submitter: coordinator, reviewers: [], guardians: [guardian], challengeBlocks: '20' }
  const optDetails: ItemDetails = { evidence: digest, votes: [], challengeEnd: '200' }
  assert.equal(
    evaluateReviewEligibility({ release: '6', kind: 'optimistic', policy: { path: v6.optimistic }, roles: optRoles, item: openItem({ lane: 'agent' }), details: optDetails, address: guardian, height: '199' }).canVeto,
    true,
  )
  assert.equal(
    evaluateReviewEligibility({ release: '6', kind: 'optimistic', policy: { path: v6.optimistic }, roles: optRoles, item: openItem({ lane: 'agent' }), details: optDetails, address: guardian, height: '200' }).canVeto,
    false,
  )
})
