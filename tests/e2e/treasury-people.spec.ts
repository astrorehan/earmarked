import { expect, test, type Page } from '@playwright/test'
import { CHAIN_ID, realms, shortenAddress, type LanePolicy, type PolicyDetails, type Reservation, type Workspace } from '../../lib/budget'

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

async function mockFund(page: Page) {
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'policy':
        await route.fulfill({ json: roles[query.get('lane') ?? ''] })
        break
      case 'directory':
        await route.fulfill({ json: { programs: [fund().program], next: null } })
        break
      case 'wallet-programs':
        await route.fulfill({ json: { ids: ['5'], next: null } })
        break
      case 'balance':
        await route.fulfill({ json: { balance: '10000000' } })
        break
      default:
        await route.fulfill({ json: fund() })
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
