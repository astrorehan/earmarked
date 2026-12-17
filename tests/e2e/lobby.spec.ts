import { expect, test, type Page } from '@playwright/test'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from '../../components/landing/live-program'
import { CURRENT_RELEASE, networkOf, programURL, realms, SHOWCASES, TESTNET_RELEASE, TESTNET_SHOWCASES } from '../../lib/budget'

const walletAddress = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const TREASURY_V6 = realms('6').treasury
/** The lobby opens on the default network, and a wallet that signs there. */
const CHAIN_ID = networkOf(CURRENT_RELEASE).chainId

function mockAdenaForWizard(page: Page, remembered: boolean, chainId = CHAIN_ID) {
  return page.addInitScript(({ address, chainId, treasury, remembered: isRemembered }) => {
    if (isRemembered) window.localStorage.setItem('earmarked-wallet', 'connected')
    ;(window as unknown as { adena?: unknown }).adena = {
      AddEstablish: async () => ({ status: 'success', type: 'SUCCESS' }),
      GetAccount: async () => ({ status: 'success', type: 'SUCCESS', data: { address, chainId } }),
      GetNetwork: async () => ({ status: 'success', data: { chainId } }),
      SwitchNetwork: async () => ({ status: 'success', type: 'SUCCESS' }),
      DoContract: async () => ({
        status: 'success',
        type: 'SUCCESS',
        data: {
          hash: 'ab'.repeat(32),
          height: '1705001',
          deliver_tx: {
            ResponseBase: {
              Error: null,
              Events: [
                {
                  type: 'ProgramCreated',
                  pkg_path: treasury,
                  attrs: [{ key: 'program', value: '8' }],
                },
              ],
            },
          },
        },
      }),
    }
  }, { address: walletAddress, chainId, treasury: TREASURY_V6, remembered })
}

async function fillWizardToReview(page: Page) {
  const wizard = page.getByRole('dialog', { name: 'Create a fund' })
  await expect(wizard).toBeVisible()
  await wizard.getByRole('button', { name: 'Continue' }).click()
  await wizard.getByRole('button', { name: 'Continue' }).click()
  await wizard.getByRole('textbox', { name: 'Coordinator' }).fill(walletAddress)
  await wizard
    .getByRole('textbox', { name: /Reviewers/ })
    .fill('g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6, g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p')
  await wizard
    .getByRole('textbox', { name: /Approvers/ })
    .fill('g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7, g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8')
  await wizard.getByRole('button', { name: 'Continue' }).click()
  return wizard
}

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

test('release-only links load the archived default on Onyx 4 and the live fallback on Onyx 5', async ({ page }) => {
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'policy') return route.fulfill({ json: { submitter: walletAddress, reviewers: [] } })
    if (query.get('view') === 'directory') return route.fulfill({ json: { programs: [], next: null } })
    if (query.has('view')) return route.fulfill({ json: {} })
    const release = query.get('release')
    const program = query.get('program')
    if (!program || (release !== '4' && release !== '5')) return route.fulfill({ status: 404 })
    const workspace = mockLiveWorkspace(program, release)
    const title = `Onyx ${release} Fund #${program}`
    return route.fulfill({ json: { ...workspace, program: { ...workspace.program, title } } })
  })
  for (const [release, fund] of [['4', '1'], ['5', '3']]) {
    await page.goto(`/treasury?release=${release}`)
    await expect(page.getByRole('heading', { level: 1, name: `Onyx ${release} Fund #${fund}` })).toBeVisible()
  }
})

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
  await expect(page.getByRole('link', { name: /Try the 2-minute demo/ })).toHaveAttribute(
    'href',
    '/treasury/playground',
  )
  await expect(page.getByRole('button', { name: /Connect Adena wallet/ })).toBeVisible()

  // Sitting on the lobby does not trigger an Onyx program fetch.
  expect(defaultProgramReads).toBe(0)

  // Hovering an action card cross-talks with the left guarantee card.
  await page.getByRole('link', { name: /Try the 2-minute demo/ }).hover()
  await expect(page.getByText('Take a turn as treasurer.')).toBeVisible()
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
  await expect(page).toHaveURL(new RegExp(`/treasury\\?program=${LIVE_PROGRAM.id}&release=${LIVE_PROGRAM.release}`))
  await expect(page.getByRole('heading', { level: 1, name: LIVE_PROGRAM.title })).toBeVisible()
  expect(defaultProgramReads).toBeGreaterThan(0)

  // The workspace brand links back to the lobby at /treasury.
  const workspaceBrand = page.locator('.ws-sidebar a.ws-brand')
  await expect(workspaceBrand).toHaveAttribute('href', '/treasury')
  await expect(workspaceBrand).toHaveAttribute('aria-label', 'Earmarked home: all funds')
  await workspaceBrand.click()
  await expect(page).toHaveURL(/\/treasury$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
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
  await expect(page.getByRole('link', { name: new RegExp(`Explore live Fund #${LIVE_PROGRAM.id}`) })).toHaveAttribute(
    'href',
    LIVE_PROGRAM_URL,
  )
  await expect(page.getByRole('link', { name: /Try the 2-minute demo/ })).toHaveAttribute(
    'href',
    '/treasury/playground',
  )
})

test('connected hub with no funds shows live fund, micro-grants, stipends, and preserves the wizard done screen', async ({ page }) => {
  await mockAdenaForWizard(page, true)
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'inbox') {
      return route.fulfill({
        json: {
          address: walletAddress,
          release: CURRENT_RELEASE,
          noFunds: true,
          hasMoreFunds: false,
          funds: [],
          needsYou: [],
          anyone: [],
        },
      })
    }
    if (view === 'latest') return route.fulfill({ json: { id: '7' } })
    if (view === 'policy') return route.fulfill({ json: { submitter: walletAddress, reviewers: [] } })
    if (!view) return route.fulfill({ json: mockLiveWorkspace(query.get('program') ?? '8') })
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Your treasury hub.' })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(`Explore live Fund #${LIVE_PROGRAM.id}`) })).toHaveAttribute(
    'href',
    LIVE_PROGRAM_URL,
  )
  await expect(page.getByRole('link', { name: /Apply for a micro-grant/ })).toHaveAttribute(
    'href',
    programURL(SHOWCASES.grants.release, SHOWCASES.grants.program),
  )
  await expect(page.getByRole('link', { name: /Run a due stipend payment/ })).toHaveAttribute(
    'href',
    `/treasury/teams/stipends?program=${SHOWCASES.stipends.program}&release=${SHOWCASES.stipends.release}`,
  )

  await page.getByRole('button', { name: /Create your first fund/ }).click()
  const wizard = await fillWizardToReview(page)
  await wizard.getByRole('button', { name: 'Sign and open the fund' }).click()

  await expect(page).toHaveURL(new RegExp(`/treasury\\?program=8&release=${CURRENT_RELEASE}`))
  const doneDialog = page.getByRole('dialog', { name: 'Your fund is live' })
  await expect(doneDialog).toBeVisible()
  await expect(doneDialog.getByText('Share these links with your approvers')).toBeVisible()

  await doneDialog.getByRole('button', { name: /Open Fund #8/ }).click()
  await expect(doneDialog).toHaveCount(0)
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()
})

test('guest connecting inside the lobby wizard lands on the new fund with a connected wallet', async ({ page }) => {
  await mockAdenaForWizard(page, false)
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'inbox') {
      return route.fulfill({
        json: {
          address: walletAddress,
          release: CURRENT_RELEASE,
          noFunds: true,
          hasMoreFunds: false,
          funds: [],
          needsYou: [],
          anyone: [],
        },
      })
    }
    if (view === 'latest') return route.fulfill({ json: { id: '7' } })
    if (view === 'policy') return route.fulfill({ json: { submitter: walletAddress, reviewers: [] } })
    if (!view) return route.fulfill({ json: mockLiveWorkspace(query.get('program') ?? '8') })
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
  await page.getByRole('button', { name: 'Create a fund', exact: true }).click()
  const wizard = await fillWizardToReview(page)
  await wizard.getByRole('button', { name: /Connect Adena to create/ }).click()
  await wizard.getByRole('button', { name: 'Sign and open the fund' }).click()

  await expect(page).toHaveURL(new RegExp(`/treasury\\?program=8&release=${CURRENT_RELEASE}`))
  const doneDialog = page.getByRole('dialog', { name: 'Your fund is live' })
  await expect(doneDialog).toBeVisible()
  await doneDialog.getByRole('button', { name: /Open Fund #8/ }).click()

  await expect(page.locator('.ws-topbar .nav-wallet')).toHaveAccessibleDescription(`Connected · ${networkOf(CURRENT_RELEASE).name}`)
  await expect(page.getByRole('button', { name: 'Connect Adena wallet' })).toHaveCount(0)
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()
})

test('connected hub with more than 2 funds shows All your funds, keeper duties, and no mobile overflow', async ({ page }) => {
  await mockAdenaForWizard(page, true)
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
              roles: [{ role: 'Treasurer' }],
              needsYouCount: 0,
              anyoneCount: 1,
              member: true,
            },
            {
              id: '6',
              release: CURRENT_RELEASE,
              title: 'Recurring Stipends',
              status: 'active',
              roles: [{ role: 'Approver', team: 'Stipends' }],
              needsYouCount: 0,
              anyoneCount: 1,
              member: true,
            },
            {
              id: '3',
              release: CURRENT_RELEASE,
              title: LIVE_PROGRAM.title,
              status: 'active',
              roles: [{ role: 'Treasurer' }],
              needsYouCount: 0,
              anyoneCount: 0,
              member: true,
            },
          ],
          needsYou: [],
          anyone: [
            {
              key: '6:stipends:1',
              fundId: '6',
              fundTitle: 'Recurring Stipends',
              release: CURRENT_RELEASE,
              tone: 'green',
              kind: 'pay_due',
              scope: 'anyone',
              title: 'Stipend #1 payment due',
              detail: '0.02 GNOT · Stipends',
              href: `/treasury/teams/stipends?program=6&release=${CURRENT_RELEASE}`,
            },
            {
              key: '7:agent:3',
              fundId: '7',
              fundTitle: 'Core Contributor Grants',
              release: CURRENT_RELEASE,
              tone: 'green',
              kind: 'settle',
              scope: 'anyone',
              title: 'Proposal #3 ready to settle',
              detail: '0.04 GNOT · Agent',
              href: `/treasury?program=7&release=${CURRENT_RELEASE}&lane=agent&item=3`,
            },
          ],
        },
      })
    }
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')

  await expect(page.getByRole('heading', { level: 1, name: 'Your treasury hub.' })).toBeVisible()
  await expect(page.getByRole('link', { name: /All your funds \(3\)/ })).toHaveAttribute(
    'href',
    `/treasury/for-me?program=7&release=${CURRENT_RELEASE}`,
  )
  await expect(page.getByRole('link', { name: /2 tasks anyone can run/ })).toHaveAttribute(
    'href',
    `/treasury/for-me?program=7&release=${CURRENT_RELEASE}`,
  )

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('the lobby network switch shows the Onyx testnet funds, keeps the choice in the address, and creates the fund there', async ({ page }) => {
  await mockAdenaForWizard(page, false, networkOf(TESTNET_RELEASE).chainId)
  const asked = new Set<string>()
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    asked.add(`${view ?? 'fund'}:${query.get('release')}`)
    if (view === 'inbox') {
      return route.fulfill({
        json: { address: walletAddress, release: query.get('release'), noFunds: true, hasMoreFunds: false, funds: [], needsYou: [], anyone: [] },
      })
    }
    if (view === 'latest') return route.fulfill({ json: { id: '7' } })
    if (view === 'policy') return route.fulfill({ json: { submitter: walletAddress, reviewers: [] } })
    if (!view) return route.fulfill({ json: mockLiveWorkspace(query.get('program') ?? '8', TESTNET_RELEASE) })
    return route.fulfill({ json: {} })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury')
  const network = page.getByRole('radiogroup', { name: 'Network' })
  const live = page.getByRole('link', { name: /Explore live Fund #/ })
  await expect(network.getByRole('radio', { name: 'Mainnet' })).toHaveAttribute('aria-checked', 'true')
  await expect(live).toHaveAttribute('href', programURL(SHOWCASES.live.release, SHOWCASES.live.program))

  await network.getByRole('radio', { name: 'Testnet' }).click()
  await expect(page).toHaveURL(/\/treasury\?network=testnet$/)
  await expect(network.getByRole('radio', { name: 'Testnet' })).toHaveAttribute('aria-checked', 'true')
  await expect(live).toHaveAttribute('href', programURL(TESTNET_SHOWCASES.live.release, TESTNET_SHOWCASES.live.program))

  // The choice is in the address, so a reload or a shared link opens the testnet too.
  await page.reload()
  await expect(network.getByRole('radio', { name: 'Testnet' })).toHaveAttribute('aria-checked', 'true')
  await expect(live).toHaveAttribute('href', programURL(TESTNET_SHOWCASES.live.release, TESTNET_SHOWCASES.live.program))

  // A fund created from the testnet lobby starts on the testnet, and is signed there.
  await page.getByRole('button', { name: 'Create a fund', exact: true }).click()
  const wizard = await fillWizardToReview(page)
  await expect(wizard.getByRole('radiogroup', { name: 'Network' }).getByRole('radio', { name: /^Testnet/ })).toHaveAttribute('aria-checked', 'true')
  await expect(wizard.getByText(/Onyx testnet: the same contracts with free GNOT/)).toBeVisible()
  await wizard.getByRole('button', { name: /Connect Adena to create/ }).click()
  await wizard.getByRole('button', { name: 'Sign and open the fund' }).click()
  await expect(page).toHaveURL(new RegExp(`/treasury\\?program=8&release=${TESTNET_RELEASE}`))
  expect(asked.has(`latest:${TESTNET_RELEASE}`)).toBe(true)
  expect(asked.has('latest:mainnet')).toBe(false)
})

test('switching back to mainnet clears the testnet choice from the address', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/treasury?network=testnet')
  const network = page.getByRole('radiogroup', { name: 'Network' })
  await expect(network.getByRole('radio', { name: 'Testnet' })).toHaveAttribute('aria-checked', 'true')
  await network.getByRole('radio', { name: 'Mainnet' }).click()
  await expect(page).toHaveURL(/\/treasury$/)
  await expect(page.getByRole('link', { name: /Explore live Fund #/ })).toHaveAttribute(
    'href',
    programURL(SHOWCASES.live.release, SHOWCASES.live.program),
  )
})
