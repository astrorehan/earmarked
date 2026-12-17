import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/treasury/route'
import { readTreasury, TREASURY_READ_TIMEOUT_MS } from '../components/treasury/read'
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

test('treasury reads report a recoverable timeout for a stalled Onyx request', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    await new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })
    throw new Error('The stalled request unexpectedly resolved.')
  })
  t.mock.timers.enable()
  const pending = readTreasury('view=balance')
  t.mock.timers.tick(TREASURY_READ_TIMEOUT_MS)
  await assert.rejects(pending, { message: 'Onyx is temporarily unavailable. Try again.' })
})

test('treasury reads turn gateway pages and network failures into the Onyx outage message', async (t) => {
  const answers: (() => Response)[] = [
    () => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }),
    () => {
      throw new TypeError('Failed to fetch')
    },
    () => Response.json({ error: 'This record could not be found on Onyx.' }, { status: 404 }),
    () => new Response('not json', { status: 200 }),
  ]
  t.mock.method(globalThis, 'fetch', async () => answers.shift()!())
  const outage = 'Onyx is temporarily unavailable. Try again.'
  await assert.rejects(readTreasury('program=1&release=4'), { message: outage, status: 502 })
  await assert.rejects(readTreasury('program=1&release=4'), { message: outage, status: undefined })
  await assert.rejects(readTreasury('program=999&release=4'), {
    message: 'This record could not be found on Onyx.',
    status: 404,
  })
  await assert.rejects(readTreasury('program=1&release=4'), { message: outage, status: 200 })
  // A mainnet read names Gno.land, the chain that did not answer.
  answers.push(() => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }))
  await assert.rejects(readTreasury('program=1&release=mainnet'), {
    message: 'Gno.land is temporarily unavailable. Try again.',
    status: 502,
  })
})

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
  const pending = await request(`view=transaction&hash=${hash}`)
  assert.equal(pending.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await pending.json(), {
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
  const confirmed = await request(`view=transaction&hash=${hash.toUpperCase()}`)
  assert.equal(confirmed.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await confirmed.json(), {
    status: 'confirmed',
    id: '9',
    release: '2',
  })
})

test('proof endpoint decodes native Onyx bank and Gno events without counting a payout twice', async (t) => {
  const treasury = 'g1fwl2pd8ry93x37esz7qpvekxng5553ry6pn45x'
  const bank = {
    '@type': '/bank.TransferEvent',
    from: treasury,
    to: clerk,
    coins: '600000ugnot',
  }
  const withdrawal = {
    '@type': '/tm.Event',
    type: 'Withdrawn',
    pkg_path: realms('2').treasury,
    attrs: [
      { key: 'program', value: '1' }, { key: 'lane', value: 'maintenance' }, { key: 'item', value: '1' },
      { key: 'recipient', value: clerk }, { key: 'amount', value: '600000' },
    ],
  }
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(String(input), transactionLink(DEMO.payoutTx, DEMO.release))
    return Response.json({
      result: {
        height: '1468696',
        tx_result: { ResponseBase: { Error: null, Events: [bank, withdrawal] } },
      },
    })
  })
  const response = await request(`view=proof&hash=${DEMO.payoutTx.toUpperCase()}`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300, s-maxage=86400')
  const result = await response.json()
  assert.equal(result.status, 'success')
  assert.equal(result.hash, DEMO.payoutTx)
  assert.equal(result.height, '1468696')
  assert.equal(result.rawRpcUrl, transactionLink(DEMO.payoutTx, DEMO.release))
  assert.deepEqual(result.events[1], {
    type: 'Withdrawn', pkg_path: realms('2').treasury, attrs: withdrawal.attrs,
  })
  assert.deepEqual(result.transfers, [{
    source: 'bank', amount: '600000', denom: 'ugnot', sender: treasury, recipient: clerk,
  }])
})

test('proof reads for mainnet funds go to the Gno.land RPC and never to Onyx', async (t) => {
  const hash = '5e'.repeat(32)
  const seen: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    seen.push(String(input))
    return Response.json({ error: { code: -32603, message: 'Internal error', data: 'tx not found' } })
  })
  const response = await request(`view=proof&hash=${hash}&release=mainnet`)
  assert.equal(response.status, 404)
  assert.match((await response.json()).error, /could not be found on Gno\.land/)
  assert.deepEqual(seen, [transactionLink(hash, 'mainnet')])
  assert.ok(seen[0].startsWith('https://rpc.gno.land:443/'))
  assert.notEqual(transactionLink(hash, 'mainnet'), transactionLink(hash, '6'))
})

const topUpHash = '67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd'
const observer = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const treasuryV4Address = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const topUpBank = {
  '@type': '/bank.TransferEvent', from: observer, to: treasuryV4Address, coins: '100000ugnot',
}
const topUpFunded = {
  '@type': '/tm.Event',
  type: 'ProgramFunded',
  pkg_path: `gno.land/r/${sponsor}/shared_budget/treasury/v4`,
  attrs: [
    { key: 'program', value: '1' },
    { key: 'sponsor', value: sponsor },
    { key: 'funder', value: observer },
    { key: 'asset', value: 'ugnot' },
    { key: 'amount', value: '100000' },
  ],
}

test('proof endpoint attributes the Onyx v4 top-up to the observer exactly once', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(String(input), transactionLink(topUpHash, '4'))
    return Response.json({
      result: {
        height: '1562779',
        tx_result: { ResponseBase: { Error: null, Events: [topUpBank, topUpFunded] } },
      },
    })
  })
  const response = await request(`view=proof&hash=${topUpHash}`)
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.height, '1562779')
  assert.deepEqual(result.events, [
    { type: '/bank.TransferEvent', attrs: [
      { key: 'from', value: observer },
      { key: 'to', value: treasuryV4Address },
      { key: 'coins', value: '100000ugnot' },
    ] },
    { type: 'ProgramFunded', pkg_path: topUpFunded.pkg_path, attrs: topUpFunded.attrs },
  ])
  assert.deepEqual(result.transfers, [{
    source: 'bank', amount: '100000', denom: 'ugnot', sender: observer, recipient: treasuryV4Address,
  }])
})

test('proof endpoint uses the funder and declared asset for ledger-only v4 funding', async (t) => {
  const funded = {
    ...topUpFunded,
    attrs: topUpFunded.attrs.map((attr) => attr.key === 'asset'
      ? { ...attr, value: 'grc20:work_credit' }
      : attr),
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    result: { height: '1562780', tx_result: { ResponseBase: { Events: [funded] } } },
  }))
  const result = await (await request(`view=proof&hash=${'a1'.repeat(32)}`)).json()
  assert.deepEqual(result.transfers, [{
    source: 'ledger', amount: '100000', denom: 'grc20:work_credit', sender: observer, recipient: treasuryV4Address,
  }])
})

for (const asset of ['uother', '/gno.land/r/example/credits:credit', 'grc20:work_credit']) {
  test(`proof endpoint reports a v4 program opening in ${asset} once`, async (t) => {
    const opening = {
      type: 'ProgramOpened', pkg_path: topUpFunded.pkg_path,
      attrs: [
        { key: 'program', value: '2' }, { key: 'sponsor', value: sponsor },
        { key: 'asset', value: asset }, { key: 'amount', value: '600' },
      ],
    }
    const token = asset.startsWith('grc20:')
    const bank = { '@type': '/bank.TransferEvent', from: sponsor, to: treasuryV4Address, coins: `600${asset}` }
    const events = token ? [opening] : [bank, opening]
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      result: { height: '1562782', tx_result: { ResponseBase: { Events: events } } },
    }))
    const response = await request(`view=proof&hash=${'a3'.repeat(32)}`)
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).transfers, [{
      source: token ? 'ledger' : 'bank', amount: '600', denom: asset, sender: sponsor, recipient: treasuryV4Address,
    }])
  })
}

test('proof endpoint matches each bank movement once and retains a distinct transfer of the same amount', async (t) => {
  const payment = { ...topUpBank, to: officer }
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    result: {
      height: '1562781',
      tx_result: { ResponseBase: { Events: [payment, topUpBank, topUpFunded, topUpFunded] } },
    },
  }))
  const result = await (await request(`view=proof&hash=${'a2'.repeat(32)}`)).json()
  assert.deepEqual(result.transfers, [
    { source: 'bank', amount: '100000', denom: 'ugnot', sender: observer, recipient: officer },
    { source: 'bank', amount: '100000', denom: 'ugnot', sender: observer, recipient: treasuryV4Address },
    { source: 'ledger', amount: '100000', denom: 'ugnot', sender: observer, recipient: treasuryV4Address },
  ])
})

const creditsToken = 'gno.land/r/example/credits/v1.CRED.0000000'

function movementEvent(type: string, attrs: Record<string, string>, pkg_path = realms('4').treasury) {
  return { type, pkg_path, attrs: Object.entries(attrs).map(([key, value]) => ({ key, value })) }
}

function withdrawal(program: string, amount: string, recipient: string, lane = 'grants') {
  return movementEvent('Withdrawn', { program, amount, recipient, lane, item: lane === 'refund' ? '0' : '1' })
}

function payoutBank(denom: string, recipient: string, sender = treasuryV4Address) {
  return { '@type': '/bank.TransferEvent', from: sender, to: recipient, coins: `125${denom}` }
}

function proofResult(Events: unknown[]) {
  return Response.json({ result: { height: '1562815', tx_result: { ResponseBase: { Events } } } })
}

test('v4 proof reports a bank payout and sponsor refund in the bank asset, once each', async (t) => {
  const denom = '/gno.land/r/example/credits:credit'
  const hash = '34'.repeat(32)
  const payment = payoutBank(denom, clerk)
  const refund = payoutBank(denom, sponsor)
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (String(input) === transactionLink(hash, '4')) return proofResult([
      payment, withdrawal('2', '125', clerk), refund, withdrawal('2', '125', sponsor, 'refund'),
    ])
    assert.equal(rpcInput(input).data, `${realms('4').treasury}.GetProgram(2).Asset`)
    return qeval(gnoString(denom))
  })
  const result = await (await request(`view=proof&hash=${hash}`)).json()
  assert.equal(fetch.mock.callCount(), 2)
  assert.deepEqual(result.transfers, [clerk, sponsor].map((recipient) => ({
    source: 'bank', amount: '125', denom, sender: treasuryV4Address, recipient,
  })))
})

test('v4 proof correlates duplicate amounts by program asset and endpoints', async (t) => {
  const hash = '35'.repeat(32)
  const decoy = payoutBank('uother', observer)
  const second = payoutBank('ugnot', clerk)
  const first = payoutBank('uother', clerk)
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (String(input) === transactionLink(hash, '4')) return proofResult([
      decoy, second, first, withdrawal('8', '125', clerk), withdrawal('2', '125', clerk),
    ])
    const { data } = rpcInput(input)
    if (data === `${realms('4').treasury}.GetProgram(8).Asset`) return qeval(gnoString('uother'))
    assert.equal(data, `${realms('4').treasury}.GetProgram(2).Asset`)
    return qeval(gnoString('ugnot'))
  })
  const result = await (await request(`view=proof&hash=${hash}`)).json()
  assert.equal(fetch.mock.callCount(), 3)
  assert.deepEqual(result.transfers, [
    { source: 'bank', amount: '125', denom: 'uother', sender: treasuryV4Address, recipient: observer },
    { source: 'bank', amount: '125', denom: 'ugnot', sender: treasuryV4Address, recipient: clerk },
    { source: 'bank', amount: '125', denom: 'uother', sender: treasuryV4Address, recipient: clerk },
  ])
})

test('v4 proof verifies GRC20 payouts and refunds against the registered token ID', async (t) => {
  const hash = '36'.repeat(32)
  const transfer = (to: string, path = 'gno.land/p/nt/grc20/v0') => movementEvent('Transfer', {
    token: creditsToken, value: '125', from: treasuryV4Address, to,
  }, path)
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (String(input) === transactionLink(hash, '4')) return proofResult([
      transfer(clerk), withdrawal('6', '125', clerk),
      transfer(clerk, 'gno.land/r/example/credits/v1'),
      transfer(sponsor), withdrawal('6', '125', sponsor, 'refund'),
    ])
    const { data } = rpcInput(input)
    if (data === `${realms('4').treasury}.GetProgram(6).Asset`) return qeval(gnoString('grc20:credits'))
    assert.equal(data, `${realms('4').treasury}.GetTokenMetadata("credits").ID`)
    return qeval(gnoString(creditsToken))
  })
  const result = await (await request(`view=proof&hash=${hash}`)).json()
  assert.equal(fetch.mock.callCount(), 3)
  assert.deepEqual(result.transfers, [clerk, sponsor].map((recipient) => ({
    source: 'grc20', amount: '125', denom: 'grc20:credits', sender: treasuryV4Address, recipient,
  })))
})

test('v4 proof distinguishes verified bank, ledger metadata and unknown asset evidence', async (t) => {
  const hash = '37'.repeat(32)
  const otherProgram = movementEvent('ProgramCreated', { program: '8', asset: 'ugnot' }, realms('3').treasury)
  const unrelated = payoutBank('ugnot', officer, observer)
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (String(input) === transactionLink(hash, '4')) return proofResult([
      payoutBank('uother', clerk), withdrawal('4', '125', clerk),
      otherProgram, unrelated, withdrawal('8', '125', officer),
      withdrawal('6', '125', sponsor, 'refund'),
    ])
    const { data } = rpcInput(input)
    if (data === `${realms('4').treasury}.GetProgram(6).Asset`) return qeval(gnoString('grc20:credits'))
    return new Response(null, { status: 503 })
  })
  const result = await (await request(`view=proof&hash=${hash}`)).json()
  assert.deepEqual(result.transfers, [
    { source: 'bank', amount: '125', denom: 'uother', sender: treasuryV4Address, recipient: clerk },
    { source: 'bank', amount: '125', denom: 'ugnot', sender: observer, recipient: officer },
    { source: 'ledger', amount: '125', sender: treasuryV4Address, recipient: officer },
    { source: 'ledger', amount: '125', denom: 'grc20:credits', sender: treasuryV4Address, recipient: sponsor },
  ])
})

test('token funding reads the exact registered token and resolves its callable approval', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { path, data } = rpcInput(input)
    if (path === 'vm/qeval_json') {
      assert.ok(data.startsWith(`${realms('4').treasury}.func()`))
      assert.match(data, /GetProgram\(6\)\.Asset/)
      assert.match(data, /GetRegisteredToken\(asset\[6:\]\)/)
      assert.ok(data.includes(`token.Allowance(address("${observer}"), address("${treasuryV4Address}"))`))
      return qeval(gnoString('grc20:credits'), gnoString(creditsToken), gnoNumber(19))
    }
    assert.equal(path, 'vm/qfuncs')
    assert.equal(data, 'gno.land/r/example/credits/v1')
    return rpcData([
      { FuncName: 'Approve', Params: [{ Type: 'realm' }, { Type: 'string' }, { Type: 'string' }] },
      { FuncName: 'Allow', Params: [{ Type: 'interface { PkgPath func() string }' }, { Type: 'string' }, { Type: 'int64' }] },
    ])
  })
  const response = await request(`view=token-funding&release=4&program=6&address=${observer}`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(fetch.mock.callCount(), 2)
  assert.deepEqual(await response.json(), {
    asset: 'grc20:credits', allowance: '19', spender: treasuryV4Address,
    tokenRealm: 'gno.land/r/example/credits/v1', approvalMethod: 'Allow',
  })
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
    { source: 'ledger', amount: '1000000', denom: 'ugnot', sender: sponsor, recipient: 'g1ad7svdx3f9fh09ypyp980pf2tl472n336cgt3s' },
  ])
})

test('proof endpoint validates the hash and reports missing and rejected transactions', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    error: { message: 'Internal error', data: 'tx not found' },
  }))
  const hash = 'a1'.repeat(32)
  const invalid = await request('view=proof&hash=wrong')
  assert.equal(invalid.status, 400)
  assert.equal(invalid.headers.get('cache-control'), 'no-store')
  assert.equal(fetch.mock.callCount(), 0)
  const missing = await request(`view=proof&hash=${hash}`)
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')
  fetch.mock.mockImplementation(async () => Response.json({
    result: {
      height: '1468630',
      tx_result: { ResponseBase: { Error: { value: 'shared balance exceeded' }, Events: [
        { '@type': '/bank.TransferEvent', from: sponsor, to: clerk, coins: '200000ugnot' },
      ] } },
    },
  }))
  const rejected = await request(`view=proof&hash=${hash}`)
  assert.equal(rejected.headers.get('cache-control'), 'public, max-age=300, s-maxage=86400')
  const body = await rejected.json()
  assert.equal(body.status, 'error')
  assert.equal(body.error, 'shared balance exceeded')
  assert.deepEqual(body.transfers, [])
})

test('history groups only matching indexed events and accepts an empty Onyx index response', async (t) => {
  const hash = '0a'.repeat(32)
  const treasury = realms('2').treasury
  const event = (program: string, type: string, path: string, fields: Record<string, string> = {}) => ({
    type,
    pkg_path: path,
    attrs: [
      { key: 'program', value: program },
      { key: 'amount', value: '400' },
      ...Object.entries(fields).map(([key, value]) => ({ key, value })),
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
                event('9', 'ProgramFunded', treasury, { sponsor, funder: observer }),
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
  assert.deepEqual(result.transactions[0].events, [{ type: 'ProgramFunded', amount: '400', actor: observer }])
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

test('legacy review queue continues past a page of self-review and previously decided items', async (t) => {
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
  const offsets: number[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input)
    const expression = Buffer.from(url.searchParams.get('data')!.slice(2), 'hex').toString()
    if (expression === `${realms('2').treasury}.GetProgram(9)`) return qeval(programRecord())
    if (expression.includes('GetRoles(9)')) return qeval(gnoAddress(clerk), gnoAddress(officer))
    if (expression.includes('ListReservations(9')) {
      const offset = Number(/cursor := int64\((\d+)\)/.exec(expression)?.[1])
      offsets.push(offset)
      if (offset === 0) {
        return qeval(list(reserved(1, officer), reserved(2, sponsor)), gnoNumber(500), list(gnoNumber(0), gnoNumber(20)))
      }
      assert.equal(offset, 500)
      return qeval(list(reserved(3, sponsor)), gnoNumber(-1), list(gnoNumber(512)))
    }
    if (expression === `${customPolicy}.[]string{GetExpense(9, 2).Decision}`) return qeval(list(gnoString('approved')))
    assert.equal(expression, `${customPolicy}.[]string{GetExpense(9, 3).Decision}`)
    return qeval(list(gnoString('')))
  })
  const response = await request(
    `view=activity&release=2&program=9&lane=reimbursements&filter=review&address=${officer}`,
  )
  assert.equal(response.status, 200)
  const { items, next } = await response.json()
  assert.deepEqual(offsets, [0, 500])
  assert.equal(next, null)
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
    assert.equal(new URL(input).pathname, '/abci_query')
    const { data } = rpcInput(input)
    assert.ok(data.startsWith(`${v3.treasury}.`))
    assert.match(data, /GetProgram\(9\)/)
    assert.match(data, /GetClaim\(9, "refund", 0\)/)
    assert.match(data, /range program\.Policies/)
    assert.match(data, /ListReservations\(9, policy\.Lane, 0, 7\)/)
    assert.match(data, /pages, runtime\.ChainHeight\(\)/)
    return qeval(
      v3ProgramRecord(),
      record(gnoBoolean(true), gnoAddress(sponsor), gnoNumber(800), gnoBoolean(true)),
      list(list(), list(), list(v3Reservation()), list(v3Reservation({ lane: 'micro-grants', status: 'approved', memo: 'Garden supplies', paid: true }))),
      gnoNumber(175),
    )
  })
  const response = await request('release=3&program=9')
  assert.equal(response.status, 200)
  // Everyone gets the same answer, so the edge may hand it out again for about one block. A browser may not keep it.
  assert.equal(response.headers.get('cache-control'), 'public, max-age=0, s-maxage=4')
  const result = await response.json()
  assert.equal(fetch.mock.callCount(), 1)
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

const emptyClaim = () => record(gnoBoolean(false), gnoAddress(''), gnoNumber(0), gnoBoolean(false))

function runtimeScopeError() {
  return Response.json({ result: { response: { ResponseBase: { Error: { value: 'name runtime not declared' } } } } })
}

test('legacy workspaces read the chain height from the same query as the program and reservations', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(new URL(input).pathname, '/abci_query')
    const { data } = rpcInput(input)
    assert.match(data, /ListReservations\(9, "reimbursements", 0, 7\), runtime\.ChainHeight\(\)/)
    return qeval(programRecord(), emptyClaim(), list(), list(), gnoNumber(173))
  })
  for (const release of ['1', '2']) {
    const response = await request(`release=${release}&program=9`)
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.height, '173')
    assert.equal(result.program.release, release)
  }
  assert.equal(fetch.mock.callCount(), 2)
})

test('workspace retries when the runtime height changes during a snapshot read', async (t) => {
  const heights = [175, 176, 176]
  const snapshots: number[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(new URL(input).pathname, '/abci_query')
    const { data } = rpcInput(input)
    if (data === 'chain/runtime.ChainHeight()') {
      const height = heights.shift()
      assert.ok(height)
      return qeval(gnoNumber(height))
    }
    if (data.includes('runtime.ChainHeight()')) return runtimeScopeError()
    const height = Number(/pages, (\d+)/.exec(data)?.[1])
    snapshots.push(height)
    return qeval(v3ProgramRecord({ pruned: height === 176 }), emptyClaim(), list(list(), list(), list(), list()), gnoNumber(height))
  })
  const response = await request('release=3&program=9')
  assert.equal(response.status, 200)
  const workspace = await response.json()
  assert.deepEqual(snapshots, [175, 176])
  assert.deepEqual(heights, [])
  assert.equal(workspace.height, '176')
  assert.equal(workspace.program.pruned, true)
})

test('workspace uses status when the embedded and standalone runtime heights are unavailable', async (t) => {
  let statusCalls = 0
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    if (new URL(input).pathname === '/status') {
      statusCalls++
      return Response.json({ result: { sync_info: { latest_block_height: '180' } } })
    }
    const { data } = rpcInput(input)
    if (data === 'chain/runtime.ChainHeight()') return qeval(gnoNumber(0))
    if (data.includes('runtime.ChainHeight()')) return qeval(programRecord(), emptyClaim(), list(), list())
    assert.match(data, /ListReservations\(9, "reimbursements", 0, 7\), 180/)
    return qeval(programRecord(), emptyClaim(), list(), list(), gnoNumber(180))
  })
  const response = await request('release=2&program=9')
  assert.equal(response.status, 200)
  assert.equal((await response.json()).height, '180')
  assert.equal(statusCalls, 2)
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

// Program fields read with GetPeriodUsage: start, period length, current period, pruned flag.
function periodQeval(data: string, usage: unknown[], { current = 3, pruned = false } = {}) {
  assert.match(data, /p := GetProgram\(\d+\)/)
  assert.match(data, /p\.StartHeight, p\.PeriodBlocks, p\.CurrentPeriod, p\.Pruned, GetPeriodUsage\(\d+, \d+\)/)
  return qeval(gnoNumber(100), gnoNumber(300), gnoNumber(current), gnoBoolean(pruned), list(...usage), gnoNumber(1597600))
}

function periodRpc(handle: (data: string) => Response | Promise<Response>, capEvents?: unknown[] | 'down') {
  return async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input)
    if (url.hostname.startsWith('indexer.')) {
      if (capEvents === 'down' || !capEvents) return new Response('unavailable', { status: 503 })
      const { variables } = JSON.parse(String(init?.body))
      assert.deepEqual(variables.where._or.map((filter: { response: { events: { GnoEvent: { type: { eq: string } } } } }) =>
        filter.response.events.GnoEvent.type.eq), ['PolicyAdded', 'PolicyCapsUpdated'])
      return Response.json({ data: { getTransactions: capEvents } })
    }
    const { data } = rpcInput(input)
    if (data === 'chain/runtime.ChainHeight()') return qeval(gnoNumber(1597600))
    return handle(data)
  }
}

function capEvent(height: number, type: string, lane: string, periodCap: number, program = '1') {
  return {
    block_height: height, index: 0,
    response: { events: [{ type, pkg_path: v4.treasury, attrs: [
      { key: 'program', value: program }, { key: 'lane', value: lane }, { key: 'period_cap', value: String(periodCap) },
    ] }] },
  }
}

test('v3 period report reads usage, the period blocks and fixed caps in one evaluation', async (t) => {
  t.mock.method(globalThis, 'fetch', periodRpc((data) => {
    assert.ok(data.startsWith(`${v3.treasury}.func()`))
    return periodQeval(data, [
      record(gnoString('emergency'), gnoNumber(111), gnoNumber(330)),
      record(gnoString('micro-grants'), gnoNumber(0), gnoNumber(140)),
    ], { current: 8 })
  }))
  const response = await request('view=period&release=3&program=9&period=8')
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    period: '8', currentPeriod: '8', startHeight: '2500', endHeight: '2800', height: '1597600', status: 'recorded',
    lanes: [
      { lane: 'emergency', used: '111', periodCap: '330', capBasis: 'fixed' },
      { lane: 'micro-grants', used: '0', periodCap: '140', capBasis: 'fixed' },
    ],
  })
})

test('a pruned v4 program reports unknown usage instead of the zeros Onyx returns', async (t) => {
  t.mock.method(globalThis, 'fetch', periodRpc((data) => periodQeval(data, [
    record(gnoString('maintenance'), gnoNumber(0), gnoNumber(800000)),
    record(gnoString('reimbursements'), gnoNumber(0), gnoNumber(500000)),
  ], { current: 0, pruned: true }), [
    capEvent(90, 'PolicyAdded', 'maintenance', 800000, '2'),
    capEvent(91, 'PolicyAdded', 'reimbursements', 500000, '2'),
  ]))
  const response = await request('view=period&release=4&program=2&period=0')
  assert.equal(response.status, 200)
  const report = await response.json()
  assert.equal(report.status, 'pruned')
  assert.deepEqual(report.lanes, [
    { lane: 'maintenance', periodCap: '800000', capBasis: 'applied' },
    { lane: 'reimbursements', periodCap: '500000', capBasis: 'applied' },
  ])
})

test('v4 period reports use the cap history for a lane whose cap changed within and after a period', async (t) => {
  // Periods are [100, 400), [400, 700), [700, 1000). Maintenance changes twice inside period 1.
  const history = [
    capEvent(100, 'PolicyAdded', 'maintenance', 800),
    capEvent(100, 'PolicyAdded', 'emergency', 400),
    capEvent(450, 'PolicyCapsUpdated', 'maintenance', 900),
    capEvent(600, 'PolicyCapsUpdated', 'maintenance', 950),
    capEvent(1200, 'PolicyCapsUpdated', 'emergency', 450),
    capEvent(1300, 'PolicyCapsUpdated', 'reimbursements', 1, '7'),
  ]
  const usage = (period: number) => [
    record(gnoString('maintenance'), gnoNumber(period === 2 ? 0 : 700), gnoNumber(950)),
    record(gnoString('emergency'), gnoNumber(0), gnoNumber(450)),
  ]
  t.mock.method(globalThis, 'fetch', periodRpc((data) =>
    periodQeval(data, usage(Number(/GetPeriodUsage\(1, (\d+)\)/.exec(data)![1]))), history))

  const changed = await (await request('view=period&release=4&program=1&period=1')).json()
  assert.equal(changed.status, 'recorded')
  assert.deepEqual(changed.lanes, [
    { lane: 'maintenance', used: '700', periodCap: '800', capBasis: 'changed',
      capChanges: [{ height: '450', periodCap: '900' }, { height: '600', periodCap: '950' }] },
    { lane: 'emergency', used: '0', periodCap: '400', capBasis: 'applied' },
  ])
  const later = await (await request('view=period&release=4&program=1&period=2')).json()
  assert.equal(later.status, 'empty')
  assert.deepEqual(later.lanes.map(({ periodCap, capBasis }: { periodCap: string; capBasis: string }) =>
    [periodCap, capBasis]), [['950', 'applied'], ['400', 'applied']])
  const first = await (await request('view=period&release=4&program=1&period=0')).json()
  assert.deepEqual(first.lanes[0], { lane: 'maintenance', used: '700', periodCap: '800', capBasis: 'applied' })
})

test('v4 period reports keep the current cap when the cap history is unavailable or incomplete', async (t) => {
  const handle = (data: string) => periodQeval(data, [record(gnoString('maintenance'), gnoNumber(5), gnoNumber(950))])
  t.mock.method(globalThis, 'fetch', periodRpc(handle, 'down'))
  const down = await (await request('view=period&release=4&program=1&period=1')).json()
  assert.deepEqual(down.lanes, [{ lane: 'maintenance', used: '5', periodCap: '950', capBasis: 'current' }])

  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', periodRpc(handle, [capEvent(100, 'PolicyAdded', 'maintenance', 800)]))
  const lagging = await (await request('view=period&release=4&program=1&period=1')).json()
  assert.deepEqual(lagging.lanes, [{ lane: 'maintenance', used: '5', periodCap: '950', capBasis: 'current' }])
})

test('period reports mark future periods and do not report usage for them', async (t) => {
  t.mock.method(globalThis, 'fetch', periodRpc((data) =>
    periodQeval(data, [record(gnoString('emergency'), gnoNumber(0), gnoNumber(330))], { current: 2 })))
  const future = await (await request('view=period&release=3&program=9&period=5')).json()
  assert.equal(future.status, 'future')
  assert.equal(future.currentPeriod, '2')
  assert.deepEqual(future.lanes, [{ lane: 'emergency', periodCap: '330', capBasis: 'fixed' }])

  t.mock.restoreAll()
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    calls.push(data)
    if (data === `${realms('2').treasury}.GetProgram(9)`) return qeval(programRecord())
    assert.equal(data, `${realms('2').treasury}.GetPeriodUsage(9, 0)`)
    return qeval(gnoNumber(0), gnoNumber(0))
  })
  const legacyFuture = await (await request('view=period&release=2&program=9&period=4')).json()
  assert.equal(legacyFuture.status, 'future')
  assert.equal(legacyFuture.startHeight, '50')
  const legacyEmpty = await (await request('view=period&release=2&program=9&period=0')).json()
  assert.equal(legacyEmpty.status, 'empty')
  assert.deepEqual(legacyEmpty.lanes.map(({ lane, used, capBasis }: { lane: string; used: string; capBasis: string }) =>
    [lane, used, capBasis]), [['maintenance', '0', 'fixed'], ['reimbursements', '0', 'fixed']])
  assert.equal(calls.filter((data) => data.includes('GetPeriodUsage')).length, 1)
})

test('v3 spending check validates its request and decodes both allowed and reserve floor results', async (t) => {
  const amount = 9_007_199_254_741_237n
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    // An earlier test may have recorded that this realm lacks the runtime import.
    if (data === 'chain/runtime.ChainHeight()') return qeval(gnoNumber(1597517))
    assert.ok(data.startsWith(`${v3.treasury}.func()`))
    // v3's SpendCheck has no Available field, so the same evaluation reads it from the program ledger.
    assert.match(data, /p := GetProgram\(9\)/)
    assert.match(data, /c\.PoolRoom, p\.CurrentPeriod, int64\((runtime\.ChainHeight\(\)|1597517)\)/)
    assert.match(data, /c\.Amount, p\.Balance\.Available, c\.MaxAllowed/)
    if (data.includes(`CheckSpend(9, "emergency", ${amount})`)) {
      // Real GnoVM booleans only set byte 0 of the 8-byte numeric slot; upper bytes can retain prior stack data.
      const dirtyTrue = { T: { '@type': '/gno.PrimitiveType', value: '4' }, N: 'AUkCAAAAAAA=' }
      return qeval(dirtyTrue, gnoNumber(amount), gnoNumber(amount + 5n), gnoNumber(amount + 1n), gnoNumber(0),
        gnoString(''), gnoNumber(amount + 1n), gnoNumber(amount + 2n), gnoNumber(amount + 3n), gnoNumber(8), gnoNumber(1597517))
    }
    assert.match(data, /CheckSpend\(9, "micro-grants", 91\)/)
    return qeval(gnoBoolean(false), gnoNumber(91), gnoNumber(142), gnoNumber(42), gnoNumber(49),
      gnoString('reserve_floor'), gnoNumber(130), gnoNumber(220), gnoNumber(42), gnoNumber(9), gnoNumber(1597517))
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
    allowed: true, amount: String(amount), available: String(amount + 5n), maxAllowed: String(amount + 1n),
    shortfall: '0', bindingConstraint: '',
    itemRoom: String(amount + 1n), periodRoom: String(amount + 2n), poolRoom: String(amount + 3n),
    period: '8', height: '1597517',
  })
  const blocked = await request('view=check&release=3&program=9&lane=micro-grants&amount=91')
  assert.equal(blocked.status, 200)
  assert.deepEqual(await blocked.json(), {
    allowed: false, amount: '91', available: '142', maxAllowed: '42', shortfall: '49', bindingConstraint: 'reserve_floor',
    itemRoom: '130', periodRoom: '220', poolRoom: '42', period: '9', height: '1597517',
  })
})

test('spending check rereads when a block lands mid-check and returns the verdict, balance and period of one block', async (t) => {
  const heights = [1597517, 1597518, 1597518]
  const reads: number[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === 'chain/runtime.ChainHeight()') return qeval(gnoNumber(heights.shift()!))
    if (data.includes('runtime.ChainHeight()')) return runtimeScopeError()
    const height = Number(/int64\((\d+)\)/.exec(data)?.[1])
    reads.push(height)
    // A top-up and a period rollover land in block 1,597,518.
    const [available, period, allowed] = height === 1597517 ? [100, 4, false] : [400, 5, true]
    return qeval(gnoBoolean(allowed), gnoNumber(250), gnoNumber(available), gnoNumber(allowed ? 300 : 100),
      gnoNumber(allowed ? 0 : 150), gnoString(allowed ? '' : 'shared_balance'), gnoNumber(500), gnoNumber(600),
      gnoNumber(allowed ? 300 : 100), gnoNumber(period), gnoNumber(height))
  })
  const response = await request('view=check&release=3&program=1&lane=reimbursements&amount=250')
  assert.equal(response.status, 200)
  assert.deepEqual(reads, [1597517, 1597518])
  assert.deepEqual(heights, [])
  assert.deepEqual(await response.json(), {
    allowed: true, amount: '250', available: '400', maxAllowed: '300', shortfall: '0', bindingConstraint: '',
    itemRoom: '500', periodRoom: '600', poolRoom: '300', period: '5', height: '1597518',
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

test('v3 review queue fills across sparse pages and resumes at the first omitted reservation', async (t) => {
  const offsets: number[] = []
  const pages = new Map([
    [0, { ids: [1, 2], positions: [4, 30], next: 500 }],
    [500, { ids: [3, 4, 5, 6], positions: [502, 503, 505, 507], next: 1000 }],
    [1000, { ids: [7, 8, 9, 10], positions: [1003, 1008, 1010, 1020], next: -1 }],
    [1010, { ids: [9, 10], positions: [1010, 1020], next: -1 }],
  ])
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord({ status: 'active' }))
    if (data.includes('GetRoles(9)')) {
      return qeval(record(gnoString('repairs'), gnoAddress(sponsor), array(gnoAddress(clerk), gnoAddress(officer), gnoAddress(sponsor))))
    }
    if (data.includes('ListReservations(9, "repairs"')) {
      const offset = Number(/cursor := int64\((\d+)\)/.exec(data)?.[1])
      offsets.push(offset)
      assert.match(data, /i < 25; i\+\+/)
      const page = pages.get(offset)
      assert.ok(page)
      return qeval(
        list(...page.ids.map((id) => v3Reservation({ id, lane: 'repairs', status: 'reserved', recipient: id === 1 ? officer : clerk }))),
        gnoNumber(page.next),
        list(...page.positions.map((position) => gnoNumber(position))),
      )
    }
    assert.match(data, /m\.Votes\[1\] == ""/)
    assert.ok(data.includes(`string(m.Voters[0]) != "${officer}"`))
    const ids = [...data.matchAll(/GetMilestone\(9, (\d+)\)/g)].map((match) => Number(match[1]))
    assert.ok(ids.length > 0)
    assert.ok(!ids.includes(1))
    return qeval(list(...ids.map((id) => gnoBoolean(id !== 2))))
  })
  const review = (offset: number) => request(
    `view=activity&release=3&program=9&lane=repairs&filter=review&address=${officer}&offset=${offset}`,
  )
  const response = await review(0)
  assert.equal(response.status, 200)
  const first = await response.json()
  assert.deepEqual(first.items.map(({ id }: { id: string }) => id), ['3', '4', '5', '6', '7', '8'])
  assert.equal(first.next, 1010)

  const second = await review(first.next)
  assert.equal(second.status, 200)
  const rest = await second.json()
  assert.deepEqual(rest.items.map(({ id }: { id: string }) => id), ['9', '10'])
  assert.equal(rest.next, null)
  assert.deepEqual(offsets, [0, 500, 1000, 1010])
})

test('review scans at most five pending pages and returns the next unscanned cursor', async (t) => {
  const offsets: number[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord({ status: 'active' }))
    if (data.includes('GetRoles(9)')) {
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    assert.match(data, /ListReservations\(9, "reimbursements"/)
    const offset = Number(/cursor := int64\((\d+)\)/.exec(data)?.[1])
    offsets.push(offset)
    return qeval(list(), gnoNumber(offset + 500), list())
  })
  const response = await request(`view=activity&release=3&program=9&lane=reimbursements&filter=review&address=${officer}`)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { items: [], next: 2500 })
  assert.deepEqual(offsets, [0, 500, 1000, 1500, 2000])
})

test('optimistic review uses the runtime height to include only open challenges', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    assert.equal(new URL(input).pathname, '/abci_query')
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.GetProgram(9)`) return qeval(v3ProgramRecord({ status: 'active' }))
    if (data.includes('GetConfig(9)')) {
      return qeval(record(gnoString('emergency'), gnoAddress(sponsor), array(gnoAddress(clerk), gnoAddress(officer)), gnoNumber(6)))
    }
    if (data.includes('ListReservations(9, "emergency"')) {
      return qeval(
        list(v3Reservation({ id: 7, status: 'reserved' }), v3Reservation({ id: 8, status: 'reserved', recipient: officer })),
        gnoNumber(-1),
        list(gnoNumber(0), gnoNumber(2)),
      )
    }
    if (data === 'chain/runtime.ChainHeight()') return qeval(gnoNumber(140))
    if (data.includes('runtime.ChainHeight()')) return runtimeScopeError()
    assert.match(data, /height := int64\(140\)/)
    assert.match(data, /GetProposal\(9, 7\).ChallengeEnd > height, GetProposal\(9, 8\).ChallengeEnd > height/)
    return qeval(list(gnoBoolean(false), gnoBoolean(true)), gnoNumber(140))
  })
  const response = await request(`view=activity&release=3&program=9&lane=emergency&filter=review&address=${officer}`)
  assert.equal(response.status, 200)
  const page = await response.json()
  assert.deepEqual(page.items.map(({ id }: { id: string }) => id), ['8'])
  assert.equal(page.next, null)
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

test('wallet directory finds each newly assigned role and verifies rotation attributes locally', async (t) => {
  const rotations = [
    { path: v3.maintenance, type: 'ReviewerRotated', role: 'reviewer' },
    { path: v3.reimbursements, type: 'RolesRotated', role: 'clerk' },
    { path: v3.reimbursements, type: 'RolesRotated', role: 'finance' },
    { path: v3.optimistic, type: 'GuardianRotated', role: 'guardian' },
  ]
  const event = (program: string, pkg_path: string, type: string, fields: Record<string, string>) => ({
    type, pkg_path, attrs: Object.entries({ program, ...fields }).map(([key, value]) => ({ key, value })),
  })
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    const { variables } = JSON.parse(String(init?.body))
    assert.deepEqual(variables.where._or.slice(3), rotations.map(({ path, type, role }) => ({
      response: { events: { GnoEvent: {
        pkg_path: { eq: path }, type: { eq: type }, attrs: { key: { eq: role }, value: { eq: officer } },
      } } },
    })))
    assert.deepEqual(variables.where._and, [{
      _or: [{ block_height: { lt: 1552800 } }, { block_height: { eq: 1552800 }, index: { lt: 2 } }],
    }])
    return Response.json({ data: { latestBlockHeight: 1552801, getTransactions: [{
      hash: 'a1'.repeat(32), block_height: 1552799, index: 0, response: { events: [
        ...rotations.map(({ path, type, role }, i) => event(String(i + 21), path, type, { [role]: officer })),
        event('21', v3.reimbursements, 'RolesRotated', { finance: officer }),
        event('25', v3.maintenance, 'ReviewerRotated', { reviewer: clerk, old_reviewer: officer }),
        event('26', customPolicy, 'GuardianRotated', { guardian: officer }),
        event('0', v3.optimistic, 'GuardianRotated', { guardian: officer }),
      ] },
    }] } })
  })
  const response = await request(`view=wallet-programs&release=3&address=${officer}&height=1552800&index=2`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { ids: ['21', '22', '23', '24'], next: null })
})

test('concurrent identical VM reads share fetches and a failed read can be retried', async (t) => {
  const pending = Promise.withResolvers<Response>()
  const fetch = t.mock.method(globalThis, 'fetch', (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v3.treasury}.LatestProgramID()`) return pending.promise
    assert.equal(data, `${realms('2').treasury}.LatestProgramID()`)
    return Promise.resolve(qeval(gnoNumber(7)))
  })
  const first = request('view=latest&release=3')
  const second = request('view=latest&release=3')
  const independent = request('view=latest&release=2')
  assert.equal(fetch.mock.callCount(), 2)
  pending.reject(new Error('network timeout'))
  const [a, b, c] = await Promise.all([first, second, independent])
  assert.equal(a.status, 502)
  assert.equal(b.status, 502)
  assert.equal(a.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await c.json(), { id: '7' })

  fetch.mock.mockImplementation(async () => qeval(gnoNumber(9)))
  assert.deepEqual(await (await request('view=latest&release=3')).json(), { id: '9' })
  assert.deepEqual(await (await request('view=latest&release=3')).json(), { id: '9' })
  // The failed read was asked three times before it was reported.
  assert.equal(fetch.mock.callCount(), 6)
})

test('API rejects malformed view parameters before querying Onyx', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected Onyx request'))
  for (const query of [
    'release=7',
    'release=3&program=0',
    'view=transaction&hash=wrong',
    'view=balance&address=g1bad',
    'view=token-funding&release=4&address=g1bad',
    `view=token-funding&release=3&address=${officer}`,
    'view=directory&before=0',
    `view=wallet-programs&address=${officer}&height=1552700`,
    'view=history&height=1552700&index=-1',
    'view=period&period=-1',
    'view=adapter&lane=maintenance&path=unversioned',
    'view=policy&release=2&lane=emergency',
    'view=item&lane=maintenance&item=0',
    'view=activity&lane=maintenance&offset=1000000000',
    'view=activity&lane=maintenance&filter=unknown',
    'view=activity&lane=maintenance&filter=mine',
    'view=activity&lane=maintenance&filter=review&address=g1bad',
    'view=unknown&lane=maintenance',
  ]) {
    const response = await request(query)
    assert.equal(response.status, 400, query)
    assert.equal(response.headers.get('cache-control'), 'no-store', query)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

const v4 = realms('4')
const reimbursementsV5 = v4.reimbursements.replace('/v4', '/v5')
const v4Lanes = [
  {
    lane: 'maintenance', path: v4.maintenance, address: sponsor, periodCap: '800000', itemCap: '600000',
    canBreachFloor: false, registered: true, used: '500000', pendingPeriodCap: '900000', pendingItemCap: '650000', pendingCapsETA: '1563000',
  },
  {
    lane: 'security', path: v4.maintenance, address: sponsor, periodCap: '400000', itemCap: '200000',
    canBreachFloor: false, registered: true, used: '0', pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
  },
  {
    lane: 'reimbursements', path: reimbursementsV5, address: clerk, periodCap: '500000', itemCap: '300000',
    canBreachFloor: false, registered: true, used: '300000', pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
  },
  {
    lane: 'emergency', path: v4.optimistic, address: officer, periodCap: '250000', itemCap: '200000',
    canBreachFloor: true, registered: true, used: '0', pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
  },
]

function v4ProgramRecord({
  id = 1,
  status = 'active',
  asset = 'ugnot',
  assetSymbol = 'ugnot',
  assetDecimals = 6,
  pruned = false,
  currentHeight = 1562800,
  policies = v4Lanes,
} = {}) {
  return record(
    gnoNumber(id), gnoString('Shared Grant v4'), gnoAddress(sponsor), gnoAddress(''), gnoString(status),
    gnoString(asset), gnoString(assetSymbol), gnoNumber(assetDecimals, '32'),
    gnoNumber(100000), gnoNumber(20), gnoNumber(0), gnoNumber(0), gnoNumber(currentHeight),
    gnoNumber(1562700), gnoNumber(1564500), gnoNumber(0), gnoNumber(1800), gnoNumber(300), gnoNumber(300),
    gnoNumber(0), gnoNumber(0), gnoNumber(0), gnoBoolean(pruned), gnoNumber(1),
    record(gnoNumber(1000000), gnoNumber(200000), gnoNumber(500000), gnoNumber(0), gnoNumber(300000)),
    list(...policies.map((policy) => record(
      gnoString(policy.lane), gnoString(policy.path), gnoAddress(policy.address),
      gnoNumber(Number(policy.periodCap)), gnoNumber(Number(policy.itemCap)),
      gnoBoolean(policy.canBreachFloor), gnoBoolean(policy.registered), gnoNumber(pruned ? 0 : Number(policy.used)),
      gnoNumber(Number(policy.pendingPeriodCap)), gnoNumber(Number(policy.pendingItemCap)), gnoNumber(Number(policy.pendingCapsETA)),
    ))),
  )
}

test('v4 workspace, directory, and 9-field CheckSpend decode asset metadata, timelocks and atomic height', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data.includes('CheckSpend(1, "reimbursements", 150000)')) {
      assert.match(data, /c\.Amount, c\.Available, c\.MaxAllowed/)
      return qeval(
        gnoBoolean(false), gnoNumber(150000), gnoNumber(200000), gnoNumber(100000), gnoNumber(50000),
        gnoString('reserve_floor'), gnoNumber(300000), gnoNumber(200000), gnoNumber(100000), gnoNumber(3), gnoNumber(1562801),
      )
    }
    if (data.includes('CheckSpend(1, "emergency", 150000)')) {
      return qeval(
        gnoBoolean(true), gnoNumber(150000), gnoNumber(200000), gnoNumber(200000), gnoNumber(0),
        gnoString(''), gnoNumber(200000), gnoNumber(250000), gnoNumber(200000), gnoNumber(3), gnoNumber(1562801),
      )
    }
    if (data.startsWith(`${v4.treasury}.func()`)) {
      return qeval(
        v4ProgramRecord(),
        emptyClaim(),
        list(list(v3Reservation({ id: 1, lane: 'maintenance', status: 'reserved', memo: 'Audit' })), list(), list(), list()),
      )
    }
    if (data === `${v4.treasury}.ListPrograms(0, 7)`) {
      return qeval(list(v4ProgramRecord({ id: 2, asset: 'grc20:credits', assetSymbol: 'CRED', assetDecimals: 2 }), v4ProgramRecord({ id: 1 })))
    }
    assert.fail(`Unexpected query ${data}`)
  })
  const wsResponse = await request('release=4&program=1')
  assert.equal(wsResponse.status, 200)
  const ws = await wsResponse.json()
  assert.equal(ws.height, '1562800')
  assert.equal(ws.program.asset, 'ugnot')
  assert.equal(ws.program.assetDecimals, 6)
  assert.equal(ws.program.govDelay, '20')
  assert.equal(ws.program.policies.maintenance.pendingPeriodCap, '900000')
  assert.equal(ws.program.policies.maintenance.pendingCapsETA, '1563000')
  assert.deepEqual(Object.keys(ws.activity), ['maintenance', 'security', 'reimbursements', 'emergency'])
  assert.equal(ws.activity.maintenance.items[0].memo, 'Audit')

  const dirResponse = await request('view=directory&release=4')
  assert.equal(dirResponse.status, 200)
  const dir = await dirResponse.json()
  assert.equal(dir.programs[0].asset, 'grc20:credits')
  assert.equal(dir.programs[0].assetSymbol, 'CRED')
  assert.equal(dir.programs[0].assetDecimals, 2)

  const blocked = await request('view=check&release=4&program=1&lane=reimbursements&amount=150000')
  assert.equal(blocked.status, 200)
  assert.deepEqual(await blocked.json(), {
    allowed: false, amount: '150000', available: '200000', maxAllowed: '100000', shortfall: '50000',
    bindingConstraint: 'reserve_floor', itemRoom: '300000', periodRoom: '200000', poolRoom: '100000',
    period: '3', height: '1562801',
  })
  const allowed = await request('view=check&release=4&program=1&lane=emergency&amount=150000')
  assert.equal(allowed.status, 200)
  assert.equal((await allowed.json()).allowed, true)
  assert.equal(fetch.mock.callCount(), 4)
})

test('v4 policy roles, item views, pruned items, and review queues pass lane arguments and decode variable quorums and v5 submitters', async (t) => {
  const digest = 'cd'.repeat(32)
  const reviewer4 = 'g1q0000000000000000000000000000000reviewer4'
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const { data } = rpcInput(input)
    if (data === `${v4.treasury}.GetProgram(1)`) return qeval(v4ProgramRecord())
    if (data.startsWith(`${v4.maintenance}.func()`)) {
      assert.match(data, /GetRoles\(1, "security"\)/)
      return qeval(record(
        gnoString('security'),
        gnoAddress(sponsor),
        list(gnoAddress(clerk), gnoAddress(officer), gnoAddress(observer), gnoAddress(reviewer4)),
        gnoNumber(3, '32'),
      ))
    }
    if (data.startsWith(`${reimbursementsV5}.func()`)) {
      assert.match(data, /GetRoles\(1, "reimbursements"\)/)
      return qeval(record(gnoString('reimbursements'), gnoAddress(clerk), gnoAddress(officer)))
    }
    if (data === `${v4.maintenance}.GetMilestone(1, "security", 1)`) {
      return qeval(record(
        gnoString(digest),
        list(gnoString('approved'), gnoString(''), gnoString(''), gnoString('')),
        list(gnoAddress(clerk), gnoAddress(''), gnoAddress(''), gnoAddress('')),
        v3Reservation({ id: 1, lane: 'security', status: 'reserved' }),
        gnoBoolean(false),
      ))
    }
    if (data === `${reimbursementsV5}.GetExpense(1, "reimbursements", 1)`) {
      return qeval(record(
        gnoBoolean(false), gnoString(digest), gnoString(''),
        v3Reservation({ id: 1, lane: 'reimbursements', status: 'reserved' }),
        gnoAddress(clerk),
      ))
    }
    if (data === `${v4.optimistic}.GetProposal(1, "emergency", 2)`) {
      return qeval(record(
        gnoBoolean(true), gnoString(''), gnoNumber(0), gnoAddress(''), gnoString(''), gnoBoolean(false),
        v3Reservation({ id: 0, lane: '', status: '' }),
      ))
    }
    if (data.includes('ListReservations(1, "security"')) {
      return qeval(
        list(v3Reservation({ id: 1, lane: 'security', status: 'reserved', recipient: observer })),
        gnoNumber(-1),
        list(gnoNumber(0)),
      )
    }
    if (data.startsWith(`${v4.maintenance}.[]bool{`)) {
      assert.match(data, /GetMilestone\(1, "security", 1\)/)
      assert.match(data, /m\.Voters\[3\]/)
      return qeval(list(gnoBoolean(true)))
    }
    if (data.includes('ListReservations(1, "reimbursements"')) {
      return qeval(
        list(v3Reservation({ id: 1, lane: 'reimbursements', status: 'reserved', recipient: observer })),
        gnoNumber(-1),
        list(gnoNumber(0)),
      )
    }
    assert.ok(data.startsWith(`${reimbursementsV5}.[]bool{`))
    assert.match(data, /GetExpense\(1, "reimbursements", 1\)/)
    assert.match(data, /string\(e\.SubmittedBy\) != /)
    return qeval(list(gnoBoolean(false)))
  })

  const securityRoles = await request('view=policy&release=4&program=1&lane=security')
  assert.equal(securityRoles.status, 200)
  assert.deepEqual(await securityRoles.json(), {
    kind: 'maintenance', submitter: sponsor, reviewers: [clerk, officer, observer, reviewer4], quorum: 3,
  })

  const milestone = await request('view=item&release=4&program=1&lane=security&item=1')
  assert.equal(milestone.status, 200)
  const milestoneData = await milestone.json()
  assert.equal(milestoneData.votes.length, 4)
  assert.equal(milestoneData.voters[0], clerk)

  const expense = await request('view=item&release=4&program=1&lane=reimbursements&item=1')
  assert.equal(expense.status, 200)
  assert.equal((await expense.json()).submittedBy, clerk)

  const pruned = await request('view=item&release=4&program=1&lane=emergency&item=2')
  assert.equal(pruned.status, 404)

  const secQueue = await request(`view=activity&release=4&program=1&lane=security&filter=review&address=${officer}`)
  assert.equal(secQueue.status, 200)
  assert.deepEqual((await secQueue.json()).items.map(({ id }: { id: string }) => id), ['1'])

  const reimbQueue = await request(`view=activity&release=4&program=1&lane=reimbursements&filter=review&address=${officer}`)
  assert.equal(reimbQueue.status, 200)
  assert.deepEqual((await reimbQueue.json()).items, [])
})
