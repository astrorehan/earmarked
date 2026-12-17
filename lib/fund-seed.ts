import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { compareRequests, isPositiveInt64, isRelease, type Fund, type HistoryPage, type RequestDetails } from './budget'
import { getFund, getItemDetails } from './onyx'
import { getHistory } from './onyx-indexer'
import './server-cache'

/** How old the copy of a fund in a stored page may get before the next visit makes a new one. */
const SEED_SECONDS = 30
/** How many requests go into a page with their decisions. These are the ones at the top of the fund's lists. */
const SEED_REQUESTS = 12
/**
 * The first visitor of a fund waits for its page to be made. When Onyx takes longer than this the page is made without
 * these figures, and the browser reads them.
 */
const FUND_TIMEOUT_MS = 2_500
const REQUEST_TIMEOUT_MS = 1_500

function within<T>(timeoutMs: number, read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(reject, timeoutMs, new Error('The chain took too long.'))
  })
  return Promise.race([read, late]).finally(() => clearTimeout(timer))
}

/**
 * The fund as it goes into a stored page, so a visitor sees it at once and the browser reads it live right after.
 * While Onyx does not answer this stays the last copy that worked. It is undefined when there has never been one, and
 * then the page is stored without figures and the browser reads them.
 */
export const readFundSeed = cache(async (release: string, id: string): Promise<Fund | undefined> => {
  if (!isRelease(release) || !isPositiveInt64(id)) return
  try {
    const fund = await unstable_cache(() => within(FUND_TIMEOUT_MS, getFund(release, id)), ['fund', release, id], { revalidate: SEED_SECONDS })()
    // A fresh read holds objects without a prototype, which cannot be handed to the browser.
    return JSON.parse(JSON.stringify(fund))
  } catch {
    return
  }
})

/** The fund's latest requests with who decided what, so opening one does not wait for Onyx. */
export const readRequestSeeds = cache(async (release: string, id: string): Promise<RequestDetails[]> => {
  const fund = await readFundSeed(release, id)
  if (!isRelease(release) || !fund || fund.program.pruned) return []
  const items = Object.values(fund.activity).flatMap((page) => page.items).sort(compareRequests).slice(0, SEED_REQUESTS)
  if (!items.length) return []
  const readAll = async () => {
    const answers = await Promise.allSettled(
      items.map((item) => within(REQUEST_TIMEOUT_MS, getItemDetails(release, id, item.lane, item.id))),
    )
    return answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []))
  }
  try {
    return JSON.parse(JSON.stringify(
      await unstable_cache(readAll, ['requests', release, id], { revalidate: SEED_SECONDS })(),
    ))
  } catch {
    return []
  }
})

/** The newest page of the fund's transactions, on the same terms as the fund. */
export const readHistorySeed = cache(async (release: string, id: string): Promise<HistoryPage | undefined> => {
  const fund = await readFundSeed(release, id)
  if (!fund) return
  // Next does not keep what is cached inside another cached call, and this read keeps its own pieces. So it starts
  // out here, and the cache below only remembers the last one that worked.
  const newest = within(FUND_TIMEOUT_MS, getHistory(fund.program))
  newest.catch(() => {})
  try {
    const history = await unstable_cache(() => newest, ['history', release, id], { revalidate: SEED_SECONDS })()
    return JSON.parse(JSON.stringify(history))
  } catch {
    return
  }
})
