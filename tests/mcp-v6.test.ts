import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { isRequestDeadlocked, resolveDeadlock } from '../lib/actions'
import { realms, type ItemDetails, type PolicyDetails, type Program, type Reservation } from '../lib/budget'
import { depositAddress, packageAddress } from '../lib/deposit'
import { linkProofDigest } from '../lib/evidence'
import { isItemDeadlocked } from '../lib/mcp/authority'
import { keeperTasks, runKeeperRound } from '../lib/mcp/keeper'
import { donorPayoutText, fundTag, handleGetAuthority, handleGetDepositAddress, handleGetNextActions, reviewWindowNote } from '../lib/mcp/read-tools'
import {
  handlePrepareApplyOpenGrant,
  handlePrepareCreateFund,
  handlePrepareDeposit,
  handlePrepareRegisterToken,
} from '../lib/mcp/write-tools'
import { parseSignBatchParams, parseSignParams } from '../lib/sign-link'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const reviewer1 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer3 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const applicant = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5'
const freshApplicant = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'

// Known-good chain vector for Fund 1, earmark "emergency" on deposit/v6
const VECTOR_REFUND_TO = 'g15yj279rungs8866wc2l2urjw6tedejywdpq8jq'
const VECTOR_DEPOSIT_REALM = 'gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6'
const VECTOR_DEPOSIT_ADDR = 'g1ut7zgakqd3mcva0jepvwpj6mj8etzz3rrst329'

const digest = 'a1'.repeat(32)
const commitment = 'b2'.repeat(32)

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

function qeval(...results: unknown[]) {
  return Response.json({
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(JSON.stringify({ results })).toString('base64'),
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

function decodeExpr(input: RequestInfo | URL): string {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url)
  const data = url.searchParams.get('data') ?? ''
  return Buffer.from(data.slice(2), 'hex').toString('utf8')
}

function ledgerRecord(funded: number, available: number, reserved: number, claimable: number, paid: number) {
  return record(gnoNumber(funded), gnoNumber(available), gnoNumber(reserved), gnoNumber(claimable), gnoNumber(paid))
}

function bucketRecord(earmark: string, available: number, contributed = available, donors = 1, redeemable = false) {
  return record(
    gnoString(earmark),
    ledgerRecord(contributed, available, 0, 0, Math.max(0, contributed - available)),
    gnoNumber(contributed),
    gnoInt(donors),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(redeemable),
  )
}

function v6PolicyRecord(
  lane: string,
  path: string,
  periodCap: number,
  itemCap: number,
  opts: { canBreach?: boolean; frozen?: boolean; retired?: boolean; pendingCapsETA?: number; earmarkAvailable?: number; redeemable?: boolean } = {},
) {
  return record(
    gnoString(lane),
    gnoString(path),
    gnoAddress(packageAddress(path)),
    gnoNumber(periodCap),
    gnoNumber(itemCap),
    gnoBoolean(Boolean(opts.canBreach)),
    gnoBoolean(true),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(opts.pendingCapsETA ?? 0),
    gnoBoolean(Boolean(opts.frozen)),
    gnoNumber(0),
    gnoBoolean(Boolean(opts.retired)),
    bucketRecord(lane, opts.earmarkAvailable ?? 200_000, opts.earmarkAvailable ?? 200_000, 1, Boolean(opts.redeemable)),
  )
}

function v6ProgramRecord(opts: {
  id?: number
  status?: string
  asset?: string
  height?: number
  policies?: unknown[]
} = {}) {
  const paths = realms('6')
  const asset = opts.asset ?? 'ugnot'
  const policies = opts.policies ?? [
    v6PolicyRecord('emergency', paths.optimistic, 400_000, 250_000, { canBreach: true }),
    v6PolicyRecord('grants', paths.openGrants, 500_000, 250_000),
    v6PolicyRecord('maintenance', paths.maintenance, 800_000, 400_000),
  ]
  return record(
    gnoNumber(opts.id ?? 1),
    gnoString('Release 6 Treasury'),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString(opts.status ?? 'active'),
    gnoString(asset),
    gnoString(asset === 'ugnot' ? 'GNOT' : 'WUGNOT'),
    gnoInt(6),
    gnoNumber(100_000),
    gnoNumber(20),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(opts.height ?? 1_800_100),
    gnoNumber(1_800_000),
    gnoNumber(1_810_000),
    gnoNumber(0),
    gnoNumber(10_000),
    gnoNumber(500),
    gnoNumber(400),
    gnoNumber(1),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    ledgerRecord(1_000_000, 700_000, 100_000, 0, 200_000),
    list(...policies),
    bucketRecord('', 400_000, 600_000, 1, opts.status === 'closed'),
    list(),
    gnoNumber(0),
  )
}

function v6ReservationRecord(
  id: number,
  lane: string,
  amount: number,
  opts: { recipient?: string; status?: string; deadline?: number; canExpire?: boolean } = {},
) {
  return record(
    gnoNumber(id),
    gnoString(lane),
    gnoAddress(opts.recipient ?? applicant),
    gnoNumber(amount),
    gnoString(opts.status ?? 'reserved'),
    gnoNumber(0),
    gnoNumber(opts.deadline ?? 1_800_400),
    gnoString(`Grant #${id}`),
    gnoBoolean(Boolean(opts.canExpire)),
    gnoBoolean(false),
    gnoNumber(amount),
    gnoNumber(amount),
    gnoNumber(0),
    gnoString(''),
  )
}

function depositViewRecord(opts: {
  address: string
  subpath: string
  asset?: string
  waiting?: number
  state?: string
  reason?: string
  contributed?: number
  redeemed?: number
  redeemable?: boolean
}) {
  return record(
    gnoAddress(opts.address),
    gnoString(opts.subpath),
    gnoString(opts.asset ?? 'ugnot'),
    gnoNumber(opts.waiting ?? 0),
    gnoString(opts.state ?? 'fund'),
    gnoString(opts.reason ?? ''),
    gnoNumber(opts.contributed ?? 0),
    gnoNumber(opts.redeemed ?? 0),
    gnoBoolean(Boolean(opts.redeemable)),
  )
}

test('get_deposit_address derives known-good chain vector and rejects bad refundTo, Earmarked realms, GRC20 funds, and releases < 6', async (t) => {
  const paths = realms('6')
  assert.equal(paths.deposit, VECTOR_DEPOSIT_REALM)

  let programAsset = 'ugnot'
  let depositRpcShouldFail = true
  let emergencyState = { state: 'fund', reason: '' }
  let fetchCount = 0

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    fetchCount++
    const expr = decodeExpr(input)
    if (expr.includes('GetProgram(1)')) return qeval(v6ProgramRecord({ asset: programAsset }))
    // Fund #9 does not exist: the treasury panics, as GetProgram does on chain.
    if (expr.includes('GetProgram(9)')) return rpcError('program not found')
    if (expr.includes('GetDeposit(1, "emergency"')) {
      if (depositRpcShouldFail) return rpcError('deposit view unavailable')
      return qeval(
        depositViewRecord({
          address: VECTOR_DEPOSIT_ADDR,
          subpath: `1/emergency.lane/${VECTOR_REFUND_TO}`,
          waiting: 500_000,
          contributed: 0,
          redeemable: false,
          ...emergencyState,
        }),
      )
    }
    if (expr.includes('GetDeposit(1, ""')) {
      return qeval(
        depositViewRecord({
          address: depositAddress('1', '', VECTOR_REFUND_TO, '6'),
          subpath: `1/general/${VECTOR_REFUND_TO}`,
        }),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Releases < 6 fail immediately with a clear error before any RPC fetch
  for (const rel of ['1', '2', '3', '4', '5']) {
    const res = await handleGetDepositAddress({
      fund: '1',
      earmark: 'emergency',
      refundTo: VECTOR_REFUND_TO,
      release: rel,
    })
    assert.equal(res.isError, true, `release ${rel} should be rejected`)
    assert.match(res.content[0].text, /require release 6/i)
  }
  assert.equal(fetchCount, 0)

  // 2. Rejects bad Gno addresses before any RPC fetch
  for (const badAddr of ['not-an-address', 'g1short', '']) {
    const res = await handleGetDepositAddress({
      fund: '1',
      earmark: 'emergency',
      refundTo: badAddr,
      release: '6',
    })
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /invalid Gno address/i)
  }
  assert.equal(fetchCount, 0)

  // 3. Rejects Earmarked realm addresses (deposit and treasury) as refundTo
  for (const realmAddr of [packageAddress(paths.deposit), packageAddress(paths.treasury)]) {
    const res = await handleGetDepositAddress({
      fund: '1',
      earmark: 'emergency',
      refundTo: realmAddr,
      release: '6',
    })
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /outside Earmarked/i)
  }
  assert.equal(fetchCount, 0)

  // 4. The off-chain derivation matches the chain's known-good vector, but without the deposit state read back
  //    the tool recommends nothing: no address to pay, no send command.
  assert.equal(depositAddress('1', 'emergency', VECTOR_REFUND_TO, '6'), VECTOR_DEPOSIT_ADDR)
  depositRpcShouldFail = true
  const unread = await handleGetDepositAddress({
    fund: '1',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(unread.isError, true)
  assert.match(unread.content[0].text, /could not be read on Onyx testnet/)
  assert.equal(unread.structuredContent, undefined)

  // 4b. A fund that does not exist gets no deposit address: coins sent for it could not be swept or returned.
  const missing = await handleGetDepositAddress({ fund: '9', refundTo: VECTOR_REFUND_TO, release: '6' })
  assert.equal(missing.isError, true)
  assert.match(missing.content[0].text, /Fund #9 could not be read/)
  assert.match(missing.content[0].text, /cannot be swept or returned/)

  depositRpcShouldFail = false
  const offChain = await handleGetDepositAddress({
    fund: '1',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(offChain.isError, undefined)
  const offChainData = offChain.structuredContent as {
    release: string
    fund: string
    earmark: string
    refundTo: string
    asset: string
    depositAddress: string
    subpath: string
    depositRealm: string
    gnokeySendCommand: string
    explorerUrl: string
  }
  assert.equal(offChainData.release, '6')
  assert.equal(offChainData.fund, '1')
  assert.equal(offChainData.earmark, 'emergency')
  assert.equal(offChainData.refundTo, VECTOR_REFUND_TO)
  assert.equal(offChainData.asset, 'ugnot')
  assert.equal(offChainData.depositRealm, VECTOR_DEPOSIT_REALM)
  assert.equal(offChainData.subpath, `1/emergency.lane/${VECTOR_REFUND_TO}`)
  assert.equal(offChainData.depositAddress, VECTOR_DEPOSIT_ADDR)
  assert.match(offChainData.gnokeySendCommand, new RegExp(`-to ${VECTOR_DEPOSIT_ADDR}`))
  assert.match(offChainData.gnokeySendCommand, / -gas-fee 10000ugnot /)
  assert.match(offChain.content[0].text, /pays a 0\.01 GNOT fee/)
  assert.equal(
    offChainData.explorerUrl,
    `https://onyx.testnets.gno.land${VECTOR_DEPOSIT_REALM.slice('gno.land'.length)}:1/emergency/${VECTOR_REFUND_TO}`,
  )

  // 5. Same known-good vector enriched with on-chain GetDeposit state
  depositRpcShouldFail = false
  const withDeposit = await handleGetDepositAddress({
    fund: '1',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(withDeposit.isError, undefined)
  const withDepositData = withDeposit.structuredContent as {
    depositAddress: string
    deposit?: { state: string; waiting: string }
  }
  assert.equal(withDepositData.depositAddress, VECTOR_DEPOSIT_ADDR)
  assert.equal(withDepositData.deposit?.state, 'fund')
  assert.equal(withDepositData.deposit?.waiting, '500000')
  assert.match(withDeposit.content[0].text, /Status: fund/)

  // 5a. A bucket that will never take deposits again gets no send command; one that waits says so.
  emergencyState = { state: 'refund', reason: 'the fund is closed' }
  const closed = await handleGetDepositAddress({ fund: '1', earmark: 'emergency', refundTo: VECTOR_REFUND_TO, release: '6' })
  assert.equal(closed.isError, true)
  assert.match(closed.content[0].text, /no longer takes deposits on Onyx testnet \(release 6\): the fund is closed/)
  assert.match(closed.content[0].text, /Do not send coins/)
  emergencyState = { state: 'wait', reason: 'a limit change is pending' }
  const waiting = await handleGetDepositAddress({ fund: '1', earmark: 'emergency', refundTo: VECTOR_REFUND_TO, release: '6' })
  assert.equal(waiting.isError, undefined)
  assert.match(waiting.content[0].text, /does not take deposits right now \(a limit change is pending\)/)
  emergencyState = { state: 'fund', reason: '' }

  // 5b. General bucket (omitted earmark) uses subpath "<id>/general/<refundTo>"
  const general = await handleGetDepositAddress({
    fund: '1',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(general.isError, undefined)
  const generalData = general.structuredContent as { earmark: string; subpath: string; depositAddress: string }
  assert.equal(generalData.earmark, 'general')
  assert.equal(generalData.subpath, `1/general/${VECTOR_REFUND_TO}`)
  assert.notEqual(generalData.depositAddress, VECTOR_DEPOSIT_ADDR)

  // 6. Unknown earmark team on native fund is refused
  const badTeam = await handleGetDepositAddress({
    fund: '1',
    earmark: 'nonexistent',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(badTeam.isError, true)
  assert.match(badTeam.content[0].text, /does not exist/i)

  // 7. GRC20 token fund is refused with clear error
  programAsset = 'grc20:wugnot'
  const tokenFund = await handleGetDepositAddress({
    fund: '1',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(tokenFund.isError, true)
  assert.match(tokenFund.content[0].text, /GRC20 token/i)
  assert.match(tokenFund.content[0].text, /native bank coins/i)
})

test('prepare_deposit builds sweep, return, and rescue with round-tripping release 6 signUrls and refuses invalid combos', async (t) => {
  const paths = realms('6')
  let programAsset = 'ugnot'
  let programStatus = 'active'
  let depositState: {
    waiting: number
    state: string
    reason: string
    contributed: number
    redeemed: number
    redeemable: boolean
  } = {
    waiting: 300_000,
    state: 'fund',
    reason: '',
    contributed: 200_000,
    redeemed: 0,
    redeemable: false,
  }

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('GetProgram(1)')) {
      return qeval(v6ProgramRecord({ asset: programAsset, status: programStatus }))
    }
    if (expr.includes('GetDeposit(1, "emergency"')) {
      return qeval(
        depositViewRecord({
          address: VECTOR_DEPOSIT_ADDR,
          subpath: `1/emergency.lane/${VECTOR_REFUND_TO}`,
          asset: programAsset,
          ...depositState,
        }),
      )
    }
    if (expr.includes('GetDeposit(1, ""')) {
      return qeval(
        depositViewRecord({
          address: VECTOR_DEPOSIT_ADDR,
          subpath: `1/general/${VECTOR_REFUND_TO}`,
          asset: programAsset,
          ...depositState,
        }),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. sweep succeeds when waiting > 0 and signUrl round-trips via parseSignParams
  const sweep = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(sweep.isError, undefined)
  const sweepData = sweep.structuredContent as {
    realm: string
    method: string
    args: string[]
    depositAddress: string
    signUrl?: string
  }
  assert.equal(sweepData.realm, paths.deposit)
  assert.equal(sweepData.method, 'Sweep')
  assert.deepEqual(sweepData.args, ['1', 'emergency', VECTOR_REFUND_TO])
  assert.equal(sweepData.depositAddress, VECTOR_DEPOSIT_ADDR)
  assert.ok(sweepData.signUrl)
  const parsedSweep = parseSignParams(new URL(sweepData.signUrl!).searchParams)
  assert.equal(parsedSweep.call.release, '6')
  assert.equal(parsedSweep.call.realm, paths.deposit)
  assert.equal(parsedSweep.call.method, 'Sweep')
  assert.deepEqual(parsedSweep.call.args, ['1', 'emergency', VECTOR_REFUND_TO])

  // sweep refused when waiting === 0
  depositState = { ...depositState, waiting: 0 }
  const emptySweep = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(emptySweep.isError, true)
  assert.match(emptySweep.content[0].text, /No ugnot is waiting/i)

  // sweep refused while the bucket waits (deposit.Sweep panics on stateWait), with the chain's reason
  depositState = { ...depositState, waiting: 300_000, state: 'wait', reason: 'cap change queued' }
  const waitingSweep = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(waitingSweep.isError, true)
  assert.match(waitingSweep.content[0].text, /cannot be swept .* yet: cap change queued/i)

  // 2. return refused before close (redeemable: false while fund is active)
  depositState = { waiting: 0, state: 'fund', reason: 'fund is still active', contributed: 200_000, redeemed: 0, redeemable: false }
  const earlyReturn = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(earlyReturn.isError, true)
  assert.match(earlyReturn.content[0].text, /not redeemable right now/i)

  // return refused when contributed === 0 even if bucket is redeemable
  programStatus = 'closed'
  depositState = { waiting: 0, state: 'refund', reason: 'fund closed', contributed: 0, redeemed: 200_000, redeemable: true }
  const noStakeReturn = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(noStakeReturn.isError, true)
  assert.match(noStakeReturn.content[0].text, /no live stake left/i)

  // return succeeds when closed/redeemable with live stake, and signUrl round-trips
  depositState = { waiting: 0, state: 'refund', reason: 'fund closed', contributed: 200_000, redeemed: 0, redeemable: true }
  const okReturn = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: '',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(okReturn.isError, undefined)
  const retData = okReturn.structuredContent as { realm: string; method: string; args: string[]; signUrl?: string }
  assert.equal(retData.realm, paths.deposit)
  assert.equal(retData.method, 'Return')
  assert.deepEqual(retData.args, ['1', '', VECTOR_REFUND_TO])
  assert.ok(retData.signUrl)
  const parsedReturn = parseSignParams(new URL(retData.signUrl!).searchParams)
  assert.equal(parsedReturn.call.release, '6')
  assert.equal(parsedReturn.call.realm, paths.deposit)
  assert.equal(parsedReturn.call.method, 'Return')
  assert.deepEqual(parsedReturn.call.args, ['1', '', VECTOR_REFUND_TO])

  // 3. rescue succeeds for a stray native bank coin and signUrl round-trips
  programStatus = 'active'
  const okRescue = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    denom: 'uatom',
    release: '6',
  })
  assert.equal(okRescue.isError, undefined)
  const rescueData = okRescue.structuredContent as { realm: string; method: string; args: string[]; signUrl?: string }
  assert.equal(rescueData.realm, paths.deposit)
  assert.equal(rescueData.method, 'Rescue')
  assert.deepEqual(rescueData.args, ['1', 'emergency', VECTOR_REFUND_TO, 'uatom'])
  assert.ok(rescueData.signUrl)
  const parsedRescue = parseSignParams(new URL(rescueData.signUrl!).searchParams)
  assert.equal(parsedRescue.call.release, '6')
  assert.equal(parsedRescue.call.realm, paths.deposit)
  assert.equal(parsedRescue.call.method, 'Rescue')
  assert.deepEqual(parsedRescue.call.args, ['1', 'emergency', VECTOR_REFUND_TO, 'uatom'])

  // rescue refuses missing denom, GRC20 denom, and the fund's own asset
  const missingDenom = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(missingDenom.isError, true)
  assert.match(missingDenom.content[0].text, /valid native bank coin denom/i)

  const tokenDenom = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    denom: 'grc20:wugnot',
    release: '6',
  })
  assert.equal(tokenDenom.isError, true)
  assert.match(tokenDenom.content[0].text, /valid native bank coin denom/i)

  const ownAsset = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    denom: 'ugnot',
    release: '6',
  })
  assert.equal(ownAsset.isError, true)
  assert.match(ownAsset.content[0].text, /Cannot rescue the fund's own coin \(ugnot\)/i)

  // 4. Guards: release < 6, Earmarked refundTo, and GRC20 fund
  const v5Deposit = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '5',
  })
  assert.equal(v5Deposit.isError, true)
  assert.match(v5Deposit.content[0].text, /require release 6/i)

  const selfRefund = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: packageAddress(paths.deposit),
    release: '6',
  })
  assert.equal(selfRefund.isError, true)
  assert.match(selfRefund.content[0].text, /outside Earmarked/i)

  programAsset = 'grc20:wugnot'
  const tokenFund = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(tokenFund.isError, true)
  assert.match(tokenFund.content[0].text, /GRC20 token/i)
})

test('prepare_apply_open_grant builds Apply with caller as applicant and enforces item cap, duplicate open application, and policy kind', async (t) => {
  const paths = realms('6')
  let openApps = [1]
  const committeeReviewers = [reviewer1, reviewer2]
  const committeeQuorum = 2
  const committeeMaxOpen = 5

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    const spendMatch = /CheckSpend\(1, "grants", (\d+)\)/.exec(expr)
    if (spendMatch) {
      const requested = Number(spendMatch[1])
      const itemCap = 250_000
      const allowed = requested <= itemCap
      return qeval(
        gnoBoolean(allowed),
        gnoNumber(requested),
        gnoNumber(600_000),
        gnoNumber(itemCap),
        gnoNumber(allowed ? 0 : requested - itemCap),
        gnoString(allowed ? '' : 'item_cap'),
        gnoNumber(itemCap),
        gnoNumber(500_000),
        gnoNumber(600_000),
        gnoNumber(200_000),
        gnoNumber(400_000),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(1_800_100),
      )
    }
    if (expr.includes('GetProgram(1)')) return qeval(v6ProgramRecord())
    if (expr.includes('GetCommittee(1, "grants")')) {
      return qeval(
        record(
          gnoString('grants'),
          list(...committeeReviewers.map(gnoAddress)),
          gnoInt(committeeQuorum),
          gnoInt(committeeMaxOpen),
          gnoNumber(300),
        ),
        list(...openApps.map((id) => gnoNumber(id))),
      )
    }
    if (expr.startsWith(`${paths.maintenance}.func()`)) {
      return qeval(
        record(
          gnoString('maintenance'),
          gnoAddress(clerk),
          list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
          gnoInt(2),
        ),
      )
    }
    if (expr.startsWith(`${paths.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('emergency'),
          gnoAddress(clerk),
          array(gnoAddress(reviewer1), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    if (expr.includes(`OpenApplicationOf(1, "grants", address("${applicant}"))`)) {
      return qeval(gnoNumber(7))
    }
    if (expr.includes('OpenApplicationOf(1, "grants"')) {
      return qeval(gnoNumber(0))
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Builds Apply with caller as applicant (no recipient arg; signer=caller in signUrl)
  const ok = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '120000',
    holdBlocks: '200',
    proofDigest: digest,
    memo: 'Build Onyx docs plugin',
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(ok.isError, undefined, ok.content[0]?.text)
  const okData = ok.structuredContent as {
    realm: string
    method: string
    args: string[]
    policyKind: string
    signUrl?: string
  }
  assert.equal(okData.realm, paths.openGrants)
  assert.equal(okData.method, 'Apply')
  assert.deepEqual(okData.args, ['1', 'grants', '120000', '200', digest, 'Build Onyx docs plugin'])
  assert.equal(okData.policyKind, 'open_grants')
  assert.match(ok.content[0].text, /Caller becomes the applicant and payee/i)
  assert.ok(okData.signUrl)
  const parsed = parseSignParams(new URL(okData.signUrl!).searchParams)
  assert.equal(parsed.call.release, '6')
  assert.equal(parsed.call.realm, paths.openGrants)
  assert.equal(parsed.call.method, 'Apply')
  assert.deepEqual(parsed.call.args, okData.args)
  assert.equal(parsed.signer, freshApplicant)

  // 1b. A public link becomes both the memo and the evidence, with no secret code
  const viaLink = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '120000',
    holdBlocks: '200',
    link: 'https://github.com/you/onyx-docs-plugin/issues/3',
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(viaLink.isError, undefined, viaLink.content[0]?.text)
  const linkArgs = (viaLink.structuredContent as { args: string[] }).args
  assert.equal(linkArgs[4], await linkProofDigest('https://github.com/you/onyx-docs-plugin/issues/3'))
  assert.equal(linkArgs[5], 'https://github.com/you/onyx-docs-plugin/issues/3')
  const bothEvidence = await handlePrepareApplyOpenGrant({
    fund: '1', team: 'grants', amount: '120000', holdBlocks: '200',
    link: 'https://github.com/you/onyx-docs-plugin/issues/3', proofDigest: digest, release: '6', caller: freshApplicant,
  })
  assert.equal(bothEvidence.isError, true)
  assert.match(bothEvidence.content[0].text, /exactly one of link/)
  const longLink = await handlePrepareApplyOpenGrant({
    fund: '1', team: 'grants', amount: '120000', holdBlocks: '200',
    link: `https://example.com/${'x'.repeat(90)}`, release: '6', caller: freshApplicant,
  })
  assert.equal(longLink.isError, true)
  assert.match(longLink.content[0].text, /at most 80 characters/)

  // 2. Refuses an amount over the team's item cap via CheckSpend preflight
  const overCap = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '300000',
    holdBlocks: '200',
    proofDigest: digest,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(overCap.isError, true)
  assert.match(overCap.content[0].text, /item_cap: limit per request/i)
  assert.match(overCap.content[0].text, /0\.25 GNOT/)

  // 3. Refuses an applicant who already has an open application
  const duplicate = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '120000',
    holdBlocks: '200',
    proofDigest: digest,
    release: '6',
    caller: applicant,
  })
  assert.equal(duplicate.isError, true)
  assert.match(duplicate.content[0].text, /already has open application #7/i)

  // 4. Refuses a reviewer whose application would drop eligible reviewers below quorum
  const reviewerSelfConflict = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '120000',
    holdBlocks: '200',
    proofDigest: digest,
    release: '6',
    caller: reviewer1,
  })
  assert.equal(reviewerSelfConflict.isError, true)
  assert.match(reviewerSelfConflict.content[0].text, /fewer than quorum/i)

  // 5. Refuses when lane reached maxOpen applications
  openApps = [1, 2, 3, 4, 5]
  const atMaxOpen = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '120000',
    holdBlocks: '200',
    proofDigest: digest,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(atMaxOpen.isError, true)
  assert.match(atMaxOpen.content[0].text, /5\/5 open applications/i)
  openApps = [1]

  // 6. Refuses non-open_grants teams (maintenance and optimistic)
  const maintTeam = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'maintenance',
    amount: '100000',
    holdBlocks: '100',
    proofDigest: digest,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(maintTeam.isError, true)
  assert.match(maintTeam.content[0].text, /not an open grants team/i)
  assert.match(maintTeam.content[0].text, /prepare_submit_request/)

  const optTeam = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'emergency',
    amount: '100000',
    holdBlocks: '100',
    proofDigest: digest,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(optTeam.isError, true)
  assert.match(optTeam.content[0].text, /not an open grants team/i)

  // 7. Refuses release < 6
  const v5Apply = await handlePrepareApplyOpenGrant({
    fund: '1',
    team: 'grants',
    amount: '100000',
    holdBlocks: '100',
    proofDigest: digest,
    release: '5',
    caller: freshApplicant,
  })
  assert.equal(v5Apply.isError, true)
  assert.match(v5Apply.content[0].text, /require release 6/i)
})

test('prepare_register_token builds RegisterFromRegistry with round-tripping v6 signUrl and refuses malformed keys and releases < 6', async () => {
  const paths = realms('6')
  const regKey = 'gno.land/r/gnoland/wugnot.wugnot'

  // 1. Valid key builds RegisterFromRegistry(regKey) with round-tripping signUrl
  const ok = await handlePrepareRegisterToken({
    regKey: `  ${regKey}  `,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(ok.isError, undefined, ok.content[0]?.text)
  const data = ok.structuredContent as {
    release: string
    realm: string
    method: string
    args: string[]
    regKey: string
    registry: string
    gnokeyCommand: string
    txlinkUrl: string
    signUrl?: string
  }
  assert.equal(data.release, '6')
  assert.equal(data.realm, paths.treasury)
  assert.equal(data.method, 'RegisterFromRegistry')
  assert.deepEqual(data.args, [regKey])
  assert.equal(data.regKey, regKey)
  assert.equal(data.registry, 'gno.land/r/nt/grc20reg/v0')
  assert.match(data.gnokeyCommand, /-func RegisterFromRegistry/)
  assert.match(data.txlinkUrl, /func=RegisterFromRegistry/)
  assert.ok(data.signUrl)
  const parsed = parseSignParams(new URL(data.signUrl!).searchParams)
  assert.equal(parsed.call.release, '6')
  assert.equal(parsed.call.realm, paths.treasury)
  assert.equal(parsed.call.method, 'RegisterFromRegistry')
  assert.deepEqual(parsed.call.args, [regKey])
  assert.equal(parsed.signer, freshApplicant)

  // 2. Refuses malformed registry keys
  for (const badKey of [
    '',
    '   ',
    'wugnot',
    'gnoland/wugnot',
    'gno.land/r/gnoland/wugnot .wugnot',
    'gno.land/r/gnoland/wugnot.wugnot;rm',
    'gno.land/r/gnoland/wugnot.wugnot?x=1',
    // Longer than the sign page accepts, so it could never get a sign link.
    `gno.land/r/${'a'.repeat(250)}.tok`,
  ]) {
    const res = await handlePrepareRegisterToken({ regKey: badKey, release: '6' })
    assert.equal(res.isError, true, `expected malformed key "${badKey}" to fail`)
    assert.match(res.content[0].text, /valid grc20reg token key/i)
  }

  // 3. Refuses releases < 6
  for (const rel of ['5', '4']) {
    const res = await handlePrepareRegisterToken({ regKey, release: rel })
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /requires release 6/i)
  }
})

test('keeper detects open_grants application in quorum deadlock and produces ResolveDeadlock duty for anyone', async (t) => {
  const paths = realms('6')

  // 1. Pure deadlock predicates: split vote on 2-of-2 and reviewer-applicant exclusion on 2-of-3
  const twoOfTwoRoles: PolicyDetails = {
    kind: 'open_grants',
    submitter: '',
    reviewers: [reviewer1, reviewer2],
    quorum: 2,
    maxOpen: 5,
    maxHoldBlocks: '300',
  }
  const deadlockedDetails: ItemDetails & { reservation: Reservation } = {
    evidence: commitment,
    applicant,
    votes: ['approved', 'rejected'],
    voters: [reviewer1, reviewer2],
    reservation: {
      id: '1',
      lane: 'grants',
      recipient: applicant,
      amount: '100000',
      status: 'reserved',
      period: '0',
      deadline: '1800400',
      memo: 'Grant #1',
      canExpire: false,
      paid: false,
    },
  }
  const openDetails: ItemDetails & { reservation: Reservation } = {
    evidence: commitment,
    applicant: freshApplicant,
    votes: ['approved', ''],
    voters: [reviewer1, ''],
    reservation: {
      ...deadlockedDetails.reservation,
      id: '2',
      recipient: freshApplicant,
    },
  }

  assert.equal(isRequestDeadlocked('open_grants', twoOfTwoRoles, deadlockedDetails, applicant), true)
  assert.equal(isItemDeadlocked('open_grants', twoOfTwoRoles, deadlockedDetails), true)
  assert.equal(isRequestDeadlocked('open_grants', twoOfTwoRoles, openDetails, freshApplicant), false)
  assert.equal(isItemDeadlocked('open_grants', twoOfTwoRoles, openDetails), false)

  // 3 reviewers, quorum 2, reviewer3 is the applicant -> only reviewer1 & reviewer2 are eligible -> 1-1 split is deadlocked
  const threeRolesWithApplicant: PolicyDetails = {
    ...twoOfTwoRoles,
    reviewers: [reviewer1, reviewer2, reviewer3],
  }
  const applicantIsReviewerDetails: ItemDetails & { reservation: Reservation } = {
    ...deadlockedDetails,
    applicant: reviewer3,
    votes: ['approved', 'rejected', ''],
    voters: [reviewer1, reviewer2, ''],
    reservation: { ...deadlockedDetails.reservation, recipient: reviewer3 },
  }
  assert.equal(isRequestDeadlocked('open_grants', threeRolesWithApplicant, applicantIsReviewerDetails, reviewer3), true)
  assert.equal(isItemDeadlocked('open_grants', threeRolesWithApplicant, applicantIsReviewerDetails), true)

  // Action builder matches ResolveDeadlock(programID, lane, itemID) on open_grants/v6
  const sampleProgram = {
    id: '1',
    release: '6',
    sponsor,
    status: 'active',
    startHeight: '1800000',
    issueEndHeight: '1810000',
    periodBlocks: '500',
    maxHoldBlocks: '400',
    period: '0',
    activeReservations: '2',
    balance: { funded: '1000000', available: '700000', reserved: '200000', claimable: '0', paid: '100000' },
    policies: {
      grants: {
        lane: 'grants',
        path: paths.openGrants,
        registered: true,
        periodCap: '500000',
        itemCap: '250000',
        used: '200000',
      },
    },
  } as unknown as Program
  const dlCall = resolveDeadlock(sampleProgram, deadlockedDetails.reservation, 'open_grants').prepare([])
  assert.equal(dlCall.realm, paths.openGrants)
  assert.equal(dlCall.method, 'ResolveDeadlock')
  assert.deepEqual(dlCall.args, ['1', 'grants', '1'])

  // 2. End-to-end: get_next_actions (anonymous) -> keeperTasks -> runKeeperRound
  const grantsOnlyProgram = () =>
    v6ProgramRecord({
      policies: [v6PolicyRecord('grants', paths.openGrants, 500_000, 250_000)],
    })

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('[][]ReservationView')) {
      return qeval(
        grantsOnlyProgram(),
        list(
          list(
            v6ReservationRecord(1, 'grants', 100_000, { recipient: applicant }),
            v6ReservationRecord(2, 'grants', 80_000, { recipient: freshApplicant }),
          ),
        ),
      )
    }
    if (expr.includes('GetProgram(1)')) return qeval(grantsOnlyProgram())
    if (expr.includes('GetCommittee(1, "grants")')) {
      return qeval(
        record(
          gnoString('grants'),
          list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
          gnoInt(2),
          gnoInt(5),
          gnoNumber(300),
        ),
        list(gnoNumber(1), gnoNumber(2)),
      )
    }
    if (expr.includes('GetApplication(1, "grants", 1)')) {
      // Deadlocked: 1 approve + 1 reject with quorum 2 of 2
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoAddress(applicant),
          list(gnoString('approved'), gnoString('rejected')),
          list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
          list(gnoNumber(100_000), gnoNumber(0)),
          list(gnoString(''), gnoString('Out of scope')),
          v6ReservationRecord(1, 'grants', 100_000, { recipient: applicant }),
        ),
      )
    }
    if (expr.includes('GetApplication(1, "grants", 2)')) {
      // Not deadlocked: 1 approve, 1 remaining
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoAddress(freshApplicant),
          list(gnoString('approved'), gnoString('')),
          list(gnoAddress(reviewer1), gnoAddress('')),
          list(gnoNumber(80_000), gnoNumber(0)),
          list(gnoString(''), gnoString('')),
          v6ReservationRecord(2, 'grants', 80_000, { recipient: freshApplicant }),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // get_next_actions without an address returns ResolveDeadlock for #1 (who: 'anyone') and skips non-deadlocked #2
  const next = await handleGetNextActions({ fund: '1', release: '6' })
  assert.equal(next.isError, undefined)
  const nextData = next.structuredContent as {
    actions: Parameters<typeof keeperTasks>[1]
    waitingByRole: Record<string, number>
  }
  assert.equal(nextData.actions.length, 1)
  const [duty] = nextData.actions
  assert.equal(duty.kind, 'resolve_deadlock')
  assert.equal(duty.duty, 'resolve_deadlock')
  assert.equal(duty.who, 'anyone')
  assert.equal(duty.team, 'grants')
  assert.equal(duty.item, '1')
  assert.equal(duty.call.realm, paths.openGrants)
  assert.equal(duty.call.method, 'ResolveDeadlock')
  assert.deepEqual(duty.call.args, ['1', 'grants', '1'])
  assert.ok(duty.call.signUrl)
  const parsedDl = parseSignParams(new URL(duty.call.signUrl!).searchParams)
  assert.equal(parsedDl.call.release, '6')
  assert.equal(parsedDl.call.realm, paths.openGrants)
  assert.equal(parsedDl.call.method, 'ResolveDeadlock')
  assert.deepEqual(parsedDl.call.args, ['1', 'grants', '1'])
  // Item #2 is still waiting on the review committee
  assert.equal(nextData.waitingByRole['Review committee'], 1)

  // keeperTasks selects the permissionless ResolveDeadlock duty
  const tasks = keeperTasks('1', nextData.actions)
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].call.realm, paths.openGrants)
  assert.equal(tasks[0].call.method, 'ResolveDeadlock')
  assert.deepEqual(tasks[0].call.args, ['1', 'grants', '1'])

  // runKeeperRound simulates ResolveDeadlock with the configured signer
  const dir = await mkdtemp(join(tmpdir(), 'earmarked-keeper-v6-'))
  const passFile = join(dir, 'pass.txt')
  await writeFile(passFile, 'keeper-pass\n', 'utf8')
  const runnerCalls: { bin: string; args: string[] }[] = []
  t.mock.method(process.stdout, 'write', () => true)
  try {
    await runKeeperRound(
      { funds: ['1'], release: '6', releaseGiven: true, broadcast: false },
      {
        agentKey: 'keeper-session',
        agentMaster: 'keeper-master',
        passwordFile: passFile,
        runner: async (bin, args) => {
          runnerCalls.push({ bin, args })
          return { exitCode: 0, stdout: 'GAS USED: 90000', stderr: '' }
        },
      },
    )
    assert.equal(runnerCalls.length, 1)
    assert.equal(runnerCalls[0].args[runnerCalls[0].args.indexOf('-pkgpath') + 1], paths.openGrants)
    assert.equal(runnerCalls[0].args[runnerCalls[0].args.indexOf('-func') + 1], 'ResolveDeadlock')
    assert.deepEqual(runnerCalls[0].args.slice(-3), ['-master', 'keeper-master', 'keeper-session'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('get_authority ignores expired open_grants holds when checking hasOpenApplication', async (t) => {
  const paths = realms('6')
  const currentHeight = 1_800_500
  let reservationOpts: { deadline: number; canExpire: boolean } = { deadline: 1_800_400, canExpire: true }

  const grantsOnlyProgram = () =>
    v6ProgramRecord({
      height: currentHeight,
      policies: [v6PolicyRecord('grants', paths.openGrants, 500_000, 250_000)],
    })

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('[][]ReservationView')) {
      return qeval(
        grantsOnlyProgram(),
        list(list(v6ReservationRecord(1, 'grants', 100_000, { recipient: applicant, ...reservationOpts }))),
      )
    }
    if (expr.includes('GetProgram(1)')) return qeval(grantsOnlyProgram())
    if (expr.includes('GetCommittee(1, "grants")')) {
      return qeval(
        record(
          gnoString('grants'),
          list(gnoAddress(reviewer1), gnoAddress(reviewer2)),
          gnoInt(2),
          gnoInt(5),
          gnoNumber(300),
        ),
        list(),
      )
    }
    if (expr.includes('GetDonor(1,')) {
      return qeval(record(gnoAddress(applicant), list()))
    }
    if (expr.includes('CheckSpend(1, "grants"')) {
      return qeval(
        gnoBoolean(true),
        gnoNumber(250_000),
        gnoNumber(600_000),
        gnoNumber(250_000),
        gnoNumber(0),
        gnoString(''),
        gnoNumber(250_000),
        gnoNumber(500_000),
        gnoNumber(600_000),
        gnoNumber(200_000),
        gnoNumber(400_000),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(currentHeight),
      )
    }
    if (expr.includes('GetApplication(1, "grants", 1)')) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoAddress(applicant),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          list(gnoNumber(0), gnoNumber(0)),
          list(gnoString(''), gnoString('')),
          v6ReservationRecord(1, 'grants', 100_000, { recipient: applicant, ...reservationOpts }),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  type AuthTeam = { team: string; submitAllowance?: { allowedNow: boolean; reason: string } }

  // 1. Expired hold flagged by canExpire: true does not block a new application
  reservationOpts = { deadline: 1_800_400, canExpire: true }
  const withCanExpire = await handleGetAuthority({ fund: '1', address: applicant, release: '6' })
  assert.equal(withCanExpire.isError, undefined, withCanExpire.content[0]?.text)
  const canExpireTeam = (withCanExpire.structuredContent as { teams: AuthTeam[] }).teams[0]
  assert.equal(canExpireTeam.submitAllowance?.allowedNow, true)

  // 2. Overdue hold (height >= deadline, even if canExpire flag is false) does not block a new application
  reservationOpts = { deadline: currentHeight, canExpire: false }
  const withPassedDeadline = await handleGetAuthority({ fund: '1', address: applicant, release: '6' })
  assert.equal(withPassedDeadline.isError, undefined, withPassedDeadline.content[0]?.text)
  const passedTeam = (withPassedDeadline.structuredContent as { teams: AuthTeam[] }).teams[0]
  assert.equal(passedTeam.submitAllowance?.allowedNow, true)

  // 3. Active hold (not expired, deadline > height) still blocks a second open application
  reservationOpts = { deadline: currentHeight + 200, canExpire: false }
  const withLiveHold = await handleGetAuthority({ fund: '1', address: applicant, release: '6' })
  assert.equal(withLiveHold.isError, undefined, withLiveHold.content[0]?.text)
  const liveTeam = (withLiveHold.structuredContent as { teams: AuthTeam[] }).teams[0]
  assert.equal(liveTeam.submitAllowance?.allowedNow, false)
  assert.match(liveTeam.submitAllowance?.reason ?? '', /already have an open application/i)
})

test('prepare_deposit return enforces refundTo-only during an exit window and permits anyone when closed or retired', async (t) => {
  const paths = realms('6')
  let programStatus = 'active'
  let laneRetired = false
  let pendingCapsETA = 1_800_900

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('GetProgram(1)')) {
      return qeval(
        v6ProgramRecord({
          status: programStatus,
          policies: [
            v6PolicyRecord('emergency', paths.optimistic, 400_000, 250_000, {
              canBreach: true,
              retired: laneRetired,
              pendingCapsETA,
              redeemable: true,
            }),
          ],
        }),
      )
    }
    if (expr.includes('GetDeposit(1, "emergency"')) {
      return qeval(
        depositViewRecord({
          address: VECTOR_DEPOSIT_ADDR,
          subpath: `1/emergency.lane/${VECTOR_REFUND_TO}`,
          waiting: 0,
          state: 'wait',
          reason: 'this team has a queued limit change',
          contributed: 200_000,
          redeemed: 0,
          redeemable: true,
        }),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Active fund + non-retired lane with PendingCapsETA > 0: caller !== refundTo is refused
  const blocked = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(blocked.isError, true)
  assert.match(blocked.content[0].text, /exit window/i)
  assert.match(blocked.content[0].text, new RegExp(VECTOR_REFUND_TO))

  // 2. Same exit window: caller === refundTo succeeds and notes refundTo-only signing
  const refundCaller = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
    caller: VECTOR_REFUND_TO,
  })
  assert.equal(refundCaller.isError, undefined, refundCaller.content[0]?.text)
  assert.match(refundCaller.content[0].text, /only the refund address/i)
  const refundData = refundCaller.structuredContent as { signUrl?: string; requiredSigner?: string }
  assert.equal(refundData.requiredSigner, VECTOR_REFUND_TO)
  assert.equal(parseSignParams(new URL(refundData.signUrl!).searchParams).signer, VECTOR_REFUND_TO)

  // 3. Same exit window: omitted caller succeeds, pins refundTo as signer, and states only refundTo can sign
  const omittedCaller = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(omittedCaller.isError, undefined, omittedCaller.content[0]?.text)
  assert.match(omittedCaller.content[0].text, /only the refund address/i)
  const omittedData = omittedCaller.structuredContent as { signUrl?: string; requiredSigner?: string }
  assert.equal(omittedData.requiredSigner, VECTOR_REFUND_TO)
  assert.equal(parseSignParams(new URL(omittedData.signUrl!).searchParams).signer, VECTOR_REFUND_TO)

  // 4. Retired lane allows anyone to call Return even if pendingCapsETA > 0
  laneRetired = true
  const retiredReturn = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(retiredReturn.isError, undefined, retiredReturn.content[0]?.text)

  // 5. Closed fund allows anyone to call Return
  laneRetired = false
  programStatus = 'closed'
  const closedReturn = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
    caller: freshApplicant,
  })
  assert.equal(closedReturn.isError, undefined, closedReturn.content[0]?.text)
})

test('prepare_deposit allows rescue on GRC20 token funds and unknown earmarks, allows sweep on unknown earmarks, and refuses unknown earmarks on return', async (t) => {
  const paths = realms('6')
  let programAsset = 'grc20:wugnot'

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('GetProgram(1)')) {
      return qeval(v6ProgramRecord({ asset: programAsset }))
    }
    if (expr.includes('GetDeposit(')) {
      return rpcError('deposit view unavailable')
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. rescue succeeds on a GRC20 token fund (for stray native coins)
  const rescueTokenFund = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    denom: 'uatom',
    release: '6',
  })
  assert.equal(rescueTokenFund.isError, undefined, rescueTokenFund.content[0]?.text)
  const rescueData = rescueTokenFund.structuredContent as { realm: string; method: string; args: string[]; signUrl?: string }
  assert.equal(rescueData.realm, paths.deposit)
  assert.equal(rescueData.method, 'Rescue')
  assert.deepEqual(rescueData.args, ['1', 'emergency', VECTOR_REFUND_TO, 'uatom'])
  assert.doesNotThrow(() => parseSignParams(new URL(rescueData.signUrl!).searchParams))

  // 2. sweep and return still refuse a GRC20 token fund
  const sweepTokenFund = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(sweepTokenFund.isError, true)
  assert.match(sweepTokenFund.content[0].text, /GRC20 token/i)

  const returnTokenFund = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'emergency',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(returnTokenFund.isError, true)
  assert.match(returnTokenFund.content[0].text, /GRC20 token/i)

  // 3. On a native fund, rescue and sweep allow an unknown earmark (rescue forwards stray coins; sweep refunds waiting coins)
  programAsset = 'ugnot'
  const rescueUnknown = await handlePrepareDeposit({
    fund: '1',
    action: 'rescue',
    earmark: 'removed',
    refundTo: VECTOR_REFUND_TO,
    denom: 'uatom',
    release: '6',
  })
  assert.equal(rescueUnknown.isError, undefined, rescueUnknown.content[0]?.text)
  assert.deepEqual((rescueUnknown.structuredContent as { args: string[] }).args, ['1', 'removed', VECTOR_REFUND_TO, 'uatom'])

  const sweepUnknown = await handlePrepareDeposit({
    fund: '1',
    action: 'sweep',
    earmark: 'removed',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(sweepUnknown.isError, undefined, sweepUnknown.content[0]?.text)
  assert.deepEqual((sweepUnknown.structuredContent as { args: string[] }).args, ['1', 'removed', VECTOR_REFUND_TO])

  // 4. return refuses an unknown earmark
  const returnUnknown = await handlePrepareDeposit({
    fund: '1',
    action: 'return',
    earmark: 'removed',
    refundTo: VECTOR_REFUND_TO,
    release: '6',
  })
  assert.equal(returnUnknown.isError, true)
  assert.match(returnUnknown.content[0].text, /does not exist/i)
})

test('get_donor_receipt says when an active fund sets the payout instead of reporting a refund of 0', () => {
  const shown = (value: string) => `${value} ugnot`
  const active = { earmark: 'reimbursements', estimate: '0', redeemable: false }
  assert.match(donorPayoutText(active, 'active', shown), /set when the fund closes, or earlier if this team is retired/)
  assert.equal(donorPayoutText({ ...active, earmark: '' }, 'active', shown), 'payout is set when the fund closes')
  assert.equal(donorPayoutText(active, 'closed', shown), 'nothing left to redeem')
  assert.equal(donorPayoutText({ ...active, estimate: '250000', redeemable: true }, 'closed', shown), 'refund estimate 250000 ugnot')
  assert.equal(donorPayoutText({ ...active, estimate: '0', redeemable: true }, 'closed', shown), 'refund estimate 0 ugnot')
})

test('list_requests reports an ended review window as ready to settle', () => {
  const item = { status: 'reserved' as const, canExpire: false, challengeEnd: '1693270' }
  assert.equal(reviewWindowNote(item, '1693000'), ', review window ends at block 1693270')
  assert.equal(reviewWindowNote(item, '1695570'), ', review window ended at block 1693270 with no veto, anyone can settle')
  // An unknown height never claims the window is over.
  assert.equal(reviewWindowNote(item, '0'), ', review window ends at block 1693270')
  assert.equal(reviewWindowNote({ ...item, status: 'approved' as const }, '1695570'), '')
})

test('prepare_create_fund predicts next program id, builds batch signUrl, and enforces validation', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const expr = decodeExpr(input)
    if (expr.includes('LatestProgramID()')) {
      return qeval(gnoNumber(5))
    }
    throw new Error(`Unexpected query: ${expr}`)
  }) as typeof fetch

  // 1. Open-source project budget template with custom title, durations, and caps
  const created = await handlePrepareCreateFund(
    {
      template: 'oss-project-budget',
      title: 'Gno Core OSS 2027',
      periodDays: 30,
      issueDays: 180,
      maxHoldDays: 14,
      govDelayDays: 2,
      reserveFloor: '0.5',
      initialDeposit: '4',
      caller: sponsor,
      teams: [
        {
          lane: 'maintenance',
          periodCap: '3',
          itemCap: '1.5',
          coordinator: clerk,
          reviewers: [reviewer1, reviewer2, reviewer3],
          quorum: 2,
        },
        {
          lane: 'stipends',
          periodCap: '1',
          itemCap: '0.25',
          reviewers: [reviewer1, reviewer2, reviewer3],
          quorum: 2,
        },
      ],
    },
    { siteUrl: 'https://earmarked.space' },
  )

  assert.equal(created.isError, undefined, created.content[0]?.text)
  const data = created.structuredContent as {
    predictedProgramId: string
    messageCount: number
    opensFund: boolean
    signUrl: string
    calls: { method: string; args: string[] }[]
  }
  assert.equal(data.predictedProgramId, '6')
  assert.equal(data.messageCount, 6)
  assert.equal(data.opensFund, true)
  assert.ok(data.signUrl.startsWith('https://earmarked.space/sign?'))
  assert.match(created.content[0].text, /Fund #6/)
  assert.match(created.content[0].text, /6 messages in 1 signature/)

  const parsed = parseSignBatchParams(new URL(data.signUrl).searchParams)
  assert.equal(parsed.calls.length, 6)
  assert.equal(parsed.signer, sponsor)
  assert.equal(parsed.calls[0].method, 'CreateProgram')
  assert.equal(parsed.calls[0].args[0], 'Gno Core OSS 2027')
  assert.equal(parsed.calls[1].method, 'AddPolicy')
  assert.equal(parsed.calls[1].args[0], '6')
  assert.equal(parsed.calls[5].method, 'Open')
  assert.equal(parsed.calls[5].amount, '4000000')
  // The template's maintainer stipends team is configured in the same batch with its approvers and quorum.
  const stipends = parsed.calls.find((call) => call.method === 'Configure' && call.args[1] === 'stipends')
  assert.deepEqual(stipends?.args, ['6', 'stipends', `${reviewer1},${reviewer2},${reviewer3}`, '2'])

  // 2. Hackathon prize pool template in draft mode (initialDeposit = "0")
  const hackathon = await handlePrepareCreateFund({
    template: 'hackathon-prize-pool',
    initialDeposit: '0',
    teams: [
      { lane: 'applications', reviewers: [reviewer1, reviewer2, reviewer3], quorum: 2 },
      { lane: 'milestones', coordinator: clerk, reviewers: [reviewer1, reviewer2, reviewer3], quorum: 2 },
    ],
  })
  assert.equal(hackathon.isError, undefined, hackathon.content[0]?.text)
  const hackData = hackathon.structuredContent as { messageCount: number; opensFund: boolean; signUrl: string }
  assert.equal(hackData.messageCount, 5)
  assert.equal(hackData.opensFund, false)
  assert.equal(parseSignBatchParams(new URL(hackData.signUrl).searchParams).calls.length, 5)

  // 2b. Hackathon team fund template (expenses reimbursements + prize split stipends). On mainnet an omitted opening
  //     deposit attaches nothing: real GNOT moves only when the caller names an amount.
  const teamTeams = [
    { lane: 'expenses', clerk, financeOfficer: reviewer1 },
    { lane: 'prize', reviewers: [reviewer1, reviewer2, reviewer3], quorum: 2 },
  ]
  const mainnetDraft = await handlePrepareCreateFund({ template: 'hackathon-team', teams: teamTeams })
  assert.equal(mainnetDraft.isError, undefined, mainnetDraft.content[0]?.text)
  const draftData = mainnetDraft.structuredContent as { release: string; messageCount: number; opensFund: boolean; signUrl: string }
  assert.equal(draftData.release, 'mainnet')
  assert.equal(draftData.opensFund, false)
  assert.equal(draftData.messageCount, 5)
  assert.ok(!parseSignBatchParams(new URL(draftData.signUrl).searchParams).calls.some((call) => call.method === 'Open'))
  assert.match(mainnetDraft.content[0].text, /No opening deposit/)

  // 2c. "0.1" is 0.1 GNOT here (human units), never 0.1 ugnot or 100,000 GNOT.
  const tenth = await handlePrepareCreateFund({ template: 'hackathon-team', initialDeposit: '0.1', teams: teamTeams })
  assert.equal(tenth.isError, undefined, tenth.content[0]?.text)
  const tenthOpen = parseSignBatchParams(new URL((tenth.structuredContent as { signUrl: string }).signUrl).searchParams)
    .calls.find((call) => call.method === 'Open')
  assert.equal(tenthOpen?.amount, '100000')
  assert.match(tenth.content[0].text, /Opening deposit: 0\.10 GNOT \(real GNOT on mainnet\)/)
  const commaDeposit = await handlePrepareCreateFund({ template: 'hackathon-team', initialDeposit: '0,1', teams: teamTeams })
  assert.equal(commaDeposit.isError, true)
  assert.match(commaDeposit.content[0].text, /Use a dot for decimals/)

  // 2d. On the Onyx testnet the template's opening deposit still applies.
  const teamFund = await handlePrepareCreateFund({ template: 'hackathon-team', release: '6', teams: teamTeams })
  assert.equal(teamFund.isError, undefined, teamFund.content[0]?.text)
  const teamData = teamFund.structuredContent as { messageCount: number; opensFund: boolean; signUrl: string }
  assert.equal(teamData.messageCount, 6)
  assert.equal(teamData.opensFund, true)
  const teamParsed = parseSignBatchParams(new URL(teamData.signUrl).searchParams)
  assert.equal(teamParsed.calls.length, 6)
  assert.equal(teamParsed.calls[0].args[0], 'Hackathon team fund')
  assert.deepEqual(
    teamParsed.calls.find((call) => call.method === 'Configure' && call.args[1] === 'prize')?.args,
    ['6', 'prize', `${reviewer1},${reviewer2},${reviewer3}`, '2'],
  )

  // 3. Rejects validation failures (clerk == financeOfficer)
  const invalid = await handlePrepareCreateFund({
    template: 'oss-project-budget',
    teams: [
      { lane: 'maintenance', coordinator: clerk, reviewers: [reviewer1, reviewer2], quorum: 2 },
      { lane: 'expenses', kind: 'reimbursements', clerk: applicant, financeOfficer: applicant },
    ],
  })
  assert.equal(invalid.isError, true)
  assert.match(invalid.content[0].text, /different address/)

  // 4. Rejects older releases
  const v5Err = await handlePrepareCreateFund({
    template: 'open-micro-grants',
    release: '5',
    teams: [{ lane: 'grants', reviewers: [reviewer1, reviewer2], quorum: 2 }],
  })
  assert.equal(v5Err.isError, true)
  assert.match(v5Err.content[0].text, /release 6/)
})

test('list_funds tags the showcase funds and flags funds someone else created', () => {
  assert.equal(fundTag('6', '3'), 'live showcase')
  assert.equal(fundTag('6', '1'), 'settled showcase')
  assert.equal(fundTag('6', '4'), 'open grants showcase')
  assert.equal(fundTag('6', '6'), 'stipends showcase')
  assert.equal(fundTag('6', '7'), undefined)
  assert.equal(fundTag('5', '3'), undefined)
  assert.equal(fundTag('6', '8'), 'community fund')
})
