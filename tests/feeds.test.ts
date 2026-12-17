import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GET as getAddressFeed } from '../app/api/feed/address/route'
import { GET as getFundFeed } from '../app/api/feed/fund/route'
import { GET as getUpdatesFeed } from '../app/updates/feed.xml/route'
import { FollowDialog, PersonalFeedPanel } from '../components/treasury/follow-dialog'
import {
  realms,
  secondsPerBlock,
  SITE_URL,
  type Bucket,
  type HistoryTransaction,
  type LanePolicy,
  type Program,
  type Reservation,
  type Workspace,
} from '../lib/budget'
import {
  addressActionEntryId,
  ATOM_CONTENT_TYPE,
  blockHeightToIso,
  buildAddressFeedEntriesForFund,
  buildFundFeedEntries,
  escapeXml,
  FEED_CACHE_CONTROL,
  formatFundEventTitle,
  renderAtomFeed,
} from '../lib/feeds'
import type { FundNextActionsResult, NextActionEntry } from '../lib/mcp/authority'
import type { PreparedCallData } from '../lib/mcp/format'
import { PROJECT_UPDATES } from '../lib/updates'

const sponsor = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const reviewer = 'g15yj279rungs8866wc2l2urjw6tedejywdpq8jq'
const applicant = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const v6 = realms('6')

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
const qeval = (...results: unknown[]) =>
  Response.json({
    result: {
      response: {
        ResponseBase: {
          Data: Buffer.from(JSON.stringify({ results })).toString('base64'),
        },
      },
    },
  })

function emptyBucket(earmark: string): Bucket {
  return {
    earmark,
    balance: { funded: '500000', available: '350000', reserved: '150000', claimable: '0', paid: '0' },
    contributed: '500000',
    donors: 1,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  }
}

function sampleProgram(): Program {
  const reimb: LanePolicy = {
    lane: 'reimbursements',
    path: v6.reimbursements,
    registered: true,
    periodCap: '500000',
    itemCap: '300000',
    used: '150000',
    earmark: emptyBucket('reimbursements'),
  }
  const docs: LanePolicy = {
    lane: 'docs',
    path: v6.openGrants,
    registered: true,
    periodCap: '400000',
    itemCap: '100000',
    used: '60000',
    earmark: emptyBucket('docs'),
  }
  return {
    id: '3',
    release: '6',
    title: 'Gno Q1 & Ops <Grant>',
    sponsor,
    status: 'active',
    asset: 'ugnot',
    assetSymbol: 'GNOT',
    assetDecimals: 6,
    reserveFloor: '100000',
    startHeight: '1693157',
    issueEndHeight: '4693157',
    periodBlocks: '1000000',
    maxHoldBlocks: '1000000',
    period: '0',
    activeReservations: '1',
    balance: { funded: '1350000', available: '510000', reserved: '800000', claimable: '0', paid: '40000' },
    policies: { reimbursements: reimb, docs },
    policyList: [reimb, docs],
    general: emptyBucket(''),
  }
}

function v6BucketRecord(earmark: string) {
  return record(
    gnoString(earmark),
    record(gnoNumber(500000), gnoNumber(350000), gnoNumber(150000), gnoNumber(0), gnoNumber(0)),
    gnoNumber(500000),
    gnoNumber(1, '32'),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
  )
}

function v6ProgramRecord(id = 3, title = 'Gno Q1 & Ops <Grant>') {
  const policy = record(
    gnoString('reimbursements'),
    gnoString(v6.reimbursements),
    gnoAddress(sponsor),
    gnoNumber(500000),
    gnoNumber(300000),
    gnoBoolean(false),
    gnoBoolean(true),
    gnoNumber(150000),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(0),
    gnoBoolean(false),
    v6BucketRecord('reimbursements'),
  )
  return record(
    gnoNumber(id),
    gnoString(title),
    gnoAddress(sponsor),
    gnoAddress(''),
    gnoString('active'),
    gnoString('ugnot'),
    gnoString('GNOT'),
    gnoNumber(6, '32'),
    gnoNumber(100000),
    gnoNumber(10),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(1693200),
    gnoNumber(1693157),
    gnoNumber(4693157),
    gnoNumber(0),
    gnoNumber(3000000),
    gnoNumber(1000000),
    gnoNumber(1000000),
    gnoNumber(0),
    gnoNumber(0),
    gnoNumber(0),
    gnoBoolean(false),
    gnoNumber(1),
    record(gnoNumber(1350000), gnoNumber(510000), gnoNumber(800000), gnoNumber(0), gnoNumber(40000)),
    list(policy),
    v6BucketRecord(''),
    list(),
    gnoNumber(0),
  )
}

function v6ReservationRecord(id = 1, memo = 'Onyx RPC & <hosting>', status = 'reserved') {
  return record(
    gnoNumber(id),
    gnoString('reimbursements'),
    gnoAddress(applicant),
    gnoNumber(150000),
    gnoString(status),
    gnoNumber(0),
    gnoNumber(2593173),
    gnoString(memo),
    gnoBoolean(false),
    gnoBoolean(false),
    gnoNumber(150000),
    gnoNumber(150000),
    gnoNumber(0),
    gnoString(''),
  )
}

const dummyCall: PreparedCallData = {
  release: '6',
  fund: '3',
  realm: v6.treasury,
  method: 'Withdraw',
  args: ['3', 'reimbursements', '1'],
  gnokeyCommand: 'gnokey maketx call ...',
  txlinkUrl: 'https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6$help&func=Withdraw',
  signUrl: `${SITE_URL}/sign`,
}

test('escapeXml and renderAtomFeed escape reserved XML characters and strip control bytes', () => {
  assert.equal(
    escapeXml(`A & B <tag> "quote" 'apos'\x00\x08\x1f`),
    'A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;apos&apos;',
  )

  const xml = renderAtomFeed({
    id: 'tag:earmarked.space,2026:test:1',
    title: 'Q1 & <Ops> "Fund"',
    subtitle: "Sponsor's <notes> & updates",
    selfUrl: `${SITE_URL}/api/feed/fund?program=3&release=6`,
    alternateUrl: `${SITE_URL}/treasury?program=3&release=6`,
    updated: '2026-12-08T00:00:00.000Z',
    entries: [
      {
        id: 'tag:earmarked.space,2026:entry:1',
        title: 'Reimbursements: 0.15 GNOT requested for RPC & <CI>',
        link: `${SITE_URL}/treasury?program=3&release=6&lane=reimbursements&item=1`,
        updated: '2026-12-08T00:00:00.000Z',
        summary: `Amount: 0.15 GNOT & "verified" <ok>\x00`,
      },
    ],
  })

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">'))
  assert.ok(xml.includes('<title>Q1 &amp; &lt;Ops&gt; &quot;Fund&quot;</title>'))
  assert.ok(xml.includes('<subtitle>Sponsor&apos;s &lt;notes&gt; &amp; updates</subtitle>'))
  assert.ok(xml.includes('href="https://earmarked.space/api/feed/fund?program=3&amp;release=6"'))
  assert.ok(xml.includes('<title>Reimbursements: 0.15 GNOT requested for RPC &amp; &lt;CI&gt;</title>'))
  assert.ok(xml.includes('<summary>Amount: 0.15 GNOT &amp; &quot;verified&quot; &lt;ok&gt;</summary>'))
  assert.ok(!xml.includes('\x00'))
})

test('buildFundFeedEntries produces plain-English titles, stable tx+event ids, and block-anchored timestamps', () => {
  const program = sampleProgram()
  const item: Reservation = {
    id: '1',
    lane: 'reimbursements',
    recipient: applicant,
    amount: '150000',
    status: 'reserved',
    period: '0',
    deadline: '2593173',
    memo: 'Onyx RPC hosting',
    canExpire: false,
    paid: false,
  }
  const itemsByKey = new Map([['reimbursements:1', item]])
  const hash = 'ab'.repeat(32)
  const transactions: HistoryTransaction[] = [
    {
      hash,
      height: 1693173,
      index: 0,
      events: [
        { type: 'Reserved', lane: 'reimbursements', item: '1', amount: '150000', actor: applicant },
        { type: 'ProgramFunded', earmark: 'reimbursements', amount: '400000', actor: reviewer },
      ],
    },
  ]

  const anchorTimeMs = Date.parse('2026-12-07T12:00:00.000Z')
  const clock = { height: 1693183, timeMs: anchorTimeMs }
  const entries = buildFundFeedEntries(program, transactions, itemsByKey, clock, 1693183)

  assert.equal(entries.length, 2)
  assert.equal(entries[0].id, `tag:earmarked.space,2026:fund:6:3:tx:${hash}:0`)
  assert.equal(entries[1].id, `tag:earmarked.space,2026:fund:6:3:tx:${hash}:1`)
  assert.equal(entries[0].title, 'Reimbursements: 0.15 GNOT requested for Onyx RPC hosting')
  assert.equal(entries[1].title, 'Reimbursements: 0.40 GNOT earmarked')
  assert.equal(entries[0].link, `${SITE_URL}/treasury?program=3&release=6&lane=reimbursements&item=1`)
  assert.equal(entries[1].link, `${SITE_URL}/treasury/members?program=3&release=6&by=donors`)
  assert.equal(
    entries[0].updated,
    new Date(anchorTimeMs - Math.round(10 * secondsPerBlock('6') * 1000)).toISOString(),
  )
  assert.equal(blockHeightToIso(1693183, '6', clock), '2026-12-07T12:00:00.000Z')
  // Mainnet blocks come slower, so the same distance in blocks is further back in time.
  assert.equal(blockHeightToIso(1693173, '6', clock), new Date(anchorTimeMs - 37_000).toISOString())
  assert.equal(blockHeightToIso(1693173, 'mainnet', clock), new Date(anchorTimeMs - 39_200).toISOString())

  assert.equal(
    formatFundEventTitle(
      { type: 'Approved', lane: 'reimbursements', item: '1', amount: '100000', released: '50000' },
      program,
      item,
    ),
    'Reimbursements: 0.10 GNOT partially approved for Onyx RPC hosting',
  )
})

test('addressActionEntryId changes when item state changes and buildAddressFeedEntriesForFund includes grant decisions', () => {
  const program = sampleProgram()
  const baseItem: Reservation = {
    id: '1',
    lane: 'docs',
    recipient: applicant,
    amount: '50000',
    requested: '60000',
    status: 'reserved',
    period: '0',
    deadline: '2593173',
    memo: 'Docs translation',
    note: 'Core concepts first',
    canExpire: false,
    paid: false,
  }
  const makeResult = (item: Reservation, actions: NextActionEntry[], frozen = false): FundNextActionsResult => {
    const updatedProgram: Program = frozen
      ? {
          ...program,
          policies: {
            ...program.policies,
            docs: { ...program.policies.docs, frozen: true },
          },
          policyList: program.policyList?.map((p) => (p.lane === 'docs' ? { ...p, frozen: true } : p)),
        }
      : program
    const workspace: Workspace = {
      height: '1693500',
      program: updatedProgram,
      refund: null,
      activity: {
        reimbursements: { items: [], next: null },
        docs: { items: [item], next: null },
      },
    }
    return {
      release: '6',
      fund: '3',
      address: applicant,
      status: 'active',
      height: '1693500',
      workspace,
      teams: [
        { lane: 'reimbursements', kind: 'reimbursements', title: 'Reimbursements', item: 'Expense', rule: 'Finance' },
        { lane: 'docs', kind: 'open_grants', title: 'Docs', item: 'Application', rule: 'Committee' },
      ],
      rolesByLane: {},
      itemDetailsByKey: new Map(),
      donorReceipt: null,
      actions,
      upcoming: [],
      waitingByRole: {},
      attentionCount: actions.length,
    }
  }

  const reviewAction: NextActionEntry = {
    kind: 'review',
    what: 'Review docs grant application #1',
    why: 'Waiting for your review.',
    who: 'you',
    team: 'docs',
    item: '1',
    timing: { currentHeight: '1693500', expiresAtBlock: '2593173' },
    call: dummyCall,
  }
  const withdrawAction: NextActionEntry = {
    kind: 'withdraw',
    what: 'Withdraw approved payout for docs #1',
    why: 'Approved and payable to you.',
    who: 'you',
    team: 'docs',
    item: '1',
    timing: { currentHeight: '1693500' },
    call: dummyCall,
  }
  const keeperAction: NextActionEntry = {
    kind: 'expire',
    duty: 'expire',
    what: 'Expire docs grant application #1',
    why: 'Deadline passed.',
    who: 'anyone',
    team: 'docs',
    item: '1',
    timing: { currentHeight: '1693500', dueAtBlock: '1693400' },
    call: dummyCall,
  }

  const reservedId = addressActionEntryId(makeResult(baseItem, [reviewAction]), reviewer, reviewAction)
  const frozenId = addressActionEntryId(makeResult(baseItem, [reviewAction], true), reviewer, reviewAction)
  const approvedId = addressActionEntryId(
    makeResult({ ...baseItem, status: 'approved' }, [withdrawAction]),
    applicant,
    withdrawAction,
  )
  const expiredId = addressActionEntryId(makeResult(baseItem, [keeperAction]), applicant, keeperAction)

  assert.notEqual(reservedId, frozenId)
  assert.notEqual(reservedId, approvedId)
  assert.notEqual(approvedId, expiredId)

  const approvedBuilt = buildAddressFeedEntriesForFund(
    makeResult({ ...baseItem, status: 'approved' }, [keeperAction, withdrawAction]),
    applicant,
    { height: 1693500, timeMs: Date.parse('2026-12-07T15:00:00Z') },
  )
  assert.equal(approvedBuilt.personal.length, 1)
  assert.equal(approvedBuilt.keeper.length, 1)
  assert.match(approvedBuilt.personal[0].title, /grant application #1 approved \(0\.05 GNOT ready to collect\)/)
  assert.match(approvedBuilt.personal[0].summary, /Approved in part \(0\.05 GNOT of 0\.06 GNOT\)/)
  assert.equal(approvedBuilt.personal[0].link, `${SITE_URL}/treasury?program=3&release=6&lane=docs&item=1`)

  const rejectedBuilt = buildAddressFeedEntriesForFund(
    makeResult({ ...baseItem, status: 'rejected', note: 'Out of scope' }, []),
    applicant,
    { height: 1693500, timeMs: Date.parse('2026-12-07T15:00:00Z') },
  )
  assert.equal(rejectedBuilt.personal.length, 1)
  assert.match(rejectedBuilt.personal[0].id, /:grant_decision:docs:1:rejected$/)
  assert.match(rejectedBuilt.personal[0].title, /grant application #1 was not approved/)
  assert.match(rejectedBuilt.personal[0].summary, /Out of scope/)
})

test('feed routes return 400 with plain messages on invalid parameters without fetching Onyx', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('Should not call fetch on invalid params')
  })

  for (const query of ['', 'program=0', 'program=abc', 'program=3&release=99']) {
    const res = await getFundFeed(new NextRequest(`http://localhost/api/feed/fund?${query}`))
    assert.equal(res.status, 400, `expected 400 for fund query "${query}"`)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.match(res.headers.get('content-type') ?? '', /^text\/plain/)
  }

  for (const query of [
    '',
    'address=notanaddress',
    `address=${reviewer}&release=99`,
    `address=${reviewer}&program=0&release=6`,
  ]) {
    const res = await getAddressFeed(new NextRequest(`http://localhost/api/feed/address?${query}`))
    assert.equal(res.status, 400, `expected 400 for address query "${query}"`)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.match(res.headers.get('content-type') ?? '', /^text\/plain/)
  }

  assert.equal(fetchMock.mock.callCount(), 0)
})

test('GET /api/feed/fund returns valid Atom XML, handles empty history, and degrades when indexer or Onyx is down', async (t) => {
  const hash = '0c'.repeat(32)
  let mode: 'events' | 'empty' | 'indexer-down' | 'onyx-down' = 'events'

  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    if (mode === 'onyx-down') return new Response('down', { status: 503 })
    if (url.pathname === '/status') {
      return Response.json({
        result: {
          sync_info: {
            latest_block_height: '1693200',
            latest_block_time: '2026-12-07T14:00:00Z',
          },
        },
      })
    }
    if (url.pathname === '/abci_query') {
      return qeval(v6ProgramRecord(), list(list(v6ReservationRecord())), gnoNumber(1693200))
    }
    if (mode === 'indexer-down') return new Response('indexer down', { status: 503 })
    if (mode === 'empty') {
      return Response.json({ data: { latestBlockHeight: 1693200, getTransactions: [] } })
    }
    return Response.json({
      data: {
        latestBlockHeight: 1693200,
        getTransactions: [
          {
            hash: Buffer.from(hash, 'hex').toString('base64'),
            block_height: 1693190,
            index: 0,
            response: {
              events: [
                {
                  type: 'Reserved',
                  pkg_path: v6.treasury,
                  attrs: [
                    { key: 'program', value: '3' },
                    { key: 'lane', value: 'reimbursements' },
                    { key: 'item', value: '1' },
                    { key: 'amount', value: '150000' },
                    { key: 'recipient', value: applicant },
                  ],
                },
              ],
            },
          },
        ],
      },
    })
  })

  const ok = await getFundFeed(new NextRequest('https://earmarked.space/api/feed/fund?program=3&release=6'))
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('content-type'), ATOM_CONTENT_TYPE)
  assert.equal(ok.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const okXml = await ok.text()
  assert.ok(okXml.includes('<title>Gno Q1 &amp; Ops &lt;Grant&gt; · Activity · Earmarked</title>'))
  assert.ok(okXml.includes(`<id>tag:earmarked.space,2026:fund:6:3:tx:${hash}:0</id>`))
  assert.ok(okXml.includes('<title>Reimbursements: 0.15 GNOT requested for Onyx RPC &amp; &lt;hosting&gt;</title>'))

  mode = 'empty'
  const empty = await getFundFeed(new NextRequest('https://earmarked.space/api/feed/fund?program=3&release=6'))
  assert.equal(empty.status, 200)
  assert.equal(empty.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const emptyXml = await empty.text()
  assert.ok(emptyXml.includes('<feed xmlns="http://www.w3.org/2005/Atom">'))
  assert.ok(!emptyXml.includes('<entry>'))

  mode = 'indexer-down'
  const indexerDown = await getFundFeed(new NextRequest('https://earmarked.space/api/feed/fund?program=3&release=6'))
  assert.equal(indexerDown.status, 200)
  assert.equal(indexerDown.headers.get('content-type'), ATOM_CONTENT_TYPE)
  assert.equal(indexerDown.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const indexerDownXml = await indexerDown.text()
  assert.equal(indexerDownXml.match(/<entry>/g)?.length, 1)
  assert.ok(indexerDownXml.includes('temporarily unavailable'))

  mode = 'onyx-down'
  const onyxDown = await getFundFeed(new NextRequest('https://earmarked.space/api/feed/fund?program=3&release=6'))
  assert.equal(onyxDown.status, 200)
  assert.equal(onyxDown.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const onyxDownXml = await onyxDown.text()
  assert.equal(onyxDownXml.match(/<entry>/g)?.length, 1)
  assert.ok(onyxDownXml.includes('temporarily unavailable'))
})

test('GET /api/feed/address handles empty wallet funds and degrades cleanly when Onyx or indexer is down', async (t) => {
  let mode: 'empty' | 'down' = 'empty'
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    if (mode === 'down') return new Response('down', { status: 503 })
    if (url.pathname === '/status') {
      return Response.json({
        result: {
          sync_info: { latest_block_height: '1693200', latest_block_time: '2026-12-07T14:00:00Z' },
        },
      })
    }
    return Response.json({ data: { latestBlockHeight: 1693200, getTransactions: [] } })
  })

  const empty = await getAddressFeed(
    new NextRequest(`https://earmarked.space/api/feed/address?address=${reviewer}&release=6`),
  )
  assert.equal(empty.status, 200)
  assert.equal(empty.headers.get('content-type'), ATOM_CONTENT_TYPE)
  assert.equal(empty.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const emptyXml = await empty.text()
  assert.ok(emptyXml.includes('<feed xmlns="http://www.w3.org/2005/Atom">'))
  assert.ok(!emptyXml.includes('<entry>'))

  mode = 'down'
  const down = await getAddressFeed(
    new NextRequest(`https://earmarked.space/api/feed/address?address=${reviewer}&program=3&release=6`),
  )
  assert.equal(down.status, 200)
  assert.equal(down.headers.get('content-type'), ATOM_CONTENT_TYPE)
  assert.equal(down.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const downXml = await down.text()
  assert.equal(downXml.match(/<entry>/g)?.length, 1)
  assert.ok(downXml.includes('temporarily unavailable'))
})

test('address feeds find older payouts, disclose partial results and keep per-fund subscriptions independent', async (t) => {
  let fundIds = [1, 2, 3, 4, 5, ...Array<number>(10).fill(1), 6]
  let failedFund = 0
  let failNextPage = false
  const reads: number[] = []
  let indexReads = 0
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input)
    if (url.pathname === '/status') return Response.json({})
    if (url.pathname === '/abci_query') {
      const expr = Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString()
      const id = Number(expr.match(/GetProgram\((\d+)\)/)?.[1])
      if (expr.includes('[][]ReservationView')) {
        reads.push(id)
        if (id === failedFund) return Response.json({}, { status: 404 })
        return qeval(v6ProgramRecord(id, 'Fund #' + id), list(list(v6ReservationRecord(1, 'Payout', 'approved'))))
      }
      if (id) return qeval(v6ProgramRecord(id))
      if (expr.includes('GetDonor(')) return qeval(record(gnoAddress(applicant), list()))
      if (expr.includes('GetRoles(')) return qeval(record(gnoString('reimbursements'), gnoAddress(sponsor), gnoAddress(reviewer)))
      throw new Error(expr)
    }
    indexReads++
    const { where, limit } = JSON.parse(String(init?.body)).variables
    const before = where._and?.[0]._or[0].block_height.lt
    if (before && failNextPage) return Response.json({ errors: ['index unavailable'] })
    const transactions = fundIds.map((fund, i) => ({
      block_height: 1693200 - i, index: 0,
      response: { events: [{ type: 'Reserved', pkg_path: v6.treasury, attrs: [
        { key: 'program', value: String(fund) }, { key: 'recipient', value: applicant },
      ] }] },
    })).filter(tx => !before || tx.block_height < before).slice(0, limit)
    return Response.json({ data: { latestBlockHeight: 1693200, getTransactions: transactions } })
  })
  async function read(program = '') {
    reads.length = 0
    indexReads = 0
    const url = SITE_URL + '/api/feed/address?address=' + applicant + '&release=6' + program
    return (await getAddressFeed(new NextRequest(url))).text()
  }
  const full = await read()
  assert.equal(indexReads, 2)
  assert.deepEqual(reads, [1, 2, 3, 4, 5, 6])
  assert.match(full, /Fund #6: Withdraw approved payout/)
  assert.doesNotMatch(full, /term="status"/)

  failNextPage = true
  const partialIndex = await read()
  assert.match(partialIndex, /Fund #1: Withdraw approved payout/)
  assert.match(partialIndex, /term="status"/)
  assert.match(partialIndex, /transaction index/i)
  failNextPage = false

  failedFund = 2
  const partial = await read()
  assert.match(partial, /Fund #6: Withdraw approved payout/)
  assert.match(partial, /Fund #2 is temporarily unavailable/)
  assert.match(partial, /term="status"/)
  assert.doesNotMatch(partial, /Fund #2: Withdraw/)
  failedFund = 0

  fundIds = Array<number>(61).fill(1)
  const cappedPages = await read()
  assert.equal(indexReads, 4)
  assert.deepEqual(reads, [1])
  assert.match(cappedPages, /term="status"/)

  fundIds = Array.from({ length: 12 }, (_, i) => i + 1)
  fundIds.push(1, 1, 1, 1)
  assert.doesNotMatch(await read(), /term="status"/)
  fundIds.push(13)
  const capped = await read()
  assert.equal(reads.length, 12)
  assert.match(capped, /Fund #12: Withdraw approved payout/)
  assert.match(capped, /term="status"/)
  assert.match(capped, /Follow this fund/)
  const single = await read('&program=13')
  assert.equal(indexReads, 0)
  assert.deepEqual(reads, [13])
  assert.match(single, /Fund #13: Withdraw approved payout/)
  assert.doesNotMatch(single, /term="status"/)
})

test('GET /updates/feed.xml serves all releases newest first as valid Atom 1.0', async () => {
  const res = await getUpdatesFeed()
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), ATOM_CONTENT_TYPE)
  assert.equal(res.headers.get('cache-control'), FEED_CACHE_CONTROL)
  const xml = await res.text()
  assert.equal(xml.match(/<entry>/g)?.length, PROJECT_UPDATES.length)
  assert.ok(xml.indexOf('Release 6') < xml.indexOf('Release 5'))
  assert.ok(xml.indexOf('Release 5') < xml.indexOf('Release 4'))
  assert.ok(xml.indexOf('Release 4') < xml.indexOf('Release 3'))
  assert.ok(xml.indexOf('Release 3') < xml.indexOf('Releases 1 &amp; 2'))
  assert.doesNotMatch(xml, /Dana Darurat/i)
})

test('FollowDialog and PersonalFeedPanel render feed URLs and Discord, Slack and Telegram/email steps', () => {
  const dialogHtml = renderToStaticMarkup(
    createElement(FollowDialog, {
      programId: '3',
      programTitle: 'Gno Ecosystem Q1 Earmarked Grant',
      release: '6',
      address: reviewer,
      onClose: () => {},
    }),
  )
  assert.match(dialogHtml, /\/api\/feed\/fund\?program=3&amp;release=6/)
  assert.match(dialogHtml, new RegExp(`/api/feed/address\\?address=${reviewer}&amp;program=3&amp;release=6`))
  assert.match(dialogHtml, /MonitoRSS/)
  assert.match(dialogHtml, /\/feed subscribe/)
  assert.match(dialogHtml, /Telegram or email/)
  assert.match(dialogHtml, /up to 12 recent funds/)
  assert.doesNotMatch(dialogHtml, /Cover all funds/)

  const panelHtml = renderToStaticMarkup(
    createElement(PersonalFeedPanel, {
      address: reviewer,
      release: '6',
      onOpenGuide: () => {},
    }),
  )
  assert.match(panelHtml, new RegExp(`/api/feed/address\\?address=${reviewer}&amp;release=6`))
})

test('a feed link without a release keeps reading the Onyx release 6 fund it was made for', async (t) => {
  const hosts = new Set<string>()
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    hosts.add(new URL(input).host)
    return new Response('down', { status: 503 })
  })
  const fund = await getFundFeed(new NextRequest('https://earmarked.space/api/feed/fund?program=3'))
  const address = await getAddressFeed(new NextRequest(`https://earmarked.space/api/feed/address?address=${reviewer}`))
  assert.equal(fund.status, 200)
  assert.equal(address.status, 200)
  assert.ok(hosts.size > 0)
  for (const host of hosts) assert.match(host, /onyx/, `${host} is not an Onyx endpoint`)
})
