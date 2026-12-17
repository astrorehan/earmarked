import { expect, test, type Page } from '@playwright/test'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from '../../components/landing/live-program'
import {
  DEMO, PAGE_SIZE, realms, shortenAddress, spendingCheckURL, transactionLink,
  type Program, type ProofDetails, type Reservation, type Workspace,
} from '../../lib/budget'
import { NETWORKS } from '../../lib/network'
import { SANDBOX_SCENARIO_STEPS } from '../../lib/sandbox-scenarios'

/** The recorded demo and these funds are on the Onyx testnet, so the mocked wallet and commands answer on it. */
const { chainId: CHAIN_ID, rpcUrl: RPC_URL } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const coordinator = 'g1zmjt6e8yxu6fnte5kwakj8v8twuc54eqmt94ln'
const reviewer = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const finance = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const expenseRecipient = 'g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj'
const treasuryV2 = 'g1fwl2pd8ry93x37esz7qpvekxng5553ry6pn45x'
const paths = realms('2')

const expenseId = [{ key: 'program', value: '1' }, { key: 'item', value: '1' }]
const expenseAttrs = [
  ...expenseId,
  { key: 'lane', value: 'reimbursements' },
  { key: 'recipient', value: expenseRecipient },
  { key: 'amount', value: '300000' },
]
const expenseProofs: Record<string, Pick<ProofDetails, 'height' | 'events' | 'transfers'>> = {
  [DEMO.reserveTx]: {
    height: DEMO.block,
    events: [
      { type: 'Reserved', pkg_path: paths.treasury, attrs: expenseAttrs },
      {
        type: 'ExpenseSubmitted', pkg_path: paths.reimbursements,
        attrs: [...expenseId, { key: 'actor', value: clerk }],
      },
    ],
    transfers: [],
  },
  [DEMO.expenseDecisionTx]: {
    height: '1468632',
    events: [
      { type: 'Approved', pkg_path: paths.treasury, attrs: expenseAttrs },
      {
        type: 'ExpenseDecided', pkg_path: paths.reimbursements,
        attrs: [...expenseId, { key: 'officer', value: finance }, { key: 'decision', value: 'approved' }],
      },
    ],
    transfers: [],
  },
  [DEMO.expensePayoutTx]: {
    height: '1468633',
    events: [{ type: 'Withdrawn', pkg_path: paths.treasury, attrs: expenseAttrs }],
    transfers: [{ amount: '300000', denom: 'ugnot', source: 'bank', sender: treasuryV2, recipient: expenseRecipient }],
  },
}

function proof(hash: string): ProofDetails {
  const expense = expenseProofs[hash]
  if (expense) return { hash, status: 'success', rawRpcUrl: transactionLink(hash, DEMO.release), ...expense }
  const payout = hash === DEMO.payoutTx
  const amount = payout ? '600000' : '1000000'
  return {
    hash,
    height: payout ? '1468696' : '1468589',
    status: 'success',
    rawRpcUrl: transactionLink(hash, DEMO.release),
    events: [{
      type: payout ? 'Withdrawn' : 'ProgramOpened',
      pkg_path: paths.treasury,
      attrs: [{ key: 'program', value: '1' }, { key: 'amount', value: amount }],
    }],
    transfers: [{ amount, denom: 'ugnot', source: 'bank', sender: sponsor, recipient: reviewer }],
  }
}

async function onyxFixture(page: Page, status: Program['status'] = 'closed', {
  release = '2', firstWorkspace,
}: { release?: Program['release']; firstWorkspace?: Promise<void> } = {}) {
  const active = status === 'active'
  const policyPaths = realms(release)
  const workspace: Workspace = {
    height: '1468696',
    program: {
      id: '1', release, asset: 'ugnot', sponsor, status, period: '0',
      startHeight: '1468589', issueEndHeight: '1470389', periodBlocks: '300',
      maxHoldBlocks: '300', activeReservations: active ? '1' : '0',
      balance: { funded: '1000000', available: active ? '400000' : '0', reserved: active ? '600000' : '0', claimable: '0', paid: active ? '0' : '1000000' },
      policies: {
        maintenance: { path: policyPaths.maintenance, registered: true, periodCap: '800000', itemCap: '600000', used: '600000' },
        reimbursements: { path: policyPaths.reimbursements, registered: true, periodCap: '500000', itemCap: '300000', used: '0' },
      },
    },
    refund: active ? null : { amount: '100000', recipient: sponsor, paid: true },
    activity: {
      maintenance: { items: [{
        id: '1', lane: 'maintenance', period: '0', recipient: reviewer, amount: '600000',
        status: active ? 'reserved' : 'approved', deadline: '1468890', canExpire: false, paid: !active,
      }], next: null },
      reimbursements: { items: [], next: null },
    },
  }
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'proof':
        await route.fulfill({ json: proof(query.get('hash')!) })
        break
      case 'policy':
        await route.fulfill({ json: query.get('lane') === 'maintenance'
          ? { submitter: coordinator, reviewers: [reviewer, 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7', 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'] }
          : { submitter: clerk, reviewers: [finance] },
        })
        break
      case 'history':
        await route.fulfill({ json: { indexedHeight: 1468696, next: null, transactions: [{
          hash: DEMO.maintenanceHoldTx, height: 1468590, index: 0, events: [
            { type: 'MilestoneSubmitted', lane: 'maintenance', actor: coordinator, item: '1' },
          ],
        }] } })
        break
      case 'check':
        await route.fulfill({ json: {
          amount: query.get('amount'), allowed: true, maxAllowed: '300000', shortfall: '0', bindingConstraint: '',
          itemRoom: '300000', periodRoom: '500000', available: '400000', poolRoom: '400000',
        } })
        break
      default:
        await firstWorkspace
        await route.fulfill({ json: workspace })
    }
  })
  return workspace
}

test('Activity retries a failed filtered page without losing its query or selection', async ({ page }) => {
  await onyxFixture(page)
  const activityRequests: string[] = []
  const retryResponse = Promise.withResolvers<void>()
  const expense: Reservation = {
    id: '1', lane: 'reimbursements', period: '0', recipient: reviewer, amount: '300000',
    status: 'approved', deadline: '1468890', canExpire: false, paid: false,
  }
  await page.route((url) => url.pathname === '/api/treasury' && url.searchParams.get('view') === 'activity', async (route) => {
    const url = route.request().url()
    activityRequests.push(url)
    if (new URL(url).searchParams.get('offset') === '0') {
      await route.fulfill({ json: { items: [expense], next: PAGE_SIZE } })
    } else if (activityRequests.length === 2) {
      await route.fulfill({ status: 503, json: { error: 'Activity request failed.' } })
    } else {
      await retryResponse.promise
      await route.fulfill({ json: { items: [{ ...expense, id: '7' }], next: null } })
    }
  })
  await page.addInitScript(({ address, chainId }) => {
    sessionStorage.setItem('earmarked-wallet', 'connected')
    Object.assign(window, {
      adena: { GetAccount: async () => ({ status: 'success', data: { address, chainId } }) },
    })
  }, { address: reviewer, chainId: CHAIN_ID })
  await page.goto('/treasury/requests?program=1&release=2')

  const activity = page.getByRole('region', { name: 'Requests by team' })
  const lane = activity.getByRole('button', { name: 'Reimbursements', exact: true })
  const filter = activity.getByLabel('Filter')
  await lane.click()
  await filter.selectOption('mine')
  await expect(activity.getByRole('button', { name: /Expense #1/ })).toBeVisible()
  await activity.getByRole('button', { name: 'Next', exact: true }).click()

  const error = activity.getByRole('alert')
  const retry = error.getByRole('button', { name: 'Retry', exact: true })
  await expect(error).toContainText('Activity request failed.')
  await retry.click()
  try {
    await expect(activity.getByText('Reading reservations…', { exact: true })).toBeAttached()
    await expect(retry).toHaveCount(0)
  } finally {
    retryResponse.resolve()
  }
  await expect(activity.getByRole('button', { name: /Expense #7/ })).toBeVisible()
  await expect(error).toHaveCount(0)

  expect(activityRequests).toHaveLength(3)
  expect(activityRequests[2]).toBe(activityRequests[1])
  const query = new URL(activityRequests[2]).searchParams
  expect(query.get('lane')).toBe('reimbursements')
  expect(query.get('filter')).toBe('mine')
  expect(query.get('offset')).toBe(String(PAGE_SIZE))
  expect(query.get('address')).toBe(reviewer)
  await expect(lane).toHaveAttribute('aria-pressed', 'true')
  await expect(filter).toHaveValue('mine')
  await expect(activity.getByText('Page 2', { exact: true })).toBeVisible()
})

test('a cold shared treasury link lands on the spending check page and preserves scroll during polling', async ({ page }) => {
  const firstWorkspace = Promise.withResolvers<void>()
  const workspace = await onyxFixture(page, 'active', { release: '4', firstWorkspace: firstWorkspace.promise })
  await page.clock.install()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury?program=1&release=4&amount=150000&checkLane=reimbursements#live-spending-check')
  await expect(page).toHaveURL(/\/treasury\/check\?program=1&release=4&amount=150000&checkLane=reimbursements/)

  const check = page.getByRole('region', { name: 'Live spending check' })
  const heading = check.getByRole('heading', { level: 2 })
  await expect(page.getByRole('heading', { level: 1, name: 'Will it fit?' })).toBeVisible()
  await expect(heading).toHaveCount(0)
  firstWorkspace.resolve()
  await expect(heading).toBeInViewport({ ratio: 1 })
  await expect(check.getByLabel('Amount in GNOT')).toHaveValue('0.15')
  await expect(check.getByRole('combobox', { name: /^Team\b/ })).toHaveValue('reimbursements')

  await page.evaluate(() => window.scrollTo({ top: 100, behavior: 'instant' }))
  workspace.height = '1468697'
  await page.clock.runFor(15_000)
  await expect(check.getByText(/Page loaded · Period 0 · Block 1,468,697/)).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(100)

  await page.goto('/treasury?program=1&release=4')
  await expect(page.getByRole('heading', { name: 'Fund #1', level: 1 })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('the live check offers the largest amount that fits and the lane item cap to try', async ({ page }) => {
  await onyxFixture(page, 'active', { release: '4' })
  const checked: string[] = []
  await page.route((url) => url.pathname === '/api/treasury' && url.searchParams.get('view') === 'check', async (route) => {
    const amount = new URL(route.request().url()).searchParams.get('amount')!
    checked.push(amount)
    const fits = BigInt(amount) <= 250_000n
    await route.fulfill({ json: {
      amount, allowed: fits, maxAllowed: '250000', shortfall: fits ? '0' : String(BigInt(amount) - 250_000n),
      bindingConstraint: fits ? '' : 'shared_balance',
      itemRoom: '300000', periodRoom: '500000', available: '250000', poolRoom: '250000',
    } })
  })
  await page.goto('/treasury/check?program=1&release=4&amount=280000&checkLane=reimbursements')
  const check = page.getByRole('region', { name: 'Live spending check' })
  const verdict = check.locator('.spend-result')
  const input = check.getByLabel('Amount in GNOT')
  const tries = check.getByRole('group', { name: 'Try an amount' })
  const largest = tries.getByRole('button', { name: 'Largest that fits 0.25 GNOT' })
  const itemCap = tries.getByRole('button', { name: 'Limit per request 0.30 GNOT' })

  await expect(verdict).toContainText('Short by 0.03 GNOT')
  await expect(verdict).toContainText('Not enough funds left in the shared fund. Largest amount within the limits is 0.25 GNOT.')
  await expect(verdict.locator('strong')).toHaveAttribute('title', '30,000 ugnot')
  await expect(tries.getByRole('button')).toHaveCount(2)
  await largest.click()
  await expect(input).toHaveValue('0.25')
  await expect(verdict).toContainText('Fits all three limits')
  await expect(largest).toHaveAttribute('aria-pressed', 'true')
  await itemCap.click()
  await expect(input).toHaveValue('0.30')
  await expect(verdict).toContainText('Short by 0.05 GNOT')
  await expect(largest).toHaveAttribute('aria-pressed', 'false')
  // The shortcuts stay while the amount is being typed, so the row does not jump.
  await input.fill('not-a-number')
  await expect(check.getByText('Enter a positive amount in GNOT with up to 6 decimals, such as 0.15.')).toBeVisible()
  await input.fill('')
  await expect(tries.getByRole('button')).toHaveCount(2)
  expect(checked).toEqual(['280000', '250000', '300000'])
})

test('a failed poll keeps the program on screen, says how old it is, and recovers on the next poll', async ({ page }) => {
  const workspace = await onyxFixture(page, 'active', { release: '4' })
  await page.clock.install()
  await page.goto('/treasury?program=1&release=4')
  const balance = page.getByRole('region', { name: 'Fund balance' })
  await expect(balance.getByText('Total funded')).toBeVisible()

  const outage = (url: URL) => url.pathname === '/api/treasury' && !url.searchParams.has('view')
  await page.route(outage, (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad gateway</html>' }))
  await page.clock.runFor(15_000)
  const notice = page.getByRole('status').filter({ hasText: 'Onyx did not answer the last refresh.' })
  await expect(notice).toContainText('Showing the fund as of block 1,468,696.')
  await expect(balance.getByText('Total funded')).toBeVisible()
  await expect(balance.getByRole('alert')).toHaveCount(0)

  // The notice stays up while the next poll is still waiting for Onyx, and goes once a read succeeds.
  await page.unroute(outage)
  const answer = Promise.withResolvers<void>()
  await page.route(outage, async (route) => {
    await answer.promise
    await route.fallback()
  })
  workspace.height = '1468697'
  await page.clock.runFor(15_000)
  await expect(notice.getByRole('button', { name: 'Refreshing…' })).toBeDisabled()
  answer.resolve()
  await expect(notice).toHaveCount(0)
  await expect(page.getByRole('banner').locator('.dash-live')).toHaveAttribute('title', 'Read from Onyx testnet at block 1,468,697')
})

test('a fund that could not be read fills in by itself once Onyx answers again', async ({ page }) => {
  await onyxFixture(page, 'active', { release: '4' })
  const outage = (url: URL) => url.pathname === '/api/treasury' && !url.searchParams.has('view')
  await page.route(outage, (route) => route.fulfill({ status: 502, json: { error: 'Onyx is temporarily unavailable. Try again.' } }))
  await page.clock.install()
  await page.goto('/treasury?program=1&release=4')
  const problem = page.getByRole('main').getByRole('alert')
  await expect(problem).toContainText('This fund can\'t be read right now.')

  // The message stays while the page asks again.
  await page.unroute(outage)
  const answer = Promise.withResolvers<void>()
  await page.route(outage, async (route) => {
    await answer.promise
    await route.fallback()
  })
  await page.clock.runFor(15_000)
  await expect(problem.getByRole('button', { name: 'Retrying…' })).toBeDisabled()
  answer.resolve()
  await expect(page.getByRole('region', { name: 'Fund balance' }).getByText('Total funded')).toBeVisible()
  await expect(problem).toHaveCount(0)
})

test('a program Onyx does not have offers another program instead of a retry', async ({ page }) => {
  await page.route('**/api/treasury?*', (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'directory') return route.fulfill({ json: { programs: [], next: null } })
    return route.fulfill({ status: 404, json: { error: 'This record could not be found on Onyx.' } })
  })
  await page.goto('/treasury?program=999&release=4')
  const problem = page.getByRole('main').getByRole('alert')
  await expect(problem).toContainText('There is no Fund #999 among the older funds.')
  await expect(problem).not.toContainText('Treasury v')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fund not found')
  await expect(problem.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  await expect(problem.getByRole('link', { name: 'Open the live fund' })).toHaveAttribute('href', LIVE_PROGRAM_URL)
  await expect(page.getByRole('complementary', { name: 'Primary sidebar' })).toContainText('No fund loaded')
  await problem.getByRole('button', { name: 'Pick a fund' }).click()
  await expect(page.getByRole('dialog', { name: 'Switch fund' })).toBeVisible()
})

test('a gateway page instead of JSON reads as Onyx being unavailable, with a way to keep exploring', async ({ page }) => {
  await page.route('**/api/treasury?*', (route) =>
    route.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad gateway</html>' }))
  await page.goto('/treasury?program=1&release=4')
  const problem = page.getByRole('main').getByRole('alert')
  await expect(problem).toContainText('Onyx is temporarily unavailable. Try again.')
  await expect(problem).not.toContainText('JSON')
  await expect(problem.getByRole('button', { name: 'Retry', exact: true })).toBeVisible()
  await expect(problem.getByRole('link', { name: 'Try it in the demo' }))
    .toHaveAttribute('href', '/treasury/playground')
  await page.goto('/treasury/requests?program=1&release=4')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Onyx is temporarily unavailable.')
})

test('an old link to a section of the single treasury page opens the page that holds it now', async ({ page }) => {
  await onyxFixture(page, 'active', { release: '4' })
  // A cold dev server compiles each target route on its first visit, so the redirects get extra time.
  await page.goto('/treasury?program=1&release=4#live-spending-check')
  await expect(page).toHaveURL(/\/treasury\/check\?program=1&release=4$/, { timeout: 20_000 })
  await expect(page.getByRole('region', { name: 'Live spending check' })).toBeVisible()
  await page.goto('/treasury?program=1&release=4&lane=maintenance#activity')
  await expect(page).toHaveURL(/\/treasury\/teams\/maintenance\?program=1&release=4$/, { timeout: 20_000 })
  await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible()
  await page.goto('/treasury?mode=sandbox')
  await expect(page).toHaveURL(/\/treasury\/playground\?mode=sandbox$/, { timeout: 20_000 })
})

async function openLandingCheck(page: Page, width: number, height: number) {
  return test.step(`Open the recorded spending check by keyboard at ${width}×${height}`, async () => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')

    const cta = page.getByRole('link', { name: `Open live Fund #${LIVE_PROGRAM.id}` }).first()
    await expect(cta).toBeVisible()
    await expect(cta).toHaveAttribute('href', LIVE_PROGRAM_URL)
    const bounds = await cta.evaluate(async (element) => {
      await document.fonts.ready
      const { top, right, bottom, left } = element.getBoundingClientRect()
      return { top, right, bottom, left, scrollY: window.scrollY, scrollWidth: document.documentElement.scrollWidth }
    })
    expect(bounds.scrollY).toBe(0)
    expect(bounds.top).toBeGreaterThanOrEqual(0)
    expect(bounds.left).toBeGreaterThanOrEqual(0)
    expect(bounds.bottom).toBeLessThanOrEqual(height)
    expect(bounds.right).toBeLessThanOrEqual(width)
    expect(bounds.scrollWidth).toBeLessThanOrEqual(width)
    await expect(page.getByRole('heading', { level: 1, name: 'Budgets the chain enforces.' })).toBeInViewport({ ratio: 1 })

    const target = new URL(spendingCheckURL('200000'), page.url()).href
    await page.goto(target)
    await expect(page).toHaveURL(target)
    const check = page.getByRole('region', { name: 'Would the chain accept this request?' })
    await expect(check.getByRole('heading', { level: 1 })).toBeInViewport()
    await expect(check.getByText('Short by 100,000 ugnot')).toBeVisible()
    return check
  })
}

test('the landing CTA traces one recorded reimbursement from reservation to bank transfer on a phone', async ({ page }) => {
  await onyxFixture(page)
  const check = await openLandingCheck(page, 390, 844)
  const trail = check.getByRole('region', { name: 'Reimbursements team · Expense #1 · 300,000 ugnot' })
  const dialog = page.getByRole('dialog', { name: 'On-chain transaction receipt' })
  const decoded = dialog.getByRole('region', { name: 'Decoded events' })
  const receipts = [
    { link: 'Inspect the expense reservation', hash: DEMO.reserveTx, event: 'Reserved', actor: clerk },
    { link: 'Inspect the finance approval', hash: DEMO.expenseDecisionTx, event: 'Approved', actor: finance },
    { link: 'Inspect the expense payout', hash: DEMO.expensePayoutTx, event: 'Withdrawn', actor: expenseRecipient },
  ]

  for (const receipt of receipts) {
    const link = trail.getByRole('link', { name: receipt.link })
    await link.click()
    await expect(dialog.getByRole('link', { name: 'Open raw Onyx RPC JSON' })).toHaveAttribute('href', transactionLink(receipt.hash, DEMO.release))
    const event = decoded.getByRole('listitem').filter({ has: page.getByText(receipt.event, { exact: true }) })
    await expect(event.getByText('reimbursements', { exact: true })).toBeVisible()
    const item = event.locator('dl > div').filter({ has: page.getByText('item', { exact: true }) })
    await expect(item.locator('dd')).toHaveText('1')
    await expect(decoded.getByText(receipt.actor, { exact: true })).toBeVisible()
    if (receipt.hash === DEMO.expensePayoutTx) {
      const transfer = dialog.getByRole('region', { name: 'Transaction movements' })
      await expect(transfer.getByText('Bank transfer', { exact: true })).toBeVisible()
      await expect(transfer.getByText('300,000 ugnot (0.30 GNOT)', { exact: true })).toBeVisible()
    }
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(check.getByLabel('Proposed amount in ugnot')).toHaveValue('200000')
    await expect(check.getByRole('radio', { name: 'Reimbursements' })).toBeChecked()
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the landing CTA fits the first viewport and opens the recorded check on desktop', async ({ page }) => {
  await openLandingCheck(page, 1440, 900)
})

test('historical spending check accepts custom amounts and opens the Maintenance payout on a phone', async ({ page }) => {
  await onyxFixture(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Spending checks used to live on the landing page; old shared links land on /check.
  await page.goto('/?amount=375000#live')
  await expect(page).toHaveURL('/check?amount=375000#live')
  const check = page.getByRole('region', { name: 'Would the chain accept this request?' })
  const amount = check.getByRole('spinbutton', { name: 'Proposed amount in ugnot' })
  await expect(amount).toHaveValue('375000')
  await amount.fill('350000')
  await expect(check.getByText(/Exceeds the limit per request/)).toBeVisible()
  await expect(check.getByText('0.35 GNOT · 350,000 ugnot')).toBeVisible()
  await expect(check.locator('.spend-limits [data-highlight]')).toContainText(/Limit per request.*First limit exceeded/)
  await check.getByRole('slider').focus()
  await page.keyboard.press('Home')
  await expect(amount).toHaveValue('50000')
  await check.getByRole('radio', { name: 'Maintenance' }).check()
  await check.getByLabel('Include 100,000 ugnot emergency reserve floor').check()
  await expect(check.getByText(/Emergency reserve is protected for ordinary teams/)).toBeVisible()

  const payout = check.getByRole('link', { name: 'Inspect the 600,000 ugnot Maintenance payout' })
  await expect(payout).toHaveAttribute('href', transactionLink(DEMO.payoutTx, DEMO.release))
  await payout.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'On-chain transaction receipt' })
  await expect(dialog.getByText('Block 1,468,696')).toBeVisible()
  await expect(dialog.getByText('600,000 ugnot (0.60 GNOT)')).toBeVisible()
  await expect(dialog.getByText('Withdrawn', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Open raw Onyx RPC JSON' })).toHaveAttribute('href', transactionLink(DEMO.payoutTx, DEMO.release))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(payout).toBeFocused()
  await expect(amount).toHaveValue('50000')
  await expect(check.getByRole('radio', { name: 'Maintenance' })).toBeChecked()
  await expect(check.getByLabel('Include 100,000 ugnot emergency reserve floor')).toBeChecked()
})

test('an observer needs a wallet for v4 funding, expiry, and finalization', async ({ page }) => {
  const workspace = await onyxFixture(page, 'active', { release: '4' })
  workspace.activity.maintenance.items[0].canExpire = true
  await page.goto('/treasury/members?program=1&release=4')

  const preview = page.getByRole('region', { name: 'Who can do what' })
  const role = preview.getByLabel('View as')
  const expire = preview.getByRole('listitem').filter({ hasText: 'Release an expired request' })
  const finalize = preview.getByRole('listitem').filter({ hasText: 'Close the fund' })
  await expect(role).toHaveValue('observer')
  await expect(preview.getByText('Connect a wallet to add money to this fund.')).toBeVisible()
  await expect(preview.locator('[data-ready]')).toHaveCount(0)
  await role.selectOption('sponsor')
  await expect(expire).toHaveAttribute('data-ready', 'true')

  workspace.program.status = 'issuance_closed'
  workspace.program.activeReservations = '0'
  workspace.activity.maintenance.items = []
  await page.reload()
  await expect(role).toHaveValue('observer')
  await expect(finalize).toBeVisible()
  await expect(preview.locator('[data-ready]')).toHaveCount(0)
  await role.selectOption('sponsor')
  await expect(finalize).toHaveAttribute('data-ready', 'true')
})

test('permissions, history receipts and live sharing work without a wallet', async ({ page, context }) => {
  await onyxFixture(page)
  await page.setViewportSize({ width: 1260, height: 950 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto('/treasury/members?program=1&release=2')
  await expect(page.getByRole('region', { name: 'Wallet-free guided tour' })).toHaveCount(0)

  const preview = page.getByRole('region', { name: 'Who can do what' })
  await expect(preview.getByText(/^This fund is closed\. No new requests or decisions/)).toBeVisible()
  await expect(preview.getByText('Only the finance approver can decide expenses.')).toBeVisible()
  await preview.getByLabel('View as').selectOption('finance')
  await expect(preview.getByText(shortenAddress(finance))).toBeVisible()
  await expect(preview.getByText('The finance approver cannot be paid from an expense.')).toBeVisible()
  await preview.getByLabel('View as').selectOption('reviewer1')
  await expect(preview.getByText(/cannot vote on a milestone that pays them/)).toBeVisible()

  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Spending check' }).click()
  const check = page.getByRole('region', { name: 'Live spending check' })
  await check.getByRole('combobox', { name: /^Team\b/ }).selectOption('maintenance')
  await check.getByLabel('Amount in GNOT').fill('0.250001')
  await expect(check.getByText('This fund no longer takes requests.')).toBeVisible()
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await check.getByRole('button', { name: 'Copy this check' }).click()
  const shared = await page.evaluate(() => navigator.clipboard.readText())
  expect(shared).toMatch(/\/treasury\/check\?program=1&release=2&amount=250001&checkLane=maintenance$/)
  await page.goto(shared)
  await expect(check.getByLabel('Amount in GNOT')).toHaveValue('0.250001')
  await expect(check.getByRole('combobox', { name: /^Team\b/ })).toHaveValue('maintenance')

  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Transactions' }).click()
  await expect(page.getByText(`Requester · ${shortenAddress(coordinator)}`)).toBeVisible()
  await page.getByRole('button', { name: 'Inspect receipt' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Open raw Onyx RPC JSON' })).toHaveAttribute('href', transactionLink(DEMO.maintenanceHoldTx, DEMO.release))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1260)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the sandbox story plays the treasury run and free play exercises all guards without calling Onyx', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  const reads: string[] = []
  await page.route('**/api/treasury?*', (route) => {
    reads.push(route.request().url())
    return route.abort()
  })

  // The self-paced guide comes first. Both animated stories remain in Advanced.
  await page.goto('/treasury/playground')
  await expect(page.getByRole('tab', { name: 'Guided demo' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Advanced' }).click()
  await page.getByRole('button', { name: /Shared fund.*6 scenes/ }).click()
  await page.getByRole('button', { name: 'Scene 4: Reserve shield' }).click()
  await expect(page.getByRole('region', { name: 'Animated treasury simulation stage' })).toContainText('0.20 GNOT stopped')
  await page.getByRole('button', { name: 'Scene 6: Final tally' }).click()
  const summary = page.getByRole('region', { name: 'Treasury run summary' })
  await expect(summary).toContainText('0.925 GNOT')
  await expect(summary).toContainText('0.075 GNOT')
  await summary.getByRole('button', { name: 'Try it yourself' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Free play' })).toBeVisible()

  // Legacy ?mode=sandbox links land directly on Free play.
  await page.goto('/treasury?mode=sandbox')
  await expect(page).toHaveURL(/\/treasury\/playground\?mode=sandbox/)
  await expect(page.getByRole('heading', { level: 1, name: 'Free play' })).toBeVisible()
  const log = page.getByRole('region', { name: 'Event log' })
  const balance = page.getByRole('region', { name: 'Fund balance' })
  const walkthrough = page.getByRole('region', { name: 'Scenario walkthrough' })
  const roles = page.getByRole('group', { name: 'Team roles' })
  const role = (name: string) => roles.getByRole('button', { name, exact: true }).click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(roles.getByRole('group')).toHaveCount(5)
  await expect(roles.getByRole('group', { name: 'Emergency' }).getByRole('button')).toHaveCount(3)
  await button('Try a 0.20 GNOT overspend').click()
  await expect(log.getByText('Not enough funds left in the shared fund.')).toBeVisible()
  await expect(walkthrough.getByRole('listitem')).toHaveText(SANDBOX_SCENARIO_STEPS.overspend)
  await button('Test emergency reserve protection').click()
  await expect(log.getByText('Emergency reserve is protected for ordinary teams.')).toBeVisible()
  await expect(log.getByText('Emergency request drew from the emergency reserve')).toBeVisible()
  await expect(walkthrough.getByRole('listitem')).toHaveText(SANDBOX_SCENARIO_STEPS.floor)
  await page.getByText('Verify off-chain receipt before blocking', { exact: true }).click()
  await button('Verify sample receipt').click()
  await expect(page.getByText('Matches the fingerprint in the sandbox.')).toBeVisible()
  await button('Test tampered file mismatch').click()
  await expect(page.getByText(/Tampered file does not match/)).toBeVisible()
  await button('Test 1–1 approver split').click()
  await expect(log.getByText('Split vote released the set-aside funds')).toBeVisible()
  await button('Test guardian block vs finalize').click()
  await expect(log.getByText('Guardian blocked request and returned funds')).toBeVisible()
  await expect(log.getByText('Emergency request finalized')).toBeVisible()

  await button('Reset fund').click()
  await expect(walkthrough).toHaveCount(0)
  await role('Treasurer')
  await button('Top up (+0.25 GNOT)').click()
  await expect(balance.locator('.ledger-funded')).toContainText('1.25 GNOT')
  await page.getByLabel('Emergency reserve (GNOT)').fill('0.15')
  await button('Update emergency reserve').click()
  await expect(log.getByText('Emergency reserve updated')).toBeVisible()
  await expect(balance.locator('.allocation-legend > .allocation-reserve-floor')).toContainText('0.15 GNOT')

  await button('Reset fund').click()
  await button('Submit milestone').click()
  await expect(log.getByText('Funds set aside')).toBeVisible()
  await role('Approver 1')
  await button('Verify sample receipt').click()
  await expect(page.getByText('Matches the fingerprint in the sandbox.')).toBeVisible()
  await button('Test tampered file mismatch').click()
  await expect(page.getByText(/Tampered file does not match/)).toBeVisible()
  await button('Vote to approve').click()
  await role('Approver 2')
  await button('Vote to approve').click()
  await expect(log.getByText('2 of 3 approvals reached')).toBeVisible()
  await role('Payee')
  await button('Collect payment').click()
  await expect(log.getByText('Payment collected', { exact: true })).toBeVisible()

  await role('Expense requester')
  await page.getByRole('combobox', { name: /^Team\b/ }).selectOption('reimbursements')
  await page.getByLabel('Amount (GNOT)').fill('0.30')
  await page.getByLabel('Hold window (steps)').fill('5')
  await button('Submit expense').click()
  await expect(log.getByText('Expense #1')).toBeVisible()
  await role('Viewer')
  await button('Advance time').click()
  await button('Release expired hold').click()
  await expect(log.getByText('Expired request released')).toBeVisible()
  await role('Treasurer')
  await button('Stop new requests').click()
  await role('Viewer')
  await button('Close fund').click()
  await expect(button('Clear closed records')).toHaveCount(0)
  await role('Treasurer')
  await button('Collect treasurer refund').click()
  await expect(log.getByText('Treasurer refund collected')).toBeVisible()
  await expect(balance.locator('.allocation-legend > .allocation-paid')).toContainText('1.00 GNOT')
  await button('Clear closed records').click()
  await expect(balance.getByText('Cleared', { exact: true })).toBeVisible()
  await expect(log.getByText('Closed records cleared')).toBeVisible()
  await expect(page.getByText('Closed request records were cleared.')).toBeVisible()
  await expect(button('Clear closed records')).toHaveCount(0)
  expect(reads).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the sandbox names the role each step needs and answers beside the action', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/treasury?*', (route) => route.abort())
  await page.goto('/treasury?mode=sandbox')
  const submit = page.getByRole('region', { name: 'Submit a request' })
  const claims = page.getByRole('region', { name: 'Requests and payouts' })
  const actAs = (region: typeof claims, name: string) =>
    region.getByRole('group', { name: 'Act as' }).getByRole('button', { name, exact: true })
  const result = (region: typeof claims) => region.locator('.sandbox-feedback').getByRole('status')

  await expect(submit.getByText('Acting as Maintenance requester.')).toBeVisible()
  await submit.getByRole('button', { name: 'Submit milestone' }).click()
  await expect(result(submit)).toHaveText('Funds set aside')

  // Maintenance requester cannot vote. The button shifts to secondary styling and refusal shows beside the vote.
  await expect(claims.getByText("Maintenance requester can't take this step.")).toBeVisible()
  await expect(claims.getByRole('button', { name: 'Vote to approve' })).toHaveClass(/sandbox-action-secondary/)
  await claims.getByRole('button', { name: 'Vote to approve' }).click()
  const refusal = claims.getByRole('alert')
  await expect(refusal).toHaveText('Only approvers can vote on milestones.')
  await expect(refusal).toBeInViewport()

  // Switching role in place clears the refusal and moves the whole sandbox to that role.
  await actAs(claims, 'Approver 1').click()
  await expect(refusal).toHaveCount(0)
  await expect(actAs(claims, 'Approver 1')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Act as Approver 1' })).toBeVisible()
  // A vote before the receipt is checked says what to do, instead of a bare mismatch.
  await claims.getByRole('button', { name: 'Vote to approve' }).click()
  await expect(refusal).toHaveText(/^Verify the receipt first\./)
  await claims.getByRole('button', { name: 'Verify sample receipt' }).click()
  await claims.getByRole('button', { name: 'Vote to approve' }).click()
  await expect(result(claims)).toHaveText('Voted to approve')
  await expect(actAs(claims, 'Approver 1')).toHaveCount(0)
  await actAs(claims, 'Approver 2').click()
  await claims.getByRole('button', { name: 'Verify sample receipt' }).click()
  await claims.getByRole('button', { name: 'Vote to approve' }).click()
  await expect(result(claims)).toHaveText('2 of 3 approvals reached')

  await expect(claims.getByText("Approver 2 can't take this step.")).toBeVisible()
  await expect(claims.getByRole('button', { name: 'Collect payment' })).toHaveClass(/sandbox-action-secondary/)
  await actAs(claims, 'Payee').click()
  await claims.getByRole('button', { name: 'Collect payment' }).click()
  await expect(result(claims)).toHaveText('Payment collected')
  await expect(claims.getByRole('group', { name: 'Act as' })).toHaveCount(0)

  // A team's requester is named in the form the same way.
  await page.getByRole('combobox', { name: /^Team\b/ }).selectOption('reimbursements')
  await expect(submit.getByText("Payee can't take this step.")).toBeVisible()
  await expect(submit.getByRole('button', { name: 'Submit expense' })).toHaveClass(/sandbox-action-secondary/)
  await actAs(submit, 'Expense requester').click()
  await expect(submit.getByText('Acting as Expense requester.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the gnokey disclosure stays in sync with the current action and copies the exact call', async ({ page, context }) => {
  await onyxFixture(page, 'active')
  await page.addInitScript(({ address, chainId }) => {
    sessionStorage.setItem('earmarked-wallet', 'connected')
    Object.assign(window, {
      adena: { GetAccount: async () => ({ status: 'success', data: { address, chainId } }) },
    })
  }, { address: sponsor, chainId: CHAIN_ID })
  await page.goto('/treasury?program=1&release=2')
  await page.getByRole('button', { name: 'Add money', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add money' })
  await dialog.getByText('Copy gnokey CLI command', { exact: true }).click()
  await expect(dialog.getByText('Complete the action fields to build the command.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Use 1 test GNOT' }).click()
  await expect(dialog.locator('code')).toContainText('-send 1000000ugnot')
  await dialog.getByLabel('Amount (GNOT)').fill('0.567001')
  const command = `gnokey maketx call -remote ${RPC_URL} -chainid ${CHAIN_ID} -pkgpath ${paths.treasury} -func Fund -args 1 -gas-fee 42000ugnot -gas-wanted 36000000 -max-deposit 2000000ugnot -send 567001ugnot -broadcast=true ${sponsor}`
  await expect(dialog.locator('code')).toHaveText(command)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await dialog.getByRole('button', { name: 'Copy command' }).click()
  await expect(dialog.getByText('Command copied.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
})
