import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { createProgram, readFields } from '../lib/actions'
import { CHAIN_ID, isRealmPath, realms } from '../lib/budget'
import { evidenceCommitment, generateNonce, proofDigest } from '../lib/evidence'
import { needsConfirmation, reconcileReceipt, restoreReceipts } from '../lib/receipts'
import { signCall, type Receipt } from '../lib/wallet'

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
