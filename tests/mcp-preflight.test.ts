import assert from 'node:assert/strict'
import test from 'node:test'
import { realms } from '../lib/budget'
import {
  handlePrepareKeeper,
  handlePrepareRedeem,
  handlePrepareReview,
  handlePrepareSubmitRequest,
  handlePrepareWithdraw,
} from '../lib/mcp/write-tools'
import { parseSignParams } from '../lib/sign-link'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const prevSponsor = 'g1w4ek2u33ta047h6lta047h6lta047h6ldvdwpn'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const payee = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5'

function gnoNumber(value: number | bigint, type = '1024') {
  if (value === 0 || value === 0n) return { T: { value: type } }
  const bytes = Buffer.alloc(8)
  bytes.writeBigInt64LE(BigInt(value))
  return { T: { value: type }, N: bytes.toString('base64') }
}

const gnoInt = (value: number) => gnoNumber(value, '32')
const gnoString = (value: string) => ({ T: { value: '16' }, V: { value } })
const gnoAddress = (value: string) => ({ T: { ID: '.uverse.address' }, V: { value } })
const gnoBoolean = (value: boolean) => gnoNumber(Number(value), '4')
const record = (...fields: unknown[]) => ({ V: { Fields: fields } })
const array = (...items: unknown[]) => ({ V: { List: items } })
const list = (...items: unknown[]) => ({
  V: { Base: { List: items }, Offset: '0', Length: String(items.length) },
})

function rpcData(payload: unknown) {
  return Response.json({
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(JSON.stringify(payload)).toString('base64'),
        },
      },
    },
  })
}

function rpcError(detail: string) {
  return Response.json({
    result: {
      response: {
        ResponseBase: {
          Error: { '@type': '/std.Error', value: detail },
        },
      },
    },
  })
}

const qeval = (...results: unknown[]) => rpcData({ results })

function decodeQevalExpression(input: URL | string): string {
  const url = new URL(input)
  const data = url.searchParams.get('data') ?? ''
  return Buffer.from(data.slice(2), 'hex').toString('utf8')
}

function ledgerRecord(funded: number, available: number, reserved: number, claimable: number, paid: number) {
  return record(gnoNumber(funded), gnoNumber(available), gnoNumber(reserved), gnoNumber(claimable), gnoNumber(paid))
}

function bucketRecord(
  earmark: string,
  opts: {
    available?: number
    reserved?: number
    contributed?: number
    donors?: number
    redeemable?: boolean
  } = {},
) {
  const available = opts.available ?? 0
  const reserved = opts.reserved ?? 0
  const contributed = opts.contributed ?? available + reserved
  const paid = Math.max(0, contributed - available - reserved)
  return record(
    gnoString(earmark),
    ledgerRecord(contributed, available, reserved, 0, paid),
    gnoNumber(contributed),
    gnoInt(opts.donors ?? (contributed > 0 ? 1 : 0)),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(Boolean(opts.redeemable)),
  )
}

function v5PolicyRecord(
  lane: string,
  path: string,
  periodCap: number,
  itemCap: number,
  used: number,
  opts: {
    frozen?: boolean
    retired?: boolean
    pendingCapsETA?: number
    earmark?: Parameters<typeof bucketRecord>[1]
  } = {},
) {
  return record(
    gnoString(lane),
    gnoString(path),
    gnoAddress(sponsor),
    gnoNumber(periodCap),
    gnoNumber(itemCap),
    gnoBoolean(false),
    gnoBoolean(true),
    gnoNumber(used),
    gnoNumber(opts.pendingCapsETA ? periodCap : 0),
    gnoNumber(opts.pendingCapsETA ? itemCap : 0),
    gnoNumber(opts.pendingCapsETA ?? 0),
    gnoBoolean(Boolean(opts.frozen)),
    gnoNumber(0),
    gnoBoolean(Boolean(opts.retired)),
    bucketRecord(lane, opts.earmark),
  )
}

function v5ProgramRecord(opts: {
  id?: number
  status?: string
  asset?: string
  height?: number
  sponsorAddr?: string
  policies?: unknown[]
  general?: Parameters<typeof bucketRecord>[1]
} = {}) {
  const paths = realms('5')
  const asset = opts.asset ?? 'ugnot'
  const policies = opts.policies ?? [
    v5PolicyRecord('grants', paths.escalation, 900_000, 500_000, 0, {
      earmark: { available: 200_000, contributed: 200_000, donors: 1, redeemable: false },
    }),
    v5PolicyRecord('reimbursements', paths.reimbursements, 500_000, 300_000, 100_000, {
      earmark: { available: 400_000, contributed: 400_000, donors: 1, redeemable: false },
    }),
    v5PolicyRecord('ops', paths.maintenance, 400_000, 200_000, 0),
    v5PolicyRecord('agent', paths.optimistic, 400_000, 200_000, 0),
  ]
  return record(
    gnoNumber(opts.id ?? 1),
    gnoString('Preflight Test Fund'),
    gnoAddress(opts.sponsorAddr ?? sponsor),
    gnoAddress(''),
    gnoString(opts.status ?? 'active'),
    gnoString(asset),
    gnoString(asset === 'ugnot' ? 'GNOT' : 'TEST'),
    gnoInt(6),
    gnoNumber(100_000),
    gnoNumber(20),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(opts.height ?? 1_700_100),
    gnoNumber(1_700_000),
    gnoNumber(1_705_000),
    gnoNumber(0),
    gnoNumber(5_000),
    gnoNumber(300),
    gnoNumber(300),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    ledgerRecord(1_200_000, 700_000, 300_000, 0, 200_000),
    list(...policies),
    bucketRecord('', opts.general ?? { available: 300_000, contributed: 500_000, donors: 2, redeemable: false }),
    list(),
    gnoNumber(0),
  )
}

function v5ReservationRecord(
  id: number,
  lane: string,
  amount: number,
  opts: { recipient?: string; status?: string; deadline?: number; canExpire?: boolean; paid?: boolean } = {},
) {
  return record(
    gnoNumber(id),
    gnoString(lane),
    gnoAddress(opts.recipient ?? payee),
    gnoNumber(amount),
    gnoString(opts.status ?? 'reserved'),
    gnoNumber(0),
    gnoNumber(opts.deadline ?? 1_700_300),
    gnoString(`Item #${id}`),
    gnoBoolean(Boolean(opts.canExpire)),
    gnoBoolean(Boolean(opts.paid)),
    gnoNumber(amount),
    gnoNumber(0),
    gnoNumber(amount),
    gnoString(''),
  )
}

function v2ProgramRecord(opts: { available?: number; itemCap?: number; periodCap?: number; used?: number } = {}) {
  const paths = realms('2')
  return record(
    gnoNumber(1),
    gnoAddress(sponsor),
    gnoString('active'),
    gnoNumber(1_400_000),
    gnoNumber(1_500_000),
    gnoNumber(300),
    gnoNumber(300),
    gnoNumber(1),
    gnoNumber(0),
    ledgerRecord(1_000_000, opts.available ?? 500_000, 0, 0, 500_000),
    record(
      gnoString(paths.maintenance),
      gnoAddress(sponsor),
      gnoNumber(opts.periodCap ?? 400_000),
      gnoNumber(opts.itemCap ?? 200_000),
      gnoBoolean(true),
      gnoNumber(opts.used ?? 100_000),
    ),
    record(
      gnoString(paths.reimbursements),
      gnoAddress(sponsor),
      gnoNumber(300_000),
      gnoNumber(150_000),
      gnoBoolean(true),
      gnoNumber(0),
    ),
  )
}

function v4ProgramRecord(id = 1) {
  const paths = realms('4')
  return record(
    gnoNumber(id),
    gnoString('V4 Fund'),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString('closed'),
    gnoString('ugnot'),
    gnoString('GNOT'),
    gnoInt(6),
    gnoNumber(100_000),
    gnoNumber(10),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(1_600_000),
    gnoNumber(1_599_000),
    gnoNumber(1_605_000),
    gnoNumber(1_600_000),
    gnoNumber(6_000),
    gnoNumber(300),
    gnoNumber(300),
    gnoNumber(3),
    gnoNumber(1_600_000),
    gnoNumber(3),
    gnoBoolean(false),
    gnoNumber(0),
    ledgerRecord(1_000_000, 500_000, 0, 0, 500_000),
    list(
      record(
        gnoString('reimbursements'),
        gnoString(paths.reimbursements),
        gnoAddress(sponsor),
        gnoNumber(500_000),
        gnoNumber(300_000),
        gnoBoolean(false),
        gnoBoolean(true),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(0),
      ),
    ),
  )
}

test('prepare_submit_request: release 5 CheckSpend preflight blocks over-limit spends and allows fitting spends', async (t) => {
  const paths5 = realms('5')
  const digest = 'ab'.repeat(32)
  let checkSpendVerdict: { allowed: boolean; constraint: string; maxAllowed: number } = {
    allowed: false,
    constraint: 'item_cap',
    maxAllowed: 50_000,
  }

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord())
    if (expr.startsWith(`${paths5.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('agent'),
          gnoAddress(clerk),
          array(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    if (expr.includes('CheckSpend(1, "agent",')) {
      return qeval(
        gnoBoolean(checkSpendVerdict.allowed),
        gnoNumber(90_000),
        gnoNumber(300_000),
        gnoNumber(checkSpendVerdict.maxAllowed),
        gnoNumber(checkSpendVerdict.allowed ? 0 : 90_000 - checkSpendVerdict.maxAllowed),
        gnoString(checkSpendVerdict.constraint),
        gnoNumber(50_000),
        gnoNumber(400_000),
        gnoNumber(300_000),
        gnoNumber(0),
        gnoNumber(300_000),
        gnoNumber(400_000),
        gnoNumber(0),
        gnoNumber(1_700_100),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Refusal: item_cap
  checkSpendVerdict = { allowed: false, constraint: 'item_cap', maxAllowed: 50_000 }
  const blockedItemCap = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'agent',
    recipient: payee,
    amount: '90000',
    holdBlocks: '40',
    proofDigest: digest,
    release: '5',
  })
  assert.equal(blockedItemCap.isError, true)
  assert.match(blockedItemCap.content[0].text, /Team "agent" cannot take 0\.09 GNOT right now \(item_cap: limit per request\)/)
  assert.match(blockedItemCap.content[0].text, /largest amount that fits is 0\.05 GNOT/)
  assert.match(blockedItemCap.content[0].text, /check_spend/)

  // Refusal: earmarked_elsewhere
  checkSpendVerdict = { allowed: false, constraint: 'earmarked_elsewhere', maxAllowed: 20_000 }
  const blockedEarmark = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'agent',
    recipient: payee,
    amount: '90000',
    holdBlocks: '40',
    proofDigest: digest,
    release: '5',
  })
  assert.equal(blockedEarmark.isError, true)
  assert.match(blockedEarmark.content[0].text, /earmarked_elsewhere: earmarked for other teams/)
  assert.match(blockedEarmark.content[0].text, /0\.02 GNOT/)

  // Refusal: reserve_floor
  checkSpendVerdict = { allowed: false, constraint: 'reserve_floor', maxAllowed: 10_000 }
  const blockedFloor = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'agent',
    recipient: payee,
    amount: '90000',
    holdBlocks: '40',
    proofDigest: digest,
    release: '5',
  })
  assert.equal(blockedFloor.isError, true)
  assert.match(blockedFloor.content[0].text, /reserve_floor: after emergency reserve/)
  assert.match(blockedFloor.content[0].text, /0\.01 GNOT/)

  // Success: CheckSpend allows
  checkSpendVerdict = { allowed: true, constraint: '', maxAllowed: 200_000 }
  const ok = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'agent',
    recipient: payee,
    amount: '90000',
    holdBlocks: '40',
    proofDigest: digest,
    memo: 'API credits',
    release: '5',
  })
  assert.equal(ok.isError, undefined)
  const data = ok.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(data.method, 'Propose')
  assert.deepEqual(data.args, ['1', 'agent', payee, '90000', '40', digest, 'API credits'])
  assert.ok(data.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(data.signUrl!).searchParams))
})

test('prepare_submit_request: release 2 uses local evaluatePolicySpend without CheckSpend RPC', async (t) => {
  const paths2 = realms('2')
  const digest = 'cd'.repeat(32)
  let fetchCount = 0

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    fetchCount++
    const expr = decodeQevalExpression(input)
    if (expr.includes('CheckSpend')) throw new Error('Release 2 must not call CheckSpend')
    if (expr === `${paths2.treasury}.GetProgram(1)`) {
      return qeval(v2ProgramRecord({ available: 500_000, itemCap: 200_000, periodCap: 250_000, used: 100_000 }))
    }
    if (expr.startsWith(`${paths2.maintenance}.func()`)) {
      return qeval(gnoAddress(clerk), gnoAddress(officer), gnoAddress(reviewer2), gnoAddress(sponsor))
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Period room is 250_000 - 100_000 = 150_000 (< itemCap 200_000)
  const blocked = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'maintenance',
    itemId: '1',
    recipient: payee,
    amount: '180000',
    holdBlocks: '50',
    proofDigest: digest,
    release: '2',
  })
  assert.equal(blocked.isError, true)
  assert.match(blocked.content[0].text, /period_cap: budget per period/)
  assert.match(blocked.content[0].text, /0\.15 GNOT/)

  const ok = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'maintenance',
    itemId: '1',
    recipient: payee,
    amount: '150000',
    holdBlocks: '50',
    proofDigest: digest,
    release: '2',
  })
  assert.equal(ok.isError, undefined)
  assert.equal((ok.structuredContent as { method: string }).method, 'SubmitMilestone')
  assert.ok(fetchCount > 0)
})

test('prepare_withdraw: refuses missing, non-approved, paid, and wrong-caller claims; enriches approved output', async (t) => {
  const paths5 = realms('5')
  const paths4 = realms('4')
  const commitment = 'ef'.repeat(32)

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord({ asset: 'grc20:usdc' }))
    if (expr === `${paths4.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
    // Item 1: reserved (not approved)
    if (expr === `${paths5.reimbursements}.GetExpense(1, "reimbursements", 1)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoString(''),
          v5ReservationRecord(1, 'reimbursements', 120_000, { status: 'reserved', paid: false }),
          gnoAddress(clerk),
          gnoNumber(0),
          gnoString(''),
        ),
      )
    }
    // Item 2: approved and already paid
    if (expr === `${paths5.reimbursements}.GetExpense(1, "reimbursements", 2)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoString('approved'),
          v5ReservationRecord(2, 'reimbursements', 120_000, { status: 'approved', paid: true }),
          gnoAddress(clerk),
          gnoNumber(0),
          gnoString(''),
        ),
      )
    }
    // Item 3: approved and unpaid
    if (expr === `${paths5.reimbursements}.GetExpense(1, "reimbursements", 3)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoString('approved'),
          v5ReservationRecord(3, 'reimbursements', 125_000, { recipient: payee, status: 'approved', paid: false }),
          gnoAddress(clerk),
          gnoNumber(0),
          gnoString(''),
        ),
      )
    }
    // Item 99: not found
    if (expr === `${paths5.reimbursements}.GetExpense(1, "reimbursements", 99)`) {
      return rpcError('expense not found')
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Missing item
  const missing = await handlePrepareWithdraw({ fund: '1', team: 'reimbursements', item: '99', release: '5' })
  assert.equal(missing.isError, true)
  assert.match(missing.content[0].text, /does not exist/i)

  // Non-approved item
  const pending = await handlePrepareWithdraw({ fund: '1', team: 'reimbursements', item: '1', release: '5' })
  assert.equal(pending.isError, true)
  assert.match(pending.content[0].text, /reserved, not approved/i)

  // Already paid item
  const paid = await handlePrepareWithdraw({ fund: '1', team: 'reimbursements', item: '2', release: '5' })
  assert.equal(paid.isError, true)
  assert.match(paid.content[0].text, /already been paid/i)

  // Wrong caller
  const wrongCaller = await handlePrepareWithdraw({
    fund: '1',
    team: 'reimbursements',
    item: '3',
    caller: officer,
    release: '5',
  })
  assert.equal(wrongCaller.isError, true)
  assert.match(wrongCaller.content[0].text, /payable only to its recipient/i)

  // Success with matching caller
  const ok = await handlePrepareWithdraw({
    fund: '1',
    team: 'reimbursements',
    item: '3',
    caller: payee,
    release: '5',
  })
  assert.equal(ok.isError, undefined)
  const data = ok.structuredContent as {
    method: string
    args: string[]
    amount: string
    recipient: string
    asset: string
    signUrl?: string
  }
  assert.equal(data.method, 'Withdraw')
  assert.deepEqual(data.args, ['1', 'reimbursements', '3'])
  assert.equal(data.amount, '125000')
  assert.equal(data.recipient, payee)
  assert.equal(data.asset, 'grc20:usdc')
  assert.match(ok.content[0].text, /125,000 grc20:usdc/)
  assert.ok(data.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(data.signUrl!).searchParams))

  // Sponsor refund path on release 4 skips item lookup
  const v4Refund = await handlePrepareWithdraw({ fund: '1', team: 'refund', item: '0', release: '4' })
  assert.equal(v4Refund.isError, undefined)
  assert.deepEqual((v4Refund.structuredContent as { args: string[] }).args, ['1', 'refund', '0'])
})

test('prepare_redeem: enforces bucket redeemability, early-exit open holds, and caller live stake with estimate', async (t) => {
  const paths5 = realms('5')
  let programRecord = v5ProgramRecord()
  let donorStakes: unknown[] = []
  let donorCalls = 0

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(programRecord)
    if (expr.includes('GetDonor(1,')) {
      donorCalls++
      return qeval(record(gnoAddress(sponsor), list(...donorStakes)))
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. General bucket on active fund -> refused, explains closed requirement
  const activeGeneral = await handlePrepareRedeem({ fund: '1', release: '5' })
  assert.equal(activeGeneral.isError, true)
  assert.match(activeGeneral.content[0].text, /not redeemable/i)
  assert.match(activeGeneral.content[0].text, /closed/i)

  // 2. Active non-retired earmark with no exit window -> refused, explains closed / retired / exit window
  const activeEarmark = await handlePrepareRedeem({ fund: '1', earmark: 'reimbursements', release: '5' })
  assert.equal(activeEarmark.isError, true)
  assert.match(activeEarmark.content[0].text, /closed/i)
  assert.match(activeEarmark.content[0].text, /retired/i)
  assert.match(activeEarmark.content[0].text, /exit window/i)

  // 3. Retired earmark with open holds (Reserved > 0) -> refused with early-exit open holds message
  programRecord = v5ProgramRecord({
    status: 'active',
    policies: [
      v5PolicyRecord('reimbursements', paths5.reimbursements, 500_000, 300_000, 0, {
        retired: true,
        earmark: { available: 200_000, reserved: 100_000, contributed: 300_000, donors: 1, redeemable: false },
      }),
    ],
  })
  const openHolds = await handlePrepareRedeem({ fund: '1', earmark: 'reimbursements', release: '5' })
  assert.equal(openHolds.isError, true)
  assert.match(openHolds.content[0].text, /open holds must finish before an early exit/i)

  // 4. Exit-window earmark with open holds -> also refused with early-exit open holds message
  programRecord = v5ProgramRecord({
    status: 'active',
    policies: [
      v5PolicyRecord('reimbursements', paths5.reimbursements, 500_000, 300_000, 0, {
        pendingCapsETA: 1_700_200,
        earmark: { available: 200_000, reserved: 50_000, contributed: 250_000, donors: 1, redeemable: false },
      }),
    ],
  })
  const exitWindowHolds = await handlePrepareRedeem({ fund: '1', earmark: 'reimbursements', release: '5' })
  assert.equal(exitWindowHolds.isError, true)
  assert.match(exitWindowHolds.content[0].text, /open holds must finish before an early exit/i)

  // 5. Redeemable retired earmark (no open holds), caller has no live stake -> refused
  programRecord = v5ProgramRecord({
    status: 'active',
    policies: [
      v5PolicyRecord('reimbursements', paths5.reimbursements, 500_000, 300_000, 0, {
        retired: true,
        earmark: { available: 200_000, reserved: 0, contributed: 300_000, donors: 1, redeemable: true },
      }),
    ],
  })
  donorStakes = []
  const noStake = await handlePrepareRedeem({
    fund: '1',
    earmark: 'reimbursements',
    caller: sponsor,
    release: '5',
  })
  assert.equal(noStake.isError, true)
  assert.match(noStake.content[0].text, /no live stake/i)

  // 6. Caller already redeemed (contributed = 0, redeemed > 0) -> refused
  donorStakes = [
    record(
      gnoString('reimbursements'),
      gnoNumber(0),
      gnoNumber(0),
      gnoNumber(0),
      gnoNumber(150_000),
      gnoBoolean(false),
    ),
  ]
  const alreadyRedeemed = await handlePrepareRedeem({
    fund: '1',
    earmark: 'reimbursements',
    caller: sponsor,
    release: '5',
  })
  assert.equal(alreadyRedeemed.isError, true)
  assert.match(alreadyRedeemed.content[0].text, /no live stake/i)

  // 7. Success with caller who has a live stake -> includes estimate
  donorStakes = [
    record(
      gnoString('reimbursements'),
      gnoNumber(150_000),
      gnoNumber(5_000),
      gnoNumber(100_000),
      gnoNumber(0),
      gnoBoolean(true),
    ),
  ]
  const okWithCaller = await handlePrepareRedeem({
    fund: '1',
    earmark: 'reimbursements',
    caller: sponsor,
    release: '5',
  })
  assert.equal(okWithCaller.isError, undefined)
  const data = okWithCaller.structuredContent as {
    method: string
    args: string[]
    earmark: string
    estimate: string
    signUrl?: string
  }
  assert.equal(data.method, 'Redeem')
  assert.deepEqual(data.args, ['1', 'reimbursements'])
  assert.equal(data.earmark, 'reimbursements')
  assert.equal(data.estimate, '100000')
  assert.match(okWithCaller.content[0].text, /0\.10 GNOT/)
  assert.ok(data.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(data.signUrl!).searchParams))

  // 8. Success without caller on closed general bucket -> skips GetDonor
  const callsBefore = donorCalls
  programRecord = v5ProgramRecord({
    status: 'closed',
    general: { available: 250_000, reserved: 0, contributed: 500_000, donors: 2, redeemable: true },
  })
  const okAnon = await handlePrepareRedeem({ fund: '1', release: '5' })
  assert.equal(okAnon.isError, undefined)
  assert.equal(donorCalls, callsBefore)
  assert.deepEqual((okAnon.structuredContent as { args: string[] }).args, ['1', ''])
})

test('prepare_review: release gates run before any Onyx reads', async (t) => {
  let fetchCalled = false
  t.mock.method(globalThis, 'fetch', async () => {
    fetchCalled = true
    throw new Error('fetch should not be called')
  })

  const partialV4 = await handlePrepareReview({
    fund: '1',
    team: 'reimbursements',
    item: '1',
    action: 'approve_partial',
    approvedAmount: '50000',
    reason: 'Trimmed',
    release: '4',
  })
  assert.equal(partialV4.isError, true)
  assert.match(partialV4.content[0].text, /release 5/i)
  assert.equal(fetchCalled, false)

  const vetoV2 = await handlePrepareReview({
    fund: '1',
    team: 'maintenance',
    item: '1',
    action: 'veto',
    reason: 'Bad',
    release: '2',
  })
  assert.equal(vetoV2.isError, true)
  assert.match(vetoV2.content[0].text, /release 3/i)
  assert.equal(fetchCalled, false)

  const settleV2 = await handlePrepareReview({
    fund: '1',
    team: 'maintenance',
    item: '1',
    action: 'settle',
    release: '2',
  })
  assert.equal(settleV2.isError, true)
  assert.match(settleV2.content[0].text, /release 3/i)
  assert.equal(fetchCalled, false)
})

test('prepare_review: caller eligibility and escalation Tier 3 partial approval rules', async (t) => {
  const paths5 = realms('5')
  const commitment = 'ef'.repeat(32)
  const height = 1_700_100

  let tier3FinanceVote = ''
  let tier3Votes = ['', '', '']
  let tier3Voters = ['', '', '']
  let tier3Recipient = payee
  let tier3FinanceVoter = ''

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(v5ProgramRecord({ height }), list(list(), list(), list(), list()))
    }
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord({ height }))
    if (expr.startsWith(`${paths5.escalation}.func()`)) {
      return qeval(
        record(
          gnoString('grants'),
          gnoAddress(clerk),
          gnoAddress(prevSponsor), // pettyApprover
          gnoAddress(officer), // financeOfficer
          list(gnoAddress(sponsor), gnoAddress(reviewer2), gnoAddress(payee)), // 3 tier 3 reviewers, quorum 2
          gnoInt(2),
        ),
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
        gnoAddress(''),
      )
    }
    if (expr.startsWith(`${paths5.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('agent'),
          gnoAddress(clerk),
          array(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    if (expr.includes('GetRequest(1, "grants", 4)')) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoInt(3),
          gnoNumber(250_000),
          gnoString(tier3FinanceVote),
          gnoNumber(0),
          gnoString(''),
          list(...tier3Votes.map(gnoString)),
          list(...tier3Voters.map(gnoAddress)),
          v5ReservationRecord(4, 'grants', 250_000, { recipient: tier3Recipient }),
        ),
        gnoAddress(clerk),
        gnoAddress(tier3FinanceVoter),
      )
    }
    if (expr === `${paths5.optimistic}.GetProposal(1, "agent", 2)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_090), // challengeEnd <= height -> settle open
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          v5ReservationRecord(2, 'agent', 100_000),
        ),
      )
    }
    if (expr === `${paths5.optimistic}.GetProposal(1, "agent", 3)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_150), // challengeEnd > height -> veto open
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          v5ReservationRecord(3, 'agent', 100_000),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Non-reviewer caller refused on Tier 3 escalation approve
  const outsiderApprove = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve',
    caller: prevSponsor, // petty approver is not a tier 3 reviewer
    release: '5',
  })
  assert.equal(outsiderApprove.isError, true)
  assert.match(outsiderApprove.content[0].text, /not the finance approver or a registered reviewer/i)

  // 2. Tier 3 reviewer (not finance officer) refused on approve_partial
  const reviewerPartial = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve_partial',
    approvedAmount: '180000',
    reason: 'Scope trim',
    caller: sponsor,
    release: '5',
  })
  assert.equal(reviewerPartial.isError, true)
  assert.match(reviewerPartial.content[0].text, /only the finance approver/i)

  // 3. Finance officer succeeds on Tier 3 approve_partial before voting
  const officerPartialOk = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve_partial',
    approvedAmount: '180000',
    reason: 'Scope trim',
    caller: officer,
    release: '5',
  })
  assert.equal(officerPartialOk.isError, undefined)
  const partialData = officerPartialOk.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(partialData.method, 'ReviewPartial')
  assert.deepEqual(partialData.args, ['1', 'grants', '4', commitment, '180000', 'Scope trim'])
  assert.ok(partialData.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(partialData.signUrl!).searchParams))

  // 4. Tier 3 approve_partial refused once finance officer already voted (both with caller and without caller)
  tier3FinanceVote = 'approved'
  tier3FinanceVoter = officer
  const officerPartialAgain = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve_partial',
    approvedAmount: '180000',
    reason: 'Scope trim',
    caller: officer,
    release: '5',
  })
  assert.equal(officerPartialAgain.isError, true)
  assert.match(officerPartialAgain.content[0].text, /finance approver already voted/i)

  const anonPartialAfterVote = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve_partial',
    approvedAmount: '180000',
    reason: 'Scope trim',
    release: '5',
  })
  assert.equal(anonPartialAfterVote.isError, true)
  assert.match(anonPartialAfterVote.content[0].text, /finance approver already voted/i)

  // 5. Already-voted reviewer refused on Tier 3 approve
  tier3FinanceVote = ''
  tier3FinanceVoter = ''
  tier3Votes = ['approved', '', '']
  tier3Voters = [sponsor, '', '']
  const doubleVote = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve',
    caller: sponsor,
    release: '5',
  })
  assert.equal(doubleVote.isError, true)
  assert.match(doubleVote.content[0].text, /already voted/i)

  // 6. Payee who is also a reviewer refused (3 reviewers, quorum 2 -> not deadlocked, specifically recipient conflict)
  tier3Votes = ['', '', '']
  tier3Voters = ['', '', '']
  tier3Recipient = sponsor
  const payeeReview = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve',
    caller: sponsor,
    release: '5',
  })
  assert.equal(payeeReview.isError, true)
  assert.match(payeeReview.content[0].text, /recipient cannot review/i)
  tier3Recipient = payee

  // 7. Non-guardian refused on optimistic veto, while any caller can settle once challenge window ended
  const nonGuardianVeto = await handlePrepareReview({
    fund: '1',
    team: 'agent',
    item: '3',
    action: 'veto',
    reason: 'Bad spend',
    caller: payee,
    release: '5',
  })
  assert.equal(nonGuardianVeto.isError, true)
  assert.match(nonGuardianVeto.content[0].text, /not a guardian/i)

  const anyoneSettle = await handlePrepareReview({
    fund: '1',
    team: 'agent',
    item: '2',
    action: 'settle',
    caller: payee,
    release: '5',
  })
  assert.equal(anyoneSettle.isError, undefined)
  assert.equal((anyoneSettle.structuredContent as { method: string }).method, 'Settle')
})

test('prepare_keeper execute_limits: refuses pending limits queued by a previous sponsor and allows current sponsor', async (t) => {
  const paths5 = realms('5')
  const height = 1_700_200
  let pendingBy = prevSponsor

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(v5ProgramRecord({ height, sponsorAddr: sponsor }), list(list(), list(), list(), list()))
    }
    if (expr === `${paths5.treasury}.GetProgram(1)`) {
      return qeval(v5ProgramRecord({ height, sponsorAddr: sponsor }))
    }
    if (expr.startsWith(`${paths5.escalation}.func()`)) {
      return qeval(
        record(
          gnoString('grants'),
          gnoAddress(clerk),
          gnoAddress(payee),
          gnoAddress(officer),
          list(gnoAddress(sponsor), gnoAddress(reviewer2)),
          gnoInt(2),
        ),
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(75_000), gnoNumber(250_000), gnoNumber(1_700_150)),
        gnoAddress(pendingBy),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Refused when pendingBy != current sponsor
  pendingBy = prevSponsor
  const stale = await handlePrepareKeeper({
    fund: '1',
    duty: 'execute_limits',
    team: 'grants',
    release: '5',
  })
  assert.equal(stale.isError, true)
  assert.match(stale.content[0].text, /previous sponsor/i)
  assert.match(stale.content[0].text, /only the current sponsor.*cancel/i)

  // Succeeds when pendingBy == current sponsor and ETA reached
  pendingBy = sponsor
  const ready = await handlePrepareKeeper({
    fund: '1',
    duty: 'execute_limits',
    team: 'grants',
    release: '5',
  })
  assert.equal(ready.isError, undefined)
  const data = ready.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(data.method, 'ExecuteLimits')
  assert.deepEqual(data.args, ['1', 'grants'])
  assert.ok(data.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(data.signUrl!).searchParams))
})
