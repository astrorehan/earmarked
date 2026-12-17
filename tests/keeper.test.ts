import assert from 'node:assert/strict'
import test from 'node:test'
import { CURRENT_RELEASE, type Reservation, type Workspace } from '../lib/budget'
import { withAllActivity, type NextActionEntry } from '../lib/mcp/authority'
import { callKey, keeperTasks, parseKeeperArgs } from '../lib/mcp/keeper'

const call = (method: string, args: string[]) => ({
  release: '5' as const,
  fund: '2',
  realm: 'gno.land/r/example/treasury/v5',
  method,
  args,
  gnokeyCommand: 'gnokey maketx call ...',
  txlinkUrl: 'https://example.test/txlink',
  signUrl: 'https://earmarked.space/sign?release=5',
})

const entry = (overrides: Partial<NextActionEntry>): NextActionEntry => ({
  kind: 'expire',
  duty: 'expire',
  what: 'Expire request #1',
  why: 'Its deadline passed.',
  who: 'anyone',
  timing: { currentHeight: '100' },
  call: call('Expire', ['2', 'grants', '1']),
  ...overrides,
})

test('keeper args accept several funds and the run flags', () => {
  assert.deepEqual(parseKeeperArgs(['--fund', '2', '--fund', '3,4', '--release', 'mainnet', '--broadcast', '--watch', '60']), {
    funds: ['2', '3', '4'],
    release: 'mainnet',
    releaseGiven: true,
    broadcast: true,
    watchSeconds: 60,
  })
  assert.deepEqual(parseKeeperArgs(['--fund', '7', '--release', '4']).release, '4')
  // Reading and simulating may follow the default chain.
  assert.deepEqual(parseKeeperArgs(['--fund', '1']), { funds: ['1'], release: CURRENT_RELEASE, releaseGiven: false, broadcast: false })
})

test('a broadcasting keeper must name its chain, so a moved default never moves it', () => {
  assert.throws(() => parseKeeperArgs(['--fund', '3', '--broadcast']), /--broadcast sends real transactions, so name the chain/)
  assert.throws(() => parseKeeperArgs(['--fund', '3', '--broadcast', '--watch', '60']), /--release mainnet/)
  assert.equal(parseKeeperArgs(['--fund', '6', '--release', '6', '--broadcast']).release, '6')
  assert.equal(parseKeeperArgs(['--broadcast', '--release', 'mainnet', '--fund', '3']).broadcast, true)
})

test('keeper args refuse bad input', () => {
  assert.throws(() => parseKeeperArgs([]), /at least one fund/)
  assert.throws(() => parseKeeperArgs(['--fund', '0']), /not a positive integer/)
  assert.throws(() => parseKeeperArgs(['--fund', 'two']), /not a positive integer/)
  assert.throws(() => parseKeeperArgs(['--fund', '2', '--watch', '5']), /at least 10/)
  assert.throws(() => parseKeeperArgs(['--fund']), /needs a value/)
  assert.throws(() => parseKeeperArgs(['--fund', '2', '--sign']), /Unknown option --sign/)
  assert.throws(() => parseKeeperArgs(['--fund', '9999999999999999999']), /not a positive integer/)
  assert.throws(() => parseKeeperArgs(['--fund', '2', '--release', '99']), /Release "99" is not one of/)
})

test('keeper args name each fund once, so one round never sends a duty twice', () => {
  assert.deepEqual(parseKeeperArgs(['--fund', '2,2', '--fund', '3', '--fund', ' 2 ']).funds, ['2', '3'])
})

test('keeper runs only permissionless duties', () => {
  const tasks = keeperTasks('2', [
    entry({}),
    entry({ kind: 'execute_caps', duty: 'execute_caps', what: 'Apply new limits', call: call('ExecutePolicyCaps', ['2', 'grants']) }),
    entry({ kind: 'review', duty: undefined, who: 'Reviewer', what: 'Review request #2' }),
    entry({ kind: 'withdraw', duty: undefined, who: 'g1payee', what: 'Withdraw request #3' }),
  ])
  assert.deepEqual(tasks.map((task) => task.what), ['Expire request #1', 'Apply new limits'])
  assert.equal(tasks[1].fund, '2')
})

test('call keys tell different calls apart', () => {
  assert.notEqual(callKey(call('Expire', ['2', 'grants', '1'])), callKey(call('Expire', ['2', 'grants', '2'])))
  assert.equal(callKey(call('FinalizeClose', ['2'])), callKey(call('FinalizeClose', ['2'])))
})

test('the keeper reads every page of a team, not just the oldest six items', async () => {
  const item = (id: number) => ({ id: String(id), status: 'reserved' }) as Reservation
  const pages: Record<number, { items: Reservation[]; next: number | null }> = {
    6: { items: [7, 8, 9, 10, 11, 12].map(item), next: 12 },
    12: { items: [13].map(item), next: null },
  }
  const reads: string[] = []
  const workspace = {
    height: '100',
    activity: {
      grants: { items: [1, 2, 3, 4, 5, 6].map(item), next: 6 },
      ops: { items: [item(1)], next: null },
    },
  } as unknown as Workspace
  const full = await withAllActivity('5', '2', workspace, async (_release, _id, lane, offset) => {
    reads.push(`${lane}@${offset}`)
    return pages[offset]
  })
  assert.deepEqual(reads, ['grants@6', 'grants@12'])
  assert.deepEqual(full.activity.grants.items.map((entry) => entry.id), Array.from({ length: 13 }, (_, i) => String(i + 1)))
  assert.equal(full.activity.grants.next, null)
  assert.equal(full.activity.ops, workspace.activity.ops)
  // A fund whose teams fit on one page costs no extra reads.
  const small = { ...workspace, activity: { ops: workspace.activity.ops } } as Workspace
  assert.equal(await withAllActivity('5', '2', small, async () => { throw new Error('no read expected') }), small)
})
