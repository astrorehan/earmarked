import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/treasury/route'
import { DEMO, realms, transactionLink } from '../lib/budget'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const customPolicy = 'gno.land/r/example/expenses/v3'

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

function programRecord() {
  const policy = (path: string) =>
    record(
      gnoString(path),
      gnoAddress(sponsor),
      gnoNumber(1000),
      gnoNumber(500),
      gnoNumber(1, '4'),
      gnoNumber(0),
    )
  return record(
    gnoNumber(9),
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
    policy(customPolicy),
  )
}

function request(query: string) {
  return GET(new NextRequest(`http://localhost/api/treasury?${query}`))
}

test('policy roles project address fields from the exact realm pinned in the program', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    const expression = Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString()
    if (expression === `${realms('2').treasury}.GetProgram(9)`) return qeval(programRecord())
    assert.match(expression, /^gno\.land\/r\/example\/expenses\/v3\.func\(\)/)
    assert.match(expression, /GetRoles\(9\); return r\.Clerk, r\.FinanceOfficer/)
    return qeval(gnoAddress(clerk), gnoAddress(officer))
  })
  const response = await request('view=policy&release=2&program=9&lane=reimbursements')
  assert.equal(response.status, 200)
  assert.equal(fetch.mock.callCount(), 2)
  assert.deepEqual(await response.json(), { submitter: clerk, reviewers: [officer] })
})

test('transaction lookup reports pending and discovers a confirmed v2 program by its event', async (t) => {
  const hash = 'a1'.repeat(32)
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { message: 'not found' } }),
  )
  assert.deepEqual(await (await request(`view=transaction&hash=${hash}`)).json(), {
    status: 'submitted',
    id: null,
  })
  fetch.mock.mockImplementation(async () =>
    Response.json({
      result: {
        tx_result: {
          ResponseBase: {
            Events: [
              {
                type: 'ProgramCreated',
                pkg_path: realms('2').treasury,
                attrs: [{ key: 'program', value: '9' }],
              },
            ],
          },
        },
      },
    }),
  )
  assert.deepEqual(await (await request(`view=transaction&hash=${hash}`)).json(), {
    status: 'confirmed',
    id: '9',
    release: '2',
  })
})

test('proof endpoint decodes native Onyx bank and Gno events without counting a payout twice', async (t) => {
  const bank = {
    '@type': '/bank.TransferEvent',
    from: sponsor,
    to: clerk,
    coins: '600000ugnot',
  }
  const withdrawal = {
    '@type': '/tm.Event',
    type: 'Withdrawn',
    pkg_path: realms('2').treasury,
    attrs: [{ key: 'recipient', value: clerk }, { key: 'amount', value: '600000' }],
  }
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(String(input), transactionLink(DEMO.payoutTx))
    return Response.json({
      result: {
        height: '1468696',
        tx_result: { ResponseBase: { Error: null, Events: [bank, withdrawal] } },
      },
    })
  })
  const response = await request(`view=proof&hash=${DEMO.payoutTx.toUpperCase()}`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.status, 'success')
  assert.equal(result.hash, DEMO.payoutTx)
  assert.equal(result.height, '1468696')
  assert.equal(result.rawRpcUrl, transactionLink(DEMO.payoutTx))
  assert.deepEqual(result.events[1], {
    type: 'Withdrawn', pkg_path: realms('2').treasury, attrs: withdrawal.attrs,
  })
  assert.deepEqual(result.transfers, [{
    source: 'bank', amount: '600000', denom: 'ugnot', sender: sponsor, recipient: clerk,
  }])
})

test('proof endpoint reads base64 ABCI attributes and labels unmatched funding as a ledger event', async (t) => {
  const encode = (text: string) => Buffer.from(text).toString('base64')
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    result: {
      height: 1468590,
      tx_result: {
        code: 0,
        events: [
          { type: 'transfer', attributes: [
            { key: encode('sender'), value: encode(clerk) },
            { key: encode('recipient'), value: encode(officer) },
            { key: encode('amount'), value: encode('10ugnot,2uother') },
          ] },
          { type: 'ProgramFunded', pkg_path: realms('1').treasury, attrs: [
            { key: 'sponsor', value: sponsor },
            { key: 'amount', value: '1000000' },
          ] },
        ],
      },
    },
  }))
  const response = await request(`view=proof&hash=${DEMO.fundingTx}`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.events[0].attrs[2].value, '10ugnot,2uother')
  assert.deepEqual(result.transfers, [
    { source: 'bank', amount: '10', denom: 'ugnot', sender: clerk, recipient: officer },
    { source: 'bank', amount: '2', denom: 'uother', sender: clerk, recipient: officer },
    { source: 'ledger', amount: '1000000', denom: 'ugnot', sender: sponsor },
  ])
})

test('proof endpoint validates the hash and reports missing and rejected transactions', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { message: 'Internal error', data: 'tx not found' },
  }))
  const hash = 'a1'.repeat(32)
  assert.equal((await request('view=proof&hash=wrong')).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await request(`view=proof&hash=${hash}`)).status, 404)
  fetch.mock.mockImplementation(async () => Response.json({
    result: {
      height: '1468630',
      tx_result: { ResponseBase: { Error: { value: 'shared balance exceeded' }, Events: [
        { '@type': '/bank.TransferEvent', from: sponsor, to: clerk, coins: '200000ugnot' },
      ] } },
    },
  }))
  const body = await (await request(`view=proof&hash=${hash}`)).json()
  assert.equal(body.status, 'error')
  assert.equal(body.error, 'shared balance exceeded')
  assert.deepEqual(body.transfers, [])
})

test('history groups only matching indexed events and accepts an empty Onyx index response', async (t) => {
  const hash = '0a'.repeat(32)
  const treasury = realms('2').treasury
  const event = (program: string, type: string, path: string) => ({
    type,
    pkg_path: path,
    attrs: [
      { key: 'program', value: program },
      { key: 'amount', value: '400' },
    ],
  })
  let populated = true
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    if (new URL(input).pathname === '/abci_query') return qeval(programRecord())
    const body = JSON.parse(String(init?.body))
    assert.match(body.query, /heightAndIndex: DESC/)
    const records = populated
      ? [
          {
            hash: Buffer.from(hash, 'hex').toString('base64'),
            block_height: 1468510,
            index: 0,
            response: {
              events: [
                event('9', 'ProgramFunded', treasury),
                event('99', 'ProgramFunded', treasury),
                event('9', 'OtherEvent', 'gno.land/r/another/test/v1'),
              ],
            },
          },
        ]
      : null
    return Response.json({ data: { latestBlockHeight: 1468520, getTransactions: records } })
  })
  const populatedResponse = await request('view=history&release=2&program=9')
  assert.equal(populatedResponse.status, 200)
  const result = await populatedResponse.json()
  assert.equal(result.transactions[0].hash, hash)
  assert.deepEqual(result.transactions[0].events, [{ type: 'ProgramFunded', amount: '400' }])
  populated = false
  const emptyResponse = await request('view=history&release=2&program=9')
  assert.equal(emptyResponse.status, 200)
  assert.deepEqual((await emptyResponse.json()).transactions, [])
})

test('wallet directory finds a finance officer from the confirmed policy configuration', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    const open = [...body.query].filter((character) => character === '{').length
    const closed = [...body.query].filter((character) => character === '}').length
    assert.equal(open, closed)
    assert.match(body.query, /on MsgCall/)
    return Response.json({
      data: {
        latestBlockHeight: 1468520,
        getTransactions: [
          {
            hash: 'a1'.repeat(32),
            block_height: 1468510,
            index: 0,
            messages: [
              { value: { pkg_path: customPolicy, func: 'Configure', args: ['9', clerk, officer] } },
            ],
            response: {
              events: [
                {
                  type: 'PolicyRegistered',
                  pkg_path: realms('2').treasury,
                  attrs: [
                    { key: 'program', value: '9' },
                    { key: 'path', value: customPolicy },
                  ],
                },
              ],
            },
          },
        ],
      },
    })
  })
  const response = await request(`view=wallet-programs&release=2&address=${officer}`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ids: ['9'], next: null })
})

test('review queue hides items that the assigned reviewer received or already decided', async (t) => {
  const reserved = (id: number, recipient: string) =>
    record(
      gnoNumber(id),
      gnoString('reimbursements'),
      gnoAddress(recipient),
      gnoNumber(200),
      gnoString('reserved'),
      gnoNumber(0),
      gnoNumber(50),
      gnoNumber(0, '4'),
      gnoNumber(0, '4'),
    )
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    const expression = Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString()
    if (expression === `${realms('2').treasury}.GetProgram(9)`) return qeval(programRecord())
    if (expression.includes('GetRoles(9)')) return qeval(gnoAddress(clerk), gnoAddress(officer))
    if (expression.includes('ListReservations(9')) {
      return qeval(
        list(reserved(1, officer), reserved(2, sponsor), reserved(3, sponsor)),
        gnoNumber(-1),
      )
    }
    assert.match(
      expression,
      /\[\]string\{GetExpense\(9, 2\).Decision, GetExpense\(9, 3\).Decision\}/,
    )
    return qeval(list(gnoString('approved'), gnoString('')))
  })
  const response = await request(
    `view=activity&release=2&program=9&lane=reimbursements&filter=review&address=${officer}`,
  )
  assert.equal(response.status, 200)
  const { items } = await response.json()
  assert.deepEqual(
    items.map((item: { id: string }) => item.id),
    ['3'],
  )
})

const v3 = realms('3')
const lanes = [
  { lane: 'repairs', path: v3.maintenance, address: sponsor, periodCap: '810', itemCap: '410', canBreachFloor: false, registered: true, used: '70' },
  { lane: 'reimbursements', path: v3.reimbursements, address: clerk, periodCap: '620', itemCap: '320', canBreachFloor: false, registered: true, used: '90' },
  { lane: 'emergency', path: v3.optimistic, address: officer, periodCap: '230', itemCap: '130', canBreachFloor: true, registered: true, used: '10' },
  { lane: 'micro-grants', path: customPolicy, address: sponsor, periodCap: '140', itemCap: '51', canBreachFloor: false, registered: true, used: '50' },
]

function v3ProgramRecord({ id = 9, status = 'closed', pruned = false, policies = lanes } = {}) {
  return record(
    gnoNumber(id), gnoString('Operations and relief'), gnoAddress(sponsor), gnoString(status),
    gnoNumber(125), gnoNumber(11), gnoNumber(167), gnoNumber(156), gnoNumber(17), gnoNumber(31),
    gnoNumber(8), gnoNumber(173), gnoNumber(8), gnoBoolean(pruned), gnoNumber(0),
    record(gnoNumber(1000), gnoNumber(0), gnoNumber(0), gnoNumber(0), gnoNumber(1000)),
    list(...policies.map((policy) => record(
      gnoString(policy.lane), gnoString(policy.path), gnoAddress(policy.address),
      gnoNumber(Number(policy.periodCap)), gnoNumber(Number(policy.itemCap)),
      gnoBoolean(policy.canBreachFloor), gnoBoolean(policy.registered), gnoNumber(pruned ? 0 : Number(policy.used)),
    ))),
  )
}

function v3Reservation(
  { id = 7, lane = 'emergency', status = 'canceled', recipient = clerk, memo = 'Pump repair', expired = false, paid = false } = {},
) {
  return record(
    gnoNumber(id), gnoString(lane), gnoAddress(recipient), gnoNumber(111), gnoString(status),
    gnoNumber(7), gnoNumber(150), gnoString(memo), gnoBoolean(expired), gnoBoolean(paid),
  )
}

function rpcInput(input: URL | string) {
  const url = new URL(input)
  return {
    path: JSON.parse(url.searchParams.get('path')!),
    data: Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString(),
  }
}

test('v3 workspace decodes the complete ProgramView, dynamic reservation pages, ClaimView and memos', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (new URL(input).pathname === '/status') {
      return Response.json({ result: { sync_info: { latest_block_height: '175' } } })
    }
    const { data } = rpcInput(input)
    assert.ok(data.startsWith(`${v3.treasury}.`))
    assert.match(data, /GetProgram\(9\)/)
    assert.match(data, /GetClaim\(9, "refund", 0\)/)
    assert.match(data, /range program\.Policies/)
    assert.match(data, /ListReservations\(9, policy\.Lane, 0, 7\)/)
    return qeval(v3ProgramRecord(), record(gnoBoolean(true), gnoAddress(sponsor), gnoNumber(800), gnoBoolean(true)),
      list(list(), list(), list(v3Reservation()), list(v3Reservation({ lane: 'micro-grants', status: 'approved', memo: 'Garden supplies', paid: true }))))
  })
  const response = await request('release=3&program=9')
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(result.height, '175')
  assert.deepEqual(result.program, {
    id: '9', release: '3', title: 'Operations and relief', sponsor, status: 'closed', reserveFloor: '125',
    startHeight: '11', issueEndHeight: '167', issueBlocks: '156', periodBlocks: '17', maxHoldBlocks: '31',
    period: '8', closedHeight: '173', closedPeriod: '8', pruned: false, activeReservations: '0',
    balance: { funded: '1000', available: '0', reserved: '0', claimable: '0', paid: '1000' },
    policies: Object.fromEntries(lanes.map((policy) => [policy.lane, policy])), policyList: lanes,
  })
  assert.deepEqual(result.refund, { recipient: sponsor, amount: '800', paid: true })
  assert.deepEqual(Object.keys(result.activity), lanes.map(({ lane }) => lane))
  assert.deepEqual(result.activity.emergency, {
    next: null,
    items: [{ id: '7', lane: 'emergency', recipient: clerk, amount: '111', status: 'canceled',
      period: '7', deadline: '150', memo: 'Pump repair', canExpire: false, paid: false }],
  })
  assert.equal(result.activity['micro-grants'].items[0].paid, true)
  assert.equal(result.activity['micro-grants'].items[0].memo, 'Garden supplies')
})

test('v3 native program directory preserves its before cursor and reports pruned programs', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    switch (data) {
      case `${v3.treasury}.ListPrograms(0, 7)`:
        return qeval(list(...[9, 8, 7, 6, 5, 4, 3].map((id) => v3ProgramRecord({ id, pruned: id === 9 }))))
      case `${v3.treasury}.LatestProgramID()`:
        return qeval(gnoNumber(10))
      case `${v3.treasury}.ListPrograms(int(LatestProgramID() - 3), 7)`:
        return qeval(list(...[3, 2, 1].map((id) => v3ProgramRecord({ id, policies: [] }))))
      default:
        assert.fail(data)
    }
  })
  const first = await request('view=directory&release=3')
  assert.equal(first.status, 200)
  const page = await first.json()
  assert.equal(page.next, '4')
  assert.deepEqual(page.programs.map(({ id }: { id: string }) => id), ['9', '8', '7', '6', '5', '4'])
  assert.equal(page.programs[0].title, 'Operations and relief')
  assert.equal(page.programs[0].pruned, true)
  const next = await request(`view=directory&release=3&before=${page.next}`)
  assert.equal(next.status, 200)
  const older = await next.json()
  assert.equal(older.next, null)
  assert.deepEqual(older.programs.map(({ id }: { id: string }) => id), ['3', '2', '1'])
})

test('v3 reads LaneUsageView from the treasury and decodes each lane cap and usage', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(rpcInput(input).data, `${v3.treasury}.GetPeriodUsage(9, 8)`)
    return qeval(list(
      record(gnoString('emergency'), gnoNumber(111), gnoNumber(330)),
      record(gnoString('micro-grants'), gnoNumber(0), gnoNumber(140)),
    ))
  })
  const response = await request('view=period&release=3&program=9&period=8')
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), [
    { lane: 'emergency', used: '111', periodCap: '330' },
    { lane: 'micro-grants', used: '0', periodCap: '140' },
  ])
})

test('v3 spending check validates its request and decodes both allowed and reserve floor results', async (t) => {
  const amount = 9_007_199_254_741_237n
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.CheckSpend(9, "emergency", ${amount})`) {
      // Real GnoVM booleans only set byte 0 of the 8-byte numeric slot; upper bytes can retain prior stack data.
      const dirtyTrue = { T: { '@type': '/gno.PrimitiveType', value: '4' }, N: 'AUkCAAAAAAA=' }
      return qeval(record(dirtyTrue, gnoNumber(amount), gnoNumber(amount + 1n), gnoNumber(0),
        gnoString(''), gnoNumber(amount + 1n), gnoNumber(amount + 2n), gnoNumber(amount + 3n)))
    }
    assert.equal(data, `${v3.treasury}.CheckSpend(9, "micro-grants", 91)`)
    return qeval(record(gnoBoolean(false), gnoNumber(91), gnoNumber(42), gnoNumber(49),
      gnoString('reserve_floor'), gnoNumber(130), gnoNumber(220), gnoNumber(42)))
  })
  for (const query of [
    'release=2&program=9&lane=maintenance&amount=1',
    'release=3&program=9&lane=refund&amount=1',
    'release=3&program=9&lane=emergency&amount=0',
    'release=3&program=9&lane=emergency&amount=9223372036854775808',
    'release=3&program=0&lane=emergency&amount=1',
  ]) assert.equal((await request(`view=check&${query}`)).status, 400)
  assert.equal(fetch.mock.callCount(), 0)

  const allowed = await request(`view=check&release=3&program=9&lane=emergency&amount=${amount}`)
  assert.equal(allowed.status, 200)
  assert.deepEqual(await allowed.json(), {
    allowed: true, amount: String(amount), maxAllowed: String(amount + 1n), shortfall: '0', bindingConstraint: '',
    itemRoom: String(amount + 1n), periodRoom: String(amount + 2n), poolRoom: String(amount + 3n),
  })
  const blocked = await request('view=check&release=3&program=9&lane=micro-grants&amount=91')
  assert.equal(blocked.status, 200)
  assert.deepEqual(await blocked.json(), {
    allowed: false, amount: '91', maxAllowed: '42', shortfall: '49', bindingConstraint: 'reserve_floor',
    itemRoom: '130', periodRoom: '220', poolRoom: '42',
  })
})

test('v3 item and policy reads follow the pinned realm and decode optimistic challenge and veto details', async (t) => {
  const digest = 'b0'.repeat(32)
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord())
    if (data.startsWith(`${v3.optimistic}.func()`)) {
      assert.match(data, /GetConfig\(9\)/)
      assert.match(data, /r\.Lane, r\.Proposer, \[2\]address\{r\.Guardians\[0\], r\.Guardians\[1\]\}, r\.ChallengeBlocks/)
      return qeval(record(gnoString('emergency'), gnoAddress(sponsor), array(gnoAddress(clerk), gnoAddress(officer)), gnoNumber(6)))
    }
    assert.equal(data, `${v3.optimistic}.GetProposal(9, 7)`)
    return qeval(record(gnoString(digest), gnoNumber(140), gnoAddress(officer), gnoString('Duplicate invoice'),
      gnoBoolean(false), v3Reservation({ status: 'rejected' })))
  })
  const roles = await request('view=policy&release=3&program=9&lane=emergency')
  assert.equal(roles.status, 200)
  assert.deepEqual(await roles.json(), { kind: 'optimistic', submitter: sponsor, reviewers: [], guardians: [clerk, officer], challengeBlocks: '6' })
  const response = await request('view=item&release=3&program=9&lane=emergency&item=7')
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    evidence: digest, votes: [], challengeEnd: '140', vetoedBy: officer, vetoReason: 'Duplicate invoice', settled: false,
    reservation: { id: '7', lane: 'emergency', recipient: clerk, amount: '111', status: 'rejected',
      period: '7', deadline: '150', memo: 'Pump repair', canExpire: false, paid: false },
  })
})

test('v3 reads projected maintenance roles, original vote signers and reimbursement decisions', async (t) => {
  const digest = 'ab'.repeat(32)
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord())
    if (data.startsWith(`${v3.maintenance}.func()`)) {
      assert.match(data, /GetRoles\(9\)/)
      assert.match(data, /r\.Lane, r\.Coordinator, \[3\]address/)
      return qeval(record(gnoString('repairs'), gnoAddress(sponsor), array(gnoAddress(clerk), gnoAddress(officer), gnoAddress('g1reviewer3'))))
    }
    if (data.startsWith(`${v3.reimbursements}.func()`)) {
      assert.match(data, /r\.Lane, r\.Clerk, r\.FinanceOfficer/)
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    if (data === `${v3.maintenance}.GetMilestone(9, 7)`) {
      return qeval(record(gnoString(digest), array(gnoString('approved'), gnoString(''), gnoString('')),
        array(gnoAddress(officer), gnoAddress(''), gnoAddress('')), v3Reservation({ lane: 'repairs', status: 'reserved', expired: true })))
    }
    assert.equal(data, `${v3.reimbursements}.GetExpense(9, 7)`)
    return qeval(record(gnoString(digest), gnoString('approved'), v3Reservation({ lane: 'reimbursements', status: 'approved' })))
  })
  const repairs = await request('view=policy&release=3&program=9&lane=repairs')
  assert.equal(repairs.status, 200)
  assert.deepEqual(await repairs.json(), { kind: 'maintenance', submitter: sponsor, reviewers: [clerk, officer, 'g1reviewer3'] })
  const reimbursements = await request('view=policy&release=3&program=9&lane=reimbursements')
  assert.equal(reimbursements.status, 200)
  assert.deepEqual(await reimbursements.json(), { kind: 'reimbursements', submitter: clerk, reviewers: [officer] })
  const milestone = await request('view=item&release=3&program=9&lane=repairs&item=7')
  assert.equal(milestone.status, 200)
  const detail = await milestone.json()
  assert.deepEqual(detail.votes, ['approved', '', ''])
  assert.deepEqual(detail.voters, [officer, '', ''])
  assert.equal(detail.reservation.canExpire, true)
  const expense = await request('view=item&release=3&program=9&lane=reimbursements&item=7')
  assert.equal(expense.status, 200)
  assert.deepEqual((await expense.json()).votes, ['approved'])
})

test('v3 allows a live third-party policy and reads its reservation directly from the treasury', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { path, data } = rpcInput(input)
    if (path === 'vm/qpkgmeta_json') {
      assert.equal(data, customPolicy)
      return rpcData({ status: 'live' })
    }
    if (path === 'vm/qfuncs') {
      assert.equal(data, customPolicy)
      return rpcData([{ FuncName: 'ApproveGrant', Params: Array(5).fill(null) }])
    }
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord())
    assert.equal(data, `${v3.treasury}.GetReservation(9, "micro-grants", 7)`)
    return qeval(v3Reservation({ lane: 'micro-grants', status: 'approved' }))
  })
  const adapter = (lane: string, path: string) => request(`view=adapter&release=3&lane=${lane}&path=${path}`)
  assert.equal((await adapter('emergency', v3.optimistic)).status, 200)
  assert.equal((await adapter('micro-grants', customPolicy)).status, 200)
  assert.equal((await adapter('repairs', realms('2').maintenance)).status, 400)
  const roles = await request('view=policy&release=3&program=9&lane=micro-grants')
  assert.equal(roles.status, 200)
  assert.deepEqual(await roles.json(), { kind: 'custom', submitter: '', reviewers: [] })
  const item = await request('view=item&release=3&program=9&lane=micro-grants&item=7')
  assert.equal(item.status, 200)
  const data = await item.json()
  assert.equal(data.evidence, '')
  assert.equal(data.reservation.lane, 'micro-grants')
  assert.equal(data.reservation.memo, 'Pump repair')
})

test('v3 history queries every pinned realm from deployment block and retains dynamic lane events', async (t) => {
  const hash = 'a5'.repeat(32)
  t.mock.method(globalThis, 'fetch', async (input: URL | string, init?: RequestInit) => {
    if (new URL(input).pathname === '/abci_query') return qeval(v3ProgramRecord())
    const { variables } = JSON.parse(String(init?.body))
    assert.deepEqual(variables.where.block_height, { gt: 1552677 })
    assert.deepEqual(variables.where._or.map((filter: any) => filter.response.events.GnoEvent.pkg_path.eq), [v3.treasury, ...lanes.map(({ path }) => path)])
    const event = (type: string, pkg_path: string, attrs: Record<string, string>) => ({
      type, pkg_path, attrs: Object.entries({ program: '9', ...attrs }).map(([key, value]) => ({ key, value })),
    })
    return Response.json({ data: { latestBlockHeight: 178, getTransactions: [{
      hash, block_height: 174, index: 1, response: { events: [
        event('OptimisticVetoed', v3.optimistic, { lane: 'emergency', item: '7', guardian: officer }),
        event('CustomGrant', customPolicy, { item: '2', amount: '50' }),
        event('ProgramPruned', v3.treasury, { items: '2' }),
      ] },
    }] } })
  })
  const history = await request('view=history&release=3&program=9')
  assert.equal(history.status, 200)
  assert.deepEqual((await history.json()).transactions[0].events, [
    { type: 'OptimisticVetoed', lane: 'emergency', item: '7', actor: officer },
    { type: 'CustomGrant', lane: 'micro-grants', item: '2', amount: '50' },
    { type: 'ProgramPruned' },
  ])
})
