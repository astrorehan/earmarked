import assert from 'node:assert/strict'
import test from 'node:test'
import { readNode } from '../lib/node-read'

const url = 'https://node.example/read'
const answer = (value: unknown, status = 200, headers?: HeadersInit) => Response.json(value, { status, headers })

/** A request that never answers, and says when it was dropped. */
function silence(init: RequestInit | undefined, dropped: () => void) {
  return new Promise<Response>((_resolve, reject) => {
    init!.signal!.addEventListener('abort', () => {
      dropped()
      reject(init!.signal!.reason)
    })
  })
}

test('a node read that gets no answer is asked again, and the first good answer drops the rest', async (t) => {
  let dropped = 0
  const fetch = t.mock.method(globalThis, 'fetch', async (_input: URL | string, init?: RequestInit) => {
    assert.equal(init?.cache, 'no-store')
    return fetch.mock.callCount() === 0 ? silence(init, () => dropped++) : answer({ height: 7 })
  })
  assert.deepEqual(await readNode(url, {}, { hedgeMs: [10, 5_000] }), { ok: true, status: 200, body: { height: 7 } })
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(dropped, 1)
})

test('a node read retries a gateway error and reports it only when every attempt failed', async (t) => {
  const answers = [new Response('<h1>502</h1>', { status: 502 }), answer({ height: 8 })]
  const fetch = t.mock.method(globalThis, 'fetch', async () => answers.shift()!)
  assert.deepEqual((await readNode(url)).body, { height: 8 })
  assert.equal(fetch.mock.callCount(), 2)

  fetch.mock.mockImplementation(async () => new Response('<h1>502</h1>', { status: 502 }))
  assert.deepEqual(await readNode(url), { ok: false, status: 502, body: undefined })
  assert.equal(fetch.mock.callCount(), 5)

  fetch.mock.mockImplementation(async () => Promise.reject(new TypeError('fetch failed')))
  await assert.rejects(readNode(url), /fetch failed/)
  assert.equal(fetch.mock.callCount(), 8)
})

test('a node read takes a refusal as the answer and does not ask again', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => answer({ error: 'no such path' }, 404))
  assert.deepEqual(await readNode(url), { ok: false, status: 404, body: { error: 'no such path' } })
  assert.equal(fetch.mock.callCount(), 1)
})

test('a rate-limited node read waits as long as the node says and asks one more time', async (t) => {
  const asked: number[] = []
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    asked.push(Date.now())
    return answer({ error: 'Per-IP rate limit exceeded' }, 429, { 'retry-after': '0.2' })
  })
  // Without the limit, the other attempts would start after 1 and 2 milliseconds.
  assert.equal((await readNode(url, {}, { hedgeMs: [50, 60] })).status, 429)
  assert.equal(fetch.mock.callCount(), 2)
  assert.ok(asked[1] - asked[0] >= 190, `asked again after ${asked[1] - asked[0]} ms`)

  // A wait that would outlast the deadline is not worth starting.
  assert.equal((await readNode(url, {}, { timeoutMs: 100 })).status, 429)
  assert.equal(fetch.mock.callCount(), 3)
})

test('a node read gives up at its deadline', async (t) => {
  // The deadline alone does not keep Node running.
  const running = setInterval(() => {}, 1_000)
  t.after(() => clearInterval(running))
  let dropped = 0
  t.mock.method(globalThis, 'fetch', (_input: URL | string, init?: RequestInit) => silence(init, () => dropped++))
  await assert.rejects(readNode(url, {}, { timeoutMs: 40, hedgeMs: [10] }), { name: 'TimeoutError' })
  assert.equal(dropped, 2)
})
