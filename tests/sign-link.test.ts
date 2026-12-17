import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { realms } from '../lib/budget'
import {
  buildBatchSignUrl,
  buildSignUrl,
  describeSignBatch,
  describeSignRequest,
  parseSignBatchParams,
  parseSignParams,
  parseSignPayload,
  SIGN_REALMS,
  SIGNABLE_METHODS,
  SITE_URL,
  type SignRealm,
} from '../lib/sign-link'
import { buildSetupCalls, cloneTemplatePlan, type SetupPlan } from '../lib/setup-plan'
import type { Call } from '../lib/wallet'

const recipient = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const digest = 'a'.repeat(64)
const v5 = realms('5')

function roundTrip(call: Call, signer?: string) {
  const url = buildSignUrl(call, { signer })
  assert.ok(url, `expected a sign link for ${call.method}`)
  assert.ok(url.startsWith(`${SITE_URL}/sign?`))
  return parseSignParams(new URL(url).searchParams)
}

test('sign links round-trip deposits, payouts, requests and reviews', () => {
  const fund = roundTrip({ realm: v5.treasury, method: 'Fund', args: ['1', ''], amount: '2000000', denom: 'ugnot', release: '5', program: '1' })
  assert.deepEqual(fund.call.args, ['1', ''])
  assert.equal(fund.call.amount, '2000000')
  assert.equal(fund.call.denom, 'ugnot')
  assert.equal(describeSignRequest(fund, (raw) => `${Number(raw) / 1e6} GNOT`), 'Deposit 2 GNOT into Fund #1, general fund.')

  const withdraw = roundTrip({ realm: v5.treasury, method: 'Withdraw', args: ['1', 'maintenance', '3'], release: '5' }, recipient)
  assert.equal(withdraw.signer, recipient)
  assert.equal(withdraw.call.program, '1')
  assert.equal(describeSignRequest(withdraw), 'Withdraw the approved payout for request #3 in team “maintenance” of Fund #1.')

  const memo = 'Café receipts, March – part 2'
  const expense = roundTrip({
    realm: v5.reimbursements,
    method: 'SubmitExpense',
    args: ['1', 'reimbursements', recipient, '150000', '600', digest, memo],
    release: '5',
  })
  assert.equal(expense.values.memo, memo)
  assert.match(describeSignRequest(expense), /Ask team “reimbursements” of Fund #1 to pay 150000 raw units to g1/)

  const vote = roundTrip({ realm: v5.maintenance, method: 'Vote', args: ['1', 'maintenance', '2', digest, 'false'], release: '5' })
  assert.equal(describeSignRequest(vote), 'Reject request #2 in team “maintenance” of Fund #1.')

  const settle = roundTrip({ realm: v5.optimistic, method: 'Settle', args: ['1', 'agent', '4'], release: '5' })
  assert.equal(settle.method.group, 'keeper')
})

test('sign links are only built for release 5 and 6 Earmarked realms and listed methods', () => {
  assert.equal(buildSignUrl({ realm: realms('4').treasury, method: 'Withdraw', args: ['1', 'maintenance', '3'], release: '4' }), undefined)
  assert.equal(buildSignUrl({ realm: 'gno.land/r/demo/other', method: 'Withdraw', args: ['1', 'maintenance', '3'], release: '5' }), undefined)
  assert.equal(buildSignUrl({ realm: v5.treasury, method: 'ProposeSponsorTransfer', args: ['1', recipient], release: '5' }), undefined)
  assert.equal(buildSignUrl({ realm: v5.treasury, method: 'Withdraw', args: ['1', 'maintenance'], release: '5' }), undefined)
  for (const method of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    assert.equal(buildSignUrl({ realm: v5.treasury, method, args: [], release: '5' }), undefined, method)
  }
  assert.equal(buildSignUrl({ realm: v5.treasury, method: 'Fund', args: ['1', ''], release: '5' }), undefined, 'a deposit needs coins')
  assert.equal(buildSignUrl({ realm: v5.treasury, method: 'Withdraw', args: ['1', 'maintenance', '0'], release: '5' }), undefined)
})

test('the sign page refuses links it cannot rebuild exactly', () => {
  const base = { release: '5', realm: 'treasury', func: 'Withdraw', programID: '1', lane: 'maintenance', itemID: '3' }
  const parse = (overrides: Record<string, string | null>, extra?: [string, string][]) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...base, ...overrides })) if (value !== null) params.append(key, value)
    for (const [key, value] of extra ?? []) params.append(key, value)
    return () => parseSignParams(params)
  }

  assert.doesNotThrow(parse({}))
  assert.throws(parse({ release: '4' }), /release/)
  assert.throws(parse({ realm: 'gno.land/r/demo/other' }), /Earmarked realm/)
  assert.throws(parse({ func: 'ProposeSponsorTransfer' }), /cannot be signed/)
  assert.throws(parse({ func: 'toString' }), /cannot be signed/)
  assert.throws(parse({ itemID: null }), /missing itemID/)
  assert.throws(parse({}, [['itemID', '4']]), /repeats itemID/)
  assert.throws(parse({}, [['recipient', recipient]]), /unexpected value: recipient/)
  assert.throws(parse({ itemID: '-1' }), /positive whole number/)
  assert.throws(parse({ lane: 'Not A Lane' }), /team name/)
  assert.throws(parse({}, [['send', '1ugnot']]), /cannot attach coins/)
  assert.throws(parse({ signer: 'g1nope' }), /signer/)

  const deposit = { func: 'Fund', lane: null, itemID: null, earmark: '' }
  assert.throws(parse(deposit), /needs a deposit amount/)
  assert.throws(parse({ ...deposit, send: '5grc20:gno.land/r/demo/token' }), /bank coin/)
  assert.doesNotThrow(parse({ ...deposit, send: '5ugnot' }))
  // Bank denoms minted by realms start with a slash.
  assert.doesNotThrow(parse({ ...deposit, send: '5/gno.land/r/demo/foo:bar' }))

  const submit = {
    realm: 'optimistic', func: 'Propose', itemID: null, recipient, amount: '10', holdBlocks: '100', proofDigest: digest,
  }
  assert.doesNotThrow(parse({ ...submit, memo: 'ok' }))
  assert.throws(parse({ ...submit, memo: 'bad | memo' }), /one line of text/)
  assert.throws(parse({ ...submit, memo: 'x'.repeat(81) }), /at most 80 bytes/)
  assert.throws(parse({ ...submit, memo: 'ok', proofDigest: 'A'.repeat(64) }), /lowercase hex/)
})

const contractFiles: Record<SignRealm, string[]> = {
  treasury: readdirSync('contracts/treasury')
    .filter((name) => name.endsWith('.gno') && !name.endsWith('_test.gno'))
    .map((name) => join('contracts/treasury', name)),
  maintenance: ['contracts/maintenance/maintenance.gno'],
  reimbursements: ['contracts/reimbursements/reimbursements.gno'],
  optimistic: ['contracts/optimistic/optimistic.gno'],
  escalation: ['contracts/escalation/escalation.gno'],
  deposit: ['contracts/deposit/deposit.gno'],
  openGrants: ['contracts/open_grants/open_grants.gno'],
  stipends: ['contracts/stipends/stipends.gno'],
}

/** Parameter names after `cur realm` for each exported crossing function. */
function exportedParams(realm: SignRealm): Map<string, string[]> {
  const found = new Map<string, string[]>()
  for (const file of contractFiles[realm]) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/^func ([A-Z]\w*)\(cur realm(?:, ([^)]*))?\)/gm)) {
      const params = (match[2] ?? '')
        .split(',')
        .map((part) => part.trim().split(/\s+/)[0])
        .filter(Boolean)
      found.set(match[1], params)
    }
  }
  return found
}

test('every signable method matches the Gno signature in contracts/', () => {
  for (const realm of SIGN_REALMS) {
    const exported = exportedParams(realm)
    for (const [method, spec] of Object.entries(SIGNABLE_METHODS[realm])) {
      assert.deepEqual(exported.get(method), [...spec.params], `${realm}.${method} drifted from its contract signature`)
    }
  }
})

test('openGrants Configure sign links require quorum between 1 and the reviewer count', () => {
  const v6 = realms('6')
  const reviewer2 = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
  const reviewers = `${recipient},${reviewer2}`

  const valid = roundTrip({
    realm: v6.openGrants,
    method: 'Configure',
    args: ['1', 'grants', reviewers, '2', '10', '300'],
    release: '6',
    program: '1',
  })
  assert.equal(valid.values.quorum, '2')

  const makeParams = (reviewersCSV: string, quorum: string) =>
    new URLSearchParams({
      release: '6',
      realm: 'openGrants',
      func: 'Configure',
      programID: '1',
      lane: 'grants',
      reviewersCSV,
      quorum,
      maxOpen: '10',
      maxHoldBlocks: '300',
    })

  assert.throws(() => parseSignParams(makeParams(reviewers, '3')), /between 1 and the reviewer count \(2\)/)
  assert.throws(() => parseSignParams(makeParams(recipient, '2')), /between 1 and the reviewer count \(1\)/)
  assert.throws(() => parseSignParams(makeParams(reviewers, '0')), /quorum/)

  assert.equal(
    buildSignUrl({
      realm: v6.openGrants,
      method: 'Configure',
      args: ['1', 'grants', reviewers, '3', '10', '300'],
      release: '6',
      program: '1',
    }),
    undefined,
  )
})

test('multi-message batch sign links round-trip release 6 setup batches and refuse tampering', () => {
  const r1 = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
  const r2 = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
  const r3 = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
  const r4 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
  const r5 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
  const r6 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
  const r7 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'

  const basePlan = cloneTemplatePlan('sub-dao-ai-agent')
  const plan: SetupPlan = {
    ...basePlan,
    teams: [
      {
        ...basePlan.teams[0],
        kind: 'escalation',
        requester: r1,
        pettyApprover: r2,
        financeOfficer: r3,
        reviewers: [r4, r5, r6],
        quorum: 2,
        pettyLimit: '0.1',
        standardLimit: '0.4',
      },
      {
        ...basePlan.teams[1],
        kind: 'optimistic',
        proposer: r7,
        guardian1: r2,
        guardian2: r3,
        challengeDays: 1,
      },
    ],
  }

  const built = buildSetupCalls(plan, '6', '6')
  const url = buildBatchSignUrl(built.calls, { signer: r1 })
  assert.ok(url, 'expected batch sign URL for Sub-DAO + AI Agent setup')
  assert.ok(url.startsWith(`${SITE_URL}/sign?`))

  const parsedPayload = parseSignPayload(new URL(url).searchParams)
  assert.equal(parsedPayload.kind, 'batch')
  assert.equal(parsedPayload.batch.calls.length, 6)
  assert.equal(parsedPayload.batch.signer, r1)
  assert.deepEqual(parsedPayload.batch.calls, built.calls)
  assert.match(
    describeSignBatch(parsedPayload.batch, (raw) => `${Number(raw) / 1e6} GNOT`),
    /Create and open “Sub-DAO \+ AI Agent” \(Fund #6\) with 2 teams and 2 GNOT in one signature\./,
  )

  // Tampering checks
  const params = new URL(url).searchParams
  const badPolicy = new URLSearchParams(params)
  badPolicy.set('c1.policyPath', 'gno.land/r/evil/policy/v6')
  assert.throws(() => parseSignBatchParams(badPolicy), /built-in Earmarked team realm/)

  const badCount = new URLSearchParams(params)
  badCount.set('count', '1')
  assert.throws(() => parseSignBatchParams(badCount), /between 2 and 20/)

  const badOverride = new URLSearchParams(params)
  badOverride.set('c0.release', '5')
  assert.throws(() => parseSignBatchParams(badOverride), /cannot override release/)

  const badExtra = new URLSearchParams(params)
  badExtra.set('extra', '1')
  assert.throws(() => parseSignBatchParams(badExtra), /unexpected value: extra/)

  const badRange = new URLSearchParams(params)
  badRange.set('c9.func', 'Open')
  assert.throws(() => parseSignBatchParams(badRange), /out of range/)

  // Single call delegates to buildSignUrl
  const singleUrl = buildBatchSignUrl([built.calls[5]])
  assert.ok(singleUrl && !new URL(singleUrl).searchParams.has('count'))

  // Release 5 rejects v6-only CreateProgram
  assert.equal(buildSignUrl({ ...built.calls[0], release: '5' }), undefined)
})
