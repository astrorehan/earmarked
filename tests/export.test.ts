import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET as exportGet } from '../app/api/export/route'
import { formatDecimalAmount } from '../lib/assets'
import { realms, type HistoryTransaction, type Program } from '../lib/budget'
import {
  buildExportRows,
  escapeCsvCell,
  EXPORT_COLUMNS,
  fetchBlockTimes,
  serializeExportCsv,
} from '../lib/export'

const sponsor = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const payee = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const donor = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const keeper = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'

const sampleProgram: Pick<Program, 'release' | 'asset'> = {
  release: '6',
  asset: 'ugnot',
}

test('formatDecimalAmount converts ugnot cleanly with BigInt precision and leaves other denoms raw', () => {
  assert.equal(formatDecimalAmount('1000000', 'ugnot'), '1')
  assert.equal(formatDecimalAmount('150000', 'ugnot'), '0.15')
  assert.equal(formatDecimalAmount('1', 'ugnot'), '0.000001')
  assert.equal(formatDecimalAmount('123456789012345', 'ugnot'), '123456789.012345')
  assert.equal(formatDecimalAmount('0', 'ugnot'), '0')
  assert.equal(formatDecimalAmount('500', 'grc20:credits'), '500')
  assert.equal(formatDecimalAmount('500', 'uother'), '500')
  assert.equal(formatDecimalAmount(undefined, 'ugnot'), '')
  assert.equal(formatDecimalAmount('', 'ugnot'), '')
})

test('escapeCsvCell quotes commas, quotes, newlines and neutralizes spreadsheet formulas', () => {
  assert.equal(escapeCsvCell('plain'), 'plain')
  assert.equal(escapeCsvCell('0.15'), '0.15')
  assert.equal(escapeCsvCell('2026-12-07T14:00:00.000Z'), '2026-12-07T14:00:00.000Z')
  assert.equal(escapeCsvCell('Hotel, flights'), '"Hotel, flights"')
  assert.equal(escapeCsvCell('Say "ok"'), '"Say ""ok"""')
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"')
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`)
  assert.equal(escapeCsvCell('+1+1'), `"'+1+1"`)
  assert.equal(escapeCsvCell('-cmd'), `"'-cmd"`)
  assert.equal(escapeCsvCell('@formula'), `"'@formula"`)
  assert.equal(escapeCsvCell('\tindented'), `"'	indented"`)
})

test('buildExportRows maps all columns, separates actor vs recipient, and respects row caps', () => {
  const hash1 = 'a1'.repeat(32)
  const hash2 = 'b2'.repeat(32)
  const transactions: HistoryTransaction[] = [
    {
      hash: hash1,
      height: 1693100,
      index: 0,
      events: [
        {
          type: 'ProgramFunded',
          amount: '400000',
          actor: donor,
          earmark: 'reimbursements',
        },
        {
          type: 'ProgramFunded',
          amount: '800000',
          actor: sponsor,
          earmark: '',
        },
        {
          type: 'Approved',
          lane: 'reimbursements',
          item: '1',
          amount: '200000',
          actor: payee,
          recipient: payee,
          memo: 'Conference hotel',
          note: 'Hotel only',
        },
        {
          type: 'Withdrawn',
          lane: 'reimbursements',
          item: '1',
          amount: '200000',
          actor: payee,
          recipient: payee,
        },
      ],
    },
    {
      hash: hash2,
      height: 1693200,
      index: 1,
      events: [
        {
          type: 'DepositReturned',
          earmark: 'docs',
          amount: '150000',
          actor: keeper,
          recipient: donor,
        },
        {
          type: 'DepositRescued',
          earmark: 'docs',
          amount: '500',
          actor: keeper,
          recipient: donor,
          asset: 'uwrong',
        },
        {
          type: 'Redeemed',
          earmark: '',
          amount: '100000',
          actor: sponsor,
          reason: 'closed',
        },
      ],
    },
  ]

  const blockTimes = new Map<number, string>([
    [1693100, '2026-12-07T10:00:00.000Z'],
    [1693200, '2026-12-07T11:00:00.000Z'],
  ])

  const { rows, truncated } = buildExportRows(sampleProgram, transactions, blockTimes)
  assert.equal(truncated, false)
  assert.equal(rows.length, 7)

  // Earmarked deposit
  assert.deepEqual(rows[0], {
    date_utc: '2026-12-07T10:00:00.000Z',
    block: '1693100',
    tx_hash: hash1,
    event: 'ProgramFunded',
    team: '',
    earmark: 'reimbursements',
    actor: donor,
    recipient: '',
    amount: '0.4',
    amount_raw: '400000',
    denom: 'ugnot',
    memo: '',
  })

  // General fund deposit maps empty earmark string to "general"
  assert.equal(rows[1].earmark, 'general')
  assert.equal(rows[1].amount, '0.8')

  // Approved: treasury event only has recipient, so actor stays empty and memo+note are joined
  assert.equal(rows[2].actor, '')
  assert.equal(rows[2].recipient, payee)
  assert.equal(rows[2].team, 'reimbursements')
  assert.equal(rows[2].memo, 'Conference hotel · Hotel only')

  // Withdrawn: payee signed the call, so both actor and recipient are payee
  assert.equal(rows[3].actor, payee)
  assert.equal(rows[3].recipient, payee)

  // DepositReturned: keeper called, donor received
  assert.equal(rows[4].actor, keeper)
  assert.equal(rows[4].recipient, donor)
  assert.equal(rows[4].earmark, 'docs')

  // DepositRescued: uses rescued asset denom and raw amount
  assert.equal(rows[5].denom, 'uwrong')
  assert.equal(rows[5].amount, '500')
  assert.equal(rows[5].amount_raw, '500')

  // Redeemed: donor is both actor and recipient, reason fills memo
  assert.equal(rows[6].actor, sponsor)
  assert.equal(rows[6].recipient, sponsor)
  assert.equal(rows[6].earmark, 'general')
  assert.equal(rows[6].memo, 'closed')

  // Row cap sets truncated flag
  const capped = buildExportRows(sampleProgram, transactions, blockTimes, 3)
  assert.equal(capped.rows.length, 3)
  assert.equal(capped.truncated, true)

  // CSV serialization starts with the exact header and uses CRLF
  const csv = serializeExportCsv(rows.slice(0, 1))
  const lines = csv.split('\r\n')
  assert.equal(lines[0], EXPORT_COLUMNS.join(','))
  assert.equal(
    lines[1],
    `2026-12-07T10:00:00.000Z,1693100,${hash1},ProgramFunded,,reimbursements,${donor},,0.4,400000,ugnot,`,
  )
})

/** The heights an index request asks the time of, or undefined when it asks for something else. */
function askedHeights(init?: RequestInit) {
  const { query } = JSON.parse(String(init?.body)) as { query: string }
  if (!query.includes('getBlocks')) return
  return [...query.matchAll(/height: \{eq: (\d+)\}/g)].map((match) => Number(match[1]))
}

const blockTimes = (heights: number[], time: string) =>
  Response.json({ data: Object.fromEntries(heights.map((height, i) => [`b${i}`, [{ height, time }]])) })

test('fetchBlockTimes asks for every unknown block in one read, caches results, and tolerates failures', async (t) => {
  const reads: number[][] = []
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    const heights = askedHeights(init)!
    reads.push(heights)
    return blockTimes(heights.filter((height) => height !== 101), '2026-12-07T12:00:00.877972171Z')
  })

  const cache = new Map<number, string>()
  const first = await fetchBlockTimes([100, 100, 101, 102], '6', cache)
  assert.deepEqual([...first], [[100, '2026-12-07T12:00:00.877Z'], [102, '2026-12-07T12:00:00.877Z']])
  assert.deepEqual(reads, [[100, 101, 102]])

  // Known blocks are not asked for again.
  assert.equal((await fetchBlockTimes([100], '6', cache)).get(100), '2026-12-07T12:00:00.877Z')
  assert.equal(reads.length, 1)

  t.mock.method(globalThis, 'fetch', async () => Response.json({ errors: [{ message: 'no' }] }, { status: 400 }))
  assert.deepEqual([...(await fetchBlockTimes([100, 103], '6', cache)).keys()], [100])
})

test('fetchBlockTimes reads each chain from its own index and never shares cached times between chains', async (t) => {
  const reads: { url: string, heights: number[] }[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    const heights = askedHeights(init)!
    reads.push({ url: String(input), heights })
    const time = String(input).includes('onyx') ? '2026-12-07T12:00:00Z' : '2026-12-17T01:00:00Z'
    return blockTimes(heights, time)
  })
  // The same height is a different block on each chain.
  assert.equal((await fetchBlockTimes([424242], 'mainnet')).get(424242), '2026-12-17T01:00:00.000Z')
  assert.equal((await fetchBlockTimes([424242], '6')).get(424242), '2026-12-07T12:00:00.000Z')
  assert.equal((await fetchBlockTimes([424242], 'mainnet')).get(424242), '2026-12-17T01:00:00.000Z')
  assert.deepEqual(reads.map(({ url }) => url), [
    'https://indexer.gno.land/graphql/query',
    'https://indexer.onyx.testnets.gno.land/graphql/query',
  ])
})

function gnoNumber(value: number | bigint, type = '1024') {
  if (value === 0 || value === 0n) return { T: { value: type } }
  const bytes = Buffer.alloc(8)
  bytes.writeBigInt64LE(BigInt(value))
  return { T: { value: type }, N: bytes.toString('base64') }
}
const gnoString = (value: string) => ({ T: { value: '16' }, V: { value } })
const gnoAddress = (value: string) => ({ T: { ID: '.uverse.address' }, V: { value } })
const gnoBoolean = (value: boolean) => gnoNumber(Number(value), '4')
const record = (...fields: unknown[]) => ({ V: { Fields: fields } })
const list = (...items: unknown[]) => ({
  V: { Base: { List: items }, Offset: '0', Length: String(items.length) },
})

function qeval(...results: unknown[]) {
  return Response.json({
    result: {
      response: {
        ResponseBase: { Data: Buffer.from(JSON.stringify({ results })).toString('base64') },
      },
    },
  })
}

function v2ProgramRecord() {
  const policy = (path: string) =>
    record(gnoString(path), gnoAddress(sponsor), gnoNumber(1000), gnoNumber(500), gnoBoolean(true), gnoNumber(0))
  return record(
    gnoNumber(3),
    gnoAddress(sponsor),
    gnoString('active'),
    gnoNumber(10),
    gnoNumber(100),
    gnoNumber(10),
    gnoNumber(15),
    gnoNumber(1),
    gnoNumber(0),
    record(gnoNumber(400), gnoNumber(400), gnoNumber(0), gnoNumber(0), gnoNumber(0)),
    policy(realms('2').maintenance),
    policy(realms('2').reimbursements),
  )
}

test('GET /api/export validates inputs, pages through history with cursors, and reports Onyx errors cleanly', async (t) => {
  const badRelease = await exportGet(new NextRequest('http://localhost/api/export?release=99&program=3'))
  assert.equal(badRelease.status, 400)
  const badProgram = await exportGet(new NextRequest('http://localhost/api/export?release=2&program=abc'))
  assert.equal(badProgram.status, 400)

  const treasury = realms('2').treasury
  const makeTx = (n: number, height: number) => ({
    hash: n.toString(16).padStart(64, '0'),
    block_height: height,
    index: 0,
    response: {
      events: [
        {
          type: 'Withdrawn',
          pkg_path: treasury,
          attrs: [
            { key: 'program', value: '3' },
            { key: 'lane', value: 'maintenance' },
            { key: 'item', value: String(n) },
            { key: 'recipient', value: payee },
            { key: 'amount', value: '50000' },
          ],
        },
      ],
    },
  })

  let graphqlCalls = 0
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input)
    if (url.pathname === '/abci_query') return qeval(v2ProgramRecord())
    const heights = askedHeights(init)
    if (heights) return blockTimes(heights, '2026-12-07T08:30:00Z')
    graphqlCalls++
    if (graphqlCalls === 1) {
      // Return 16 records (TRANSACTIONS_PER_PAGE + 1) so getHistory returns a cursor for page 2
      const page1 = Array.from({ length: 16 }, (_, idx) => makeTx(idx + 1, 1500000 - idx))
      return Response.json({ data: { latestBlockHeight: 1500010, getTransactions: page1 } })
    }
    // Page 2 has 2 remaining records and no further cursor
    const page2 = [makeTx(16, 1499985), makeTx(17, 1499984)]
    return Response.json({ data: { latestBlockHeight: 1500010, getTransactions: page2 } })
  })

  const ok = await exportGet(new NextRequest('http://localhost/api/export?release=2&program=3'))
  assert.equal(ok.status, 200)
  assert.equal(graphqlCalls, 2)
  assert.equal(ok.headers.get('content-type'), 'text/csv; charset=utf-8')
  assert.equal(ok.headers.get('content-disposition'), 'attachment; filename="earmarked-v2-3-all.csv"')
  assert.equal(ok.headers.get('x-export-rows'), '17')
  assert.equal(ok.headers.get('x-export-truncated'), 'false')
  const csv = await ok.text()
  const dataLines = csv.trim().split('\r\n')
  assert.equal(dataLines.length, 18) // 1 header + 17 rows
  assert.match(dataLines[1], /^2026-12-07T08:30:00\.000Z,1500000,/)

  // When Onyx is down, return a clear 502 JSON error
  t.mock.method(globalThis, 'fetch', async () => new Response('Bad gateway', { status: 502 }))
  const down = await exportGet(new NextRequest('http://localhost/api/export?release=2&program=3'))
  assert.equal(down.status, 502)
  const errBody = (await down.json()) as { error: string }
  assert.match(errBody.error, /unavailable/i)
})
