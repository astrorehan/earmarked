import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { DELETE, GET, OPTIONS, POST } from '../app/api/mcp/route'
import { DEMO, explorerPath, realms, transactionLink } from '../lib/budget'
import {
  handleCheckSpend,
  handleGetActivity,
  handleGetAuthority,
  handleGetDonorReceipt,
  handleGetFund,
  handleGetNextActions,
  handleGetRequest,
  handleListFunds,
  handleListRequests,
  handleVerifyEvidence,
  handleVerifyPayout,
} from '../lib/mcp/read-tools'
import {
  createEarmarkedMcpServer,
  PREPARE_TOOL_NAMES,
  PROMPT_NAMES,
  READ_TOOL_NAMES,
  SIGNER_TOOL_NAMES,
} from '../lib/mcp/server'
import {
  handlePrepareEvidence,
  handlePrepareFund,
  handlePrepareKeeper,
  handlePrepareRedeem,
  handlePrepareReview,
  handlePrepareSubmitRequest,
  handlePrepareWithdraw,
  handleSignAndBroadcast,
} from '../lib/mcp/write-tools'
import { parseSignParams, SITE_URL } from '../lib/sign-link'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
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

const qeval = (...results: unknown[]) => rpcData({ results })

function decodeQevalExpression(input: URL | string): string {
  const url = new URL(input)
  const data = url.searchParams.get('data') ?? ''
  return Buffer.from(data.slice(2), 'hex').toString('utf8')
}

/** Answers a prepare_* spend preflight with "allowed", for tests about call shapes rather than limits. */
function allowedSpendCheck(expr: string) {
  const match = /CheckSpend\(\d+, "[^"]+", (\d+)\)/.exec(expr)
  if (!match) return undefined
  const amount = Number(match[1])
  const head = [gnoBoolean(true), gnoNumber(amount), gnoNumber(amount), gnoNumber(amount), gnoNumber(0), gnoString('')]
  const rooms = [gnoNumber(amount), gnoNumber(amount), gnoNumber(amount)]
  return expr.includes('c.EarmarkRoom')
    ? qeval(...head, ...rooms, gnoNumber(0), gnoNumber(amount), gnoNumber(0), gnoNumber(0), gnoNumber(1_700_100))
    : qeval(...head, ...rooms, gnoNumber(0), gnoNumber(1_600_001))
}

function ledgerRecord(funded: number, available: number, reserved: number, claimable: number, paid: number) {
  return record(gnoNumber(funded), gnoNumber(available), gnoNumber(reserved), gnoNumber(claimable), gnoNumber(paid))
}

function bucketRecord(earmark: string, available: number, contributed: number, donors: number, redeemable = false) {
  return record(
    gnoString(earmark),
    ledgerRecord(contributed, available, 0, 0, contributed - available),
    gnoNumber(contributed),
    gnoInt(donors),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(redeemable),
  )
}

function v4PolicyRecord(lane: string, path: string, periodCap: number, itemCap: number, used: number, canBreach = false) {
  return record(
    gnoString(lane),
    gnoString(path),
    gnoAddress(sponsor),
    gnoNumber(periodCap),
    gnoNumber(itemCap),
    gnoBoolean(canBreach),
    gnoBoolean(true),
    gnoNumber(used),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
  )
}

function v4ProgramRecord(id = 1, status = 'active') {
  const paths = realms('4')
  return record(
    gnoNumber(id),
    gnoString('Q4 Shared Grant'),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString(status),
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
    gnoNumber(0),
    gnoNumber(6_000),
    gnoNumber(300),
    gnoNumber(300),
    gnoNumber(3),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    ledgerRecord(1_000_000, 500_000, 300_000, 0, 200_000),
    list(
      v4PolicyRecord('maintenance', paths.maintenance, 800_000, 600_000, 300_000, false),
      v4PolicyRecord('reimbursements', paths.reimbursements, 500_000, 300_000, 100_000, false),
      v4PolicyRecord('emergency', paths.optimistic, 400_000, 250_000, 0, true),
    ),
  )
}

function v5PolicyRecord(
  lane: string,
  path: string,
  periodCap: number,
  itemCap: number,
  used: number,
  opts: { frozen?: boolean; retired?: boolean; earmarkAvailable?: number; redeemable?: boolean } = {},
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
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(Boolean(opts.frozen)),
    gnoNumber(0),
    gnoBoolean(Boolean(opts.retired)),
    bucketRecord(lane, opts.earmarkAvailable ?? 0, opts.earmarkAvailable ?? 0, opts.earmarkAvailable ? 1 : 0, Boolean(opts.redeemable)),
  )
}

/** `redeemable` opens the general bucket and the reimbursements earmark for Redeem. */
function v5ProgramRecord(id = 1, { redeemable = false }: { redeemable?: boolean } = {}) {
  const paths = realms('5')
  return record(
    gnoNumber(id),
    gnoString('Earmarked V5 Fund'),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString('active'),
    gnoString('ugnot'),
    gnoString('GNOT'),
    gnoInt(6),
    gnoNumber(100_000),
    gnoNumber(20),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(1_700_000),
    gnoNumber(1_699_000),
    gnoNumber(1_705_000),
    gnoNumber(0),
    gnoNumber(6_000),
    gnoNumber(300),
    gnoNumber(300),
    gnoNumber(3),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    ledgerRecord(1_200_000, 700_000, 300_000, 0, 200_000),
    list(
      v5PolicyRecord('reimbursements', paths.reimbursements, 500_000, 300_000, 100_000, { earmarkAvailable: 400_000, redeemable }),
      v5PolicyRecord('grants', paths.escalation, 900_000, 500_000, 0, { frozen: false, earmarkAvailable: 0 }),
      v5PolicyRecord('ops', paths.maintenance, 400_000, 200_000, 0, { frozen: true, earmarkAvailable: 0 }),
    ),
    bucketRecord('', 300_000, 500_000, 2, redeemable),
    list(),
    gnoNumber(0),
  )
}

function v4ReservationRecord(id: number, lane: string, amount: number, status = 'reserved') {
  return record(
    gnoNumber(id),
    gnoString(lane),
    gnoAddress(payee),
    gnoNumber(amount),
    gnoString(status),
    gnoNumber(3),
    gnoNumber(1_600_250),
    gnoString('Server hosting'),
    gnoBoolean(false),
    gnoBoolean(false),
  )
}

function v5ReservationRecord(id: number, lane: string, amount: number, status = 'reserved') {
  return record(
    gnoNumber(id),
    gnoString(lane),
    gnoAddress(payee),
    gnoNumber(amount),
    gnoString(status),
    gnoNumber(3),
    gnoNumber(1_700_250),
    gnoString('Audit invoice'),
    gnoBoolean(false),
    gnoBoolean(false),
    gnoNumber(amount),
    gnoNumber(100_000),
    gnoNumber(amount - 100_000),
    gnoString(''),
  )
}

function mcpHttpPost(body: unknown, url = 'http://localhost/api/mcp') {
  return POST(
    new Request(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(body),
    }),
  )
}

test('read tools: list_funds, get_fund (v5 earmarks + roles), list_requests, get_request (v5 escalation)', async (t) => {
  const paths = realms('5')
  const evidenceHash = 'ab'.repeat(32)
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListPrograms(')) return qeval(list(v5ProgramRecord(1)))
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(v5ProgramRecord(1), list(list(), list(), list()))
    }
    if (expr === `${paths.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord(1))
    if (expr.startsWith(`${paths.reimbursements}.func()`)) {
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    if (expr.startsWith(`${paths.escalation}.func()`)) {
      return qeval(
        record(
          gnoString('grants'),
          gnoAddress(clerk),
          gnoAddress(payee),
          gnoAddress(officer),
          list(gnoAddress(sponsor), gnoAddress(reviewer2)),
          gnoInt(2),
        ),
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
      )
    }
    if (expr.startsWith(`${paths.maintenance}.func()`)) {
      return qeval(
        record(
          gnoString('ops'),
          gnoAddress(clerk),
          list(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoInt(2),
        ),
      )
    }
    if (expr.includes('ListReservations(1, "grants"')) {
      return qeval(list(v5ReservationRecord(7, 'grants', 250_000)))
    }
    if (expr === `${paths.escalation}.GetRequest(1, "grants", 7)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(evidenceHash),
          gnoInt(3),
          gnoNumber(250_000),
          gnoString('approved'),
          gnoNumber(200_000),
          gnoString('Trimmed travel line'),
          list(gnoString('approve'), gnoString('')),
          list(gnoAddress(sponsor), gnoAddress('')),
          v5ReservationRecord(7, 'grants', 200_000, 'reserved'),
        ),
      )
    }
    throw new Error(`Unexpected qeval expression: ${expr}`)
  })

  const listed = await handleListFunds({ release: '5' })
  assert.equal(listed.isError, undefined)
  assert.equal((listed.structuredContent as { programs: unknown[] }).programs.length, 1)

  const fund = await handleGetFund({ fund: '1', release: '5' })
  assert.equal(fund.isError, undefined)
  const fundData = fund.structuredContent as {
    general: { balance: { available: string } }
    teams: { lane: string; frozen?: boolean; earmark?: { balance: { available: string } }; roles?: { limits?: { standardLimit: string } } }[]
  }
  assert.equal(fundData.general.balance.available, '300000')
  assert.equal(fundData.teams[0].earmark?.balance.available, '400000')
  assert.equal(fundData.teams[1].roles?.limits?.standardLimit, '200000')
  assert.equal(fundData.teams[2].frozen, true)

  const reqs = await handleListRequests({ fund: '1', team: 'grants', release: '5' })
  assert.equal(reqs.isError, undefined)
  assert.equal((reqs.structuredContent as { items: { id: string }[] }).items[0].id, '7')

  const req = await handleGetRequest({ fund: '1', team: 'grants', item: '7', release: '5' })
  assert.equal(req.isError, undefined)
  const reqData = req.structuredContent as { policy: { tier: number; exposure: string; approvedAmount: string; evidence: string } }
  assert.equal(reqData.policy.tier, 3)
  assert.equal(reqData.policy.exposure, '250000')
  assert.equal(reqData.policy.approvedAmount, '200000')
  assert.equal(reqData.policy.evidence, evidenceHash)
})

test('read tools: check_spend explains release 5 earmarked_elsewhere, lane_frozen, and lane_retired', async (t) => {
  const cases: { constraint: string; expectedText: RegExp }[] = [
    { constraint: 'earmarked_elsewhere', expectedText: /earmarked for other teams/i },
    { constraint: 'lane_frozen', expectedText: /frozen by the sponsor/i },
    { constraint: 'lane_retired', expectedText: /retired/i },
  ]
  for (const entry of cases) {
    t.mock.method(globalThis, 'fetch', async () =>
      qeval(
        gnoBoolean(false),
        gnoNumber(400_000),
        gnoNumber(300_000),
        gnoNumber(200_000),
        gnoNumber(200_000),
        gnoString(entry.constraint),
        gnoNumber(500_000),
        gnoNumber(500_000),
        gnoNumber(200_000),
        gnoNumber(0),
        gnoNumber(200_000),
        gnoNumber(400_000),
        gnoNumber(3),
        gnoNumber(1_700_001),
      ),
    )
    const res = await handleCheckSpend({ fund: '1', team: 'grants', amount: '400000', release: '5' })
    assert.equal(res.isError, undefined)
    const data = res.structuredContent as { allowed: boolean; bindingConstraint: string; explanation: string; maxAllowed: string }
    assert.equal(data.allowed, false)
    assert.equal(data.bindingConstraint, entry.constraint)
    assert.equal(data.maxAllowed, '200000')
    assert.match(data.explanation, entry.expectedText)
    assert.match(res.content[0].text, entry.expectedText)
  }
})

test('read tools: get_activity, verify_payout, and get_donor_receipt (v5 vs v4 guard)', async (t) => {
  const v4Treasury = realms('4').treasury
  const v2Treasury = realms('2').treasury
  const v2TreasuryAddr = 'g1fwl2pd8ry93x37esz7qpvekxng5553ry6pn45x'

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = String(input)
    if (url.includes('/graphql/query')) {
      return Response.json({
        data: {
          latestBlockHeight: 1_600_050,
          getTransactions: [
            {
              hash: DEMO.fundingTx,
              block_height: 1_600_010,
              index: 0,
              response: {
                events: [
                  {
                    type: 'ProgramFunded',
                    pkg_path: v4Treasury,
                    attrs: [
                      { key: 'program', value: '1' },
                      { key: 'funder', value: sponsor },
                      { key: 'amount', value: '100000' },
                    ],
                  },
                ],
              },
            },
          ],
        },
      })
    }
    if (url === transactionLink(DEMO.payoutTx, DEMO.release)) {
      return Response.json({
        result: {
          height: '1468696',
          tx_result: {
            ResponseBase: {
              Error: null,
              Events: [
                { '@type': '/bank.TransferEvent', from: v2TreasuryAddr, to: clerk, coins: '600000ugnot' },
                {
                  '@type': '/tm.Event',
                  type: 'Withdrawn',
                  pkg_path: v2Treasury,
                  attrs: [
                    { key: 'program', value: '1' },
                    { key: 'lane', value: 'maintenance' },
                    { key: 'item', value: '1' },
                    { key: 'recipient', value: clerk },
                    { key: 'amount', value: '600000' },
                  ],
                },
              ],
            },
          },
        },
      })
    }
    const expr = decodeQevalExpression(input)
    if (expr === `${v4Treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
    if (expr.includes('GetDonor(1,')) {
      return qeval(
        record(
          gnoAddress(sponsor),
          list(
            record(
              gnoString(''),
              gnoNumber(500_000),
              gnoNumber(10_000),
              gnoNumber(300_000),
              gnoNumber(0),
              gnoBoolean(false),
            ),
            record(
              gnoString('reimbursements'),
              gnoNumber(400_000),
              gnoNumber(10_000),
              gnoNumber(400_000),
              gnoNumber(0),
              gnoBoolean(true),
            ),
          ),
        ),
      )
    }
    throw new Error(`Unexpected fetch: ${url} (${expr})`)
  })

  const activity = await handleGetActivity({ fund: '1', release: '4' })
  assert.equal(activity.isError, undefined)
  assert.equal((activity.structuredContent as { transactions: unknown[] }).transactions.length, 1)

  const payout = await handleVerifyPayout({ hash: `0x${DEMO.payoutTx.toUpperCase()}`, release: DEMO.release })
  assert.equal(payout.isError, undefined)
  const payoutData = payout.structuredContent as {
    network: string
    status: string
    transfers: { source: string; amount: string; recipient: string }[]
    withdrawals: { type: string }[]
  }
  assert.equal(payoutData.status, 'success')
  assert.equal(payoutData.network, 'Onyx testnet')
  assert.equal(payoutData.transfers[0].source, 'bank')
  assert.equal(payoutData.transfers[0].amount, '600000')
  assert.equal(payoutData.transfers[0].recipient, clerk)
  assert.equal(payoutData.withdrawals[0].type, 'Withdrawn')

  const v4Donor = await handleGetDonorReceipt({ fund: '1', donor: sponsor, release: '4' })
  assert.equal(v4Donor.isError, true)
  assert.match(v4Donor.content[0].text, /release 5/i)

  const v5Donor = await handleGetDonorReceipt({ fund: '1', donor: sponsor, release: '5' })
  assert.equal(v5Donor.isError, undefined)
  const stakes = (v5Donor.structuredContent as { stakes: { earmark: string; redeemable: boolean }[] }).stakes
  assert.equal(stakes.length, 2)
  assert.equal(stakes[1].earmark, 'reimbursements')
  assert.equal(stakes[1].redeemable, true)
})

test('verify_payout without a release asks mainnet first and the Onyx testnet only when mainnet has no such hash', async (t) => {
  const hash = '7a'.repeat(32)
  const asked: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = String(input)
    asked.push(url)
    if (url === transactionLink(hash, 'mainnet')) {
      return Response.json({ error: { code: -32603, message: 'Internal error', data: 'tx not found' } })
    }
    if (url === transactionLink(hash, '6')) {
      return Response.json({ result: { height: '1693183', tx_result: { ResponseBase: { Error: null, Events: [] } } } })
    }
    throw new Error(`Unexpected fetch: ${url}`)
  })
  const found = await handleVerifyPayout({ hash })
  assert.equal(found.isError, undefined)
  assert.deepEqual(asked, [transactionLink(hash, 'mainnet'), transactionLink(hash, '6')])
  assert.equal((found.structuredContent as { network: string }).network, 'Onyx testnet')
  assert.match(found.content[0].text, /on Onyx testnet at block 1693183/)

  // A release that names a chain is never second-guessed.
  asked.length = 0
  const missing = await handleVerifyPayout({ hash, release: 'mainnet' })
  assert.equal(missing.isError, true)
  assert.deepEqual(asked, [transactionLink(hash, 'mainnet')])
  assert.match(missing.content[0].text, /could not be found on Gno\.land/)
})

test('verify_evidence matches a known SHA-256 vector and detects tampered file bytes or wrong nonce', async (t) => {
  const fileText = 'Earmarked invoice #42\nAmount: 150,000 ugnot\n'
  const fileBytes = Buffer.from(fileText, 'utf8')
  const nonceHex = '0123456789abcdef'.repeat(4)
  const nonceBytes = Buffer.from(nonceHex, 'hex')

  // Compute expected vector independently with node:crypto
  const expectedProof = createHash('sha256').update(Buffer.concat([nonceBytes, fileBytes])).digest('hex')
  const expectedCommitment = createHash('sha256')
    .update(`shared-budget/v1\n1\nmaintenance\n3\n${expectedProof}\n`)
    .digest('hex')

  const paths = realms('4')
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr === `${paths.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
    if (expr === `${paths.maintenance}.GetMilestone(1, "maintenance", 3)`) {
      return qeval(
        record(
          gnoString(expectedCommitment),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          v4ReservationRecord(3, 'maintenance', 150_000),
          gnoBoolean(false),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  const matched = await handleVerifyEvidence({
    fund: '1',
    team: 'maintenance',
    item: '3',
    fileBase64: fileBytes.toString('base64'),
    nonce: nonceHex,
    release: '4',
  })
  assert.equal(matched.isError, undefined)
  const matchedData = matched.structuredContent as {
    matches: boolean
    proofDigest: string
    computedCommitment: string
    onChainCommitment: string
  }
  assert.equal(matchedData.matches, true)
  assert.equal(matchedData.proofDigest, expectedProof)
  assert.equal(matchedData.computedCommitment, expectedCommitment)
  assert.equal(matchedData.onChainCommitment, expectedCommitment)

  const tampered = await handleVerifyEvidence({
    fund: '1',
    team: 'maintenance',
    item: '3',
    fileBase64: Buffer.from(`${fileText}tampered`, 'utf8').toString('base64'),
    nonce: nonceHex,
    release: '4',
  })
  assert.equal(tampered.isError, undefined)
  assert.equal((tampered.structuredContent as { matches: boolean }).matches, false)

  const wrongNonce = await handleVerifyEvidence({
    fund: '1',
    team: 'maintenance',
    item: '3',
    fileBase64: fileBytes.toString('base64'),
    nonce: 'ff'.repeat(32),
    release: '4',
  })
  assert.equal(wrongNonce.isError, undefined)
  assert.equal((wrongNonce.structuredContent as { matches: boolean }).matches, false)
})

test('HTTP route round trip: CORS, initialize -> tools/list (read + prepare, no signer) -> check_spend, prompts, resources', async (t) => {
  const paths = realms('4')
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('CheckSpend(1, "reimbursements", 200000)')) {
      return qeval(
        gnoBoolean(true),
        gnoNumber(200_000),
        gnoNumber(500_000),
        gnoNumber(300_000),
        gnoNumber(0),
        gnoString(''),
        gnoNumber(300_000),
        gnoNumber(400_000),
        gnoNumber(400_000),
        gnoNumber(3),
        gnoNumber(1_600_001),
      )
    }
    if (expr.includes('GetClaim(1, "refund", 0)')) {
      return qeval(
        v4ProgramRecord(1),
        record(gnoBoolean(false), gnoAddress(''), gnoNumber(0), gnoBoolean(false)),
        list(list(), list(), list()),
      )
    }
    if (expr === `${paths.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
    if (expr.startsWith(`${paths.maintenance}.func()`)) {
      return qeval(record(gnoString('maintenance'), gnoAddress(clerk), list(gnoAddress(officer), gnoAddress(reviewer2)), gnoInt(2)))
    }
    if (expr.startsWith(`${paths.reimbursements}.func()`)) {
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    if (expr.startsWith(`${paths.optimistic}.func()`)) {
      return qeval(record(gnoString('emergency'), gnoAddress(clerk), array(gnoAddress(officer), gnoAddress(reviewer2)), gnoNumber(20)))
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Preflight CORS
  const preflight = await OPTIONS()
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*')
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /MCP-Protocol-Version/i)

  // Stateless GET and DELETE return 405 with CORS and accurate never-signs copy
  const getResp = await GET()
  assert.equal(getResp.status, 405)
  assert.equal(getResp.headers.get('access-control-allow-origin'), '*')
  const getBody = await getResp.json()
  assert.match(getBody.error.message, /never signs or broadcasts/i)
  assert.doesNotMatch(getBody.error.message, /read-only/i)
  const delResp = await DELETE()
  assert.equal(delResp.status, 405)
  assert.equal(delResp.headers.get('access-control-allow-origin'), '*')

  // 1. initialize
  const initResp = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '0.1.0' },
    },
  })
  assert.equal(initResp.status, 200)
  assert.equal(initResp.headers.get('access-control-allow-origin'), '*')
  const initJson = await initResp.json()
  assert.equal(initJson.result.serverInfo.name, 'earmarked')
  assert.match(initJson.result.instructions, /signUrl/i)
  assert.match(initJson.result.instructions, /seed phrase|private key/i)

  // 2. tools/list — verify all read + prepare tools present, annotations accurate, and sign_and_broadcast absent
  const listResp = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  })
  assert.equal(listResp.status, 200)
  const listJson = await listResp.json()
  const tools: { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }[] =
    listJson.result.tools
  const toolNames = tools.map((tool) => tool.name)
  assert.deepEqual([...toolNames].sort(), [...READ_TOOL_NAMES, ...PREPARE_TOOL_NAMES].sort())
  for (const signerTool of SIGNER_TOOL_NAMES) {
    assert.equal(toolNames.includes(signerTool), false, `Remote HTTP must not expose ${signerTool}`)
  }
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} should have readOnlyHint: true`)
    assert.equal(tool.annotations?.destructiveHint, false, `${tool.name} should have destructiveHint: false`)
  }

  // Attempting to call sign_and_broadcast over HTTP fails cleanly
  const blockedCall = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'sign_and_broadcast', arguments: { realm: paths.treasury, method: 'Fund', args: ['1'] } },
  })
  const blockedJson = await blockedCall.json()
  assert.ok(blockedJson.error || blockedJson.result?.isError)

  // 3. tools/call check_spend
  const callResp = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: 'check_spend',
      arguments: { fund: '1', team: 'reimbursements', amount: '200000', release: '4' },
    },
  })
  assert.equal(callResp.status, 200)
  const callJson = await callResp.json()
  assert.equal(callJson.result.isError, undefined)
  assert.equal(callJson.result.structuredContent.allowed, true)
  assert.equal(callJson.result.structuredContent.maxAllowed, '300000')

  // 4. prompts/list + prompts/get
  const promptsResp = await mcpHttpPost({ jsonrpc: '2.0', id: 5, method: 'prompts/list', params: {} })
  const promptsJson = await promptsResp.json()
  const promptNames = promptsJson.result.prompts.map((p: { name: string }) => p.name)
  assert.deepEqual(promptNames.sort(), [...PROMPT_NAMES].sort())

  const promptGet = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 6,
    method: 'prompts/get',
    params: { name: 'can_we_afford', arguments: { fund: '1', team: 'reimbursements', amount: '200000', release: '4' } },
  })
  const promptGetJson = await promptGet.json()
  assert.match(promptGetJson.result.messages[0].content.text, /check_spend/)

  const auditPrompt = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 61,
    method: 'prompts/get',
    params: { name: 'audit_fund', arguments: { fund: '1', release: '5' } },
  })
  const auditPromptJson = await auditPrompt.json()
  assert.match(auditPromptJson.result.messages[0].content.text, /Verified on-chain/i)
  assert.match(auditPromptJson.result.messages[0].content.text, /Needs a human check/i)

  const agentPrompt = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 62,
    method: 'prompts/get',
    params: {
      name: 'agent_spend',
      arguments: { fund: '1', team: 'grants', amount: '50000', recipient: payee, purpose: 'CI runner renewal' },
    },
  })
  const agentPromptJson = await agentPrompt.json()
  assert.match(agentPromptJson.result.messages[0].content.text, /prepare_evidence/)
  assert.match(agentPromptJson.result.messages[0].content.text, /signUrl/)

  const keeperPrompt = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 63,
    method: 'prompts/get',
    params: { name: 'keeper_round', arguments: { fund: '1', release: '5' } },
  })
  const keeperPromptJson = await keeperPrompt.json()
  assert.match(keeperPromptJson.result.messages[0].content.text, /get_next_actions/)
  assert.match(keeperPromptJson.result.messages[0].content.text, /prepare_keeper/)

  // 5. resources/read
  const resRead = await mcpHttpPost({
    jsonrpc: '2.0',
    id: 7,
    method: 'resources/read',
    params: { uri: 'earmarked://fund/4/1' },
  })
  assert.equal(resRead.status, 200)
  const resReadJson = await resRead.json()
  const snapshot = JSON.parse(resReadJson.result.contents[0].text)
  assert.equal(snapshot.id, '1')
  assert.equal(snapshot.release, '4')
  assert.equal(snapshot.teams.length, 3)
})

test('stdio registry exposes read + prepare tools, 5 prompts, and sign_and_broadcast only when agentKey is set', async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const server = createEarmarkedMcpServer({ mode: 'stdio' })
  const client = new Client({ name: 'test-stdio-client', version: '0.1.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  try {
    const listed = await client.listTools()
    const names = listed.tools.map((tool) => tool.name)
    assert.deepEqual([...names].sort(), [...READ_TOOL_NAMES, ...PREPARE_TOOL_NAMES].sort())
    assert.equal(names.includes('sign_and_broadcast'), false)
    const prompts = await client.listPrompts()
    assert.deepEqual(prompts.prompts.map((p) => p.name).sort(), [...PROMPT_NAMES].sort())
  } finally {
    await client.close()
    await server.close()
  }

  const [c2, s2] = InMemoryTransport.createLinkedPair()
  const serverWithKey = createEarmarkedMcpServer({
    mode: 'stdio',
    signer: { agentKey: 'agent-clerk' },
  })
  const client2 = new Client({ name: 'test-stdio-client-2', version: '0.1.0' })
  await serverWithKey.connect(s2)
  await client2.connect(c2)
  try {
    const listed = await client2.listTools()
    const names = listed.tools.map((tool) => tool.name)
    assert.deepEqual([...names].sort(), [...READ_TOOL_NAMES, ...PREPARE_TOOL_NAMES, ...SIGNER_TOOL_NAMES].sort())
    const signerTool = listed.tools.find((t) => t.name === 'sign_and_broadcast')
    assert.equal(signerTool?.annotations?.destructiveHint, true)
    assert.equal(signerTool?.annotations?.readOnlyHint, false)
  } finally {
    await client2.close()
    await serverWithKey.close()
  }
})

test('prepare_* tools build valid unsigned calls, gnokey commands, and gnoweb txlink URLs across releases', async (t) => {
  const paths5 = realms('5')
  const paths4 = realms('4')
  const digest = 'cd'.repeat(32)
  const commitment = 'ef'.repeat(32)

  // Withdraw needs an approved claim and Redeem a redeemable bucket; the tests flip these before those calls.
  let grantsStatus = 'reserved'
  let redeemable = false
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    const spend = allowedSpendCheck(expr)
    if (spend) return spend
    if (expr.includes('GetClaim(1, "refund", 0)')) {
      return qeval(
        v4ProgramRecord(1),
        record(gnoBoolean(false), gnoAddress(''), gnoNumber(0), gnoBoolean(false)),
        list(list(), list(), list()),
      )
    }
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(v5ProgramRecord(1, { redeemable }), list(list(), list(), list()))
    }
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord(1, { redeemable }))
    if (expr === `${paths4.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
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
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
      )
    }
    if (expr === `${paths5.escalation}.GetRequest(1, "grants", 4)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoInt(3),
          gnoNumber(250_000),
          gnoString(''),
          gnoNumber(0),
          gnoString(''),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          v5ReservationRecord(4, 'grants', 250_000, grantsStatus),
        ),
      )
    }
    if (expr.startsWith(`${paths4.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('emergency'),
          gnoAddress(clerk),
          array(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    if (expr === `${paths4.optimistic}.GetProposal(1, "emergency", 2)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_600_050),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          v4ReservationRecord(2, 'emergency', 120_000),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. prepare_fund with v5 earmark
  const funded = await handlePrepareFund({
    fund: '1',
    amount: '250000',
    earmark: 'reimbursements',
    release: '5',
    caller: sponsor,
  })
  assert.equal(funded.isError, undefined)
  const fundedData = funded.structuredContent as {
    realm: string
    method: string
    args: string[]
    gnokeyCommand: string
    txlinkUrl: string
  }
  assert.equal(fundedData.realm, paths5.treasury)
  assert.equal(fundedData.method, 'Fund')
  assert.deepEqual(fundedData.args, ['1', 'reimbursements'])
  assert.match(fundedData.gnokeyCommand, /-send 250000ugnot/)
  assert.equal(
    fundedData.txlinkUrl,
    `${explorerPath('5', paths5.treasury)}$help&func=Fund&programID=1&earmark=reimbursements&.send=250000ugnot`,
  )

  // 2. prepare_submit_request for v5 escalation
  const submitted = await handlePrepareSubmitRequest({
    fund: '1',
    team: 'grants',
    recipient: payee,
    amount: '250000',
    holdBlocks: '100',
    proofDigest: digest,
    memo: 'Security audit',
    release: '5',
  })
  assert.equal(submitted.isError, undefined)
  const subData = submitted.structuredContent as { realm: string; method: string; args: string[]; txlinkUrl: string }
  assert.equal(subData.realm, paths5.escalation)
  assert.equal(subData.method, 'Submit')
  assert.deepEqual(subData.args, ['1', 'grants', payee, '250000', '100', digest, 'Security audit'])
  assert.match(subData.txlinkUrl, /\$help&func=Submit&programID=1&lane=grants/)

  // 3. prepare_review partial approval on v5 escalation
  const partial = await handlePrepareReview({
    fund: '1',
    team: 'grants',
    item: '4',
    action: 'approve_partial',
    evidence: commitment,
    approvedAmount: '180000',
    reason: 'Scope reduced',
    release: '5',
  })
  assert.equal(partial.isError, undefined)
  const partialData = partial.structuredContent as { method: string; args: string[]; txlinkUrl: string }
  assert.equal(partialData.method, 'ReviewPartial')
  assert.deepEqual(partialData.args, ['1', 'grants', '4', commitment, '180000', 'Scope reduced'])
  assert.match(partialData.txlinkUrl, /\$help&func=ReviewPartial&/)

  // 4. prepare_review veto on v4 optimistic
  const vetoed = await handlePrepareReview({
    fund: '1',
    team: 'emergency',
    item: '2',
    action: 'veto',
    reason: 'Duplicate invoice',
    release: '4',
  })
  assert.equal(vetoed.isError, undefined)
  assert.equal((vetoed.structuredContent as { method: string }).method, 'Veto')

  // 5. prepare_withdraw guards v5 refund/0 and works for normal claims
  const badRefund = await handlePrepareWithdraw({ fund: '1', team: 'refund', item: '0', release: '5' })
  assert.equal(badRefund.isError, true)
  assert.match(badRefund.content[0].text, /prepare_redeem/i)

  grantsStatus = 'approved'
  const withdraw = await handlePrepareWithdraw({ fund: '1', team: 'grants', item: '4', release: '5' })
  assert.equal(withdraw.isError, undefined)
  assert.deepEqual((withdraw.structuredContent as { args: string[] }).args, ['1', 'grants', '4'])

  // 6. prepare_redeem requires release 5 and builds Redeem(programID, earmark)
  const v4Redeem = await handlePrepareRedeem({ fund: '1', release: '4' })
  assert.equal(v4Redeem.isError, true)
  assert.match(v4Redeem.content[0].text, /release 5/i)

  redeemable = true
  const v5Redeem = await handlePrepareRedeem({ fund: '1', earmark: 'reimbursements', release: '5' })
  assert.equal(v5Redeem.isError, undefined)
  const redeemData = v5Redeem.structuredContent as { method: string; args: string[]; txlinkUrl: string }
  assert.equal(redeemData.method, 'Redeem')
  assert.deepEqual(redeemData.args, ['1', 'reimbursements'])
  assert.match(redeemData.txlinkUrl, /\$help&func=Redeem&programID=1&earmark=reimbursements/)
})

test('sign_and_broadcast simulates first, requires confirm: true, uses argv array, and never leaks password', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'earmarked-mcp-test-'))
  const secretPassword = 'super-secret-agent-password-99'
  const passFile = join(dir, 'pass.txt')
  await writeFile(passFile, `${secretPassword}\n`, 'utf8')

  const calls: { bin: string; args: string[]; stdinText: string }[] = []
  const fakeHash = '12'.repeat(32)
  const runner = async (bin: string, args: string[], stdinText: string) => {
    calls.push({ bin, args, stdinText })
    if (args.includes('only')) {
      return { exitCode: 0, stdout: `GAS USED: 120000 (echo ${secretPassword})`, stderr: '' }
    }
    return { exitCode: 0, stdout: `OK! TX HASH: ${fakeHash}`, stderr: '' }
  }

  try {
    const realm = realms('5').treasury

    // Without confirm: true — simulates ONLY, never broadcasts
    const dryRun = await handleSignAndBroadcast(
      { realm, release: '5', method: 'Fund', args: ['1', ''], amount: '100000', denom: 'ugnot', confirm: false },
      { agentKey: 'agent-clerk', passwordFile: passFile, runner },
    )
    assert.equal(dryRun.isError, undefined)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].bin, 'gnokey')
    assert.ok(Array.isArray(calls[0].args))
    assert.ok(calls[0].args.includes('-simulate'))
    assert.equal(calls[0].args[calls[0].args.indexOf('-simulate') + 1], 'only')
    assert.equal(calls[0].args.includes('-insecure-password-stdin'), true)
    assert.equal(calls[0].args.includes('-master'), false)
    assert.deepEqual(calls[0].args.slice(-2), ['-insecure-password-stdin', 'agent-clerk'])
    assert.equal(calls[0].stdinText, `${secretPassword}\n`)
    // Password must NOT appear anywhere in args or returned content
    assert.equal(calls[0].args.join(' ').includes(secretPassword), false)
    assert.equal(JSON.stringify(dryRun).includes(secretPassword), false)
    assert.equal((dryRun.structuredContent as { broadcasted: boolean }).broadcasted, false)
    assert.equal((dryRun.structuredContent as { agentMaster?: string }).agentMaster, undefined)
    assert.doesNotMatch(dryRun.content[0].text, /session key/)

    // On mainnet the same call goes to gnoland-1, and only the realms deployed there may be called.
    calls.length = 0
    const onMainnet = await handleSignAndBroadcast(
      { realm: realms('mainnet').treasury, release: 'mainnet', method: 'Fund', args: ['1', ''], confirm: false },
      { agentKey: 'agent-clerk', passwordFile: passFile, runner },
    )
    assert.equal(onMainnet.isError, undefined)
    assert.equal(calls[0].args[calls[0].args.indexOf('-chainid') + 1], 'gnoland-1')
    assert.equal(calls[0].args[calls[0].args.indexOf('-remote') + 1], 'https://rpc.gno.land:443')
    calls.length = 0
    const v5OnMainnet = await handleSignAndBroadcast(
      { realm, release: 'mainnet', method: 'Fund', args: ['1', ''], confirm: false },
      { agentKey: 'agent-clerk', passwordFile: passFile, runner },
    )
    assert.equal(v5OnMainnet.isError, true)
    assert.equal(calls.length, 0)

    // With confirm: true — simulates first, then broadcasts
    calls.length = 0
    const live = await handleSignAndBroadcast(
      { realm, release: '5', method: 'Fund', args: ['1', ''], amount: '100000', denom: 'ugnot', confirm: true },
      { agentKey: 'agent-clerk', passwordFile: passFile, runner },
    )
    assert.equal(live.isError, undefined)
    assert.equal(calls.length, 2)
    assert.equal(calls[0].args[calls[0].args.indexOf('-simulate') + 1], 'only')
    assert.equal(calls[1].args[calls[1].args.indexOf('-simulate') + 1], 'test')
    assert.equal((live.structuredContent as { broadcasted: boolean }).broadcasted, true)
    assert.equal((live.structuredContent as { txHash: string }).txHash, fakeHash)
    assert.equal(JSON.stringify(live).includes(secretPassword), false)

    // Simulation failure aborts before broadcast even when confirm: true
    calls.length = 0
    const failed = await handleSignAndBroadcast(
      { realm, release: '5', method: 'Fund', args: ['1', ''], confirm: true },
      {
        agentKey: 'agent-clerk',
        passwordFile: passFile,
        runner: async (bin, args, stdinText) => {
          calls.push({ bin, args, stdinText })
          return { exitCode: 1, stdout: '', stderr: `panic: lane is frozen (${secretPassword})` }
        },
      },
    )
    assert.equal(failed.isError, true)
    assert.equal(calls.length, 1)
    assert.equal(JSON.stringify(failed).includes(secretPassword), false)
    assert.match(failed.content[0].text, /lane is frozen/)

    // A gnokey session key signs for its master: -master goes right before the session key name in both sim and broadcast
    calls.length = 0
    const session = await handleSignAndBroadcast(
      { realm, release: '5', method: 'Fund', args: ['1', ''], confirm: true },
      { agentKey: 'agent-session', agentMaster: 'earmarked-agent', passwordFile: passFile, runner },
    )
    assert.equal(session.isError, undefined)
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[0].args.slice(-4), ['-insecure-password-stdin', '-master', 'earmarked-agent', 'agent-session'])
    assert.deepEqual(calls[1].args.slice(-4), ['-insecure-password-stdin', '-master', 'earmarked-agent', 'agent-session'])
    assert.equal((session.structuredContent as { agentMaster: string }).agentMaster, 'earmarked-agent')
    assert.match(session.content[0].text, /session key of earmarked-agent/)

    // Session key also accepts a g1 master address and omits -master when agentMaster is blank
    calls.length = 0
    const sessionAddr = await handleSignAndBroadcast(
      { realm: realms('6').deposit, release: '6', method: 'Sweep', args: ['1', '', sponsor], confirm: false },
      { agentKey: 'agent-session', agentMaster: sponsor, passwordFile: passFile, runner },
    )
    assert.equal(sessionAddr.isError, undefined)
    assert.deepEqual(calls[0].args.slice(-3), ['-master', sponsor, 'agent-session'])

    calls.length = 0
    const blankMaster = await handleSignAndBroadcast(
      { realm, release: '5', method: 'Fund', args: ['1', ''], confirm: false },
      { agentKey: 'agent-clerk', agentMaster: '   ', passwordFile: passFile, runner },
    )
    assert.equal(blankMaster.isError, undefined)
    assert.equal(calls[0].args.includes('-master'), false)
    assert.deepEqual(calls[0].args.slice(-2), ['-insecure-password-stdin', 'agent-clerk'])

    for (const bad of ['not a key!', '-flag']) {
      const badMaster = await handleSignAndBroadcast(
        { realm, release: '5', method: 'Fund', args: ['1', ''], confirm: false },
        { agentKey: 'agent-session', agentMaster: bad, passwordFile: passFile, runner },
      )
      assert.equal(badMaster.isError, true)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})


test('HTTP prepare_* tools return release 5 signUrl accepted by parseSignParams and respect base URL precedence', async (t) => {
  const paths5 = realms('5')
  const digest = 'cd'.repeat(32)
  const commitment = 'ef'.repeat(32)

  // Withdraw needs an approved claim and Redeem a redeemable bucket; the tests flip these before those calls.
  let grantsStatus = 'reserved'
  let redeemable = false
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    const spend = allowedSpendCheck(expr)
    if (spend) return spend
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(v5ProgramRecord(1, { redeemable }))
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(v5ProgramRecord(1, { redeemable }), list(list(), list(), list()))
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
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
      )
    }
    if (expr === `${paths5.escalation}.GetRequest(1, "grants", 4)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoInt(3),
          gnoNumber(250_000),
          gnoString(''),
          gnoNumber(0),
          gnoString(''),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          v5ReservationRecord(4, 'grants', 250_000, grantsStatus),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  const callViaHttp = async (name: string, argumentsObj: Record<string, unknown>, url: string) => {
    const resp = await mcpHttpPost(
      { jsonrpc: '2.0', id: 100, method: 'tools/call', params: { name, arguments: argumentsObj } },
      url,
    )
    assert.equal(resp.status, 200)
    const body = await resp.json()
    assert.equal(body.result.isError, undefined, `expected ${name} to succeed: ${JSON.stringify(body)}`)
    return body.result as {
      content: { type: 'text'; text: string }[]
      structuredContent: {
        realm: string
        method: string
        args: string[]
        amount?: string
        denom?: string
        signUrl?: string
      }
    }
  }

  const prevEnv = process.env.EARMARKED_SITE_URL
  delete process.env.EARMARKED_SITE_URL
  try {
    // 1. Localhost request uses local origin
    const fundLocal = await callViaHttp(
      'prepare_fund',
      { fund: '1', amount: '250000', earmark: 'reimbursements', release: '5', caller: sponsor },
      'http://localhost:3000/api/mcp',
    )
    const localUrl = fundLocal.structuredContent.signUrl
    assert.ok(localUrl && localUrl.startsWith('http://localhost:3000/sign?'))
    assert.match(fundLocal.content[0].text, new RegExp(`Open ${localUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} to review and sign with Adena\\.$`))
    const parsedFund = parseSignParams(new URL(localUrl).searchParams)
    assert.equal(parsedFund.call.realm, fundLocal.structuredContent.realm)
    assert.equal(parsedFund.call.method, fundLocal.structuredContent.method)
    assert.deepEqual(parsedFund.call.args, fundLocal.structuredContent.args)
    assert.equal(parsedFund.call.amount, '250000')
    assert.equal(parsedFund.call.denom, 'ugnot')
    assert.equal(parsedFund.signer, sponsor)

    // 2. Non-localhost host falls back to SITE_URL
    const submitProd = await callViaHttp(
      'prepare_submit_request',
      {
        fund: '1',
        team: 'grants',
        recipient: payee,
        amount: '150000',
        holdBlocks: '100',
        proofDigest: digest,
        memo: 'Audit milestone',
        release: '5',
        caller: clerk,
      },
      'https://preview.example.com/api/mcp',
    )
    const prodUrl = submitProd.structuredContent.signUrl
    assert.ok(prodUrl && prodUrl.startsWith(`${SITE_URL}/sign?`))
    const parsedSubmit = parseSignParams(new URL(prodUrl).searchParams)
    assert.equal(parsedSubmit.call.realm, paths5.escalation)
    assert.equal(parsedSubmit.call.method, 'Submit')
    assert.deepEqual(parsedSubmit.call.args, submitProd.structuredContent.args)
    assert.equal(parsedSubmit.signer, clerk)

    // 3. prepare_review, prepare_withdraw, prepare_redeem round-trip cleanly via parseSignParams
    const reviewRes = await callViaHttp(
      'prepare_review',
      { fund: '1', team: 'grants', item: '4', action: 'approve', evidence: commitment, release: '5', caller: officer },
      'https://earmarked.space/api/mcp',
    )
    const parsedReview = parseSignParams(new URL(reviewRes.structuredContent.signUrl!).searchParams)
    assert.equal(parsedReview.call.method, 'Review')
    assert.deepEqual(parsedReview.call.args, reviewRes.structuredContent.args)
    assert.equal(parsedReview.signer, officer)

    grantsStatus = 'approved'
    redeemable = true
    const withdrawRes = await callViaHttp(
      'prepare_withdraw',
      { fund: '1', team: 'grants', item: '4', release: '5', caller: payee },
      'https://earmarked.space/api/mcp',
    )
    const parsedWithdraw = parseSignParams(new URL(withdrawRes.structuredContent.signUrl!).searchParams)
    assert.equal(parsedWithdraw.call.method, 'Withdraw')
    assert.deepEqual(parsedWithdraw.call.args, withdrawRes.structuredContent.args)

    const redeemRes = await callViaHttp(
      'prepare_redeem',
      { fund: '1', earmark: 'reimbursements', release: '5' },
      'https://earmarked.space/api/mcp',
    )
    const parsedRedeem = parseSignParams(new URL(redeemRes.structuredContent.signUrl!).searchParams)
    assert.equal(parsedRedeem.call.method, 'Redeem')
    assert.deepEqual(parsedRedeem.call.args, ['1', 'reimbursements'])

    // 4. EARMARKED_SITE_URL overrides localhost
    process.env.EARMARKED_SITE_URL = 'https://staging.earmarked.space/'
    const envRes = await callViaHttp(
      'prepare_redeem',
      { fund: '1', earmark: '', release: '5' },
      'http://127.0.0.1:3000/api/mcp',
    )
    assert.ok(envRes.structuredContent.signUrl?.startsWith('https://staging.earmarked.space/sign?'))
  } finally {
    if (prevEnv === undefined) delete process.env.EARMARKED_SITE_URL
    else process.env.EARMARKED_SITE_URL = prevEnv
  }
})

test('get_authority and get_next_actions cover role-gated items, due keeper duties, and not-yet-due duties', async (t) => {
  const paths5 = realms('5')
  const evidenceHash = 'ab'.repeat(32)
  const height = 1_700_100

  function customV5Program() {
    return record(
      gnoNumber(1),
      gnoString('V5 Governance Test Fund'),
      gnoAddress(sponsor),
      gnoAddress(''),
      gnoString('active'),
      gnoString('ugnot'),
      gnoString('GNOT'),
      gnoInt(6),
      gnoNumber(100_000),
      gnoNumber(20),
      gnoNumber(150_000), // pendingFloor
      gnoNumber(1_700_150), // pendingFloorETA > height (NOT YET DUE)
      gnoNumber(height),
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
      gnoNumber(2),
      ledgerRecord(1_200_000, 700_000, 300_000, 100_000, 100_000),
      list(
        // reimbursements: active, has pending item #1 (role-gated for officer) & expired item #2 (keeper duty)
        record(
          gnoString('reimbursements'),
          gnoString(paths5.reimbursements),
          gnoAddress(sponsor),
          gnoNumber(500_000),
          gnoNumber(300_000),
          gnoBoolean(false),
          gnoBoolean(true),
          gnoNumber(100_000),
          gnoNumber(0),
          gnoNumber(0),
          gnoNumber(0),
          gnoBoolean(false),
          gnoNumber(0),
          gnoBoolean(false),
          bucketRecord('reimbursements', 400_000, 400_000, 1, false),
        ),
        // ops: frozen, pendingUnfreezeETA <= height (DUE keeper duty)
        record(
          gnoString('ops'),
          gnoString(paths5.maintenance),
          gnoAddress(sponsor),
          gnoNumber(400_000),
          gnoNumber(200_000),
          gnoBoolean(false),
          gnoBoolean(true),
          gnoNumber(0),
          gnoNumber(0),
          gnoNumber(0),
          gnoNumber(0),
          gnoBoolean(true),
          gnoNumber(1_700_090), // pendingUnfreezeETA <= height (DUE!)
          gnoBoolean(false),
          bucketRecord('ops', 0, 0, 0, false),
        ),
      ),
      bucketRecord('', 300_000, 500_000, 2, false),
      list(),
      gnoNumber(100_000),
    )
  }

  function makeV5Res(id: number, lane: string, recipientAddr: string, amount: number, status: string, deadline: number, canExpire: boolean, paid = false) {
    return record(
      gnoNumber(id),
      gnoString(lane),
      gnoAddress(recipientAddr),
      gnoNumber(amount),
      gnoString(status),
      gnoNumber(0),
      gnoNumber(deadline),
      gnoString(`Item ${id}`),
      gnoBoolean(canExpire),
      gnoBoolean(paid),
      gnoNumber(amount),
      gnoNumber(0),
      gnoNumber(amount),
      gnoString(''),
    )
  }

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(
        customV5Program(),
        list(
          list(
            makeV5Res(1, 'reimbursements', payee, 120_000, 'reserved', 1_700_200, false, false),
            makeV5Res(2, 'reimbursements', payee, 80_000, 'reserved', 1_700_080, true, false),
            makeV5Res(3, 'reimbursements', officer, 100_000, 'approved', 1_700_200, false, false),
          ),
          list(),
        ),
      )
    }
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(customV5Program())
    if (expr.startsWith(`${paths5.reimbursements}.func()`)) {
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    if (expr.startsWith(`${paths5.maintenance}.func()`)) {
      return qeval(record(gnoString('ops'), gnoAddress(clerk), list(gnoAddress(officer), gnoAddress(reviewer2)), gnoInt(2)))
    }
    if (expr === `${paths5.reimbursements}.GetExpense(1, "reimbursements", 1)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(evidenceHash),
          gnoString(''),
          makeV5Res(1, 'reimbursements', payee, 120_000, 'reserved', 1_700_200, false, false),
          gnoAddress(clerk),
          gnoNumber(0),
          gnoString(''),
        ),
      )
    }
    if (expr.includes('CheckSpend(1, "reimbursements", 1)')) {
      return qeval(
        gnoBoolean(true),
        gnoNumber(1),
        gnoNumber(700_000),
        gnoNumber(300_000),
        gnoNumber(0),
        gnoString(''),
        gnoNumber(300_000),
        gnoNumber(400_000),
        gnoNumber(600_000),
        gnoNumber(400_000),
        gnoNumber(200_000),
        gnoNumber(0),
        gnoNumber(0),
        gnoNumber(height),
      )
    }
    if (expr.includes('GetDonor(1,')) {
      return qeval(
        record(
          gnoAddress(officer),
          list(
            record(
              gnoString('reimbursements'),
              gnoNumber(200_000),
              gnoNumber(5_000),
              gnoNumber(200_000),
              gnoNumber(0),
              gnoBoolean(true),
            ),
          ),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. get_authority for clerk (requester on active reimbursements + frozen ops)
  const clerkAuth = await handleGetAuthority({ fund: '1', address: clerk, release: '5' })
  assert.equal(clerkAuth.isError, undefined)
  const clerkData = clerkAuth.structuredContent as {
    canDoNow: { submit: { team: string; allowedNow: boolean; maxAmount: string; bindingConstraint: string | null }[] }
    hardLimits: string[]
  }
  const reimbSubmit = clerkData.canDoNow.submit.find((s) => s.team === 'reimbursements')
  const opsSubmit = clerkData.canDoNow.submit.find((s) => s.team === 'ops')
  assert.equal(reimbSubmit?.allowedNow, true)
  assert.equal(reimbSubmit?.maxAmount, '300000')
  assert.equal(opsSubmit?.allowedNow, false)
  assert.equal(opsSubmit?.bindingConstraint, 'lane_frozen')
  assert.ok(clerkData.hardLimits.some((line) => /frozen/i.test(line)))
  assert.ok(clerkData.hardLimits.some((line) => /cannot decide/i.test(line)))

  // 2. get_authority for officer (finance officer + claimable payout + donor refund)
  const officerAuth = await handleGetAuthority({ fund: '1', address: officer, release: '5' })
  assert.equal(officerAuth.isError, undefined)
  const officerData = officerAuth.structuredContent as {
    roles: { donor: boolean }
    canDoNow: {
      pendingReviews: { team: string; item: string; actions: string[] }[]
      claimablePayouts: { team: string; item: string; amount: string }[]
      redeemableRefunds: { earmark: string; estimate: string }[]
    }
    hardLimits: string[]
  }
  assert.equal(officerData.roles.donor, true)
  assert.equal(officerData.canDoNow.pendingReviews.length, 1)
  assert.equal(officerData.canDoNow.pendingReviews[0].item, '1')
  assert.ok(officerData.canDoNow.pendingReviews[0].actions.includes('approve_partial'))
  assert.equal(officerData.canDoNow.claimablePayouts.length, 1)
  assert.equal(officerData.canDoNow.claimablePayouts[0].item, '3')
  assert.equal(officerData.canDoNow.redeemableRefunds.length, 1)
  assert.equal(officerData.canDoNow.redeemableRefunds[0].earmark, 'reimbursements')
  assert.ok(officerData.hardLimits.some((line) => /submitter/i.test(line)))

  // 3. get_next_actions WITHOUT address: ONLY due keeper duties + waitingByRole + upcoming not-yet-due duty
  const anonNext = await handleGetNextActions({ fund: '1', release: '5' })
  assert.equal(anonNext.isError, undefined)
  const anonData = anonNext.structuredContent as {
    actions: { kind: string; who: string; duty?: string; call: { signUrl?: string } }[]
    upcoming: { kind: string; duty: string; timing: { dueAtBlock?: string; blocksUntilDue?: string } }[]
    waitingByRole: Record<string, number>
  }
  assert.ok(anonData.actions.every((a) => a.who === 'anyone'))
  assert.deepEqual(anonData.actions.map((a) => a.kind).sort(), ['execute_unfreeze', 'expire'])
  for (const act of anonData.actions) {
    assert.ok(act.call.signUrl, `expected signUrl on ${act.kind}`)
    assert.doesNotThrow(() => parseSignParams(new URL(act.call.signUrl!).searchParams))
  }
  // Pending reserve floor (ETA 1700150 > 1700100) must be in upcoming, NOT actions
  assert.equal(anonData.actions.some((a) => a.kind === 'execute_reserve_floor'), false)
  assert.equal(anonData.upcoming.length, 1)
  assert.equal(anonData.upcoming[0].duty, 'execute_reserve_floor')
  assert.equal(anonData.upcoming[0].timing.dueAtBlock, '1700150')
  assert.equal(anonData.upcoming[0].timing.blocksUntilDue, '50')
  assert.equal(anonData.waitingByRole['Finance approver'], 1)
  assert.equal(anonData.waitingByRole['Recipient'], 1)

  // 4. get_next_actions WITH officer address: includes role-gated review, withdraw, redeem + due keeper duties
  const officerNext = await handleGetNextActions({ fund: '1', address: officer, release: '5' })
  assert.equal(officerNext.isError, undefined)
  const officerNextData = officerNext.structuredContent as {
    actions: { kind: string; who: string; why: string; call: { signUrl?: string } }[]
  }
  const reviewAction = officerNextData.actions.find((a) => a.kind === 'review')
  assert.ok(reviewAction)
  assert.equal(reviewAction.who, 'you')
  assert.match(reviewAction.why, /verify_evidence/)
  assert.ok(reviewAction.call.signUrl)
  assert.doesNotThrow(() => parseSignParams(new URL(reviewAction.call.signUrl!).searchParams))
  assert.ok(officerNextData.actions.some((a) => a.kind === 'withdraw' && a.who === 'you'))
  assert.ok(officerNextData.actions.some((a) => a.kind === 'redeem' && a.who === 'you'))
  assert.ok(officerNextData.actions.some((a) => a.kind === 'expire' && a.who === 'anyone'))
  assert.ok(officerNextData.actions.some((a) => a.kind === 'execute_unfreeze' && a.who === 'anyone'))
})

test('prepare_keeper refuses duties that are not yet due and prepares due duties with valid signUrl', async (t) => {
  const paths5 = realms('5')
  const height = 1_700_100
  const evidenceHash = 'cd'.repeat(32)

  function keeperProgram() {
    return record(
      gnoNumber(1),
      gnoString('Keeper Test Fund'),
      gnoAddress(sponsor),
      gnoAddress(''),
      gnoString('active'),
      gnoString('ugnot'),
      gnoString('GNOT'),
      gnoInt(6),
      gnoNumber(100_000),
      gnoNumber(20),
      gnoNumber(120_000),
      gnoNumber(1_700_150), // pendingFloorETA in the future (NOT DUE)
      gnoNumber(height),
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
      gnoNumber(2),
      ledgerRecord(1_000_000, 700_000, 300_000, 0, 0),
      list(
        record(
          gnoString('emergency'),
          gnoString(paths5.optimistic),
          gnoAddress(sponsor),
          gnoNumber(400_000),
          gnoNumber(250_000),
          gnoBoolean(true),
          gnoBoolean(true),
          gnoNumber(100_000),
          gnoNumber(0),
          gnoNumber(0),
          gnoNumber(0),
          gnoBoolean(false),
          gnoNumber(0),
          gnoBoolean(false),
          bucketRecord('emergency', 0, 0, 0, false),
        ),
        record(
          gnoString('maintenance'),
          gnoString(paths5.maintenance),
          gnoAddress(sponsor),
          gnoNumber(500_000),
          gnoNumber(300_000),
          gnoBoolean(false),
          gnoBoolean(true),
          gnoNumber(100_000),
          gnoNumber(600_000),
          gnoNumber(350_000),
          gnoNumber(1_700_090), // pendingCapsETA <= height (DUE!)
          gnoBoolean(false),
          gnoNumber(0),
          gnoBoolean(false),
          bucketRecord('maintenance', 0, 0, 0, false),
        ),
      ),
      bucketRecord('', 700_000, 1_000_000, 1, false),
      list(),
      gnoNumber(0),
    )
  }

  function resRec(id: number, lane: string, deadline: number, canExpire: boolean) {
    return record(
      gnoNumber(id),
      gnoString(lane),
      gnoAddress(payee),
      gnoNumber(100_000),
      gnoString('reserved'),
      gnoNumber(0),
      gnoNumber(deadline),
      gnoString('Memo'),
      gnoBoolean(canExpire),
      gnoBoolean(false),
      gnoNumber(100_000),
      gnoNumber(0),
      gnoNumber(100_000),
      gnoString(''),
    )
  }

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListReservations(1, policy.Lane')) {
      return qeval(keeperProgram(), list(list(), list()))
    }
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(keeperProgram())
    if (expr.startsWith(`${paths5.optimistic}.func()`)) {
      return qeval(record(gnoString('emergency'), gnoAddress(clerk), array(gnoAddress(officer), gnoAddress(reviewer2)), gnoNumber(20)))
    }
    if (expr.startsWith(`${paths5.maintenance}.func()`)) {
      return qeval(record(gnoString('maintenance'), gnoAddress(clerk), list(gnoAddress(officer), gnoAddress(reviewer2)), gnoInt(2)))
    }
    if (expr === `${paths5.optimistic}.GetProposal(1, "emergency", 1)`) {
      // Challenge window ends at 1700120 > height 1700100; deadline 1700200 > height
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(evidenceHash),
          gnoNumber(1_700_120),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          resRec(1, 'emergency', 1_700_200, false),
        ),
      )
    }
    if (expr === `${paths5.optimistic}.GetProposal(1, "emergency", 2)`) {
      // Challenge window ended at 1700090 <= height 1700100; deadline 1700200 > height (DUE!)
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(evidenceHash),
          gnoNumber(1_700_090),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          resRec(2, 'emergency', 1_700_200, false),
        ),
      )
    }
    if (expr === `${paths5.maintenance}.GetMilestone(1, "maintenance", 1)`) {
      // 1 approve + 1 reject across 2 reviewers with quorum 2 -> DEADLOCKED!
      return qeval(
        record(
          gnoString(evidenceHash),
          list(gnoString('approved'), gnoString('rejected')),
          list(gnoAddress(officer), gnoAddress(reviewer2)),
          resRec(1, 'maintenance', 1_700_200, false),
          gnoBoolean(false),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // Refused: expire before deadline
  const earlyExpire = await handlePrepareKeeper({ fund: '1', duty: 'expire', team: 'emergency', item: '1', release: '5' })
  assert.equal(earlyExpire.isError, true)
  assert.match(earlyExpire.content[0].text, /Deadline is block 1700200; current height is 1700100/)

  // Refused: settle while challenge window is open
  const earlySettle = await handlePrepareKeeper({ fund: '1', duty: 'settle', team: 'emergency', item: '1', release: '5' })
  assert.equal(earlySettle.isError, true)
  assert.match(earlySettle.content[0].text, /Challenge window ends at block 1700120; current height is 1700100/)

  // Refused: execute_reserve_floor before ETA
  const earlyFloor = await handlePrepareKeeper({ fund: '1', duty: 'execute_reserve_floor', release: '5' })
  assert.equal(earlyFloor.isError, true)
  assert.match(earlyFloor.content[0].text, /timelocked until block 1700150; current height is 1700100/i)

  // Refused: finalize_close while active
  const earlyClose = await handlePrepareKeeper({ fund: '1', duty: 'finalize_close', release: '5' })
  assert.equal(earlyClose.isError, true)
  assert.match(earlyClose.content[0].text, /still active/i)

  // Succeeded: settle once challenge window ended
  const dueSettle = await handlePrepareKeeper({ fund: '1', duty: 'settle', team: 'emergency', item: '2', release: '5' })
  assert.equal(dueSettle.isError, undefined)
  const settleData = dueSettle.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(settleData.method, 'Settle')
  assert.deepEqual(settleData.args, ['1', 'emergency', '2'])
  assert.ok(settleData.signUrl)
  assert.equal(parseSignParams(new URL(settleData.signUrl).searchParams).call.method, 'Settle')

  // Succeeded: resolve_deadlock on 1-1 split
  const dueDeadlock = await handlePrepareKeeper({ fund: '1', duty: 'resolve_deadlock', team: 'maintenance', item: '1', release: '5' })
  assert.equal(dueDeadlock.isError, undefined)
  const dlData = dueDeadlock.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(dlData.method, 'ResolveDeadlock')
  assert.deepEqual(dlData.args, ['1', 'maintenance', '1'])
  assert.ok(dlData.signUrl)
  assert.equal(parseSignParams(new URL(dlData.signUrl).searchParams).call.method, 'ResolveDeadlock')

  // Succeeded: execute_caps once ETA passed (unpauses team on v5)
  const dueCaps = await handlePrepareKeeper({ fund: '1', duty: 'execute_caps', team: 'maintenance', release: '5' })
  assert.equal(dueCaps.isError, undefined)
  assert.match(dueCaps.content[0].text, /unpause the team/i)
  const capsData = dueCaps.structuredContent as { method: string; args: string[]; signUrl?: string }
  assert.equal(capsData.method, 'ExecutePolicyCaps')
  assert.deepEqual(capsData.args, ['1', 'maintenance'])
  assert.ok(capsData.signUrl)
  assert.equal(parseSignParams(new URL(capsData.signUrl).searchParams).call.method, 'ExecutePolicyCaps')

  // Refused: prepare_fund into a team with a ready-but-unexecuted cap change
  const blockedEarmark = await handlePrepareFund({
    fund: '1',
    amount: '100000',
    earmark: 'maintenance',
    release: '5',
  })
  assert.equal(blockedEarmark.isError, true)
  assert.match(blockedEarmark.content[0].text, /queued limit change.*1700090/i)

  // Allowed: prepare_fund into general fund (diluted: 700,000 of 1,000,000 = 70%) includes leftover preview
  const generalFund = await handlePrepareFund({
    fund: '1',
    amount: '100000',
    earmark: '',
    release: '5',
  })
  assert.equal(generalFund.isError, undefined)
  const generalData = generalFund.structuredContent as {
    leftoverPreview?: {
      backing: string
      contributed: string
      backingPercent: number
      immediateRefundEstimate?: string
      note: string
    }
  }
  assert.ok(generalData.leftoverPreview)
  assert.equal(generalData.leftoverPreview.backing, '700000')
  assert.equal(generalData.leftoverPreview.contributed, '1000000')
  assert.equal(generalData.leftoverPreview.backingPercent, 70)
  // floor(100_000 * (700_000 + 100_000) / (1_000_000 + 100_000)) = floor(80_000_000_000 / 1_100_000) = 72_727
  assert.equal(generalData.leftoverPreview.immediateRefundEstimate, '72727')
  assert.match(generalFund.content[0].text, /backed at 70%/)
  assert.match(generalFund.content[0].text, /0\.072727 GNOT/)

  // Allowed: prepare_fund into fresh-epoch bucket (emergency has B=0, live=0) omits leftover preview
  const freshFund = await handlePrepareFund({
    fund: '1',
    amount: '100000',
    earmark: 'emergency',
    release: '5',
  })
  assert.equal(freshFund.isError, undefined)
  assert.equal((freshFund.structuredContent as { leftoverPreview?: unknown }).leftoverPreview, undefined)

  // get_authority and get_next_actions treat ready-but-unexecuted cap change as paused with exit window open
  const nextActions = await handleGetNextActions({ fund: '1', release: '5' })
  assert.equal(nextActions.isError, undefined)
  const nextData = nextActions.structuredContent as {
    actions: { duty: string; team?: string; what: string; why: string }[]
  }
  const capsAction = nextData.actions.find((a) => a.duty === 'execute_caps' && a.team === 'maintenance')
  assert.ok(capsAction)
  assert.match(capsAction.what, /unpause/i)
  assert.match(capsAction.why, /paused.*unpause/i)

  const auth = await handleGetAuthority({ fund: '1', address: clerk, release: '5' })
  assert.equal(auth.isError, undefined)
  const authData = auth.structuredContent as {
    teams: {
      team: string
      inExitWindow: boolean
      capChangeReady?: boolean
      capChangeExecutableAtBlock?: string
      exitWindowEndsAtBlock?: string
      submitAllowance?: { allowedNow: boolean; bindingConstraint: string | null }
    }[]
    hardLimits: string[]
  }
  const maintAuth = authData.teams.find((t) => t.team === 'maintenance')
  assert.ok(maintAuth)
  assert.equal(maintAuth.inExitWindow, true)
  assert.equal(maintAuth.capChangeReady, true)
  assert.equal(maintAuth.capChangeExecutableAtBlock, '1700090')
  assert.equal(maintAuth.exitWindowEndsAtBlock, undefined)
  assert.equal(maintAuth.submitAllowance?.allowedNow, false)
  assert.equal(maintAuth.submitAllowance?.bindingConstraint, 'exit_window')
  assert.ok(authData.hardLimits.some((line) => /ready limit change/i.test(line) && /earmarked deposits are blocked/i.test(line)))
})

test('prepare_evidence output verifies with handleVerifyEvidence using the same content and nonce', async () => {
  const recordText = 'Decision record: renew CI runner for 120,000 ugnot.\nChecked authority and spend limits.\n'
  const prepared = await handlePrepareEvidence({ content: recordText })
  assert.equal(prepared.isError, undefined)
  const data = prepared.structuredContent as {
    nonce: string
    proofDigest: string
    byteLength: number
    reminder: string
  }
  assert.match(data.nonce, /^[a-f0-9]{64}$/)
  assert.match(data.proofDigest, /^[a-f0-9]{64}$/)
  assert.equal(data.byteLength, Buffer.byteLength(recordText, 'utf8'))
  assert.match(data.reminder, /verify_evidence/)

  const expectedCommitment = createHash('sha256')
    .update(`shared-budget/v1\n1\ngrants\n9\n${data.proofDigest}\n`)
    .digest('hex')

  const verified = await handleVerifyEvidence({
    fund: '1',
    team: 'grants',
    item: '9',
    fileBase64: Buffer.from(recordText, 'utf8').toString('base64'),
    nonce: data.nonce,
    release: '5',
    expectedCommitment,
  })
  assert.equal(verified.isError, undefined)
  const verData = verified.structuredContent as { matches: boolean; proofDigest: string; computedCommitment: string }
  assert.equal(verData.matches, true)
  assert.equal(verData.proofDigest, data.proofDigest)
  assert.equal(verData.computedCommitment, expectedCommitment)

  // Also test with explicit nonce
  const fixedNonce = '0123456789abcdef'.repeat(4)
  const preparedFixed = await handlePrepareEvidence({ content: recordText, nonce: fixedNonce })
  assert.equal(preparedFixed.isError, undefined)
  assert.equal((preparedFixed.structuredContent as { nonce: string }).nonce, fixedNonce)
})

test('prepare_review rejects settled, vetoed, non-reserved, expired, frozen-approve/settle, and early-settle items', async (t) => {
  const paths5 = realms('5')
  const height = 1_700_100
  const commitment = 'ef'.repeat(32)

  function reviewProgram(opts: { agentFrozen?: boolean; grantsFrozen?: boolean } = {}) {
    return record(
      gnoNumber(2),
      gnoString('Review Guard Fund'),
      gnoAddress(sponsor),
      gnoAddress(''),
      gnoString('active'),
      gnoString('ugnot'),
      gnoString('GNOT'),
      gnoInt(6),
      gnoNumber(100_000),
      gnoNumber(20),
      gnoNumber(0),
      gnoNumber(0),
      gnoNumber(height),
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
      gnoNumber(2),
      ledgerRecord(1_000_000, 700_000, 300_000, 0, 0),
      list(
        v5PolicyRecord('agent', paths5.optimistic, 400_000, 200_000, 100_000, { frozen: opts.agentFrozen }),
        v5PolicyRecord('grants', paths5.escalation, 900_000, 500_000, 100_000, { frozen: opts.grantsFrozen }),
      ),
      bucketRecord('', 700_000, 1_000_000, 1, false),
      list(),
      gnoNumber(0),
    )
  }

  function resRec(id: number, lane: string, status: string, deadline: number, canExpire = false) {
    return record(
      gnoNumber(id),
      gnoString(lane),
      gnoAddress(payee),
      gnoNumber(100_000),
      gnoString(status),
      gnoNumber(0),
      gnoNumber(deadline),
      gnoString(`Item ${id}`),
      gnoBoolean(canExpire),
      gnoBoolean(false),
      gnoNumber(100_000),
      gnoNumber(0),
      gnoNumber(100_000),
      gnoString(''),
    )
  }

  let programOpts: { agentFrozen?: boolean; grantsFrozen?: boolean } = {}
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    if (expr.includes('ListReservations(2, policy.Lane')) {
      return qeval(reviewProgram(programOpts), list(list(), list()))
    }
    if (expr === `${paths5.treasury}.GetProgram(2)`) return qeval(reviewProgram(programOpts))
    if (expr.startsWith(`${paths5.optimistic}.func()`)) {
      return qeval(record(gnoString('agent'), gnoAddress(clerk), array(gnoAddress(officer), gnoAddress(reviewer2)), gnoNumber(20)))
    }
    if (expr.startsWith(`${paths5.escalation}.func()`)) {
      return qeval(
        record(
          gnoString('grants'),
          gnoAddress(clerk),
          gnoAddress(sponsor),
          gnoAddress(officer),
          list(gnoAddress(sponsor), gnoAddress(reviewer2)),
          gnoInt(2),
        ),
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
      )
    }
    // Item 1: already settled optimistic proposal (status=approved, settled=true)
    if (expr === `${paths5.optimistic}.GetProposal(2, "agent", 1)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_050),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(true),
          resRec(1, 'agent', 'approved', 1_700_200, false),
        ),
      )
    }
    // Item 2: vetoed optimistic proposal
    if (expr === `${paths5.optimistic}.GetProposal(2, "agent", 2)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_120),
          gnoAddress(officer),
          gnoString('Missing invoice'),
          gnoBoolean(false),
          resRec(2, 'agent', 'rejected', 1_700_200, false),
        ),
      )
    }
    // Item 3: open optimistic proposal still before challengeEnd (1_700_130 > 1_700_100)
    if (expr === `${paths5.optimistic}.GetProposal(2, "agent", 3)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_130),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          resRec(3, 'agent', 'reserved', 1_700_200, false),
        ),
      )
    }
    // Item 4: optimistic proposal past challengeEnd (1_700_090 <= 1_700_100) and before deadline
    if (expr === `${paths5.optimistic}.GetProposal(2, "agent", 4)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_090),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          resRec(4, 'agent', 'reserved', 1_700_200, false),
        ),
      )
    }
    // Item 5: expired optimistic proposal (deadline 1_700_080 <= height 1_700_100)
    if (expr === `${paths5.optimistic}.GetProposal(2, "agent", 5)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoNumber(1_700_050),
          gnoAddress(''),
          gnoString(''),
          gnoBoolean(false),
          resRec(5, 'agent', 'reserved', 1_700_080, true),
        ),
      )
    }
    // Escalation item 1: already approved (status != reserved)
    if (expr === `${paths5.escalation}.GetRequest(2, "grants", 1)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoInt(2),
          gnoNumber(100_000),
          gnoString('approved'),
          gnoNumber(0),
          gnoString(''),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          resRec(1, 'grants', 'approved', 1_700_200, false),
        ),
      )
    }
    // Escalation item 2: pending reserved item
    if (expr === `${paths5.escalation}.GetRequest(2, "grants", 2)`) {
      return qeval(
        record(
          gnoBoolean(false),
          gnoString(commitment),
          gnoInt(2),
          gnoNumber(100_000),
          gnoString(''),
          gnoNumber(0),
          gnoString(''),
          list(gnoString(''), gnoString('')),
          list(gnoAddress(''), gnoAddress('')),
          resRec(2, 'grants', 'reserved', 1_700_200, false),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Already settled item #1 on agent team -> rejected
  const settled = await handlePrepareReview({ fund: '2', team: 'agent', item: '1', action: 'settle', release: '5' })
  assert.equal(settled.isError, true)
  assert.match(settled.content[0].text, /already settled/i)

  // 2. Vetoed item #2 -> rejected
  const vetoed = await handlePrepareReview({ fund: '2', team: 'agent', item: '2', action: 'settle', release: '5' })
  assert.equal(vetoed.isError, true)
  assert.match(vetoed.content[0].text, /vetoed/i)

  // 3. Optimistic settle before challengeEnd -> rejected with the block where settle opens
  const earlySettle = await handlePrepareReview({ fund: '2', team: 'agent', item: '3', action: 'settle', release: '5' })
  assert.equal(earlySettle.isError, true)
  assert.match(earlySettle.content[0].text, /1700130/)

  // 4. Optimistic veto after challengeEnd -> rejected; settle after challengeEnd -> succeeds
  const lateVeto = await handlePrepareReview({ fund: '2', team: 'agent', item: '4', action: 'veto', reason: 'Late', release: '5' })
  assert.equal(lateVeto.isError, true)
  assert.match(lateVeto.content[0].text, /1700090/)

  const okSettle = await handlePrepareReview({ fund: '2', team: 'agent', item: '4', action: 'settle', release: '5' })
  assert.equal(okSettle.isError, undefined)
  assert.equal((okSettle.structuredContent as { method: string }).method, 'Settle')

  // 5. Expired item -> rejected
  const expired = await handlePrepareReview({ fund: '2', team: 'agent', item: '5', action: 'settle', release: '5' })
  assert.equal(expired.isError, true)
  assert.match(expired.content[0].text, /deadline/i)

  // 6. Non-reserved escalation item -> rejected
  const nonReserved = await handlePrepareReview({ fund: '2', team: 'grants', item: '1', action: 'approve', release: '5' })
  assert.equal(nonReserved.isError, true)
  assert.match(nonReserved.content[0].text, /approved, not pending/i)

  // 7. Frozen team blocks approve, approve_partial, and settle, while allowing reject and veto
  programOpts = { agentFrozen: true, grantsFrozen: true }
  const frozenSettle = await handlePrepareReview({ fund: '2', team: 'agent', item: '4', action: 'settle', release: '5' })
  assert.equal(frozenSettle.isError, true)
  assert.match(frozenSettle.content[0].text, /frozen/i)

  const frozenVeto = await handlePrepareReview({ fund: '2', team: 'agent', item: '3', action: 'veto', reason: 'Bad spend', release: '5' })
  assert.equal(frozenVeto.isError, undefined)

  const frozenApprove = await handlePrepareReview({ fund: '2', team: 'grants', item: '2', action: 'approve', release: '5' })
  assert.equal(frozenApprove.isError, true)
  assert.match(frozenApprove.content[0].text, /frozen/i)

  const frozenPartial = await handlePrepareReview({
    fund: '2', team: 'grants', item: '2', action: 'approve_partial', approvedAmount: '50000', reason: 'Cut', release: '5',
  })
  assert.equal(frozenPartial.isError, true)
  assert.match(frozenPartial.content[0].text, /frozen/i)

  const frozenReject = await handlePrepareReview({ fund: '2', team: 'grants', item: '2', action: 'reject', release: '5' })
  assert.equal(frozenReject.isError, undefined)
})

test('prepare_submit_request enforces fund status, retired/frozen/exit-window, escalation recipients, and v3-v4 optimistic hold buffer', async (t) => {
  const paths5 = realms('5')
  const paths4 = realms('4')
  const paths3 = realms('3')
  const digest = 'ab'.repeat(32)
  // Use valid g1 bech32 addresses from existing test constants
  const rev1 = sponsor
  const rev2 = reviewer2
  const outsider = payee

  let v5Status = 'active'
  let grantsPolicyOpts: { frozen?: boolean; retired?: boolean; pendingCapsETA?: number } = {}
  let priorExposure = 0

  function makeV5Prog() {
    return record(
      gnoNumber(1),
      gnoString('Submit Guard Fund'),
      gnoAddress(sponsor),
      gnoAddress(''),
      gnoString(v5Status),
      gnoString('ugnot'),
      gnoString('GNOT'),
      gnoInt(6),
      gnoNumber(100_000),
      gnoNumber(20),
      gnoNumber(0),
      gnoNumber(0),
      gnoNumber(1_700_100),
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
      gnoNumber(0),
      ledgerRecord(1_000_000, 1_000_000, 0, 0, 0),
      list(
        record(
          gnoString('grants'),
          gnoString(paths5.escalation),
          gnoAddress(sponsor),
          gnoNumber(900_000),
          gnoNumber(500_000),
          gnoBoolean(false),
          gnoBoolean(true),
          gnoNumber(0),
          gnoNumber(grantsPolicyOpts.pendingCapsETA ? 800_000 : 0),
          gnoNumber(grantsPolicyOpts.pendingCapsETA ? 400_000 : 0),
          gnoNumber(grantsPolicyOpts.pendingCapsETA ?? 0),
          gnoBoolean(Boolean(grantsPolicyOpts.frozen)),
          gnoNumber(0),
          gnoBoolean(Boolean(grantsPolicyOpts.retired)),
          bucketRecord('grants', 0, 0, 0, false),
        ),
      ),
      bucketRecord('', 1_000_000, 1_000_000, 1, false),
      list(),
      gnoNumber(0),
    )
  }

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const expr = decodeQevalExpression(input)
    const spend = allowedSpendCheck(expr)
    if (spend) return spend
    if (expr === `${paths5.treasury}.GetProgram(1)`) return qeval(makeV5Prog())
    if (expr === `${paths4.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord(1))
    if (expr === `${paths3.treasury}.GetProgram(1)`) {
      return qeval(
        record(
          gnoNumber(1),
          gnoString('V3 Grant'),
          gnoAddress(sponsor),
          gnoString('active'),
          gnoNumber(100_000),
          gnoNumber(1_500_000),
          gnoNumber(1_505_000),
          gnoNumber(5_000),
          gnoNumber(300),
          gnoNumber(300),
          gnoNumber(0),
          gnoNumber(0),
          gnoNumber(0),
          gnoBoolean(false),
          gnoNumber(0),
          ledgerRecord(1_000_000, 1_000_000, 0, 0, 0),
          list(
            record(
              gnoString('emergency'),
              gnoString(paths3.optimistic),
              gnoAddress(sponsor),
              gnoNumber(400_000),
              gnoNumber(250_000),
              gnoBoolean(true),
              gnoBoolean(true),
              gnoNumber(0),
            ),
          ),
        ),
      )
    }
    if (expr.startsWith(`${paths3.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('emergency'),
          gnoAddress(clerk),
          array(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    if (expr.startsWith(`${paths5.escalation}.func()`)) {
      return qeval(
        record(
          gnoString('grants'),
          gnoAddress(clerk),
          gnoAddress(rev1), // pettyApprover (also a reviewer)
          gnoAddress(officer), // financeOfficer
          list(gnoAddress(rev1), gnoAddress(rev2)), // 2 reviewers, quorum 2
          gnoInt(2),
        ),
        record(gnoNumber(50_000), gnoNumber(200_000), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
      )
    }
    if (expr.includes('GetExposure(1, "grants"')) {
      return qeval(gnoNumber(priorExposure))
    }
    if (expr.startsWith(`${paths4.optimistic}.func()`)) {
      return qeval(
        record(
          gnoString('emergency'),
          gnoAddress(clerk),
          array(gnoAddress(officer), gnoAddress(reviewer2)),
          gnoNumber(20),
        ),
      )
    }
    throw new Error(`Unexpected qeval: ${expr}`)
  })

  // 1. Fund not active -> rejected
  v5Status = 'issuance_closed'
  const closedFund = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: outsider, amount: '10000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(closedFund.isError, true)
  assert.match(closedFund.content[0].text, /issuance_closed/)
  v5Status = 'active'

  // 2. Retired, frozen, and open exit window -> rejected
  grantsPolicyOpts = { retired: true }
  const retiredRes = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: outsider, amount: '10000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(retiredRes.isError, true)
  assert.match(retiredRes.content[0].text, /retired/i)

  grantsPolicyOpts = { frozen: true }
  const frozenRes = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: outsider, amount: '10000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(frozenRes.isError, true)
  assert.match(frozenRes.content[0].text, /frozen/i)

  grantsPolicyOpts = { pendingCapsETA: 1_700_200 }
  const exitWindowRes = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: outsider, amount: '10000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(exitWindowRes.isError, true)
  assert.match(exitWindowRes.content[0].text, /exit window/i)
  grantsPolicyOpts = {}

  // 3. Escalation recipient conflicts:
  // Tier 1: pettyApprover cannot be recipient
  priorExposure = 0
  const tier1Petty = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: rev1, amount: '40000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier1Petty.isError, true)
  assert.match(tier1Petty.content[0].text, /petty approver/i)

  // Tier 2: financeOfficer cannot be recipient (direct or via prior exposure bump)
  const tier2Finance = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: officer, amount: '100000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier2Finance.isError, true)
  assert.match(tier2Finance.content[0].text, /finance approver/i)

  priorExposure = 40_000
  const tier2FinanceBump = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: officer, amount: '20000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier2FinanceBump.isError, true)
  assert.match(tier2FinanceBump.content[0].text, /finance approver/i)

  // Tier 1 allows financeOfficer when total exposure <= pettyLimit
  priorExposure = 0
  const tier1FinanceOk = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: officer, amount: '30000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier1FinanceOk.isError, undefined)

  // Tier 3: recipient who is a reviewer leaves only 1 eligible reviewer (< quorum 2) -> rejected
  priorExposure = 0
  const tier3Deadlock = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: rev2, amount: '250000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier3Deadlock.isError, true)
  assert.match(tier3Deadlock.content[0].text, /quorum/i)

  // Tier 3 via prior exposure bump
  priorExposure = 180_000
  const tier3DeadlockBump = await handlePrepareSubmitRequest({
    fund: '1', team: 'grants', recipient: rev2, amount: '30000', holdBlocks: '50', proofDigest: digest, release: '5',
  })
  assert.equal(tier3DeadlockBump.isError, true)
  assert.match(tier3DeadlockBump.content[0].text, /quorum/i)

  // 4. Release 3 optimistic needs holdBlocks > challengeBlocks (20 + 1 = 21); releases 4 and 5 need challengeBlocks + 2 (22)
  const v3ShortHold = await handlePrepareSubmitRequest({
    fund: '1', team: 'emergency', recipient: outsider, amount: '50000', holdBlocks: '20', proofDigest: digest, release: '3',
  })
  assert.equal(v3ShortHold.isError, true)
  assert.match(v3ShortHold.content[0].text, /at least 21/)

  const v3ValidHold = await handlePrepareSubmitRequest({
    fund: '1', team: 'emergency', recipient: outsider, amount: '50000', holdBlocks: '21', proofDigest: digest, release: '3',
  })
  assert.equal(v3ValidHold.isError, undefined)

  const v4ShortHold = await handlePrepareSubmitRequest({
    fund: '1', team: 'emergency', recipient: outsider, amount: '50000', holdBlocks: '21', proofDigest: digest, release: '4',
  })
  assert.equal(v4ShortHold.isError, true)
  assert.match(v4ShortHold.content[0].text, /at least 22/)

  const v4ValidHold = await handlePrepareSubmitRequest({
    fund: '1', team: 'emergency', recipient: outsider, amount: '50000', holdBlocks: '22', proofDigest: digest, release: '4',
  })
  assert.equal(v4ValidHold.isError, undefined)
})

test('defaultGnokeyRunner handles early child exit without unhandled EPIPE crash', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'earmarked-epipe-test-'))
  const passFile = join(dir, 'pass.txt')
  await writeFile(passFile, `${'x'.repeat(65_536)}\n`, 'utf8')
  try {
    // Spawn node with non-existent "maketx" file so it exits immediately without reading stdin.
    const res = await handleSignAndBroadcast(
      { realm: realms('5').treasury, release: '5', method: 'Fund', args: ['1', ''], confirm: false },
      { agentKey: 'agent-clerk', passwordFile: passFile, gnokeyBin: process.execPath },
    )
    assert.equal(res.isError, true)
    assert.match(res.content[0].text, /Simulation failed/i)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
