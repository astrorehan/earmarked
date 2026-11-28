import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/treasury/route'
import { realms } from '../lib/budget'

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const customPolicy = 'gno.land/r/example/expenses/v3'

function gnoNumber(value: number, type = '1024') {
  const bytes = Buffer.alloc(8)
  bytes.writeBigInt64LE(BigInt(value))
  return { T: { value: type }, N: bytes.toString('base64') }
}

const gnoString = (value: string) => ({ T: { value: '16' }, V: { value } })
const gnoAddress = (value: string) => ({ T: { ID: '.uverse.address' }, V: { value } })
const record = (...fields: unknown[]) => ({ V: { Fields: fields } })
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
