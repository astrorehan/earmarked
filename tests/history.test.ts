import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { ledgerAllocations } from '../components/budget-card'
import { canSubmitShortcut } from '../components/treasury/activity'
import { stakeStatus } from '../components/treasury/earmarks'
import { actorRole, eventLabel, periodRemaining } from '../components/treasury/history'
import { realms, type Bucket, type LanePolicy, type Program, type ProgramRoles, type Stake } from '../lib/budget'
import { historyAmount } from '../lib/onyx-indexer'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const requester = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const petty = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const finance = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer1 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const reviewer2 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const v5 = realms('5')

const emptyBucket = (earmark: string, available = '0', reserved = '0'): Bucket => ({
  earmark,
  balance: { funded: available, available, reserved, claimable: '0', paid: '0' },
  contributed: available,
  donors: available === '0' ? 0 : 1,
  refunded: '0',
  lapsed: '0',
  redeemable: false,
})

const grantsPolicy: LanePolicy = {
  lane: 'grants',
  path: v5.escalation,
  registered: true,
  periodCap: '1000000',
  itemCap: '600000',
  used: '0',
  earmark: emptyBucket('grants', '400000'),
}

const maintPolicy: LanePolicy = {
  lane: 'maintenance',
  path: v5.maintenance,
  registered: true,
  periodCap: '800000',
  itemCap: '600000',
  used: '0',
  earmark: emptyBucket('maintenance', '200000'),
}

const program: Program = {
  id: '5',
  release: '5',
  sponsor,
  status: 'active',
  asset: 'ugnot',
  reserveFloor: '100000',
  startHeight: '100',
  issueEndHeight: '1900',
  periodBlocks: '300',
  maxHoldBlocks: '300',
  period: '0',
  activeReservations: '0',
  balance: { funded: '900000', available: '900000', reserved: '0', claimable: '0', paid: '0' },
  policies: { grants: grantsPolicy, maintenance: maintPolicy },
  policyList: [grantsPolicy, maintPolicy],
  general: emptyBucket('', '300000'),
}

const roles: ProgramRoles = {
  grants: {
    kind: 'escalation',
    submitter: requester,
    pettyApprover: petty,
    financeOfficer: finance,
    reviewers: [reviewer1, reviewer2],
    quorum: 2,
  },
  maintenance: {
    kind: 'maintenance',
    submitter: requester,
    reviewers: [reviewer1, reviewer2],
    quorum: 2,
  },
}

test('every chain.Emit event in contracts/ maps to a plain non-PascalCase label', () => {
  const emitted = new Set<string>()
  const contractsDir = join(process.cwd(), 'contracts')
  for (const pkg of readdirSync(contractsDir, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue
    const pkgDir = join(contractsDir, pkg.name)
    for (const file of readdirSync(pkgDir)) {
      if (!file.endsWith('.gno') || file.endsWith('_test.gno')) continue
      const source = readFileSync(join(pkgDir, file), 'utf8')
      for (const match of source.matchAll(/chain\.Emit\("([A-Za-z0-9]+)"/g)) {
        emitted.add(match[1])
      }
    }
  }
  assert.ok(emitted.size >= 40, `expected contract events, found ${emitted.size}`)
  for (const type of emitted) {
    const label = eventLabel({ type, lane: 'grants' })
    assert.notEqual(label, type, `${type} must not render raw event type`)
    assert.doesNotMatch(label, /^[A-Z][a-z]+[A-Z]/, `${type} rendered PascalCase: ${label}`)
  }
})

test('eventLabel branches MilestoneVote on decision, maps v5 events, and humanizes unknown events', () => {
  assert.equal(eventLabel({ type: 'MilestoneVote', decision: 'approved' }), 'Approver said yes')
  assert.equal(eventLabel({ type: 'MilestoneVote', decision: 'rejected' }), 'Approver said no')
  assert.equal(eventLabel({ type: 'MilestoneVote' }), 'Milestone vote recorded')

  assert.equal(eventLabel({ type: 'RequestReviewed', lane: 'grants', decision: 'approved' }), 'Escalation review recorded')
  assert.equal(eventLabel({ type: 'RequestDeadlocked', lane: 'grants' }), 'Escalation vote is stuck')
  assert.equal(eventLabel({ type: 'LimitsQueued', lane: 'grants' }), 'Grants: tier limits change queued')
  assert.equal(eventLabel({ type: 'LimitsUpdated', lane: 'grants' }), 'Grants: tier limits updated')
  assert.equal(eventLabel({ type: 'LimitsCanceled', lane: 'grants' }), 'Grants: tier limits change canceled')
  assert.equal(eventLabel({ type: 'EscalationRolesRotated', lane: 'grants' }), 'Grants: people replaced')
  assert.equal(eventLabel({ type: 'PolicyCapsQueued', lane: 'grants' }), 'Grants: budget limits queued')
  assert.equal(eventLabel({ type: 'PolicyCapsUpdated', lane: 'grants' }), 'Grants: budget limits updated')
  assert.equal(eventLabel({ type: 'PolicyCapsCanceled', lane: 'grants' }), 'Grants: budget limits canceled')
  assert.equal(eventLabel({ type: 'ReserveFloorQueued' }), 'Emergency reserve change queued')
  assert.equal(eventLabel({ type: 'ReserveFloorCanceled' }), 'Emergency reserve change canceled')
  assert.equal(eventLabel({ type: 'PolicyAddCanceled', lane: 'ops' }), 'Ops: new team canceled')
  assert.equal(eventLabel({ type: 'SponsorTransferProposed' }), 'Treasurer transfer proposed')
  assert.equal(eventLabel({ type: 'SponsorTransferred' }), 'Treasurer changed')
  assert.equal(
    eventLabel({ type: 'Redeemed', earmark: 'grants', reason: 'exit_window' }),
    'Redeemed from Grants (exit window)',
  )
  assert.equal(eventLabel({ type: 'Approved', released: '50000' }), 'Partial payment approved')
  assert.equal(eventLabel({ type: 'Withdrawn', lane: 'refund' }), 'Leftover collected by the treasurer')

  // Unknown PascalCase events fall back to a readable split, never raw PascalCase
  assert.equal(eventLabel({ type: 'CustomGrant' }), 'Custom grant')
  assert.equal(eventLabel({ type: 'PolicyCapAudit' }), 'Policy cap audit')
})

test('actorRole identifies escalation petty, finance, and Tier 3 reviewer roles accurately', () => {
  assert.equal(actorRole({ type: 'RequestReviewed', lane: 'grants', actor: petty }, program, roles), 'Petty approver')
  assert.equal(actorRole({ type: 'RequestReviewed', lane: 'grants', actor: finance }, program, roles), 'Finance approver')
  assert.equal(actorRole({ type: 'RequestReviewed', lane: 'grants', actor: reviewer2 }, program, roles), 'Reviewer 2')
  assert.equal(actorRole({ type: 'EscalationRolesRotated', lane: 'grants', actor: requester }, program, roles), 'Requester')
  assert.equal(actorRole({ type: 'CoordinatorRotated', lane: 'maintenance', actor: requester }, program, roles), 'Requester')
  assert.equal(actorRole({ type: 'SponsorTransferred', actor: reviewer1 }, program, roles), 'Treasurer')

  // When the treasurer is also the petty approver, RequestReviewed attributes the review role
  const sponsorPettyRoles: ProgramRoles = {
    ...roles,
    grants: { ...roles.grants!, pettyApprover: sponsor },
  }
  assert.equal(
    actorRole({ type: 'RequestReviewed', lane: 'grants', actor: sponsor }, program, sponsorPettyRoles),
    'Petty approver',
  )
})

test('periodRemaining clamps to 0 when periodCap was lowered below used', () => {
  assert.equal(periodRemaining('500000', '200000'), '300000')
  assert.equal(periodRemaining('500000', '500000'), '0')
  assert.equal(periodRemaining('300000', '500000'), '0')
})

test('ledgerAllocations protects only generalAvailable on release 5 and keeps legacy behavior otherwise', () => {
  const balance = { funded: '1000', available: '500', reserved: '100', claimable: '0', paid: '400' }

  // Release 5: total available is 500, but generalAvailable is 60 and reserveFloor is 100 -> protected = 60, free = 440
  const v5Result = ledgerAllocations(balance, '100', '60')
  assert.equal(v5Result.floor, 100n)
  assert.equal(v5Result.floorBase, 60n)
  assert.deepEqual(v5Result.allocations.slice(0, 2), [
    { state: 'available', label: 'Free to spend', value: '440' },
    { state: 'reserve-floor', label: 'Emergency reserve', value: '60' },
  ])

  // Release 5 when generalAvailable >= floor: protected = floor = 100, free = 400
  const v5Covered = ledgerAllocations(balance, '100', '200')
  assert.equal(v5Covered.floorBase, 200n)
  assert.deepEqual(v5Covered.allocations.slice(0, 2), [
    { state: 'available', label: 'Free to spend', value: '400' },
    { state: 'reserve-floor', label: 'Emergency reserve', value: '100' },
  ])

  // Older releases (generalAvailable undefined): protected = min(available, floor) = 100
  const legacy = ledgerAllocations(balance, '100')
  assert.equal(legacy.floorBase, 500n)
  assert.deepEqual(legacy.allocations.slice(0, 2), [
    { state: 'available', label: 'Free to spend', value: '400' },
    { state: 'reserve-floor', label: 'Emergency reserve', value: '100' },
  ])
})

test('canSubmitShortcut hides shortcuts when a team cannot accept requests', () => {
  const basePolicy: LanePolicy = {
    lane: 'grants', path: v5.escalation, registered: true, periodCap: '1000', itemCap: '500', used: '0',
  }
  assert.equal(canSubmitShortcut({ release: '5', status: 'active' }, basePolicy, 'escalation'), true)
  assert.equal(canSubmitShortcut({ release: '5', status: 'issuance_closed' }, basePolicy, 'escalation'), false)
  assert.equal(canSubmitShortcut({ release: '5', status: 'active' }, { ...basePolicy, registered: false }, 'escalation'), false)
  assert.equal(canSubmitShortcut({ release: '5', status: 'active' }, { ...basePolicy, frozen: true }, 'escalation'), false)
  assert.equal(canSubmitShortcut({ release: '5', status: 'active' }, { ...basePolicy, retired: true }, 'escalation'), false)
  assert.equal(canSubmitShortcut({ release: '5', status: 'active' }, basePolicy, 'custom'), false)
  assert.equal(
    canSubmitShortcut({ release: '5', status: 'active' }, { ...basePolicy, pendingCapsETA: '200' }, 'escalation'),
    false,
  )
  // Release 4 queued cap changes do not open an exit window blocking submissions
  assert.equal(
    canSubmitShortcut({ release: '4', status: 'active' }, { ...basePolicy, pendingCapsETA: '200' }, 'maintenance'),
    true,
  )
})

test('stakeStatus distinguishes active, redeemable, redeemed, waiting on holds, and nothing left', () => {
  const baseStake: Stake = {
    earmark: 'grants', contributed: '500', shareBps: 5000, estimate: '0', redeemed: '0', redeemable: false,
  }
  assert.deepEqual(stakeStatus(baseStake, { status: 'active' }, grantsPolicy), { label: 'Active', tone: 'muted' })
  assert.deepEqual(
    stakeStatus({ ...baseStake, redeemable: true, estimate: '200' }, { status: 'closed' }, grantsPolicy),
    { label: 'Redeemable now', tone: 'green' },
  )
  // A closed bucket still says redeemable while any refund is left, but a share that rounds to 0 pays nothing.
  assert.deepEqual(
    stakeStatus({ ...baseStake, redeemable: true, estimate: '0' }, { status: 'closed' }, grantsPolicy),
    { label: 'Nothing left', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus({ ...baseStake, contributed: '0', redeemed: '200' }, { status: 'closed' }, grantsPolicy),
    { label: 'Redeemed', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus(baseStake, { status: 'closed' }, grantsPolicy),
    { label: 'Nothing left', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus({ ...baseStake, earmark: '' }, { status: 'closed' }),
    { label: 'Nothing left', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus(baseStake, { status: 'active' }, { ...grantsPolicy, retired: true, earmark: emptyBucket('grants', '0', '0') }),
    { label: 'Nothing left', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus(baseStake, { status: 'active' }, { ...grantsPolicy, retired: true, earmark: emptyBucket('grants', '0', '100') }),
    { label: 'Waiting on holds', tone: 'muted' },
  )
  assert.deepEqual(
    stakeStatus(baseStake, { status: 'active' }, { ...grantsPolicy, pendingCapsETA: '500', earmark: emptyBucket('grants', '0', '0') }),
    { label: 'Nothing left', tone: 'muted' },
  )
})

test('open_grants event labels, committee reviewer actor roles, and deposit indexer amounts map real contract attributes', () => {
  assert.equal(eventLabel({ type: 'GrantApplied', lane: 'grants' }), 'Grant application filed')
  assert.equal(eventLabel({ type: 'GrantVote', lane: 'grants', decision: 'approved' }), 'Committee vote recorded')
  assert.equal(eventLabel({ type: 'GrantDecided', lane: 'grants', decision: 'approved' }), 'Grant decided')
  assert.equal(eventLabel({ type: 'GrantDeadlocked', lane: 'grants' }), 'Grant vote is stuck')
  assert.equal(eventLabel({ type: 'GrantCanceled', lane: 'grants' }), 'Grant application canceled')

  const v6 = realms('6')
  const openGrantsPolicy: LanePolicy = {
    lane: 'open',
    path: v6.openGrants,
    registered: true,
    periodCap: '1000000',
    itemCap: '250000',
    used: '0',
    earmark: emptyBucket('open', '400000'),
  }
  const v6Program: Program = {
    ...program,
    release: '6',
    policies: { open: openGrantsPolicy },
    policyList: [openGrantsPolicy],
  }
  const openRoles: ProgramRoles = {
    open: {
      kind: 'open_grants',
      submitter: '',
      reviewers: [reviewer1, reviewer2, sponsor],
      quorum: 2,
    },
  }

  assert.equal(actorRole({ type: 'GrantVote', lane: 'open', actor: reviewer1 }, v6Program, openRoles), 'Reviewer 1')
  assert.equal(actorRole({ type: 'GrantVote', lane: 'open', actor: reviewer2 }, v6Program, openRoles), 'Reviewer 2')
  // When the treasurer is also a committee reviewer, GrantVote still attributes their reviewer seat
  assert.equal(actorRole({ type: 'GrantVote', lane: 'open', actor: sponsor }, v6Program, openRoles), 'Reviewer 3')
  // Rotated-out reviewer who previously voted still gets a reviewer role label
  assert.equal(actorRole({ type: 'GrantVote', lane: 'open', actor: petty }, v6Program, openRoles), 'Reviewer')
  assert.equal(actorRole({ type: 'GrantApplied', lane: 'open', actor: requester }, v6Program, openRoles), 'Applicant')
  assert.equal(actorRole({ type: 'ReviewerRotated', lane: 'open', actor: reviewer2 }, v6Program, openRoles), 'Reviewer 2')
  assert.equal(actorRole({ type: 'GrantDecided', lane: 'open', actor: reviewer1 }, v6Program, openRoles), 'Reviewer 1')

  // Indexer amount extraction covers DepositReturned's forwarded/redeemed attributes
  assert.equal(historyAmount({ forwarded: '125000', redeemed: '100000' }), '125000')
  assert.equal(historyAmount({ redeemed: '100000' }), '100000')
  assert.equal(historyAmount({ amount: '50000', forwarded: '125000' }), '50000')
  assert.equal(historyAmount({ refund: '75000' }), '75000')
  assert.equal(historyAmount({ reserve_floor: '200000' }), '200000')
  assert.equal(historyAmount({}), undefined)
})
