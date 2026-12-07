import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_INT64 } from '../lib/budget'
import {
  addOptimisticLane,
  advanceBlocks,
  aggregateLedger,
  approveFull,
  approvePartial,
  assertEarmarkConserved,
  cancelCapsChange,
  checkLaneSpend,
  closeIssuance,
  createEarmarkFund,
  evaluateEarmarkSpend,
  executeCapsChange,
  executeUnfreezeLane,
  finalizeClose,
  freezeLane,
  fundBucket,
  getDonorReceipt,
  getEscalationExposure,
  isBucketRedeemable,
  listBucketDonors,
  mulDiv,
  previewDeposit,
  proposeOptimistic,
  queueCapsChange,
  queueUnfreezeLane,
  redeem,
  releaseItem,
  reserveItem,
  retireLane,
  reviewEscalation,
  settleOptimistic,
  submitEscalation,
  vetoOptimistic,
  withdrawClaim,
} from '../lib/earmark-model'

test('mulDiv handles exact floor division, MAX_INT64, zeros, and rejects negative/overflow/zero divisor', () => {
  assert.equal(mulDiv(MAX_INT64, MAX_INT64, MAX_INT64), MAX_INT64)
  assert.equal(mulDiv(0n, 100_000n, 300_000n), 0n)
  assert.equal(mulDiv(100_000n, 100_000n, 300_000n), 33_333n)
  assert.equal(mulDiv(10n, 10n, 1_000n), 0n)
  assert.throws(() => mulDiv(-1n, 10n, 10n))
  assert.throws(() => mulDiv(10n, 10n, 0n))
  assert.throws(() => mulDiv(MAX_INT64, 2n, 1n))
})

test('evaluateEarmarkSpend applies reserve floor only to general money and distinguishes earmarked_elsewhere', () => {
  // General 600k (floor 100k -> generalRoom 500k), Reimbursements earmark 300k.
  // Maintenance asks 700k: fund holds 900k, general is 600k, usable is 500k -> earmarked_elsewhere.
  const maintenanceCheck = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 600_000n,
    elsewhereEarmarked: 300_000n,
    reserveFloor: 100_000n,
    canBreachFloor: false,
    itemCap: 800_000n,
    periodCap: 900_000n,
    periodUsed: 0n,
    amount: 700_000n,
  })
  assert.equal(maintenanceCheck.allowed, false)
  assert.equal(maintenanceCheck.earmarkRoom, 0n)
  assert.equal(maintenanceCheck.generalRoom, 500_000n)
  assert.equal(maintenanceCheck.elsewhereEarmarked, 300_000n)
  assert.equal(maintenanceCheck.poolRoom, 500_000n)
  assert.equal(maintenanceCheck.maxAllowed, 500_000n)
  assert.equal(maintenanceCheck.shortfall, 200_000n)
  assert.equal(maintenanceCheck.bindingConstraint, 'earmarked_elsewhere')

  // Maintenance asking 550k (<= 600k general available, > 500k generalRoom) hits reserve_floor, not earmarked_elsewhere.
  const floorCheck = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 600_000n,
    elsewhereEarmarked: 300_000n,
    reserveFloor: 100_000n,
    canBreachFloor: false,
    itemCap: 800_000n,
    periodCap: 900_000n,
    periodUsed: 0n,
    amount: 550_000n,
  })
  assert.equal(floorCheck.bindingConstraint, 'reserve_floor')

  // Earmarked money is NEVER protected by the reserve floor: even with general == reserveFloor, earmark is spendable.
  const earmarkOnlyCheck = evaluateEarmarkSpend({
    earmarkAvailable: 300_000n,
    generalAvailable: 100_000n,
    elsewhereEarmarked: 0n,
    reserveFloor: 100_000n,
    canBreachFloor: false,
    itemCap: 300_000n,
    periodCap: 500_000n,
    periodUsed: 0n,
    amount: 300_000n,
  })
  assert.equal(earmarkOnlyCheck.allowed, true)
  assert.equal(earmarkOnlyCheck.earmarkRoom, 300_000n)
  assert.equal(earmarkOnlyCheck.generalRoom, 0n)
  assert.equal(earmarkOnlyCheck.poolRoom, 300_000n)
})

test('earmark-first split and partial approval return unused remainder to earmark and lower period usage', () => {
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n })
  state = fundBucket(state, 'Nora', 'reimbursements', 300_000n)

  // Reserve 250k on Reimbursements -> all 250k comes from Reimbursements earmark first.
  const reserved = reserveItem(state, 'reimbursements', 'CloudHost', 250_000n, { memo: 'Hosting receipt' })
  state = reserved.state
  assert.equal(reserved.item.fromEarmark, 250_000n)
  assert.equal(reserved.item.fromGeneral, 0n)
  assert.equal(state.policies.reimbursements.earmark.ledger.available, 50_000n)
  assert.equal(state.policies.reimbursements.earmark.ledger.reserved, 250_000n)
  assert.equal(state.general.ledger.available, 600_000n)
  assert.equal(state.usage.reimbursements[0], 250_000n)

  // Partial approval without a note must fail.
  assert.throws(() => approvePartial(state, 'reimbursements', reserved.item.id, 200_000n, ''), /note is required/)

  // Approve 200k with note -> 50k flows back into Reimbursements earmark and period usage drops to 200k.
  state = approvePartial(state, 'reimbursements', reserved.item.id, 200_000n, 'Receipt shows 0.20 GNOT')
  assert.equal(state.policies.reimbursements.earmark.ledger.available, 100_000n)
  assert.equal(state.policies.reimbursements.earmark.ledger.claimable, 200_000n)
  assert.equal(state.policies.reimbursements.earmark.ledger.reserved, 0n)
  assert.equal(state.usage.reimbursements[0], 200_000n)
  assert.equal(state.items[0].requested, 250_000n)
  assert.equal(state.items[0].amount, 200_000n)
  assert.equal(state.items[0].note, 'Receipt shows 0.20 GNOT')
  assertEarmarkConserved(state)

  // Also test mixed split (earmark + general): reserve 150k when earmark has 100k left -> 100k earmark + 50k general.
  // Partial approve 120k -> 100k earmark + 20k general approved; 30k released back to general!
  const mixed = reserveItem(state, 'reimbursements', 'CloudHost', 150_000n, { memo: 'Mixed split' })
  state = mixed.state
  assert.equal(mixed.item.fromEarmark, 100_000n)
  assert.equal(mixed.item.fromGeneral, 50_000n)
  state = approvePartial(state, 'reimbursements', mixed.item.id, 120_000n, 'Trimmed by 0.03 GNOT')
  assert.equal(state.policies.reimbursements.earmark.ledger.available, 0n)
  assert.equal(state.policies.reimbursements.earmark.ledger.claimable, 300_000n)
  assert.equal(state.general.ledger.available, 580_000n)
  assert.equal(state.general.ledger.claimable, 20_000n)
  assertEarmarkConserved(state)
})

test('escalation approval matrix enforces anti-splitting across requests, excludes rejected, counts expiries', () => {
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n })

  // Request #1: 80k for David -> exposure 80k <= 100k standardLimit -> Tier 2 (finance approves alone).
  const req1 = submitEscalation(state, 'David', 80_000n, { memo: 'Design sprint part 1' })
  state = req1.state
  assert.equal(req1.item.tier, 2)
  assert.equal(req1.item.exposure, 80_000n)
  assert.throws(() => reviewEscalation(state, 'Daniel', req1.item.id, true), /finance approver/)
  state = reviewEscalation(state, 'Oliver', req1.item.id, true)
  assert.equal(state.items[0].status, 'approved')

  // Request #2: 80k for David in same period -> exposure 160k > 100k standardLimit -> Tier 3!
  const req2 = submitEscalation(state, 'David', 80_000n, { memo: 'Design sprint part 2' })
  state = req2.state
  assert.equal(req2.item.tier, 3)
  assert.equal(req2.item.exposure, 160_000n)
  assert.equal(getEscalationExposure(state, 'David'), 160_000n)

  // Tier 3 needs finance officer AND 2 of 3 reviewers.
  state = reviewEscalation(state, 'Oliver', req2.item.id, true)
  assert.equal(state.items[1].status, 'reserved')
  state = reviewEscalation(state, 'Elena', req2.item.id, true)
  assert.equal(state.items[1].status, 'reserved')
  state = reviewEscalation(state, 'Lukas', req2.item.id, true)
  assert.equal(state.items[1].status, 'approved')

  // A rejected request does NOT count toward future exposure.
  const req3 = submitEscalation(state, 'Alex', 80_000n, { memo: 'Will be rejected' })
  state = req3.state
  assert.equal(req3.item.tier, 2)
  state = reviewEscalation(state, 'Oliver', req3.item.id, false)
  assert.equal(getEscalationExposure(state, 'Alex'), 0n)

  // An expired request DOES stay counted (conservative rule, §4.3).
  const req4 = submitEscalation(state, 'Alex', 80_000n, { holdBlocks: 5, memo: 'Will expire' })
  state = req4.state
  state = advanceBlocks(state, 5)
  state = releaseItem(state, 'escalation', req4.item.id, 'expired')
  assert.equal(getEscalationExposure(state, 'Alex'), 80_000n)
  const req5 = submitEscalation(state, 'Alex', 30_000n, { memo: 'Pushes exposure to 110k' })
  assert.equal(req5.item.tier, 3)
  assert.equal(req5.item.exposure, 110_000n)
  assertEarmarkConserved(req5.state)
})

test('freeze stops new requests and approvals immediately, allows claim withdrawal, and unfreezes after timelock', () => {
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n, govDelay: 12 })
  const req = submitEscalation(state, 'David', 80_000n, { memo: 'Approved before freeze' })
  state = req.state
  state = reviewEscalation(state, 'Oliver', req.item.id, true)

  // Instant freeze by treasurer.
  state = freezeLane(state, 'Claire', 'escalation')
  assert.equal(state.policies.escalation.frozen, true)
  assert.equal(checkLaneSpend(state, 'escalation', 40_000n).bindingConstraint, 'lane_frozen')
  assert.throws(() => submitEscalation(state, 'David', 40_000n), /frozen/)

  // Approved claim can STILL be withdrawn while frozen!
  state = withdrawClaim(state, 'David', 'escalation', req.item.id)
  assert.equal(state.items[0].paid, true)
  assert.equal(state.general.ledger.paid, 80_000n)

  // Unfreezing waits for the timelock.
  const queued = queueUnfreezeLane(state, 'Claire', 'escalation')
  state = queued.state
  assert.equal(queued.eta, state.height + 12)
  assert.throws(() => executeUnfreezeLane(state, 'escalation'), /timelock/)

  state = advanceBlocks(state, 12)
  state = executeUnfreezeLane(state, 'escalation')
  assert.equal(state.policies.escalation.frozen, false)
  assertEarmarkConserved(state)
})

test('TestProRataThreeDonorsAndLapse: pro-rata redemptions, retired lane blocks early exit while held, and tiny pool', () => {
  // Mirrors contracts/treasury/treasury_test.gno TestProRataThreeDonorsAndLapse with identical numbers.
  let state = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 101n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: {
      maintenance: { periodCap: 1_000n, itemCap: 1_000n },
      reimbursements: { periodCap: 1_000n, itemCap: 1_000n },
    },
  })
  state = fundBucket(state, 'donor-1', '', 103n)
  state = fundBucket(state, 'donor-2', '', 100n)

  state = fundBucket(state, 'donor-1', 'reimbursements', 7n)
  state = fundBucket(state, 'donor-2', 'reimbursements', 11n)
  state = fundBucket(state, 'donor-3', 'reimbursements', 13n)

  const bill = reserveItem(state, 'reimbursements', 'recipient', 10n, { memo: 'Bill' })
  state = approveFull(bill.state, 'reimbursements', bill.item.id)

  state = fundBucket(state, 'donor-3', 'maintenance', 60n)
  const grant = reserveItem(state, 'maintenance', 'recipient', 40n, { memo: 'Held on retired lane' })
  state = retireLane(grant.state, 'sponsor', 'maintenance')
  assert.throws(() => fundBucket(state, 'donor-1', 'maintenance', 5n), /retired/)
  assert.throws(() => reserveItem(state, 'maintenance', 'recipient', 1n), /retired/)

  // While 40 is reserved on the retired lane, early exit is blocked.
  assert.equal(isBucketRedeemable(state, 'maintenance').redeemable, false)
  assert.throws(() => redeem(state, 'donor-3', 'maintenance'), /open holds must finish before an early exit/)

  // Reject returns the 40 to the retired earmark (no lapse) and unlocks the full 60 exit.
  state = releaseItem(state, 'maintenance', grant.item.id, 'rejected')
  assert.equal(state.policies.maintenance.earmark.lapsed, 0n)
  assert.equal(state.policies.maintenance.earmark.ledger.available, 60n)
  assert.equal(state.policies.maintenance.earmark.ledger.funded, 60n)
  assert.equal(isBucketRedeemable(state, 'maintenance').redeemable, true)

  const retiredExit = redeem(state, 'donor-3', 'maintenance')
  state = retiredExit.state
  assert.equal(retiredExit.reason, 'retired')
  assert.equal(retiredExit.amount, 60n)

  state = closeIssuance(state, 'sponsor')
  state = finalizeClose(state)

  const entries = listBucketDonors(state, 'reimbursements')
  assert.deepEqual(entries.map((e) => e.donor), ['donor-1', 'donor-2', 'donor-3'])

  let sumBills = 0n
  for (const donor of ['donor-1', 'donor-2', 'donor-3']) {
    const r = redeem(state, donor, 'reimbursements')
    state = r.state
    sumBills += r.amount
  }
  assert.equal(sumBills, 21n)
  assert.equal(state.policies.reimbursements.earmark.ledger.claimable, 10n)

  let sumGeneral = 0n
  for (const donor of ['sponsor', 'donor-1', 'donor-2']) {
    const r = redeem(state, donor, '')
    state = r.state
    sumGeneral += r.amount
  }
  assert.equal(sumGeneral, 304n)

  const d1Receipt = getDonorReceipt(state, 'donor-1')
  assert.equal(d1Receipt.stakes.length, 2)
  assert.equal(d1Receipt.stakes[0].liveContributed, 0n)
  assert.ok(d1Receipt.stakes[0].redeemed > 0n)
  assertEarmarkConserved(state)

  // Tiny pool: 2 units across 3 equal donors (0, 1, 1 -> exact sum 2).
  let tiny = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 1n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 100n, itemCap: 100n } },
  })
  tiny = fundBucket(tiny, 'donor-1', '', 1n)
  tiny = fundBucket(tiny, 'donor-2', '', 1n)
  const spent = reserveItem(tiny, 'maintenance', 'recipient', 1n, { memo: 'One unit' })
  tiny = approveFull(spent.state, 'maintenance', spent.item.id)
  tiny = closeIssuance(tiny, 'sponsor')
  tiny = finalizeClose(tiny)

  let tinySum = 0n
  for (const donor of ['sponsor', 'donor-1', 'donor-2']) {
    const r = redeem(tiny, donor, '')
    tiny = r.state
    tinySum += r.amount
  }
  assert.equal(tinySum, 2n)
  assertEarmarkConserved(tiny)
})

test('TestBankRunBlockedWhileHeld: early exit blocked while held and equal 50,000,000 each after approval', () => {
  // Mirrors contracts/treasury/treasury_test.gno TestBankRunBlockedWhileHeld (a) with identical numbers.
  let state = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100_000n,
    reserveFloor: 0n,
    govDelay: 10,
    policies: { maintenance: { periodCap: 200_000_000n, itemCap: 200_000_000n } },
  })
  state = fundBucket(state, 'alice', 'maintenance', 100_000_000n)
  state = fundBucket(state, 'bob', 'maintenance', 100_000_000n)

  const res = reserveItem(state, 'maintenance', 'recipient', 100_000_000n, { holdBlocks: 40, memo: 'Big grant' })
  state = res.state

  assert.throws(
    () => queueCapsChange(state, 'sponsor', 'maintenance', 250_000_000n, 200_000_000n),
    /open holds on this team's earmark must finish before a cap change/,
  )
  state = retireLane(state, 'sponsor', 'maintenance')
  assert.equal(isBucketRedeemable(state, 'maintenance').redeemable, false)
  const aliceBefore = getDonorReceipt(state, 'alice')
  assert.equal(aliceBefore.stakes.length, 1)
  assert.equal(aliceBefore.stakes[0].shareBps, 5_000)
  assert.equal(aliceBefore.stakes[0].estimate, 0n)
  assert.equal(aliceBefore.stakes[0].redeemable, false)
  assert.throws(() => redeem(state, 'alice', 'maintenance'), /open holds must finish before an early exit/)

  state = approveFull(state, 'maintenance', res.item.id)
  assert.equal(isBucketRedeemable(state, 'maintenance').redeemable, true)
  const aliceAfter = getDonorReceipt(state, 'alice')
  assert.equal(aliceAfter.stakes[0].estimate, 50_000_000n)
  assert.equal(aliceAfter.stakes[0].redeemable, true)

  // Path 1: both exit equally via retired redeem.
  const aliceExit = redeem(state, 'alice', 'maintenance')
  assert.equal(aliceExit.amount, 50_000_000n)
  const bobExit = redeem(aliceExit.state, 'bob', 'maintenance')
  assert.equal(bobExit.amount, 50_000_000n)
  assertEarmarkConserved(bobExit.state)

  // Path 2: both get exactly 50,000,000 at close.
  let closed = closeIssuance(state, 'sponsor')
  closed = finalizeClose(closed)
  const aliceClose = redeem(closed, 'alice', 'maintenance')
  assert.equal(aliceClose.amount, 50_000_000n)
  const bobClose = redeem(aliceClose.state, 'bob', 'maintenance')
  assert.equal(bobClose.amount, 50_000_000n)
  assertEarmarkConserved(bobClose.state)
})

test('TestExitWindowBlocksReserveAndRequiresNoHolds: cap queue blocked while held, exit_window blocks reserve and earmarked deposits until executed or canceled', () => {
  // Mirrors contracts/treasury/treasury_test.gno TestExitWindowBlocksReserveAndRequiresNoHolds (c) with identical numbers.
  let state = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100_000n,
    reserveFloor: 0n,
    govDelay: 10,
    policies: { maintenance: { periodCap: 500_000n, itemCap: 500_000n } },
  })
  state = fundBucket(state, 'alice', 'maintenance', 300_000n)
  state = fundBucket(state, 'bob', 'maintenance', 100_000n)

  // Spend 100,000 so 300,000 (75%) remains free, then open an 80,000 hold.
  const spent = reserveItem(state, 'maintenance', 'recipient', 100_000n, { memo: 'Completed grant' })
  state = approveFull(spent.state, 'maintenance', spent.item.id)
  const hold = reserveItem(state, 'maintenance', 'recipient', 80_000n, { memo: 'Pending hold' })
  state = hold.state

  assert.throws(
    () => queueCapsChange(state, 'sponsor', 'maintenance', 600_000n, 600_000n),
    /open holds on this team's earmark must finish before a cap change/,
  )

  // Freeze stops new holds; hold resolves via reject; QueuePolicyCaps succeeds.
  state = freezeLane(state, 'sponsor', 'maintenance')
  state = releaseItem(state, 'maintenance', hold.item.id, 'rejected')
  const queued1 = queueCapsChange(state, 'sponsor', 'maintenance', 600_000n, 600_000n)
  state = queued1.state
  assert.equal(checkLaneSpend(state, 'maintenance', 10_000n).bindingConstraint, 'lane_frozen')

  state = queueUnfreezeLane(state, 'sponsor', 'maintenance').state
  state = advanceBlocks(state, 10)
  state = executeUnfreezeLane(state, 'maintenance')

  const queued2 = queueCapsChange(state, 'sponsor', 'maintenance', 700_000n, 700_000n)
  state = queued2.state
  state = advanceBlocks(state, 5)

  const check = checkLaneSpend(state, 'maintenance', 10_000n)
  assert.equal(check.allowed, false)
  assert.equal(check.maxAllowed, 0n)
  assert.equal(check.shortfall, 10_000n)
  assert.equal(check.bindingConstraint, 'exit_window')
  assert.throws(() => reserveItem(state, 'maintenance', 'recipient', 10_000n), /lane is in its exit window/)
  assert.throws(
    () => fundBucket(state, 'carol', 'maintenance', 50_000n),
    /this team has a queued limit change; deposit after it is applied or canceled/,
  )
  // General fund deposits remain unaffected while a lane has a queued cap change.
  state = fundBucket(state, 'carol', '', 25_000n)

  // Alice exits before ETA; Bob waits until after ETA to confirm the exit window stays open.
  const aliceView = getDonorReceipt(state, 'alice')
  assert.equal(aliceView.stakes[0].shareBps, 7_500)
  assert.equal(aliceView.stakes[0].estimate, 225_000n)
  assert.equal(aliceView.stakes[0].redeemable, true)
  const bobView = getDonorReceipt(state, 'bob')
  assert.equal(bobView.stakes[0].shareBps, 2_500)
  assert.equal(bobView.stakes[0].estimate, 75_000n)
  assert.equal(bobView.stakes[0].redeemable, true)

  const aliceOut = redeem(state, 'alice', 'maintenance')
  state = aliceOut.state
  assert.equal(aliceOut.reason, 'exit_window')
  assert.equal(aliceOut.amount, 225_000n)

  // At/after ETA, before execution: lane stays paused, earmarked deposits stay blocked, exit window stays open.
  state = advanceBlocks(state, 5)
  const checkAfterEta = checkLaneSpend(state, 'maintenance', 10_000n)
  assert.equal(checkAfterEta.allowed, false)
  assert.equal(checkAfterEta.maxAllowed, 0n)
  assert.equal(checkAfterEta.bindingConstraint, 'exit_window')
  assert.throws(
    () => reserveItem(state, 'maintenance', 'recipient', 10_000n),
    /lane has a ready limit change; execute or cancel it first/,
  )
  assert.throws(
    () => fundBucket(state, 'carol', 'maintenance', 50_000n),
    /this team has a queued limit change; deposit after it is applied or canceled/,
  )
  assert.equal(isBucketRedeemable(state, 'maintenance').redeemable, true)
  const bobOut = redeem(state, 'bob', 'maintenance')
  state = bobOut.state
  assert.equal(bobOut.reason, 'exit_window')
  assert.equal(bobOut.amount, 75_000n)

  // ExecutePolicyCaps applies the new caps and unpauses the lane for reserves and earmarked deposits.
  state = executeCapsChange(state, 'maintenance')
  assert.equal(checkLaneSpend(state, 'maintenance', 10_000n).allowed, true)
  state = fundBucket(state, 'carol', 'maintenance', 50_000n)
  const afterRes = reserveItem(state, 'maintenance', 'recipient', 10_000n, { memo: 'After execute' })
  assert.equal(afterRes.item.id, 3)
  assertEarmarkConserved(afterRes.state)
})

test('cancelCapsChange unpauses a ready-but-unexecuted cap change and restores reserves and earmarked deposits', () => {
  let state = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100_000n,
    reserveFloor: 0n,
    govDelay: 10,
    policies: { maintenance: { periodCap: 500_000n, itemCap: 500_000n } },
  })
  state = fundBucket(state, 'alice', 'maintenance', 100_000n)
  state = queueCapsChange(state, 'sponsor', 'maintenance', 800_000n, 800_000n).state
  state = advanceBlocks(state, 15)

  assert.equal(checkLaneSpend(state, 'maintenance', 10_000n).bindingConstraint, 'exit_window')
  assert.throws(
    () => reserveItem(state, 'maintenance', 'recipient', 10_000n),
    /lane has a ready limit change; execute or cancel it first/,
  )
  assert.throws(
    () => fundBucket(state, 'bob', 'maintenance', 50_000n),
    /this team has a queued limit change; deposit after it is applied or canceled/,
  )

  state = cancelCapsChange(state, 'sponsor', 'maintenance')
  assert.equal(state.policies.maintenance.pendingCapsETA, 0)
  assert.equal(state.policies.maintenance.periodCap, 500_000n)
  assert.equal(checkLaneSpend(state, 'maintenance', 10_000n).allowed, true)
  state = fundBucket(state, 'bob', 'maintenance', 50_000n)
  const res = reserveItem(state, 'maintenance', 'recipient', 10_000n)
  assert.equal(res.item.amount, 10_000n)
  assertEarmarkConserved(res.state)
})

test('TestAttacksAndSpentEpochUnderContributionModel: 1-unit cap, no orphaned holds, spent epoch, defensive lapse, and zero-payout guards', () => {
  // Mirrors contracts/treasury/treasury_test.gno TestAttacksAndSpentEpochUnderContributionModel (d) with identical numbers.
  let s1 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100_000n,
    reserveFloor: 0n,
    govDelay: 10,
    policies: { maintenance: { periodCap: 2_000_000n, itemCap: 2_000_000n } },
  })
  s1 = fundBucket(s1, 'alice', 'maintenance', 1_000_000n)
  const hold = reserveItem(s1, 'maintenance', 'recipient', 900_000n, { holdBlocks: 5, memo: 'Held funds' })
  s1 = hold.state
  s1 = fundBucket(s1, 'eve', 'maintenance', 1n)
  s1 = fundBucket(s1, 'bob', 'maintenance', 1_000_000n)

  // Retiring blocks exits while the hold is open -> no orphaned hold can exist.
  s1 = retireLane(s1, 'sponsor', 'maintenance')
  assert.throws(() => redeem(s1, 'alice', 'maintenance'), /open holds must finish before an early exit/)
  assert.throws(() => redeem(s1, 'eve', 'maintenance'), /open holds must finish before an early exit/)

  s1 = advanceBlocks(s1, 5)
  s1 = releaseItem(s1, 'maintenance', hold.item.id, 'expired')
  const eveOut = redeem(s1, 'eve', 'maintenance')
  s1 = eveOut.state
  assert.equal(eveOut.amount, 1n)
  const aliceOut = redeem(s1, 'alice', 'maintenance')
  s1 = aliceOut.state
  assert.equal(aliceOut.amount, 1_000_000n)
  const bobOut = redeem(s1, 'bob', 'maintenance')
  s1 = bobOut.state
  assert.equal(bobOut.amount, 1_000_000n)
  assertEarmarkConserved(s1)

  // Spent bucket starts a new epoch on next deposit; old-epoch stakes are ignored everywhere.
  let s2 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 2_000n, itemCap: 2_000n } },
  })
  s2 = fundBucket(s2, 'alice', 'maintenance', 500n)
  const spent = reserveItem(s2, 'maintenance', 'recipient', 500n, { memo: 'Spend all' })
  s2 = approveFull(spent.state, 'maintenance', spent.item.id)
  s2 = fundBucket(s2, 'bob', 'maintenance', 300n)

  const eb = s2.policies.maintenance.earmark
  assert.equal(eb.epoch, 1)
  assert.equal(eb.live, 300n)
  assert.equal(eb.liveDonors, 1)
  assert.equal(getDonorReceipt(s2, 'alice').stakes.length, 0)
  const bobView = getDonorReceipt(s2, 'bob')
  assert.equal(bobView.stakes.length, 1)
  assert.equal(bobView.stakes[0].liveContributed, 300n)
  assert.equal(bobView.stakes[0].shareBps, 10_000)
  assert.deepEqual(listBucketDonors(s2, 'maintenance'), [
    { donor: 'alice', contributed: 0n, redeemed: 0n },
    { donor: 'bob', contributed: 300n, redeemed: 0n },
  ])

  s2 = closeIssuance(s2, 'sponsor')
  s2 = finalizeClose(s2)
  assert.throws(() => redeem(s2, 'alice', 'maintenance'), /no contribution to redeem/)
  const bobClose = redeem(s2, 'bob', 'maintenance')
  assert.equal(bobClose.amount, 300n)
  assertEarmarkConserved(bobClose.state)

  // Re-contributing after an epoch bump overwrites the stale entry cleanly.
  let s3 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 2_000n, itemCap: 2_000n } },
  })
  s3 = fundBucket(s3, 'alice', 'maintenance', 500n)
  const spent3 = reserveItem(s3, 'maintenance', 'recipient', 500n, { memo: 'Spend all' })
  s3 = approveFull(spent3.state, 'maintenance', spent3.item.id)
  s3 = fundBucket(s3, 'bob', 'maintenance', 300n)
  s3 = fundBucket(s3, 'alice', 'maintenance', 200n)
  assert.equal(s3.policies.maintenance.earmark.live, 500n)
  assert.equal(s3.policies.maintenance.earmark.liveDonors, 2)
  s3 = closeIssuance(s3, 'sponsor')
  s3 = finalizeClose(s3)
  const a3 = redeem(s3, 'alice', 'maintenance')
  assert.equal(a3.amount, 200n)
  const b3 = redeem(a3.state, 'bob', 'maintenance')
  assert.equal(b3.amount, 300n)
  assertEarmarkConserved(b3.state)

  // Defensive earmark lapse records 1:1 sponsor contribution in general.
  let s4 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 1_000n, itemCap: 1_000n } },
  })
  s4 = fundBucket(s4, 'alice', 'maintenance', 150n)
  const r4 = reserveItem(s4, 'maintenance', 'recipient', 150n, { memo: 'Defensive lapse' })
  s4 = fundBucket(r4.state, 'eve', '', 1_000n)
  s4 = {
    ...s4,
    policies: {
      ...s4.policies,
      maintenance: {
        ...s4.policies.maintenance,
        earmark: { ...s4.policies.maintenance.earmark, stakes: {}, live: 0n, liveDonors: 0 },
      },
    },
  }
  s4 = releaseItem(s4, 'maintenance', r4.item.id, 'rejected')
  assert.equal(getDonorReceipt(s4, 'sponsor').stakes[0].liveContributed, 250n)
  assert.equal(getDonorReceipt(s4, 'sponsor').stakes[0].shareBps, 2_000)
  s4 = closeIssuance(s4, 'sponsor')
  s4 = finalizeClose(s4)
  const eve4 = redeem(s4, 'eve', '')
  assert.equal(eve4.amount, 1_000n)
  const sp4 = redeem(eve4.state, 'sponsor', '')
  assert.equal(sp4.amount, 250n)

  // Zero-payout guards and previewDeposit overflow check.
  assert.throws(() => previewDeposit(s4.general, MAX_INT64), /exceeds ledger limit/)
  let s5 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 50n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 100n, itemCap: 100n } },
  })
  s5 = fundBucket(s5, 'alice', 'maintenance', 50n)
  const spent5 = reserveItem(s5, 'maintenance', 'recipient', 100n, { memo: 'Spend all' })
  s5 = approveFull(spent5.state, 'maintenance', spent5.item.id)
  s5 = retireLane(s5, 'sponsor', 'maintenance')
  assert.equal(isBucketRedeemable(s5, 'maintenance').redeemable, false)
  assert.throws(() => redeem(s5, 'alice', 'maintenance'), /nothing to redeem right now/)
  assert.equal(getDonorReceipt(s5, 'alice').stakes[0].liveContributed, 50n)

  s5 = closeIssuance(s5, 'sponsor')
  s5 = finalizeClose(s5)
  assert.equal(isBucketRedeemable(s5, '').redeemable, false)
  assert.throws(() => redeem(s5, 'sponsor', ''), /no funds left to redeem/)
  assert.equal(getDonorReceipt(s5, 'sponsor').stakes[0].liveContributed, 50n)
  assertEarmarkConserved(s5)
})

test('TestThreeDonorContributionWeightedClose: equal percentages and exact remainder for last redeemer', () => {
  // Mirrors contracts/treasury/treasury_test.gno TestThreeDonorContributionWeightedClose (e) with identical numbers.
  let s1 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100_000n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 1_000_000n, itemCap: 1_000_000n } },
  })
  s1 = fundBucket(s1, 'alice', 'maintenance', 500_000n)
  s1 = fundBucket(s1, 'bob', 'maintenance', 300_000n)
  s1 = fundBucket(s1, 'carol', 'maintenance', 200_000n)
  const spent1 = reserveItem(s1, 'maintenance', 'recipient', 250_000n, { memo: 'Quarter spent' })
  s1 = approveFull(spent1.state, 'maintenance', spent1.item.id)
  s1 = closeIssuance(s1, 'sponsor')
  s1 = finalizeClose(s1)

  const a1 = redeem(s1, 'alice', 'maintenance')
  const b1 = redeem(a1.state, 'bob', 'maintenance')
  const c1 = redeem(b1.state, 'carol', 'maintenance')
  assert.equal(a1.amount, 375_000n)
  assert.equal(b1.amount, 225_000n)
  assert.equal(c1.amount, 150_000n)
  assertEarmarkConserved(c1.state)

  // Non-divisible remainder: 100 + 100 + 100 with 100 spent -> 200 pool pays 66, 67, 67 (sum 200).
  let s2 = createEarmarkFund({
    sponsor: 'sponsor',
    openingAmount: 100n,
    reserveFloor: 0n,
    govDelay: 0,
    policies: { maintenance: { periodCap: 1_000n, itemCap: 1_000n } },
  })
  s2 = fundBucket(s2, 'alice', 'maintenance', 100n)
  s2 = fundBucket(s2, 'bob', 'maintenance', 100n)
  s2 = fundBucket(s2, 'carol', 'maintenance', 100n)
  const spent2 = reserveItem(s2, 'maintenance', 'recipient', 100n, { memo: 'One third spent' })
  s2 = approveFull(spent2.state, 'maintenance', spent2.item.id)
  s2 = closeIssuance(s2, 'sponsor')
  s2 = finalizeClose(s2)

  const r1 = redeem(s2, 'alice', 'maintenance')
  const r2 = redeem(r1.state, 'bob', 'maintenance')
  const r3 = redeem(r2.state, 'carol', 'maintenance')
  assert.equal(r1.amount, 66n)
  assert.equal(r2.amount, 67n)
  assert.equal(r3.amount, 67n)
  assert.equal(r1.amount + r2.amount + r3.amount, 200n)
  assertEarmarkConserved(r3.state)
})

test('full release 5 story sequence conserves every bucket and produces exact donor receipts', () => {
  // Beat 1: Claire opens with 600k (floor 100k); Nora earmarks 300k for Reimbursements.
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n, govDelay: 12 })
  state = fundBucket(state, 'Nora', 'reimbursements', 300_000n)
  assertEarmarkConserved(state)

  // Beat 2: Maintenance asks 700k -> refused with earmarked_elsewhere.
  const check = checkLaneSpend(state, 'maintenance', 700_000n)
  assert.equal(check.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(check.earmarkRoom, 0n)
  assert.equal(check.generalRoom, 500_000n)
  assert.equal(check.elsewhereEarmarked, 300_000n)
  assert.throws(() => reserveItem(state, 'maintenance', 'Sophie', 700_000n), /earmarked for another team/)

  // Beat 3: Reimbursements files 250k; finance approves 200k partial; 50k returns to earmark; CloudHost collects.
  const exp = reserveItem(state, 'reimbursements', 'CloudHost', 250_000n, { memo: 'CloudHost invoice' })
  state = exp.state
  assert.equal(exp.item.fromEarmark, 250_000n)
  assert.equal(exp.item.fromGeneral, 0n)
  state = approvePartial(state, 'reimbursements', exp.item.id, 200_000n, 'Receipt shows 0.20 GNOT')
  assert.equal(state.policies.reimbursements.earmark.ledger.available, 100_000n)
  state = withdrawClaim(state, 'CloudHost', 'reimbursements', exp.item.id)

  // Beat 4: Escalation matrix — 80k twice for David -> #1 tier 2, #2 tier 3 (160k > 100k).
  const esc1 = submitEscalation(state, 'David', 80_000n, { memo: 'Audit tooling sprint 1' })
  state = esc1.state
  assert.equal(esc1.item.tier, 2)
  state = reviewEscalation(state, 'Oliver', esc1.item.id, true)
  state = withdrawClaim(state, 'David', 'escalation', esc1.item.id)

  const esc2 = submitEscalation(state, 'David', 80_000n, { memo: 'Audit tooling sprint 2' })
  state = esc2.state
  assert.equal(esc2.item.tier, 3)
  assert.equal(esc2.item.exposure, 160_000n)
  state = reviewEscalation(state, 'Oliver', esc2.item.id, true)
  state = reviewEscalation(state, 'Elena', esc2.item.id, true)
  state = reviewEscalation(state, 'Lukas', esc2.item.id, true)

  // Beat 5: Freeze Escalation; new request blocked; David withdraws approved #2; unfreeze waits timelock.
  state = freezeLane(state, 'Claire', 'escalation')
  assert.throws(() => submitEscalation(state, 'David', 40_000n), /frozen/)
  state = withdrawClaim(state, 'David', 'escalation', esc2.item.id)
  state = queueUnfreezeLane(state, 'Claire', 'escalation').state
  state = advanceBlocks(state, 12)
  state = executeUnfreezeLane(state, 'escalation')

  // Beat 6: Close fund; Nora redeems 100k earmark leftover; Claire redeems 440k general leftover.
  state = closeIssuance(state, 'Claire')
  state = finalizeClose(state)
  const noraRedeem = redeem(state, 'Nora', 'reimbursements')
  state = noraRedeem.state
  assert.equal(noraRedeem.amount, 100_000n)

  const claireRedeem = redeem(state, 'Claire', '')
  state = claireRedeem.state
  assert.equal(claireRedeem.amount, 440_000n)

  const agg = aggregateLedger(state)
  assert.deepEqual(agg, { funded: 900_000n, available: 0n, reserved: 0n, claimable: 0n, paid: 900_000n })

  const noraReceipt = getDonorReceipt(state, 'Nora')
  assert.equal(noraReceipt.stakes.length, 1)
  assert.equal(noraReceipt.stakes[0].gave, 300_000n)
  assert.equal(noraReceipt.stakes[0].spentFromShare, 200_000n)
  assert.equal(noraReceipt.stakes[0].redeemed, 100_000n)

  const claireReceipt = getDonorReceipt(state, 'Claire')
  assert.equal(claireReceipt.stakes.length, 1)
  assert.equal(claireReceipt.stakes[0].gave, 600_000n)
  assert.equal(claireReceipt.stakes[0].spentFromShare, 160_000n)
  assert.equal(claireReceipt.stakes[0].redeemed, 440_000n)
  assertEarmarkConserved(state)
})

test('optimistic agent lane enforces item cap, guardian veto with reason, challenge window settlement, and earmark accounting', () => {
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n })
  state = addOptimisticLane(state, 'Claire', {
    lane: 'agent',
    title: 'AI agent',
    itemLabel: 'Proposal',
    periodCap: 150_000n,
    itemCap: 50_000n,
    challengeBlocks: 30,
    proposer: 'Agent',
    guardians: ['Henrik', 'Darma'],
  })
  state = fundBucket(state, 'Nora', 'agent', 150_000n)

  // 40k proposal succeeds and draws strictly from the agent earmark.
  const check40 = checkLaneSpend(state, 'agent', 40_000n)
  assert.equal(check40.allowed, true)
  const prop1 = proposeOptimistic(state, 'Agent', 'agent', 'CloudHost', 40_000n, {
    memo: 'Monthly hosting invoice',
    evidenceHash: 'a04d5a4def308af1fea4876205ad7b9d53d1cbd4ba967563f5d00f4bfd0f03de',
  })
  state = prop1.state
  assert.equal(prop1.item.fromEarmark, 40_000n)
  assert.equal(prop1.item.fromGeneral, 0n)
  assert.equal(state.policies.agent?.earmark.ledger.available, 110_000n)
  assert.equal(state.policies.agent?.earmark.ledger.reserved, 40_000n)

  // 80k ask refused at the 50k item cap; nothing is reserved.
  const check80 = checkLaneSpend(state, 'agent', 80_000n)
  assert.equal(check80.allowed, false)
  assert.equal(check80.bindingConstraint, 'item_cap')
  assert.equal(check80.itemRoom, 50_000n)
  assert.throws(() => proposeOptimistic(state, 'Agent', 'agent', 'CloudHost', 80_000n), /limit per request/)
  assert.equal(state.policies.agent?.earmark.ledger.reserved, 40_000n)

  // 45k proposal succeeds, then guardian Henrik vetoes with a reason; hold returns to earmark.
  const prop2 = proposeOptimistic(state, 'Agent', 'agent', 'NetOps', 45_000n, { memo: 'Ops patch' })
  state = prop2.state
  assert.equal(state.policies.agent?.earmark.ledger.available, 65_000n)
  assert.equal(state.usage.agent?.[0], 85_000n)

  assert.throws(() => vetoOptimistic(state, 'Henrik', 'agent', prop2.item.id, '   '), /reason is required/)
  state = vetoOptimistic(state, 'Henrik', 'agent', prop2.item.id, 'No invoice yet. Resubmit with the invoice.')
  assert.equal(state.policies.agent?.earmark.ledger.available, 110_000n)
  assert.equal(state.policies.agent?.earmark.ledger.reserved, 40_000n)
  assert.equal(state.usage.agent?.[0], 40_000n)

  // Early settlement before 30 blocks fails; after 30 blocks, any keeper can settle.
  assert.throws(() => settleOptimistic(state, 'Maya', 'agent', prop1.item.id), /challenge window/)
  state = advanceBlocks(state, 30)
  state = settleOptimistic(state, 'Maya', 'agent', prop1.item.id)
  state = withdrawClaim(state, 'CloudHost', 'agent', prop1.item.id)

  const agentLedger = state.policies.agent!.earmark.ledger
  assert.deepEqual(agentLedger, {
    funded: 150_000n,
    available: 110_000n,
    reserved: 0n,
    claimable: 0n,
    paid: 40_000n,
  })
  assert.equal(state.usage.agent?.[0], 40_000n)
  assertEarmarkConserved(state)
})

test('evaluateEarmarkSpend selects bindingConstraint from min(itemRoom, periodRoom, poolRoom) matching budget.gno', () => {
  // itemCap=300k, periodRoom=200k, poolRoom=50k, amount=400k -> maxAllowed=50k, bindingConstraint=shared_balance
  const poolBinding = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 50_000n,
    elsewhereEarmarked: 0n,
    reserveFloor: 0n,
    canBreachFloor: false,
    itemCap: 300_000n,
    periodCap: 200_000n,
    periodUsed: 0n,
    amount: 400_000n,
  })
  assert.equal(poolBinding.allowed, false)
  assert.equal(poolBinding.maxAllowed, 50_000n)
  assert.equal(poolBinding.shortfall, 350_000n)
  assert.equal(poolBinding.bindingConstraint, 'shared_balance')

  // Tie: itemRoom == periodRoom == poolRoom -> item_cap wins
  const itemTie = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 200_000n,
    elsewhereEarmarked: 0n,
    reserveFloor: 0n,
    canBreachFloor: false,
    itemCap: 200_000n,
    periodCap: 200_000n,
    periodUsed: 0n,
    amount: 250_000n,
  })
  assert.equal(itemTie.bindingConstraint, 'item_cap')

  // Tie: periodRoom == poolRoom < itemRoom -> period_cap wins
  const periodTie = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 200_000n,
    elsewhereEarmarked: 0n,
    reserveFloor: 0n,
    canBreachFloor: false,
    itemCap: 300_000n,
    periodCap: 200_000n,
    periodUsed: 0n,
    amount: 350_000n,
  })
  assert.equal(periodTie.bindingConstraint, 'period_cap')

  // poolRoom < periodRoom < itemRoom with reserve_floor and earmarked_elsewhere breakdown
  const floorBinding = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 150_000n,
    elsewhereEarmarked: 300_000n,
    reserveFloor: 100_000n,
    canBreachFloor: false,
    itemCap: 300_000n,
    periodCap: 200_000n,
    periodUsed: 0n,
    amount: 120_000n,
  })
  assert.equal(floorBinding.maxAllowed, 50_000n)
  assert.equal(floorBinding.bindingConstraint, 'reserve_floor')

  const elsewhereBinding = evaluateEarmarkSpend({
    earmarkAvailable: 0n,
    generalAvailable: 150_000n,
    elsewhereEarmarked: 300_000n,
    reserveFloor: 100_000n,
    canBreachFloor: false,
    itemCap: 300_000n,
    periodCap: 200_000n,
    periodUsed: 0n,
    amount: 400_000n,
  })
  assert.equal(elsewhereBinding.maxAllowed, 50_000n)
  assert.equal(elsewhereBinding.bindingConstraint, 'earmarked_elsewhere')
})

test('earmark-model enforces optimistic hold buffer, proposer-recipient separation, settle deadline, and fund status guards', () => {
  let state = createEarmarkFund({ sponsor: 'Claire', openingAmount: 600_000n, reserveFloor: 100_000n, govDelay: 10 })
  state = addOptimisticLane(state, 'Claire', {
    lane: 'agent',
    title: 'AI agent',
    periodCap: 150_000n,
    itemCap: 50_000n,
    challengeBlocks: 10,
    proposer: 'Agent',
    guardians: ['Henrik', 'Darma'],
  })

  // Proposer cannot be the recipient
  assert.throws(
    () => proposeOptimistic(state, 'Agent', 'agent', 'Agent', 20_000n),
    /proposer cannot be the recipient/,
  )

  // holdBlocks must be >= challengeBlocks + 2
  assert.throws(
    () => proposeOptimistic(state, 'Agent', 'agent', 'CloudHost', 20_000n, { holdBlocks: 11 }),
    /at least 2 blocks after the challenge window/,
  )

  // Default holdBlocks leaves the 2-block settlement buffer
  const prop = proposeOptimistic(state, 'Agent', 'agent', 'CloudHost', 20_000n)
  assert.equal(prop.item.challengeEnd, state.height + 10)
  assert.equal(prop.item.deadline, state.height + 12)

  // Settle fails once reservation deadline is reached
  const expiredState = advanceBlocks(prop.state, 12)
  assert.throws(
    () => settleOptimistic(expiredState, 'Maya', 'agent', prop.item.id),
    /reservation deadline reached/,
  )

  // checkLaneSpend throws when fund is not active (issuance_closed or closed)
  const issuanceClosed = closeIssuance(state, 'Claire')
  assert.throws(() => checkLaneSpend(issuanceClosed, 'maintenance', 10_000n), /not accepting reservations/)

  // queueUnfreezeLane and executeUnfreezeLane still work on issuance_closed, but reject closed funds
  let frozenIssuanceClosed = freezeLane(issuanceClosed, 'Claire', 'maintenance')
  const queued = queueUnfreezeLane(frozenIssuanceClosed, 'Claire', 'maintenance')
  frozenIssuanceClosed = advanceBlocks(queued.state, 10)
  frozenIssuanceClosed = executeUnfreezeLane(frozenIssuanceClosed, 'maintenance')
  assert.equal(frozenIssuanceClosed.policies.maintenance.frozen, false)

  // Closed fund rejects both queueUnfreezeLane and executeUnfreezeLane
  let frozenBeforeClose = freezeLane(issuanceClosed, 'Claire', 'maintenance')
  frozenBeforeClose = queueUnfreezeLane(frozenBeforeClose, 'Claire', 'maintenance').state
  let closed = finalizeClose(frozenBeforeClose)
  closed = advanceBlocks(closed, 10)
  assert.throws(() => checkLaneSpend(closed, 'maintenance', 10_000n), /not accepting reservations/)
  assert.throws(() => queueUnfreezeLane(closed, 'Claire', 'maintenance'), /already closed/)
  assert.throws(() => executeUnfreezeLane(closed, 'maintenance'), /already closed/)
})
