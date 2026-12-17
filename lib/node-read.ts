import type { Network } from './network'

/**
 * What the server reads on each chain. Set these to use your own node and index, or to run the app without a chain:
 * ONYX_* for the testnet and MAINNET_* for Gno.land mainnet.
 */
const nodeOverrides: Record<Network['id'], string | undefined> = {
  testnet: process.env.ONYX_RPC_URL,
  mainnet: process.env.MAINNET_RPC_URL,
}
const indexerOverrides: Record<Network['id'], string | undefined> = {
  testnet: process.env.ONYX_INDEXER_URL,
  mainnet: process.env.MAINNET_INDEXER_URL,
}

export function nodeUrl(network: Network) {
  return nodeOverrides[network.id] || network.rpcUrl
}

export function indexerUrl(network: Network) {
  return indexerOverrides[network.id] || network.indexerUrl
}

export type NodeReply = { ok: boolean; status: number; body: unknown }

type NodeReadOptions = {
  /** Give up on every attempt after this long. */
  timeoutMs?: number
  /** Ask again this long after the start while nothing has come back. Each entry allows one more attempt. */
  hedgeMs?: readonly number[]
}

const RETRY_PAUSE_MS = 120
const TOO_MANY_REQUESTS = 429

/**
 * One JSON read from a public Gno.land node or its index.
 *
 * Both sit behind a load balancer, and at times one backend stops answering or returns a 5xx while the others are
 * fine. A slow read is therefore asked again on another connection, a failed one is retried at once, and the first
 * good answer wins. The node also limits how often one address may ask: then this waits as long as the node says and
 * asks one more time. Only use it for reads, because the same request can reach the node more than once.
 */
export function readNode(
  input: string | URL,
  init: RequestInit = {},
  { timeoutMs = 10_000, hedgeMs = [1_200, 3_500] }: NodeReadOptions = {},
): Promise<NodeReply> {
  return new Promise<NodeReply>((resolve, reject) => {
    const stop = new AbortController()
    const deadline = AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([stop.signal, deadline])
    const endsAt = Date.now() + timeoutMs
    const timers = new Set<ReturnType<typeof setTimeout>>()
    let attemptsLeft = hedgeMs.length + 1
    let waiting = 0
    let settled = false
    let limited = false
    let refusal: NodeReply | undefined
    let problem: unknown

    const settle = (done: () => void) => {
      if (settled) return
      settled = true
      clearTimers()
      done()
      // Drops the attempts that are still waiting.
      stop.abort()
    }

    const clearTimers = () => {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    }

    const later = (delay: number) => {
      const timer = setTimeout(() => {
        timers.delete(timer)
        void attempt()
      }, delay)
      timers.add(timer)
    }

    const fail = (pause: number) => {
      if (settled) return
      if (attemptsLeft && Date.now() + pause < endsAt) later(pause)
      else if (!waiting && !timers.size) settle(() => (refusal ? resolve(refusal) : reject(problem)))
    }

    const attempt = async () => {
      if (settled || !attemptsLeft) return
      attemptsLeft--
      waiting++
      if (!attemptsLeft) clearTimers()
      let pause = RETRY_PAUSE_MS
      try {
        const response = await fetch(input, { cache: 'no-store', ...init, signal })
        // A gateway can answer an HTML page instead of JSON.
        const body: unknown = await response.json().catch(() => undefined)
        const reply = { ok: response.ok, status: response.status, body }
        if (response.status === TOO_MANY_REQUESTS) {
          // Asking again sooner would only use up the next allowance, so the other attempts are dropped.
          clearTimers()
          attemptsLeft = limited ? 0 : 1
          limited = true
          pause = (Number(response.headers.get('retry-after')) || 1) * 1_000
        } else if (response.status < 500) return settle(() => resolve(reply))
        refusal = reply
      } catch (error) {
        problem = error
      } finally {
        waiting--
      }
      fail(pause)
    }

    deadline.addEventListener('abort', () => settle(() => reject(deadline.reason)), { once: true })
    for (const delay of hedgeMs) later(delay)
    void attempt()
  })
}
