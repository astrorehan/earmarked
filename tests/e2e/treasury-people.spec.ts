import { expect, test, type Page } from '@playwright/test'
import { realms, shortenAddress, type LanePolicy, type PolicyDetails, type Reservation, type Workspace } from '../../lib/budget'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const coordinator = 'g1zmjt6e8yxu6fnte5kwakj8v8twuc54eqmt94ln'
const reviewers = [
  'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8',
  'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7',
  'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt',
]
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const payee = 'g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj'
const paths = realms('4')

const policies: LanePolicy[] = [
  { lane: 'maintenance', path: paths.maintenance, periodCap: '800000', itemCap: '600000', used: '200000', registered: true, canBreachFloor: false },
  { lane: 'travel', path: paths.reimbursements, periodCap: '500000', itemCap: '300000', used: '300000', registered: true, canBreachFloor: false },
  { lane: 'emergency', path: paths.optimistic, periodCap: '400000', itemCap: '250000', used: '0', registered: true, canBreachFloor: true },
]
// The coordinator asks for two teams, the clerk for one, and the treasurer and first approver also guard Emergency.
const roles: Record<string, PolicyDetails> = {
  maintenance: { kind: 'maintenance', submitter: coordinator, reviewers, quorum: 2 },
  travel: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] },
  emergency: { kind: 'optimistic', submitter: coordinator, reviewers: [], guardians: [reviewers[0], sponsor], challengeBlocks: '20' },
}
const milestone: Reservation = {
  id: '1', lane: 'maintenance', recipient: payee, amount: '200000', status: 'reserved', period: '0', deadline: '400',
  canExpire: false, paid: false, memo: 'Docs sprint',
}
const expense: Reservation = {
  id: '1', lane: 'travel', recipient: payee, amount: '300000', status: 'approved', period: '0', deadline: '300',
  canExpire: false, paid: true, memo: 'Train tickets',
}

function fund(): Workspace {
  return {
    height: '150', refund: null,
    program: {
      id: '5', release: '4', title: 'Community fund', sponsor, status: 'active', asset: 'ugnot', assetSymbol: 'ugnot',
      assetDecimals: 6, govDelay: '0', reserveFloor: '100000', startHeight: '100', issueEndHeight: '1900',
      periodBlocks: '300', maxHoldBlocks: '300', period: '0', activeReservations: '1',
      balance: { funded: '1400000', available: '900000', reserved: '200000', claimable: '0', paid: '300000' },
      policies: {}, policyList: policies,
    },
    activity: {
      maintenance: { items: [milestone], next: null },
      travel: { items: [expense], next: null },
      emergency: { items: [], next: null },
    },
  }
}

async function mockFund(page: Page, workspace = fund()) {
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'policy':
        await route.fulfill({ json: roles[query.get('lane') ?? ''] })
        break
      case 'directory':
        await route.fulfill({ json: { programs: [workspace.program], next: null } })
        break
      case 'wallet-programs':
        await route.fulfill({ json: { ids: ['5'], next: null } })
        break
      case 'balance':
        await route.fulfill({ json: { balance: '10000000' } })
        break
      default:
        await route.fulfill({ json: workspace })
    }
  })
}

async function stubWallet(page: Page, address: string, connected: boolean) {
  await page.addInitScript(({ address, chainId, connected }) => {
    if (connected) sessionStorage.setItem('earmarked-wallet', 'connected')
    const provider = {
      address,
      AddEstablish: () => ({ status: 'success', data: null }),
      GetNetwork: () => ({ status: 'success', data: { chainId } }),
      GetAccount: () => ({ status: 'success', data: { chainId, address: provider.address } }),
      DoContract: () => ({ status: 'failure', type: 'REJECTED', message: 'Signing is not part of this test.' }),
    }
    Object.assign(window, { adena: provider })
  }, { address, chainId: CHAIN_ID, connected })
}

async function useWallet(page: Page, address: string) {
  await page.evaluate((address) => {
    const { adena } = window as unknown as { adena: { address: string } }
    adena.address = address
    window.dispatchEvent(new Event('focus'))
  }, address)
  await expect(page.getByRole('button', { name: shortenAddress(address), exact: true })).toBeVisible()
}

test('sidebar keeps the demo and fund workflow in view with eight teams at 1280 × 720', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const workspace = fund()
  workspace.program.title = 'Community development and long-term infrastructure support'
  workspace.program.policyList = [
    ...policies,
    ...['events', 'grants', 'security', 'ops', 'agent'].map((lane) => ({ ...policies[0], lane, registered: false })),
  ]
  await mockFund(page, workspace)
  await page.goto('/treasury?program=5&release=4')
  const sidebar = page.getByLabel('Primary sidebar')
  const picker = sidebar.getByRole('button', { name: 'Choose a team' })
  await expect(picker).toHaveText('8')
  const list = sidebar.locator('.ws-sidebar-scroll')
  expect(await list.evaluate((menu) => menu.scrollHeight - menu.clientHeight)).toBe(0)
  for (const name of ['Treasury Map', 'Budget plan', 'Spending check', 'Requests', 'Transactions', 'Teams', 'Guided demo', 'Connect your AI']) {
    await expect(sidebar.getByRole('link', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await picker.click()
  await expect(sidebar.getByRole('group', { name: 'Teams' }).getByRole('link')).toHaveCount(9)
  await expect(sidebar.getByRole('link', { name: 'Agent' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await sidebar.getByRole('button', { name: 'Resources' }).click()
  await expect(sidebar.getByRole('link', { name: 'Recorded check' })).toHaveAttribute('href', '/check')
  await sidebar.getByRole('button', { name: 'Back to workspace' }).click()
  await sidebar.getByRole('button', { name: 'Collapse sidebar' }).click()
  await picker.click()
  await sidebar.getByRole('link', { name: 'Travel' }).click()
  await expect(page).toHaveURL('/treasury/teams/travel?program=5&release=4')
  await expect(picker).toHaveAttribute('aria-current', 'location')
  await sidebar.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(sidebar.getByRole('link', { name: 'Teams', exact: true })).toHaveAttribute('aria-current', 'location')
})

test('guided demo returns guests to the same fund and the switcher offers templates', async ({ page }) => {
  await mockFund(page)
  await page.goto('/treasury?program=5&release=4')
  const sidebar = page.getByLabel('Primary sidebar')
  await sidebar.getByRole('link', { name: 'Guided demo' }).click()
  await expect(page.getByRole('heading', { name: 'You’re the treasurer' })).toBeVisible()
  await sidebar.getByRole('link', { name: 'Back to Fund #5' }).click()
  await expect(page).toHaveURL('/treasury?program=5&release=4')
  await sidebar.getByRole('button', { name: /Switch fund/ }).click()
  await page.getByRole('dialog', { name: 'Switch fund' }).getByRole('button', { name: 'Create a fund' }).click()
  await expect(page.getByRole('group', { name: 'Fund templates' }).getByRole('button')).toHaveCount(6)
})

test('For me counts only personal work across funds and clears on wallet change', async ({ page }) => {
  await stubWallet(page, reviewers[0], true)
  await mockFund(page)
  await page.route('**/api/treasury?view=inbox*', async (route) => {
    const address = new URL(route.request().url()).searchParams.get('address')
    const entry = { fundId: '3', fundTitle: 'Another fund', href: '/treasury?program=3&release=4', release: '4' }
    const needsYou = address === reviewers[0] ? [{ ...entry, key: 'review', title: 'Review a milestone', scope: 'you' }] : []
    const anyone = [{ ...entry, key: 'settle', title: 'Settle a request', scope: 'anyone' }]
    await route.fulfill({ json: { address, needsYou, anyone, funds: [] } })
  })
  await page.goto('/treasury?program=5&release=4')
  const inbox = page.getByLabel('Primary sidebar').getByRole('link', { name: 'For me', exact: true })
  await expect(inbox).toHaveAccessibleDescription('1 waiting for you')
  await inbox.click()
  await expect(page.getByText('Review a milestone')).toBeVisible()
  await useWallet(page, clerk)
  await expect(inbox.locator('.ws-nav-badge')).toHaveCount(0)
  await expect(page.getByText('Nothing needs your signature.')).toBeVisible()
})

test('mobile team panel returns focus to the drawer and closes on team navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockFund(page)
  await page.goto('/treasury?program=5&release=4')
  await page.getByRole('button', { name: 'Open navigation' }).click()
  const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
  const picker = drawer.getByRole('button', { name: 'Choose a team' })
  await expect(drawer.getByRole('link', { name: 'Connect your AI' })).toBeInViewport({ ratio: 1 })
  await expect(drawer.getByRole('button', { name: 'Resources' })).toBeInViewport({ ratio: 1 })
  await picker.click()
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await picker.click()
  await drawer.getByRole('link', { name: 'Maintenance' }).click()
  await expect(drawer).not.toBeVisible()
  await expect(page).toHaveURL('/treasury/teams/maintenance?program=5&release=4')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('Treasury Map follows a fund, moves coins, and separates roles from actual payouts', async ({ page }) => {
  await mockFund(page)
  await page.goto('/treasury?program=5&release=4')
  await page.getByLabel('Primary sidebar').getByRole('link', { name: 'Treasury Map' }).click()
  await expect(page).toHaveURL('/treasury/map?program=5&release=4', { timeout: 20_000 })
  const graph = page.getByRole('group', { name: 'Treasury network' })
  const panel = page.getByLabel('Map details')
  const team = graph.getByRole('button', { name: 'Maintenance', exact: true })
  await expect(graph.locator('[data-kind="wallet"]')).toHaveCount(8)
  await graph.getByRole('button', { name: /Treasurer/ }).click()
  await expect(panel).toContainText('Guardian 2')
  await expect(panel).toContainText('Emergency')
  const before = (await team.boundingBox())!
  await page.mouse.move(before.x + 25, before.y + 25)
  await page.mouse.down()
  await page.mouse.move(before.x + 65, before.y + 45, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await team.boundingBox())!.x - before.x).toBeCloseTo(40, 0)
  await page.getByLabel('Zoom in').click()
  await expect(page.getByLabel('Reset map')).toHaveText('125%')
  await page.getByLabel('Reset map').click()
  await team.dblclick()
  await expect(page.getByLabel('Filter by team')).toHaveValue('maintenance')
  await expect(graph.locator('[data-kind="team"]')).toHaveCount(1)
  await page.getByLabel('Filter by team').selectOption('')
  await page.getByRole('button', { name: 'Money flow' }).click()
  await page.getByLabel('Payment status').selectOption('paid')
  await expect(panel).toContainText('Travel #1 · 0.30 GNOT')
  await expect(panel).not.toContainText('Maintenance #1')
  await page.getByRole('button', { name: 'Governance' }).click()
  await expect(graph.getByRole('button', { name: /Payee/ })).toHaveCount(0)
  await page.getByLabel('Fullscreen map').click()
  await page.getByLabel('Exit fullscreen').click()
  await page.getByRole('button', { name: 'Network', exact: true }).click()
  await expect(graph.locator('[data-kind="wallet"]')).toHaveCount(8)
})

test('Treasury Map moves coins and wires together and respects reduced motion', async ({ page }) => {
  await mockFund(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/treasury/map?program=5&release=4')
  const graph = page.getByRole('group', { name: 'Treasury network' })
  const filter = page.getByLabel('Filter by team')
  await expect(graph.locator('[data-kind="wallet"]')).toHaveCount(8)
  const transitions = await graph.evaluateHandle((element) => {
    const changes = new Set<string>()
    element.addEventListener('transitionrun', (event) => {
      if (!(event instanceof TransitionEvent) || !(event.target instanceof Element)) return
      if (event.target.matches('[data-kind="fund"], [data-wire="team"] path')) changes.add(event.propertyName)
    })
    return changes
  })

  await filter.selectOption('maintenance')
  await expect.poll(() => transitions.evaluate((changes) => [...changes])).toEqual(expect.arrayContaining(['transform', 'd']))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await filter.selectOption('')
  await expect(graph.locator('[data-kind="wallet"]')).toHaveCount(8)
  expect(await graph.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0)
})

test('members read by person show every role a wallet holds and what payees are owed', async ({ page }) => {
  await mockFund(page)
  await page.goto('/treasury/members?program=5&release=4')
  const views = page.getByRole('group', { name: 'Show members' })
  await expect(views.getByRole('button', { name: 'By team' })).toHaveAttribute('aria-pressed', 'true')
  await views.getByRole('button', { name: 'By person' }).click()
  await expect(page).toHaveURL('/treasury/members?program=5&release=4&by=person')

  const everyone = page.getByRole('region', { name: 'Everyone in this fund' })
  await expect(everyone.locator('.dashboard-heading')).toContainText('8 people')
  const rolesOf = (address: string) => everyone.getByRole('list', { name: `Roles of ${shortenAddress(address)}` }).getByRole('listitem')
  await expect(rolesOf(sponsor)).toHaveText(['Treasurer Whole fund', 'Guardian 2 Emergency'])
  await expect(rolesOf(coordinator)).toHaveText(['Requester Maintenance', 'Requester Emergency'])
  await expect(rolesOf(reviewers[0])).toHaveText(['Approver 1 Maintenance', 'Guardian 1 Emergency'])
  await expect(rolesOf(officer)).toHaveText(['Finance approver Travel'])
  await expect(rolesOf(payee)).toHaveText(['Payee 2 requests · 0.30 GNOT paid · 0.20 GNOT not paid yet'])
  // The treasurer's whole-fund role is not a second team.
  await expect(everyone).toContainText('2 people hold roles in more than one team.')

  await page.reload()
  await expect(page.getByRole('region', { name: 'Everyone in this fund' })).toBeVisible()
  await page.getByRole('group', { name: 'Show members' }).getByRole('button', { name: 'By team' }).click()
  await expect(page).toHaveURL('/treasury/members?program=5&release=4')
  await expect(page.getByRole('heading', { level: 2, name: 'Travel' })).toBeVisible()
})

test('a guest sees who asks for each team and returns to the team picker after connecting', async ({ page }) => {
  await stubWallet(page, coordinator, false)
  await mockFund(page)
  await page.goto('/treasury?program=5&release=4')
  const newRequest = page.getByRole('button', { name: 'New request' })
  await expect(newRequest).toHaveClass(/button-outline/)
  await newRequest.click()

  const picker = page.getByRole('dialog', { name: 'New request' })
  const teams = picker.getByRole('list', { name: 'Teams' }).getByRole('listitem')
  await expect(teams).toHaveCount(3)
  await expect(picker.getByRole('list', { name: 'Teams' }).getByRole('button')).toHaveCount(0)
  const travel = teams.filter({ hasText: 'Travel' })
  await expect(travel).toContainText(`${shortenAddress(clerk)} asks`)
  // Travel has 0.20 GNOT of its budget left this period, below its 0.30 GNOT limit per request.
  await expect(travel).toContainText('0.20 GNOT')
  await expect(teams.filter({ hasText: 'Maintenance' })).toContainText('0.60 GNOT')

  await picker.getByRole('button', { name: 'Connect Adena' }).click()
  await page.getByRole('dialog', { name: 'Connect wallet' }).getByRole('button', { name: 'Connect Adena', exact: true }).click()
  const mine = page.getByRole('dialog', { name: 'New request' }).getByRole('list', { name: 'Teams' }).getByRole('button')
  await expect(mine).toHaveCount(2)
  await expect(mine.first()).toContainText('Maintenance')
  await expect(mine.first()).toContainText('You ask')
  await mine.filter({ hasText: 'Emergency' }).click()
  await expect(page.getByRole('dialog', { name: 'Propose spending' })).toBeVisible()
})

test('New request opens the form for a one-team requester and the picker for a two-team one', async ({ page }) => {
  await stubWallet(page, clerk, true)
  await mockFund(page)
  await page.goto('/treasury/requests?program=5&release=4')
  await expect(page.getByRole('button', { name: shortenAddress(clerk), exact: true })).toBeVisible()
  const newRequest = page.getByRole('button', { name: 'New request' })
  await expect(newRequest).not.toHaveClass(/button-outline/)
  await newRequest.click()
  const expenseForm = page.getByRole('dialog', { name: 'Submit an expense' })
  await expect(expenseForm).toBeVisible()
  await expenseForm.getByRole('button', { name: 'Close dialog' }).click()

  await useWallet(page, coordinator)
  await page.getByRole('button', { name: 'New request' }).click()
  const picker = page.getByRole('dialog', { name: 'New request' })
  await expect(picker.getByRole('list', { name: 'Teams' }).getByRole('button')).toHaveCount(2)
  await expect(picker.getByRole('listitem').filter({ hasText: 'Travel' }).getByRole('button')).toHaveCount(0)
  await picker.getByRole('button', { name: /Maintenance/ }).click()
  await expect(page.getByRole('dialog', { name: 'Submit a milestone' })).toBeVisible()

  // On the overview a requester's New request takes the filled button from the fund's own next step.
  await page.goto('/treasury?program=5&release=4')
  await expect(page.getByRole('button', { name: shortenAddress(clerk), exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New request' })).not.toHaveClass(/button-outline/)
  await expect(page.getByRole('button', { name: 'Add money', exact: true })).toHaveClass(/button-outline/)
})
