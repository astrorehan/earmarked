import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addPolicy, canFundProgram, cancelPendingPolicyCaps, cancelPendingReserveFloor, configurePolicy, createProgram,
  decideItem, executePolicyCaps, executeReserveFloor, fundProgram, queuePolicyCaps, queueReserveFloor,
  readFields, rotateReviewer, settleProposal, standardPoliciesBatch, submitItem, treasuryAction, vetoProposal,
  type Action,
} from '../lib/actions'
import { realms, type Program, type Reservation } from '../lib/budget'
import { NETWORKS } from '../lib/network'
import { gnokeyCommand, signBatch, tokenFundingCalls, verifiedSponsorRealm } from '../lib/wallet'

/** Release 4 runs on the Onyx testnet. */
const CHAIN_ID = NETWORKS.testnet.chainId
const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const recipient = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const treasuryAddress = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const paths = realms('4')
const digest = '1a'.repeat(32)

const policy = (lane: string, path: string) => ({
  lane, path, registered: true, periodCap: '600', itemCap: '300', used: '0',
  address: treasuryAddress, canBreachFloor: false, pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
})
const policies = [policy('security', paths.maintenance), policy('expenses', paths.reimbursements), policy('urgent', paths.optimistic)]
const budget = {
  id: '12', sponsor, status: 'active',
  startHeight: '140', issueEndHeight: '1000', periodBlocks: '100', maxHoldBlocks: '50', period: '0',
  activeReservations: '0', reserveFloor: '0', pruned: false,
  balance: { funded: '800', available: '800', reserved: '0', claimable: '0', paid: '0' },
  policies: Object.fromEntries(policies.map((entry) => [entry.lane, entry])),
  policyList: policies,
} as const
const v4Fields = {
  asset: 'uother', assetSymbol: 'uother', assetDecimals: 0,
  govDelay: '0', pendingSponsor: '', pendingFloor: '0', pendingFloorETA: '0', currentHeight: '140', issueClosedHeight: '0',
}
const program: Program = { ...budget, ...v4Fields, release: '4' }
const item: Reservation = {
  id: '1', lane: 'expenses', recipient, amount: '125', status: 'reserved', period: '0',
  deadline: '150', canExpire: false, paid: false,
}

function prepare(action: Action, values: Record<string, string> = {}) {
  const fields = action.fields ?? []
  const form = new FormData()
  for (const field of fields) form.set(field.name, values[field.name] ?? field.defaultValue ?? '')
  return action.prepare(readFields(form, fields))
}

test('v4 builders create, fund, submit, decide and withdraw in the program asset and lane', () => {
  const denom = '/gno.land/r/example/credit:unit'
  const create = prepare(createProgram('4'), {
    title: 'Team budget', asset: denom, reserveFloor: '100', periodBlocks: '70', issueBlocks: '700', holdBlocks: '50', govDelay: '3',
  })
  assert.deepEqual(create, {
    release: '4', realm: paths.treasury, method: 'CreateProgram', args: ['Team budget', denom, '100', '70', '700', '50', '3'],
  })
  const draft = { ...program, status: 'draft' } as const
  assert.equal(canFundProgram(draft, recipient), false)
  assert.equal(canFundProgram(draft, sponsor), true)
  const open = fundProgram({ ...draft, asset: denom })
  assert.equal(open.fields?.[0].label, `Amount (${denom})`)
  assert.match(gnokeyCommand(prepare(open, { amount: '600' }), sponsor), /-func Open -args 12 .* -send '600\/gno\.land\/r\/example\/credit:unit'/)

  assert.equal(canFundProgram(program, recipient), true)
  assert.equal(canFundProgram({ ...budget, release: '3' }, recipient), false)
  assert.match(gnokeyCommand(prepare(fundProgram(program), { amount: '150' }), recipient), /-func Fund -args 12 .* -send 150uother/)

  const submitted = prepare(submitItem(program, item.lane, officer), { recipient, amount: '125', hold: '20', digest, memo: 'Train tickets' })
  assert.equal(submitted.realm, paths.reimbursements)
  assert.deepEqual(submitted.args, ['12', 'expenses', recipient, '125', '20', digest, 'Train tickets'])
  assert.deepEqual(prepare(decideItem(program, item, digest, true), { evidence: digest }).args, ['12', 'expenses', '1', digest, 'true'])
  const payout = prepare(treasuryAction(program, 'Withdraw payment', 'Pay the expense.', 'Withdraw', ['12', 'expenses', '1']))
  assert.deepEqual(payout, { realm: paths.treasury, method: 'Withdraw', args: ['12', 'expenses', '1'], release: '4', program: '12' })
  assert.doesNotMatch(gnokeyCommand(payout, recipient), / -send /)
})

test('v4 maintenance config reuses the policy realm with a lane-specific quorum', () => {
  const draft = { ...program, status: 'draft' } as const
  const add = prepare(addPolicy(draft), { lane: 'repairs', policyPath: paths.maintenance, periodCap: '400', itemCap: '300' })
  assert.deepEqual(add.args, ['12', 'repairs', paths.maintenance, '400', '300', 'false'])
  assert.equal(standardPoliciesBatch(draft)[0].args[2], paths.maintenance)
  const configure = configurePolicy('security', program)
  const roles = { coordinator: sponsor, reviewers: `${clerk}, ${officer}, ${recipient}`, quorum: '3' }
  assert.deepEqual(prepare(configure, roles).args, ['12', 'security', sponsor, `${clerk},${officer},${recipient}`, '3'])
  assert.throws(() => prepare(configure, { ...roles, quorum: '4' }), /cannot be more than the number of approvers/)
  assert.throws(() => prepare(configure, { ...roles, reviewers: `${clerk},${clerk}` }), /different address/)
  assert.deepEqual(prepare(rotateReviewer(program, 'security', 7), { index: '6', reviewer: recipient }).args, ['12', 'security', '6', recipient])
  const submit = submitItem(program, 'security', { submitter: sponsor, reviewers: [clerk, officer, recipient], quorum: 3 })
  assert.throws(() => prepare(submit, { recipient, amount: '125', hold: '20', digest }), /enough other approvers/)
})

test('v4 optimistic actions enforce the settlement window and the lane argument', () => {
  const roles = { proposer: sponsor, guardian1: clerk, guardian2: officer, challengeBlocks: '1' }
  assert.throws(() => prepare(configurePolicy('urgent', program), roles), /at least 2/)
  const propose = submitItem(program, 'urgent', { submitter: sponsor, reviewers: [], challengeBlocks: '20' })
  assert.throws(() => prepare(propose, { recipient, amount: '125', hold: '21', digest }), /at least 22/)
  assert.throws(() => prepare(propose, { recipient: sponsor, amount: '125', hold: '22', digest }), /other than the requester/)
  assert.deepEqual(prepare(propose, { recipient, amount: '125', hold: '22', digest }).args, ['12', 'urgent', recipient, '125', '22', digest, ''])
  const proposal = { ...item, lane: 'urgent' }
  assert.deepEqual(prepare(vetoProposal(program, proposal), { reason: 'Duplicate' }).args, ['12', 'urgent', '1', 'Duplicate'])
  assert.deepEqual(prepare(settleProposal(program, proposal)).args, ['12', 'urgent', '1'])
})

test('v4 governance actions build the timelocked reserve and cap calls', () => {
  const delayed = { ...program, govDelay: '10' } as const
  assert.deepEqual(prepare(queueReserveFloor(delayed), { reserveFloor: '200' }), {
    realm: paths.treasury, method: 'QueueReserveFloor', args: ['12', '200'], release: '4', program: '12',
  })
  assert.deepEqual(prepare(executeReserveFloor(delayed)), {
    realm: paths.treasury, method: 'ExecuteReserveFloor', args: ['12'], release: '4', program: '12',
  })
  assert.deepEqual(prepare(cancelPendingReserveFloor(delayed)), {
    realm: paths.treasury, method: 'CancelPendingReserveFloor', args: ['12'], release: '4', program: '12',
  })
  assert.deepEqual(prepare(queuePolicyCaps(delayed, 'security'), { periodCap: '900', itemCap: '800' }), {
    realm: paths.treasury, method: 'QueuePolicyCaps', args: ['12', 'security', '900', '800'], release: '4', program: '12',
  })
  assert.deepEqual(prepare(executePolicyCaps(delayed, 'security')), {
    realm: paths.treasury, method: 'ExecutePolicyCaps', args: ['12', 'security'], release: '4', program: '12',
  })
  assert.deepEqual(prepare(cancelPendingPolicyCaps(delayed, 'security')), {
    realm: paths.treasury, method: 'CancelPendingPolicyCaps', args: ['12', 'security'], release: '4', program: '12',
  })
  assert.throws(() => prepare(queuePolicyCaps(delayed, 'security'), { periodCap: '700', itemCap: '800' }), /limit per request must fit/)
  assert.equal(queuePolicyCaps({ ...program, govDelay: '0' }, 'security').title, 'Change team budget')
})

test('token funding reuses allowance or acquires it in an Adena batch with zero attached coins', async (t) => {
  const asset = 'grc20:credits'
  const open = prepare(fundProgram({ ...program, asset, status: 'draft' }), { amount: '40' })
  const fund = prepare(fundProgram({ ...program, asset }), { amount: '7' })
  assert.equal(open.method, 'OpenToken')
  assert.deepEqual(open.args, ['12', '40'])
  assert.equal(fund.method, 'FundToken')
  assert.deepEqual(fund.args, ['12', '7'])
  const tokenRealm = 'gno.land/r/example/credits/v1'
  const existing = { asset, allowance: '7', spender: treasuryAddress, tokenRealm }
  assert.deepEqual(tokenFundingCalls(fund, asset, existing), [fund])
  assert.throws(() => tokenFundingCalls(open, asset, existing), /Approve 40 units of grc20:credits/)
  const calls = tokenFundingCalls(open, asset, { ...existing, approvalMethod: 'Allow' })
  assert.equal(calls[0].realm, tokenRealm)
  assert.deepEqual(calls[0].args, [treasuryAddress, '40'])
  assert.match(gnokeyCommand(calls[0], sponsor), new RegExp(`-func Allow -args ${treasuryAddress} -args 40`))
  assert.doesNotMatch(gnokeyCommand(calls[1], sponsor), / -send /)

  const response = (data: unknown) => ({ status: 'success', data })
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const contract = t.mock.fn(async (_request: { messages: { value: unknown }[] }) => response({ height: '150' }))
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { adena: {
    GetNetwork: async () => response({ chainId: CHAIN_ID }),
    GetAccount: async () => response({ chainId: CHAIN_ID, address: sponsor }),
    DoContract: contract,
  } } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  assert.equal((await signBatch(calls, sponsor)).method, 'OpenToken')
  assert.equal(contract.mock.callCount(), 1)
  assert.deepEqual(contract.mock.calls[0].arguments[0].messages.map(({ value }) => value), calls.map((call) => ({
    caller: sponsor, send: '', pkg_path: call.realm, func: call.method, args: call.args, max_deposit: '2000000ugnot',
  })))
})

test('DAO sponsor paths have to derive the program sponsor address', async () => {
  const dao = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'
  const example = paths.treasury.replace('/treasury/v4', '/dao_sponsor/v1')
  assert.equal(await verifiedSponsorRealm({ ...program, sponsor: dao }), example)
  assert.equal(await verifiedSponsorRealm({ release: '4', sponsor, sponsorRealm: example }), undefined)
  assert.equal(await verifiedSponsorRealm({ release: '4', sponsor: treasuryAddress, sponsorRealm: paths.treasury }), paths.treasury)
})
