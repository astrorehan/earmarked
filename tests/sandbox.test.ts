import assert from 'node:assert/strict'
import test from 'node:test'
import { formatGnot, MAX_INT64 } from '../lib/budget'
import {
  assertSandboxConserved,
  attemptSandbox,
  checkSandboxSpend,
  createSandbox,
  sandboxPeriod,
  SANDBOX_CHALLENGE_BLOCKS,
  SANDBOX_POLICIES,
  stepSandbox,
  type SandboxLane,
  type SandboxRole,
  type SandboxState,
} from '../lib/sandbox'
import { runSandboxScenario, SANDBOX_SCENARIOS, SANDBOX_SCENARIO_STEPS, type SandboxScenario } from '../lib/sandbox-scenarios'
import { EMERGENCY_RESERVE } from '../lib/spending'

const commitment = '12'.repeat(32)

function hold(state: SandboxState, lane: SandboxLane, amount: bigint, recipient: SandboxRole = 'recipient', duration = 20) {
  return stepSandbox(state, SANDBOX_POLICIES[lane].submitter, {
    type: 'reserve', lane, recipient, amount, hold: duration, commitment, memo: 'Sample work',
  })
}

test('two ordinary lanes share one balance and only Emergency can use the reserve floor', () => {
  let state = hold(createSandbox(), 'maintenance', 600_000n)
  state = hold(state, 'reimbursements', 300_000n)
  assert.equal(state.balance.available, 100_000n)
  assert.equal(state.balance.reserved, 900_000n)
  assert.equal(checkSandboxSpend(state, 'reimbursements', 200_000n).bindingConstraint, 'shared_balance')
  const denied = {
    type: 'reserve' as const, lane: 'reimbursements' as const, recipient: 'recipient' as const,
    amount: 100_000n, hold: 20, commitment, memo: '',
  }
  const result = attemptSandbox(state, 'clerk', denied)
  assert.match(result.error ?? '', /Emergency reserve is protected/)
  assert.deepEqual(result.state.balance, state.balance)
  assert.deepEqual(result.state.nextId, state.nextId)
  state = hold(state, 'optimistic', 100_000n)
  assert.equal(state.balance.available, 0n)
  assert.equal(state.balance.reserved, 1_000_000n)
  assertSandboxConserved(state)
})

test('two matching votes approve a milestone and retain the originating period charge', () => {
  const base = hold(createSandbox(), 'maintenance', 600_000n)
  const vote = { type: 'vote', lane: 'maintenance', id: 1, approve: true, commitment } as const
  assert.throws(() => stepSandbox(base, 'reviewer1', { ...vote, commitment: '0'.repeat(64) }), /receipt fingerprint does not match/)
  assert.throws(() => stepSandbox(base, 'reviewer1', { ...vote, commitment: '' }), /Verify the receipt first/)
  const pending = stepSandbox(base, 'reviewer1', vote)
  assert.equal(pending.items[0].status, 'reserved')
  assert.throws(() => stepSandbox(pending, 'reviewer1', vote), /already voted/)
  const approved = stepSandbox(pending, 'reviewer2', vote)
  assert.equal(approved.items[0].status, 'approved')
  assert.equal(approved.balance.claimable, 600_000n)
  assert.equal(approved.usage.maintenance[0], 600_000n)
  assertSandboxConserved(approved)
})

test('a reviewer cannot review their own milestone and a 1–1 split releases the hold immediately', () => {
  let state = hold(createSandbox(), 'maintenance', 600_000n, 'reviewer3')
  const vote = { type: 'vote', lane: 'maintenance', id: 1, approve: true, commitment } as const
  assert.throws(() => stepSandbox(state, 'reviewer3', vote), /Self-approval blocked/)
  state = stepSandbox(state, 'reviewer1', vote)
  assert.equal(state.items[0].status, 'reserved')
  state = stepSandbox(state, 'reviewer2', { ...vote, approve: false })
  assert.equal(state.items[0].status, 'rejected')
  assert.equal(state.events.at(-1)?.label, 'Split vote released the set-aside funds')
  assert.equal(state.balance.available, 1_000_000n)
  assert.equal(state.usage.maintenance[0], 0n)
})

test('only finance can decide expenses and finance cannot receive the payment', () => {
  const initial = createSandbox()
  assert.throws(() => hold(initial, 'reimbursements', 300_000n, 'finance'), /cannot be an expense payee/)
  const state = hold(initial, 'reimbursements', 300_000n)
  const vote = { type: 'vote', lane: 'reimbursements', id: 1, approve: true, commitment } as const
  assert.throws(() => stepSandbox(state, 'clerk', vote), /Only the finance approver/)
  const approved = stepSandbox(state, 'finance', vote)
  assert.equal(approved.balance.claimable, 300_000n)
})

test('Guardians veto only during the window and anyone settles at its close', () => {
  const pending = hold(createSandbox(), 'optimistic', 100_000n)
  const item = { lane: 'optimistic', id: 1 } as const
  const settle = { type: 'settle', ...item } as const
  const veto = { type: 'veto', ...item, reason: 'Duplicate invoice' } as const
  assert.throws(() => stepSandbox(pending, 'observer', settle), /Wait until/)
  assert.throws(() => stepSandbox(pending, 'proposer', veto), /Only a guardian/)
  const vetoed = stepSandbox(pending, 'guardian2', veto)
  assert.equal(vetoed.balance.available, 1_000_000n)
  assert.throws(() => stepSandbox(vetoed, 'observer', settle), /already resolved/)
  const mature = stepSandbox(pending, 'observer', { type: 'advance', blocks: SANDBOX_CHALLENGE_BLOCKS })
  assert.throws(() => stepSandbox(mature, 'guardian', veto), /review window has ended/)
  const settled = stepSandbox(mature, 'observer', settle)
  assert.equal(settled.balance.claimable, 100_000n)
  assertSandboxConserved(settled)
})

test('expiry releases the original period, finalization freezes it, and the fund conserves through payout', () => {
  let state = stepSandbox(createSandbox(), 'observer', { type: 'advance', blocks: 299 })
  state = hold(state, 'maintenance', 600_000n, 'recipient', 1)
  state = stepSandbox(state, 'observer', { type: 'advance', blocks: 1 })
  state = stepSandbox(state, 'observer', { type: 'expire', lane: 'maintenance', id: 1 })
  assert.equal(state.usage.maintenance[0], 0n)
  assert.equal(sandboxPeriod(state), 1)

  state = hold(state, 'reimbursements', 300_000n)
  const item = { lane: 'reimbursements', id: 1 } as const
  state = stepSandbox(state, 'finance', { type: 'vote', ...item, approve: true, commitment })
  state = stepSandbox(state, 'sponsor', { type: 'close' })
  state = stepSandbox(state, 'observer', { type: 'finalize' })
  state = stepSandbox(state, 'observer', { type: 'advance', blocks: 300 })
  assert.equal(sandboxPeriod(state), 1)
  assert.throws(() => stepSandbox(state, 'sponsor', { type: 'withdraw', ...item }), /only to its payee/)
  state = stepSandbox(state, 'recipient', { type: 'withdraw', ...item })
  assert.throws(() => stepSandbox(state, 'recipient', { type: 'withdraw', ...item }), /unpaid payout/)
  state = stepSandbox(state, 'sponsor', { type: 'refund' })
  assert.deepEqual(state.balance, { funded: 1_000_000n, available: 0n, reserved: 0n, claimable: 0n, paid: 1_000_000n })
  assertSandboxConserved(state)
})

test('only an active sponsor can fund the program and new funds increase the shared pool', () => {
  let state = hold(createSandbox(), 'maintenance', 600_000n)
  state = hold(state, 'reimbursements', 300_000n)
  const funding = { type: 'fund', amount: 150_000n } as const
  assert.equal(state.reserveFloor, EMERGENCY_RESERVE)
  assert.equal(state.pruned, false)
  assert.throws(() => stepSandbox(state, 'clerk', funding), /Only the treasurer/)
  assert.throws(() => stepSandbox(state, 'sponsor', { ...funding, amount: 0n }), /positive/)
  assert.throws(() => stepSandbox(state, 'sponsor', { ...funding, amount: MAX_INT64 }), /ledger limit/)
  assert.equal(checkSandboxSpend(state, 'reimbursements', 150_000n).allowed, false)
  const funded = stepSandbox(state, 'sponsor', funding)
  assert.deepEqual(funded.balance, { funded: 1_150_000n, available: 250_000n, reserved: 900_000n, claimable: 0n, paid: 0n })
  assert.equal(funded.events.at(-1)?.amount, funding.amount)
  assert.deepEqual(funded.usage, state.usage)
  assert.equal(checkSandboxSpend(funded, 'reimbursements', 150_000n).allowed, true)
  const closing = stepSandbox(funded, 'sponsor', { type: 'close' })
  assert.throws(() => stepSandbox(closing, 'sponsor', funding), /active fund/)
  assertSandboxConserved(funded)
})

test('the updated reserve floor governs blocks and emergency breach events', () => {
  const state = createSandbox()
  const update = { type: 'updateFloor', floor: 950_000n } as const
  assert.throws(() => stepSandbox(state, 'guardian', update), /Only the treasurer/)
  assert.throws(() => stepSandbox(state, 'sponsor', { ...update, floor: -1n }), /cannot be negative/)
  const updated = stepSandbox(state, 'sponsor', update)
  assert.equal(updated.reserveFloor, update.floor)
  assert.equal(updated.events.at(-1)?.label, 'Emergency reserve updated')
  assert.deepEqual(updated.balance, state.balance)
  assert.equal(checkSandboxSpend(updated, 'maintenance', 100_000n).bindingConstraint, 'reserve_floor')
  assert.throws(() => hold(updated, 'maintenance', 100_000n), /Emergency reserve is protected/)
  const emergency = hold(updated, 'optimistic', 100_000n)
  assert.equal(emergency.events.at(-1)?.label, 'Emergency request drew from the emergency reserve')
  const unrestricted = stepSandbox(emergency, 'sponsor', { ...update, floor: 0n })
  assert.equal(checkSandboxSpend(unrestricted, 'maintenance', 100_000n).allowed, true)
  assert.equal(hold(unrestricted, 'optimistic', 100_000n).events.at(-1)?.label, 'Funds set aside')
  const closing = stepSandbox(unrestricted, 'sponsor', { type: 'close' })
  assert.throws(() => stepSandbox(closing, 'sponsor', update), /active fund/)
})

test('pruning reclaims closed records after the recipient and sponsor withdraw their claims', () => {
  let state = hold(createSandbox(), 'reimbursements', 300_000n)
  const payment = { lane: 'reimbursements', id: 1 } as const
  const prune = { type: 'prune' } as const
  assert.throws(() => stepSandbox(state, 'sponsor', prune), /closed, unpruned/)
  state = stepSandbox(state, 'finance', { type: 'vote', ...payment, approve: true, commitment })
  state = stepSandbox(state, 'sponsor', { type: 'close' })
  state = stepSandbox(state, 'observer', { type: 'finalize' })
  assert.throws(() => stepSandbox(state, 'sponsor', prune), /payouts finished/)
  state = stepSandbox(state, 'sponsor', { type: 'refund' })
  assert.throws(() => stepSandbox(state, 'sponsor', prune), /payouts finished/)
  state = stepSandbox(state, 'recipient', { type: 'withdraw', ...payment })
  assert.equal(state.items.length, 1)
  assert.equal(state.usage.reimbursements[0], 300_000n)
  assert.throws(() => stepSandbox(state, 'observer', prune), /Only the treasurer/)

  const pruned = stepSandbox(state, 'sponsor', prune)
  assert.equal(pruned.pruned, true)
  assert.deepEqual(pruned.items, [])
  assert.deepEqual(pruned.usage, { maintenance: {}, reimbursements: {}, optimistic: {} })
  assert.deepEqual(pruned.balance, state.balance)
  assert.deepEqual(pruned.events.slice(0, -1), state.events)
  assert.match(pruned.events.at(-1)?.detail ?? '', /reclaim storage/)
  assert.throws(() => stepSandbox(pruned, 'sponsor', prune), /unpruned/)
  assertSandboxConserved(pruned)
})

test('guided scenarios include three or four steps and still run to their expected outcomes', async () => {
  const scenarios = Object.keys(SANDBOX_SCENARIOS) as SandboxScenario[]
  assert.deepEqual(Object.keys(SANDBOX_SCENARIO_STEPS), scenarios)
  const expected = {
    overspend: 'Action blocked',
    floor: 'Emergency request drew from the emergency reserve',
    deadlock: 'Split vote released the set-aside funds',
    optimistic: 'Emergency request finalized',
  }
  for (const scenario of scenarios) {
    const steps = SANDBOX_SCENARIO_STEPS[scenario]
    assert.ok(steps.length === 3 || steps.length === 4)
    assert.ok(steps.every((step) => step.trim().length > 0))
    const result = await runSandboxScenario(scenario)
    assert.equal(result.events.at(-1)?.label, expected[scenario])
  }
})

test('GNOT display keeps the exact six-place conversion and at least two decimal places', () => {
  assert.equal(formatGnot('600000'), '0.60 GNOT')
  assert.equal(formatGnot('1'), '0.000001 GNOT')
  assert.equal(formatGnot('9223372036854775807'), '9,223,372,036,854.775807 GNOT')
})
