import { expect, test } from '@playwright/test'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from '../../components/landing/live-program'
import { CHAIN_ID, CURRENT_RELEASE, programURL, realms } from '../../lib/budget'

const walletAddress = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'

function mockLiveWorkspace(id: string = LIVE_PROGRAM.id, release = CURRENT_RELEASE) {
  const paths = realms(release)
  return {
    height: '1705000',
    program: {
      id,
      release,
      title: LIVE_PROGRAM.title,
      asset: 'ugnot',
      sponsor: walletAddress,
      status: 'active',
      period: '0',
      startHeight: '1693000',
      issueEndHeight: '1800000',
      periodBlocks: '300',
      maxHoldBlocks: '300',
      activeReservations: '0',
      balance: { funded: '1350000', available: '510000', reserved: '800000', claimable: '0', paid: '40000' },
      policies: {
        maintenance: { path: paths.maintenance, registered: true, periodCap: '800000', itemCap: '600000', used: '300000' },
      },
    },
    refund: null,
    activity: { maintenance: { items: [], next: null } },
  }
}

test('bare /treasury opens the Smart App Lobby without preloading Onyx and navigates cleanly into a fund', async ({ page }) => {
  let defaultProgramReads = 0
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'directory') {
      return route.fulfill({
        json: {
          programs: [
            {
              id: LIVE_PROGRAM.id,
              release: CURRENT_RELEASE,
              title: LIVE_PROGRAM.title,
              asset: 'ugnot',
              sponsor: walletAddress,
              status: 'active',
              balance: { funded: '1350000', available: '510000', reserved: '800000', claimable: '0', paid: '40000' },
            },
          ],
          next: null,
        },
      })
    }
    if (view === 'policy') {
      return route.fulfill({ json: { submitter: walletAddress, reviewers: [] } })
    }
    if (!view) {
      defaultProgramReads += 1
      return route.fulfill({ json: mockLiveWorkspace(query.get('program') ?? LIVE_PROGRAM.id) })
    }
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
  await expect(page.getByText('Every limit lives on chain.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Explore live Fund #/ })).toHaveAttribute('href', LIVE_PROGRAM_URL)
  await expect(page.getByRole('link', { name: /Watch the 2-minute demo/ })).toHaveAttribute(
    'href',
    '/treasury/playground?story=release5',
  )
  await expect(page.getByRole('button', { name: /Connect Adena wallet/ })).toBeVisible()

  // Sitting on the lobby does not trigger an Onyx program fetch.
  expect(defaultProgramReads).toBe(0)

  // Hovering an action card cross-talks with the left guarantee card.
  await page.getByRole('link', { name: /Watch the 2-minute demo/ }).hover()
  await expect(page.getByText('Play every role, zero wallet.')).toBeVisible()
  await page.getByRole('button', { name: /Connect Adena wallet/ }).hover()
  await expect(page.getByText('Your keys never leave Adena.')).toBeVisible()
  await page.getByRole('tab', { name: 'Every limit lives on chain.' }).click()
  await expect(page.getByText('Every limit lives on chain.')).toBeVisible()

  // Browse all funds opens the directory modal cleanly without marking any fund as "Open now".
  await page.getByRole('button', { name: 'Browse all funds' }).click()
  const directory = page.getByRole('dialog', { name: 'Browse funds' })
  await expect(directory).toBeVisible()
  await expect(directory.getByText('Open now')).toHaveCount(0)
  await directory.getByRole('button', { name: 'Close' }).click()

  // Create a fund opens the guest-capable setup wizard directly from the lobby.
  await page.getByRole('button', { name: 'Create a fund', exact: true }).click()
  const wizard = page.getByRole('dialog', { name: 'Create a fund' })
  await expect(wizard).toBeVisible()
  await wizard.getByRole('button', { name: 'Close' }).click()

  // Clicking the flagship showcase bypasses the lobby and opens the full workspace.
  await page.getByRole('link', { name: /Explore live Fund #/ }).click()
  await expect(page).toHaveURL(/\/treasury\?program=3&release=6/)
  await expect(page.getByRole('heading', { level: 1, name: LIVE_PROGRAM.title })).toBeVisible()
  expect(defaultProgramReads).toBeGreaterThan(0)
})

test('lobby adapts cleanly on mobile without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('connected Adena wallet sees Your treasury hub with personal funds and pending actions', async ({ page }) => {
  await page.addInitScript(({ address, chainId }) => {
    window.localStorage.setItem('earmarked-wallet', 'connected')
    ;(window as unknown as { adena?: unknown }).adena = {
      AddEstablish: async () => ({ status: 'success', type: 'SUCCESS' }),
      GetAccount: async () => ({ status: 'success', type: 'SUCCESS', data: { address, chainId } }),
      SwitchNetwork: async () => ({ status: 'success', type: 'SUCCESS' }),
      DoContract: async () => ({ status: 'success', type: 'SUCCESS', data: { hash: '00'.repeat(32) } }),
    }
  }, { address: walletAddress, chainId: CHAIN_ID })

  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'inbox') {
      return route.fulfill({
        json: {
          address: walletAddress,
          release: CURRENT_RELEASE,
          noFunds: false,
          hasMoreFunds: false,
          funds: [
            {
              id: '7',
              release: CURRENT_RELEASE,
              title: 'Core Contributor Grants',
              status: 'active',
              roles: [{ role: 'Treasurer' }, { role: 'Approver', team: 'Maintenance' }],
              needsYouCount: 2,
            },
          ],
          needsYou: [
            {
              key: '7:maintenance:1',
              fundId: '7',
              fundTitle: 'Core Contributor Grants',
              release: CURRENT_RELEASE,
              tone: 'violet',
              title: 'Milestone #1 awaits your vote',
              detail: '0.10 GNOT · Maintenance',
              href: `/treasury?program=7&release=${CURRENT_RELEASE}&lane=maintenance&item=1`,
            },
            {
              key: '7:maintenance:2',
              fundId: '7',
              fundTitle: 'Core Contributor Grants',
              release: CURRENT_RELEASE,
              tone: 'amber',
              title: 'Milestone #2 ready to collect',
              detail: '0.05 GNOT · Maintenance',
              href: `/treasury?program=7&release=${CURRENT_RELEASE}&lane=maintenance&item=2`,
            },
          ],
          anyone: [],
        },
      })
    }
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Your treasury hub.' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Waiting for your wallet/ })).toContainText('2 waiting')
  await expect(page.getByRole('link', { name: /Core Contributor Grants/ })).toHaveAttribute(
    'href',
    programURL(CURRENT_RELEASE, '7'),
  )
  await expect(page.getByRole('button', { name: /Create a new fund/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Browse live funds/ })).toBeVisible()
})
