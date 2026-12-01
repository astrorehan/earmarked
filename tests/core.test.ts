import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  addPolicy, cancelItem, configurePolicy, createProgram, decideItem, pruneClosed, readFields,
  rotateGuardian, rotateReviewer, rotateRoles, settleProposal, submitItem, updateReserveFloor,
  vetoProposal, type Action,
} from '../lib/actions'
import {
  CHAIN_ID, CURRENT_RELEASE, DEMO, isPolicyLane, isPolicyRealmPath, isRealmPath, programURL,
  realms, RELEASES, RPC_URL, STATUS_LABELS, type Program, type Reservation,
} from '../lib/budget'
import { evidenceCommitment, generateNonce, proofDigest } from '../lib/evidence'
import { needsConfirmation, reconcileReceipt, restoreReceipts } from '../lib/receipts'
import { gnokeyCommand, signCall, type Receipt } from '../lib/wallet'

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

test('v3 is selectable with explicit dynamic lane links and the showcase uses v2', () => {
  assert.deepEqual(RELEASES, ['1', '2', '3'])
  const configured = process.env.NEXT_PUBLIC_SHARED_BUDGET_RELEASE
  assert.equal(CURRENT_RELEASE, configured === '1' || configured === '3' ? configured : '2')
  assert.equal(DEMO.release, '2')
  assert.equal(DEMO.program, '1')
  assert.equal(programURL('1', '1'), '/treasury?program=1')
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

test('v3 CreateProgram and AddPolicy encode the sponsor arguments in ABI order', () => {
  const schedule = { periodBlocks: '300', issueBlocks: '1800', holdBlocks: '100' }
  const create = createProgram('3')
  const call = prepare(create, { title: "Director's relief fund", reserveFloor: '100000', ...schedule })
  assert.deepEqual(call, {
    realm: paths.treasury, method: 'CreateProgram', release: '3',
    args: ["Director's relief fund", '100000', '300', '1800', '100'],
  })
  assert.equal(gnokeyCommand(call, sponsor),
    `gnokey maketx call -remote ${RPC_URL} -chainid ${CHAIN_ID} -pkgpath ${paths.treasury} -func CreateProgram -args 'Director'"'"'s relief fund' -args 100000 -args 300 -args 1800 -args 100 -gas-fee 42000ugnot -gas-wanted 36000000 -max-deposit 2000000ugnot -broadcast=true ${sponsor}`)
  assert.deepEqual(prepare(create, { reserveFloor: '0', ...schedule }).args, ['', '0', '300', '1800', '100'])
  assert.throws(() => prepare(create, { reserveFloor: '-1', ...schedule }), /reserve floor/i)

  const draft = { ...program, status: 'draft' as const, policies: {}, policyList: [] }
  const add = addPolicy(draft)
  const settings = { lane: 'emergency', policyPath: paths.optimistic, periodCap: '250', itemCap: '100' }
  const policy = prepare(add, { ...settings, canBreachFloor: 'true' })
  assert.deepEqual(policy, {
    realm: paths.treasury, method: 'AddPolicy', release: '3', program: '12',
    args: ['12', 'emergency', paths.optimistic, '250', '100', 'true'],
  })
  assert.match(gnokeyCommand(policy, sponsor), /-func AddPolicy -args 12 -args emergency .* -args 250 -args 100 -args true /)
  assert.equal(prepare(add, settings).args.at(-1), 'false')
  assert.throws(() => prepare(add, { ...settings, itemCap: '251' }), /item cap/)
  assert.throws(() => prepare(addPolicy(program), settings), /unused lane/)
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
  assert.throws(() => prepare(configure, { ...roles, guardian2: reviewer1 }), /distinct address/)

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
  assert.throws(() => prepare(expense, { ...fields, recipient: finance }), /other than the finance officer/)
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
