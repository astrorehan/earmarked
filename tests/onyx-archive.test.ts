import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { realms, type Cursor, type Program } from '../lib/budget'
import {
  archivePieces,
  deploymentBlock,
  forgetArchive,
  keepArchive,
  readArchive,
  type IndexedTransaction,
} from '../lib/onyx-archive'
import { getCapHistory, getHistory, getWalletPrograms } from '../lib/onyx-indexer'

afterEach(forgetArchive)

const paths = realms('6')
const people = ['g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct', 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6', 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p']
const ownRule = 'gno.land/r/example/expenses/v1'

const program = (id: string, extra: string[] = []) => ({
  id,
  release: '6',
  policies: {},
  policyList: [paths.maintenance, paths.reimbursements, paths.escalation, ...extra].map((path, i) => ({ path, lane: `team${i}` })),
}) as unknown as Program

/** A chain with the same transactions every time: funds, votes, caps and role changes spread over many blocks. */
function makeChain(length: number): IndexedTransaction[] {
  let seed = 7
  const pick = <T,>(list: readonly T[]) => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return list[Math.floor(seed / 65_536) % list.length]
  }
  const kinds = [
    { path: paths.treasury, type: 'ProgramCreated', keys: ['sponsor'] },
    { path: paths.treasury, type: 'ProgramFunded', keys: ['funder'] },
    { path: paths.treasury, type: 'PolicyAdded', keys: [] },
    { path: paths.treasury, type: 'PolicyCapsUpdated', keys: [] },
    { path: paths.treasury, type: 'PolicyRegistered', keys: [], call: 'Configure' },
    { path: paths.treasury, type: 'Reserved', keys: ['recipient'] },
    { path: paths.maintenance, type: 'ReviewerRotated', keys: ['reviewer'] },
    { path: paths.reimbursements, type: 'RolesRotated', keys: ['clerk', 'finance'] },
    { path: paths.escalation, type: 'EscalationRolesRotated', keys: [], call: 'RotateRoles' },
    { path: ownRule, type: 'ItemSubmitted', keys: ['recipient'] },
  ] as const
  return Array.from({ length }, (_, i) => {
    const kind = pick(kinds)
    const id = pick(['1', '2', '3'])
    const attrs = [
      { key: 'program', value: id },
      { key: 'lane', value: pick(['team0', 'team1']) },
      { key: 'period_cap', value: String(i + 1) },
      ...(kind.path === paths.treasury && kind.type === 'PolicyRegistered' ? [{ key: 'path', value: paths.escalation }] : []),
      ...kind.keys.map((key) => ({ key, value: pick(people) })),
    ]
    return {
      hash: i.toString(16).padStart(64, '0'),
      block_height: deploymentBlock['6'] + 1 + Math.floor(i / 3) * 1_777,
      index: i % 3,
      response: { events: [{ type: kind.type, pkg_path: kind.path, attrs }, { type: 'Transfer', pkg_path: 'gno.land/r/other', attrs: [] }] },
      messages: [{ value: { pkg_path: paths.escalation, func: 'call' in kind ? kind.call : 'Other', args: [id, `${pick(people)},${pick(people)}`] } }],
    }
  })
}

type Where = Record<string, any>
const compares = (value: unknown, test: Where = {}) =>
  Object.entries(test).every(([op, other]) =>
    op === 'eq' ? value === other : op === 'gt' ? Number(value) > other : op === 'lt' ? Number(value) < other : String(value).includes(other))

/** What the real index does with the filters this app sends. */
function selects(tx: IndexedTransaction, where: Where): boolean {
  const event = where.response?.events.GnoEvent
  const call = where.messages?.value.MsgCall
  return (
    compares(tx.block_height, where.block_height) &&
    compares(tx.index, where.index) &&
    (!where._or || where._or.some((part: Where) => selects(tx, part))) &&
    (!where._and || where._and.every((part: Where) => selects(tx, part))) &&
    (!event || tx.response!.events.some(({ pkg_path, type, attrs }) =>
      compares(pkg_path, event.pkg_path) && compares(type, event.type) &&
      (!event.attrs || attrs!.some(({ key, value }) => compares(key, event.attrs.key) && compares(value, event.attrs.value))))) &&
    (!call || tx.messages!.some(({ value }) => compares(value!.func, call.func) && value!.args!.some((arg) => compares(arg, call.args))))
  )
}

type Search = { from: number; to?: number }

function fakeIndex(t: { mock: { method: typeof test.mock.method } }, chain: () => { transactions: IndexedTransaction[]; height: number }) {
  const searches: Search[] = []
  t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    const { transactions, height } = chain()
    const { query, variables } = JSON.parse(String(init?.body))
    if (!query.includes('getTransactions')) return Response.json({ data: { latestBlockHeight: height } })
    const { where, limit } = variables
    searches.push({ from: where.block_height.gt + 1, to: where.block_height.lt })
    const order = query.includes('heightAndIndex: ASC') ? 1 : -1
    const found = transactions
      .filter((tx) => selects(tx, where))
      .sort((a, b) => order * (a.block_height - b.block_height || a.index - b.index))
      .slice(0, limit)
    return Response.json({ data: { latestBlockHeight: height, getTransactions: found.length ? found : null } })
  })
  return searches
}

function memory() {
  const kept = new Map<string, unknown>()
  return {
    kept,
    keep: async <T,>(key: string, load: () => Promise<T>) => {
      if (!kept.has(key)) kept.set(key, await load())
      return structuredClone(kept.get(key)) as T
    },
  }
}

async function everyPage<T>(read: (cursor?: Cursor) => Promise<{ next: Cursor | null } & T>) {
  const pages: T[] = []
  let cursor: Cursor | undefined
  do {
    const page = await read(cursor)
    pages.push(page)
    cursor = page.next ?? undefined
  } while (cursor)
  return pages
}

test('the archive gives the same history, wallet funds and cap history as searching the index', async (t) => {
  const transactions = makeChain(240)
  const height = transactions.at(-1)!.block_height + 3
  fakeIndex(t, () => ({ transactions, height }))
  const readAll = async () => ({
    history: await Promise.all(['1', '2', '3'].map((id) => everyPage((cursor) => getHistory(program(id), cursor)))),
    wallets: await Promise.all(people.map((address) => everyPage((cursor) => getWalletPrograms('6', address, cursor)))),
    caps: await Promise.all(['1', '2', '3'].map((id) => getCapHistory('6', id))),
  })
  const direct = await readAll()
  assert.ok(direct.history.every((pages) => pages.length > 1), 'history spans several pages')
  assert.ok(direct.wallets.every((pages) => pages.length > 1), 'wallet funds span several pages')

  const { keep, kept } = memory()
  keepArchive(keep)
  assert.deepEqual(await readAll(), direct)
  assert.ok(kept.size > 1)
})

test('a swept deposit identifies its refund wallet in both the index and the archive', async (t) => {
  const [refundTo, subrealm, caller] = people
  const height = deploymentBlock.mainnet + 10
  const { treasury, deposit } = realms('mainnet')
  const event = (pkg_path: string, type: string, program: string, fields: Record<string, string>) => ({
    pkg_path, type, attrs: Object.entries({ program, ...fields }).map(([key, value]) => ({ key, value })),
  })
  // As in the GovDAO sweep, the treasury only sees the deposit subrealm as the funder.
  const events = [
    event(treasury, 'ProgramFunded', '5', { funder: subrealm }),
    event(deposit, 'DepositSwept', '5', { deposit: subrealm, refund_to: refundTo, actor: caller }),
    event(ownRule, 'DepositSwept', '9', { refund_to: refundTo }),
    event(deposit, 'DepositSwept', '8', { refund_to: subrealm, actor: refundTo }),
    event(deposit, 'Other', '7', { refund_to: refundTo }),
  ]
  const transactions = [{ hash: 'ab'.repeat(32), block_height: height, index: 0, response: { events } }]
  fakeIndex(t, () => ({ transactions, height }))
  const check = async () => {
    assert.deepEqual(await getWalletPrograms('mainnet', refundTo), { ids: ['5'], next: null })
    assert.deepEqual(await getWalletPrograms('mainnet', caller), { ids: [], next: null })
    assert.deepEqual(await getWalletPrograms('5', refundTo), { ids: [], next: null })
  }
  await check()
  keepArchive(memory().keep)
  await check()
})

test('closed blocks are split into pieces that never change as the chain grows', () => {
  const early = archivePieces(1_690_052, 1_773_900)
  assert.deepEqual(early.pieces[0], { from: 1_690_053, to: 1_700_000 })
  assert.deepEqual(early.pieces.at(-1), { from: 1_765_000, to: 1_770_000 })
  assert.equal(early.open, 1_770_000)
  // The last 50 blocks before a boundary may still arrive late, so that piece stays open until they are in.
  assert.equal(archivePieces(1_690_052, 1_775_049).open, 1_770_000)
  assert.equal(archivePieces(1_690_052, 1_775_050).open, 1_775_000)
  for (const latest of [1_690_053, 1_699_999, 1_800_050, 2_123_456]) {
    const { pieces, open } = archivePieces(1_690_052, latest)
    let next = 1_690_053
    for (const { from, to } of pieces) {
      assert.equal(from, next)
      next = to
    }
    assert.equal(next, open)
    assert.ok(open <= Math.max(1_690_053, latest))
  }
})

test('the archive only asks for new blocks and picks up a transaction that arrives late', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const onTime = makeChain(60).filter(({ response }) => response!.events[0].pkg_path !== ownRule)
  const newest = onTime.at(-1)!
  const late = { ...newest, hash: 'f'.repeat(64), block_height: newest.block_height - 10, index: 0 }
  const all = [...onTime, late].sort((a, b) => a.block_height - b.block_height || a.index - b.index)
  let transactions = onTime
  let height = newest.block_height
  const searches = fakeIndex(t, () => ({ transactions, height }))
  const { keep } = memory()
  keepArchive(keep)

  assert.equal((await readArchive('6'))!.transactions.length, onTime.length)
  const first = searches.length
  await readArchive('6')
  assert.equal(searches.length, first, 'a second read within a moment asks nothing')

  transactions = all
  height += 2
  t.mock.timers.tick(2_000)
  const grown = (await readArchive('6'))!
  assert.deepEqual(searches.slice(first), [{ from: height - 2 - 50 + 1, to: undefined }])
  assert.deepEqual(grown.transactions.map(({ hash }) => hash), all.map(({ hash }) => hash).reverse())
  assert.equal(grown.indexedHeight, height)

  // A machine of the index that is far behind changes nothing.
  height -= 4_000
  transactions = []
  t.mock.timers.tick(2_000)
  assert.deepEqual((await readArchive('6'))!.transactions, grown.transactions)
  assert.equal((await readArchive('6'))!.indexedHeight, grown.indexedHeight)

  // A new server process starts from the kept pieces and asks for the open end only.
  forgetArchive()
  keepArchive(keep)
  transactions = all
  height += 4_000
  searches.length = 0
  assert.equal((await readArchive('6'))!.transactions.length, all.length)
  assert.equal(searches.length, 1)
})

test('the archive keeps answering from what it knows while the index is down', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const transactions = makeChain(60)
  const height = transactions.at(-1)!.block_height
  fakeIndex(t, () => ({ transactions, height }))
  keepArchive(memory().keep)
  const before = await getHistory(program('1'))

  t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 400 }))
  t.mock.timers.tick(60_000)
  assert.deepEqual(await getHistory(program('1')), before)

  // With nothing known, an outage is an outage.
  forgetArchive()
  keepArchive(memory().keep)
  await assert.rejects(getHistory(program('1')), /temporarily unavailable/)
})

test('a fund with a team rule of its own is still searched in the index', async (t) => {
  const transactions = makeChain(240)
  const searches = fakeIndex(t, () => ({ transactions, height: transactions.at(-1)!.block_height }))
  const direct = await getHistory(program('1', [ownRule]))
  assert.ok(direct.transactions.some(({ events }) => events.some(({ type }) => type === 'ItemSubmitted')), 'uses its own rule')
  searches.length = 0
  keepArchive(memory().keep)
  assert.deepEqual(await getHistory(program('1', [ownRule])), direct)
  assert.deepEqual(searches, [{ from: deploymentBlock['6'] + 1, to: undefined }])
})
