import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActionDialog } from '../components/treasury/dialogs'
import {
  addPolicy, cancelItem, configurePolicy, createProgram, decideItem, pruneClosed, readFields,
  rotateGuardian, rotateReviewer, rotateRoles, settleProposal, standardPoliciesBatch, submitItem,
  updateReserveFloor, vetoProposal, V3_POLICY_PRESETS, type Action,
} from '../lib/actions'
import {
  blocksForSeconds, CURRENT_RELEASE, DEMO, formatBlocksDuration, isPolicyLane, isPolicyRealmPath, isRealmPath,
  MAX_POLICIES, parseGnotToUgnot, programURL, realms, RELEASES, STATUS_LABELS, transactionLink,
  V3_DEMO, type Program, type Reservation, type SpendCheckResult,
} from '../lib/budget'
import { NETWORKS } from '../lib/network'
import { evidenceCommitment, generateNonce, proofDigest } from '../lib/evidence'
import { needsConfirmation, reconcileReceipt, restoreReceipts } from '../lib/receipts'
import { historyActor } from '../lib/onyx-indexer'
import { onChainSpendView } from '../lib/spending'
import { gnokeyCommand, signBatch, signCall, type Call, type Receipt } from '../lib/wallet'

/** The fixtures below are Onyx releases 1-5, so the wallet and commands answer on the Onyx testnet. */
const { chainId: CHAIN_ID, rpcUrl: RPC_URL } = NETWORKS.testnet

test('proof digest uses nonce bytes and commitment binds the original program, lane and item', async () => {
  const nonce = generateNonce()
  assert.match(nonce, /^[0-9a-f]{64}$/)
  const proof = 'Synthetic expense receipt\n'
  const digest = await proofDigest(new Blob([proof]), nonce)
  assert.equal(
    digest,
    createHash('sha256').update(Buffer.from(nonce, 'hex')).update(proof).digest('hex'),
  )
  const commitment = await evidenceCommitment('25', 'reimbursements', '8', digest)
  assert.equal(
    commitment,
    createHash('sha256')
      .update(`shared-budget/v1\n25\nreimbursements\n8\n${digest}\n`)
      .digest('hex'),
  )
  assert.notEqual(commitment, await evidenceCommitment('25', 'maintenance', '8', digest))
  assert.notEqual(commitment, await evidenceCommitment('25', 'reimbursements', '9', digest))
  await assert.rejects(proofDigest(new Blob([proof]), 'wrong'), /nonce/)
})

test('a pending creation can be restored and reconciled using its actual release', () => {
  const created: Receipt = {
    status: 'submitted',
    hash: 'ab'.repeat(32),
    method: 'CreateProgram',
    release: '2',
  }
  const [restored] = restoreReceipts(JSON.stringify([created, { ...created, hash: 'invalid' }]))
  assert.deepEqual(restored, created)
  assert.equal(needsConfirmation(restored), true)
  assert.equal(reconcileReceipt(restored, { status: 'submitted', id: null }), restored)
  const completed = reconcileReceipt(restored, { status: 'confirmed', id: '12', release: '2' })
  assert.equal(completed.program, '12')
  assert.equal(needsConfirmation(completed), false)
  assert.equal(
    reconcileReceipt(restored, { status: 'confirmed', id: '12', release: '1' }).program,
    undefined,
  )
  assert.equal(
    reconcileReceipt(restored, { status: 'rejected', id: null, error: 'shared balance exceeded' })
      .status,
    'rejected',
  )
})

test('an Adena commit without an event array recovers the program through Onyx', async () => {
  const address = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
  const hash = '3c'.repeat(32)
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const response = (data: unknown) => ({ status: 'success', data })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      adena: {
        GetNetwork: async () => response({ chainId: CHAIN_ID }),
        GetAccount: async () => response({ chainId: CHAIN_ID, address }),
        DoContract: async () =>
          response({ hash, height: '1469175', deliver_tx: { ResponseBase: { Events: {} } } }),
      },
    },
  })
  try {
    const receipt = await signCall(
      { realm: realms('2').treasury, method: 'CreateProgram', args: [], release: '2' },
      address,
    )
    assert.equal(receipt.status, 'confirmed')
    assert.equal(receipt.hash, hash)
    assert.equal(receipt.program, undefined)
    assert.equal(needsConfirmation(receipt), true)
    assert.equal(
      reconcileReceipt(receipt, { status: 'confirmed', id: '2', release: '2' }).program,
      '2',
    )
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('program setup bounds block windows and keeps a valid explicit versioned policy', () => {
  const action = createProgram('2')
  const custom = 'gno.land/r/example/maintenance/v3'
  const data = new FormData()
  for (const field of action.fields!) data.set(field.name, field.example ?? field.defaultValue!)
  data.set('issueBlocks', '9223372036854775807')
  assert.throws(() => readFields(data, action.fields!), /at most/)
  data.set('issueBlocks', '1800')
  data.set('maintenancePath', custom)
  assert.equal(isRealmPath(custom), true)
  assert.equal(isRealmPath('gno.land/r/example/maintenance/v01'), false)
  assert.deepEqual(action.prepare(readFields(data, action.fields!)).args.slice(0, 2), [
    custom,
    realms('2').reimbursements,
  ])
})

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const finance = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer1 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const reviewer2 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const reviewer3 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const paths = realms('3')
const policyCap = { itemCap: '900', periodCap: '1000', used: '100', registered: true }
const policies = [
  { lane: 'repairs', path: paths.maintenance, ...policyCap },
  { lane: 'reimbursements', path: paths.reimbursements, ...policyCap },
  { lane: 'emergency', path: paths.optimistic, canBreachFloor: true, ...policyCap },
]
const program: Program = {
  id: '12', release: '3', sponsor, status: 'active', title: 'Operations and relief', reserveFloor: '150',
  startHeight: '10', issueEndHeight: '500', periodBlocks: '100', maxHoldBlocks: '99', period: '0',
  activeReservations: '1', balance: { funded: '1000', available: '500', reserved: '500', claimable: '0', paid: '0' },
  policies: Object.fromEntries(policies.map((policy) => [policy.lane, policy])), policyList: policies,
}
const draft: Program = { ...program, status: 'draft', policies: {}, policyList: [] }
const proposal: Reservation = {
  id: '6', lane: 'emergency', recipient: clerk, amount: '230', period: '0', deadline: '40', memo: 'Pump repair',
  status: 'reserved', canExpire: false, paid: false,
}
const proof = '3a'.repeat(32)

function prepare(action: Action, values: Record<string, string> = {}) {
  const data = new FormData()
  for (const [name, value] of Object.entries(values)) data.set(name, value)
  return action.prepare(readFields(data, action.fields ?? []))
}

test('treasury releases keep explicit archive links and the settled showcase uses v2', () => {
  assert.deepEqual(RELEASES, ['1', '2', '3', '4', '5', '6', 'mainnet'])
  const configured = process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE
  assert.equal(CURRENT_RELEASE, RELEASES.find((release) => release === configured) ?? 'mainnet')
  assert.equal(DEMO.release, '2')
  assert.equal(DEMO.program, '1')
  assert.equal(programURL('mainnet', '1'), '/treasury?program=1&release=mainnet')
  assert.equal(programURL('1', '1'), '/treasury?program=1&release=1')
  assert.equal(programURL('2', '1'), '/treasury?program=1&release=2')
  assert.equal(programURL('3', '1'), '/treasury?program=1&release=3')
  assert.equal(programURL('3', '12', proposal), '/treasury?program=12&release=3&lane=emergency&item=6')
  assert.equal(STATUS_LABELS.canceled, 'Canceled')
  assert.equal(isPolicyLane('micro-grants'), true)
  for (const lane of ['refund', 'period', 'check', 'Mixed', 'a'.repeat(33)]) assert.equal(isPolicyLane(lane), false)
  assert.equal(isPolicyRealmPath('gno.land/r/team-micro/v7'), true)
  assert.equal(isPolicyRealmPath('gno.land/r/team/v2/v7'), false)
  assert.equal(isPolicyRealmPath('gno.land/r/team/v07'), false)
  assert.match(paths.optimistic, /\/optimistic\/v3$/)
})

test('history attributes third-party funding to the funder and preserves lifecycle sponsors', () => {
  const funder = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
  assert.equal(historyActor('ProgramFunded', { sponsor, funder }), funder)
  assert.equal(historyActor('ProgramCreated', { sponsor, funder }), sponsor)
  assert.equal(historyActor('ProgramOpened', { sponsor, funder }), sponsor)
  assert.equal(historyActor('Withdrawn', { recipient: sponsor, funder }), sponsor)
})

test('v3 demo links point to the verified Program 1 and Program 2 receipts', () => {
  const { program, release, title, reserveFloor, program2, ...receipts } = V3_DEMO
  assert.deepEqual([program, release, title, reserveFloor, program2], ['1', '3', 'Gno Core Q4 Shared Grant', '100000', '2'])
  assert.deepEqual(Object.keys(receipts), [
    'openTx', 'milestoneHoldTx', 'firstVoteTx', 'expenseHoldTx', 'expenseDecisionTx',
    'expensePayoutTx', 'deadlockTx', 'vetoTx', 'settleTx', 'pruneTx',
  ])
  const docs = readFileSync(new URL('../docs/ONYX.md', import.meta.url), 'utf8')
  const blocks = [
    '1,552,724', '1,552,725', '1,552,726', '1,552,727', '1,552,728',
    '1,552,729', '1,552,759', '1,552,761', '1,552,767', '1,552,772',
  ]
  for (const [index, hash] of Object.values(receipts).entries()) {
    assert.match(hash, /^[a-f0-9]{64}$/)
    assert.ok(docs.includes(`[${blocks[index]}](${transactionLink(hash, DEMO.release)})`))
  }
  assert.equal(new Set(Object.values(receipts)).size, 10)
})

test('block durations use the Onyx estimate and switch to readable units', () => {
  assert.equal(formatBlocksDuration('0', '6'), '~0 sec')
  assert.equal(formatBlocksDuration('10', '6'), '~37 sec')
  assert.equal(formatBlocksDuration('24', '6'), '~1 min')
  assert.equal(formatBlocksDuration('300', '6'), '~19 min')
  assert.equal(formatBlocksDuration('3000', '6'), '~3.1 hours')
  assert.equal(formatBlocksDuration('300000', '6'), '~12.8 days')
  assert.equal(formatBlocksDuration('', '6'), '')
  assert.equal(blocksForSeconds(86_400, '6'), '23352')
  assert.equal(blocksForSeconds(1, '6'), '1')
})

test('block durations on mainnet use the slower Gno.land pace', () => {
  assert.equal(formatBlocksDuration('10', 'mainnet'), '~39 sec')
  assert.equal(formatBlocksDuration('300', 'mainnet'), '~20 min')
  assert.equal(formatBlocksDuration('300000', 'mainnet'), '~13.6 days')
  assert.equal(blocksForSeconds(86_400, 'mainnet'), '22041')
  assert.equal(blocksForSeconds(1, 'mainnet'), '1')
  assert.notEqual(blocksForSeconds(86_400, 'mainnet'), blocksForSeconds(86_400, '6'))
})

test('GNOT inputs convert to ugnot exactly and reject malformed decimal amounts', () => {
  assert.equal(parseGnotToUgnot('0'), '0')
  assert.equal(parseGnotToUgnot('0.000000'), '0')
  assert.equal(parseGnotToUgnot('0.000001'), '1')
  assert.equal(parseGnotToUgnot('0.5'), '500000')
  assert.equal(parseGnotToUgnot(' 1.25 '), '1250000')
  assert.equal(parseGnotToUgnot('02.000001'), '2000001')
  assert.equal(parseGnotToUgnot('9223372036854.775807'), '9223372036854775807')
  for (const invalid of ['', '.5', '1.', '+1', '-0', '-1.25', '1,000', '1e2', '1 2', '0.0000001', '1.2.3']) {
    assert.equal(parseGnotToUgnot(invalid), null, invalid)
  }
})

test('on-chain spending shows four protected limits and highlights the exact reported constraint', () => {
  const result: SpendCheckResult = {
    allowed: false, amount: '275', maxAllowed: '100', shortfall: '175',
    bindingConstraint: 'shared_balance', itemRoom: '600', periodRoom: '400', poolRoom: '100',
  }
  const shared = onChainSpendView(result, true, '200')
  assert.deepEqual(shared.limits, [
    { key: 'item_cap', room: 600n },
    { key: 'period_cap', room: 400n },
    { key: 'shared_balance', room: 200n },
    { key: 'reserve_floor', room: 100n },
  ])
  assert.equal(shared.highlight, 'shared_balance')
  assert.equal(shared.shortfall, 175n)
  assert.equal(shared.maxAllowed, 100n)
  const floor = onChainSpendView({ ...result, bindingConstraint: 'reserve_floor' }, true, '200')
  assert.equal(floor.highlight, 'reserve_floor')
  const allowed = onChainSpendView({ ...result, allowed: true, bindingConstraint: '', shortfall: '0' }, true, '200')
  assert.equal(allowed.highlight, 'reserve_floor')
  assert.equal(allowed.bindingConstraint, null)
  assert.equal(onChainSpendView(result, true).limits.length, 3)
  assert.deepEqual(onChainSpendView(result, false, '200').limits.map(({ key }) => key), ['item_cap', 'period_cap', 'shared_balance'])
})

test('v3 CreateProgram and AddPolicy encode the sponsor arguments in ABI order', () => {
  const schedule = { periodBlocks: '300', issueBlocks: '1800', holdBlocks: '100' }
  const create = createProgram('3')
  const call = prepare(create, { title: "Director's relief fund", reserveFloor: '100000', ...schedule })
  assert.deepEqual(call, {
    realm: paths.treasury, method: 'CreateProgram', release: '3',
    args: ["Director's relief fund", '100000', '300', '1800', '100'],
  })
  assert.equal(gnokeyCommand(call, sponsor),
    `gnokey maketx call -remote ${RPC_URL} -chainid ${CHAIN_ID} -pkgpath ${paths.treasury} -func CreateProgram -args 'Director'"'"'s relief fund' -args 100000 -args 300 -args 1800 -args 100 -gas-fee 28800ugnot -gas-wanted 24000000 -max-deposit 2000000ugnot -broadcast=true ${sponsor}`)
  assert.deepEqual(prepare(create, { reserveFloor: '0', ...schedule }).args, ['', '0', '300', '1800', '100'])
  assert.throws(() => prepare(create, { reserveFloor: '-1', ...schedule }), /emergency reserve/i)

  const add = addPolicy(draft)
  const sample = new FormData()
  for (const field of add.fields!) sample.set(field.name, field.example ?? field.defaultValue ?? '')
  assert.deepEqual(add.prepare(readFields(sample, add.fields!)).args.slice(3, 5), ['500000', '300000'])
  const settings = { lane: 'emergency', policyPath: paths.optimistic, periodCap: '250', itemCap: '100' }
  const policy = prepare(add, { ...settings, canBreachFloor: 'true' })
  assert.deepEqual(policy, {
    realm: paths.treasury, method: 'AddPolicy', release: '3', program: '12',
    args: ['12', 'emergency', paths.optimistic, '250', '100', 'true'],
  })
  assert.match(gnokeyCommand(policy, sponsor), /-func AddPolicy -args 12 -args emergency .* -args 250 -args 100 -args true /)
  assert.equal(prepare(add, settings).args.at(-1), 'false')
  assert.throws(() => prepare(add, { ...settings, itemCap: '251' }), /limit per request/)
  assert.throws(() => prepare(addPolicy(program), settings), /team name that is not used/)
})

test('standard policy setup returns the applicable v3 draft calls in preset order', () => {
  const calls = standardPoliciesBatch(draft)
  const expected = [
    ['12', 'maintenance', paths.maintenance, '800000', '600000', 'false'],
    ['12', 'reimbursements', paths.reimbursements, '500000', '300000', 'false'],
    ['12', 'emergency', paths.optimistic, '400000', '250000', 'true'],
  ]
  assert.deepEqual(calls, expected.map((args) => ({
    realm: paths.treasury, method: 'AddPolicy', release: '3', program: '12', args,
  })))
  assert.deepEqual(V3_POLICY_PRESETS.map(({ id, lane }) => [id, lane]), [
    ['maintenance', 'maintenance'], ['reimbursements', 'reimbursements'], ['emergency', 'emergency'],
  ])

  const partial = { ...draft, policyList: policies.slice(0, 2) }
  assert.deepEqual(standardPoliciesBatch(partial), [calls[2]])
  assert.deepEqual(standardPoliciesBatch({ ...draft, policyList: policies }), [])
  assert.deepEqual(standardPoliciesBatch(program), [])
  assert.deepEqual(standardPoliciesBatch({ ...draft, release: '2' }), [])
  const custom = Array.from({ length: MAX_POLICIES - 1 }, (_, i) => ({
    ...policyCap, lane: `custom-${i}`, path: `gno.land/r/team/policy${i}/v1`,
  }))
  assert.deepEqual(standardPoliciesBatch({ ...draft, policyList: custom }), [calls[0]])
})

test('Adena signs an entire batch with one prompt and the sum of each call budget', async (t) => {
  const response = (data: unknown) => ({ status: 'success', data })
  const hash = '4d'.repeat(32)
  const contract = t.mock.fn(async (_tx: unknown, _options: unknown) => response({
    hash, height: '1552700', deliver_tx: { ResponseBase: { Events: [] } },
  }))
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      adena: {
        GetNetwork: async () => response({ chainId: CHAIN_ID }),
        GetAccount: async () => response({ chainId: CHAIN_ID, address: sponsor }),
        DoContract: contract,
      },
    },
  })
  const presets = standardPoliciesBatch(draft)
  await assert.rejects(signBatch([], sponsor), /at least one action/)
  await assert.rejects(signBatch(presets, clerk), /wallet account changed/i)
  assert.equal(contract.mock.callCount(), 0)

  const receipt = await signBatch(presets, sponsor)
  assert.equal(contract.mock.callCount(), 1)
  assert.deepEqual(receipt, { hash, release: '3', program: '12', method: 'AddPolicy', status: 'confirmed' })
  assert.deepEqual(contract.mock.calls[0].arguments, [{
    messages: presets.map((call) => ({
      type: '/vm.m_call',
      value: { caller: sponsor, send: '', max_deposit: '2000000ugnot', pkg_path: call.realm, func: call.method, args: call.args },
    })),
    // Three AddPolicy calls, 24M gas and a 28,800 ugnot fee each (lib/gas.ts).
    gasFee: 86_400, gasWanted: 72_000_000, commit: true, networkInfo: { chainId: CHAIN_ID, rpcUrl: RPC_URL },
  }, { isVisibleResult: false }])

  const vote: Call = { realm: paths.maintenance, method: 'Vote', args: ['12', '6', proof, 'true'], release: '3', program: '12' }
  const fund: Call = { realm: paths.treasury, method: 'Fund', args: ['12'], amount: '10', release: '3', program: '12' }
  await signBatch([vote, fund], sponsor)
  assert.equal(contract.mock.callCount(), 2)
  assert.deepEqual(contract.mock.calls[1].arguments[0], {
    messages: [
      {
        type: '/vm.m_call',
        value: { caller: sponsor, send: '', max_deposit: '500000ugnot', pkg_path: vote.realm, func: vote.method, args: vote.args },
      },
      {
        type: '/vm.m_call',
        value: { caller: sponsor, send: '10ugnot', max_deposit: '2000000ugnot', pkg_path: fund.realm, func: fund.method, args: fund.args },
      },
    ],
    gasFee: 67_200, gasWanted: 56_000_000, commit: true, networkInfo: { chainId: CHAIN_ID, rpcUrl: RPC_URL },
  })
})

test('gnokey signs each method with its measured gas tier and storage deposit cap', () => {
  const command = (method: string) => gnokeyCommand({ realm: paths.treasury, method, release: '3', args: [] }, sponsor)
  for (const method of ['Withdraw', 'Redeem', 'FreezeLane']) {
    assert.match(command(method), /-gas-fee 28800ugnot -gas-wanted 24000000 -max-deposit 500000ugnot/)
  }
  for (const method of ['CreateProgram', 'AddPolicy', 'Open', 'Fund']) {
    assert.match(command(method), /-gas-fee 28800ugnot -gas-wanted 24000000 -max-deposit 2000000ugnot/)
  }
  for (const method of ['Vote', 'Expire', 'Settle', 'Veto', 'CancelMilestone', 'CancelExpense', 'CancelProposal']) {
    assert.match(command(method), /-gas-fee 38400ugnot -gas-wanted 32000000 -max-deposit 500000ugnot/)
  }
  for (const method of ['Return', 'Rescue', 'PruneClosed']) {
    assert.match(command(method), /-gas-fee 57600ugnot -gas-wanted 48000000 -max-deposit 500000ugnot/)
  }
  for (const method of ['SubmitExpense', 'SubmitMilestone', 'Submit', 'Propose', 'Apply', 'PayDue', 'Sweep']) {
    assert.match(command(method), /-gas-fee 57600ugnot -gas-wanted 48000000 -max-deposit 2000000ugnot/)
  }
  assert.match(command('Configure'), /-gas-fee 76800ugnot -gas-wanted 64000000 -max-deposit 2000000ugnot/)
})

test('v3 Configure and role rotation calls use lane aliases and the contract seat indices', () => {
  const maintenance = prepare(configurePolicy('repairs', program), { coordinator: sponsor, reviewer1, reviewer2, reviewer3 })
  assert.equal(maintenance.realm, paths.maintenance)
  assert.deepEqual(maintenance.args, ['12', 'repairs', sponsor, reviewer1, reviewer2, reviewer3])
  const reimbursements = prepare(configurePolicy('reimbursements', program), { clerk, officer: finance })
  assert.deepEqual(reimbursements.args, ['12', 'reimbursements', clerk, finance])
  const configure = configurePolicy('emergency', program)
  const roles = { proposer: sponsor, guardian1: reviewer1, guardian2: reviewer2, challengeBlocks: '20' }
  assert.deepEqual(prepare(configure, roles).args, ['12', 'emergency', sponsor, reviewer1, reviewer2, '20'])
  assert.throws(() => prepare(configure, { ...roles, challengeBlocks: '99' }), /at most 98/)
  assert.throws(() => prepare(configure, { ...roles, guardian2: reviewer1 }), /different address/)

  const reviewer = prepare(rotateReviewer(program, 'repairs'), { index: '0', reviewer: reviewer3 })
  assert.equal(reviewer.method, 'RotateReviewer')
  assert.deepEqual(reviewer.args, ['12', '0', reviewer3])
  const financeRoles = prepare(rotateRoles(program, 'reimbursements'), { clerk, officer: finance })
  assert.equal(financeRoles.method, 'RotateRoles')
  assert.deepEqual(financeRoles.args, ['12', clerk, finance])
  const guardian = prepare(rotateGuardian(program, 'emergency'), { index: '1', guardian: reviewer3 })
  assert.equal(guardian.method, 'RotateGuardian')
  assert.deepEqual(guardian.args, ['12', '1', reviewer3])
})

test('v3 submissions omit a manual item ID and accept a public memo up to 80 UTF-8 bytes', () => {
  const fields = { recipient: clerk, amount: '300', hold: '40', digest: proof }
  const milestone = submitItem(program, 'repairs')
  assert.deepEqual(milestone.fields?.map(({ name }) => name), ['recipient', 'amount', 'hold', 'digest', 'memo'])
  assert.deepEqual(milestone.evidence, { program: '12', lane: 'repairs' })
  const work = prepare(milestone, { ...fields, memo: 'Repair café' })
  assert.equal(work.method, 'SubmitMilestone')
  assert.deepEqual(work.args, ['12', clerk, '300', '40', proof, 'Repair café'])
  assert.ok(gnokeyCommand(work, sponsor).includes("-args 'Repair café'"))
  assert.throws(() => prepare(milestone, { ...fields, amount: '351' }), /at most 350/)

  const propose = submitItem(program, 'emergency', { kind: 'optimistic', submitter: sponsor, reviewers: [], challengeBlocks: '20' })
  const emergency = prepare(propose, { ...fields, amount: '500', memo: 'é'.repeat(40) })
  assert.equal(emergency.method, 'Propose')
  assert.deepEqual(emergency.args, ['12', clerk, '500', '40', proof, 'é'.repeat(40)])
  assert.equal(prepare(propose, fields).args.at(-1), '')
  assert.match(gnokeyCommand(prepare(propose, fields), sponsor), /-func Propose .* -args '' -gas-fee/)
  assert.throws(() => prepare(propose, { ...fields, memo: 'é'.repeat(41) }), /80 UTF-8 bytes/)
  assert.throws(() => prepare(propose, { ...fields, memo: 'Line one\nLine two' }), /single line/)
  assert.throws(() => prepare(propose, { ...fields, hold: '20' }), /at least 21/)
  const expense = submitItem(program, 'reimbursements', finance)
  assert.equal(prepare(expense, fields).method, 'SubmitExpense')
  assert.throws(() => prepare(expense, { ...fields, recipient: finance }), /other than the finance approver/)
})

test('the expense storage estimate is available before signing on the measured Onyx realm', () => {
  assert.equal(submitItem(program, 'reimbursements', finance).storageDepositEstimate, undefined)
  const measuredProgram = {
    ...program,
    release: '4' as Program['release'],
    policyList: [{
      ...program.policies.reimbursements,
      lane: 'reimbursements',
      path: paths.reimbursements.replace(/\/v3$/, '/v4'),
    }],
  }
  const expense = submitItem(measuredProgram, 'reimbursements', {
    kind: 'reimbursements', submitter: clerk, reviewers: [finance],
  })
  const estimate = expense.storageDepositEstimate
  assert.ok(estimate)
  assert.deepEqual(estimate, {
    range: '0.6–0.8 GNOT',
    sampleUgnot: '575800',
    sampleTx: '0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148',
  })
  const markup = renderToStaticMarkup(createElement(ActionDialog, {
    action: expense,
    account: { address: clerk, chainId: CHAIN_ID },
    release: measuredProgram.release,
    onComplete: () => {},
    onClose: () => {},
  }))
  assert.match(markup, /0\.6–0\.8 GNOT/)
  assert.match(markup, /0\.5758 GNOT/)
  assert.ok(markup.includes(transactionLink(estimate.sampleTx, measuredProgram.release)))
  assert.ok(markup.indexOf('0.5758 GNOT') < markup.indexOf('Review in Adena'))
})

test('v3 Veto, Settle, Cancel, vote, reserve floor update, and PruneClosed target the proper realms', () => {
  const veto = prepare(vetoProposal(program, proposal), { reason: 'Duplicate invoice' })
  assert.equal(veto.method, 'Veto')
  assert.deepEqual(veto.args, ['12', '6', 'Duplicate invoice'])
  assert.match(gnokeyCommand(veto, reviewer1), /-pkgpath .*\/optimistic\/v3 -func Veto -args 12 -args 6 -args 'Duplicate invoice' /)
  assert.deepEqual(prepare(settleProposal(program, proposal)), {
    realm: paths.optimistic, method: 'Settle', args: ['12', '6'], release: '3', program: '12',
  })
  for (const [lane, realm, method] of [
    ['repairs', paths.maintenance, 'CancelMilestone'],
    ['reimbursements', paths.reimbursements, 'CancelExpense'],
    ['emergency', paths.optimistic, 'CancelProposal'],
  ]) {
    const call = prepare(cancelItem(program, { ...proposal, lane }))
    assert.deepEqual(call, { realm, method, args: ['12', '6'], release: '3', program: '12' })
    assert.ok(gnokeyCommand(call, sponsor).includes(`-func ${method} -args 12 -args 6 `))
  }
  const vote = prepare(decideItem(program, { ...proposal, lane: 'repairs' }, proof, true), { evidence: proof })
  assert.equal(vote.method, 'Vote')
  assert.deepEqual(vote.args, ['12', '6', proof, 'true'])
  const floor = prepare(updateReserveFloor(program), { reserveFloor: '0' })
  assert.deepEqual(floor, { realm: paths.treasury, method: 'UpdateReserveFloor', args: ['12', '0'], release: '3', program: '12' })
  const prune = prepare(pruneClosed({ ...program, status: 'closed', activeReservations: '0' }))
  assert.deepEqual(prune, { realm: paths.treasury, method: 'PruneClosed', args: ['12'], release: '3', program: '12' })
  assert.match(gnokeyCommand(prune, sponsor), /-pkgpath .*\/treasury\/v3 -func PruneClosed -args 12 /)
})
