import { createHash } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { V3_POLICY_PRESETS } from '../../lib/actions'
import { explorerPath, LEGACY_LINK_RELEASE, realms, shortenAddress, SHOWCASES, TESTNET_SHOWCASES, V3_DEMO, type LanePolicy, type Release, type Reservation, type Workspace } from '../../lib/budget'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const guardian = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const proposer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const policy: LanePolicy = {
  lane: 'emergency', path: realms('3').optimistic, itemCap: '300', periodCap: '500',
  canBreachFloor: true, registered: true, used: '100',
}
const proposal: Reservation = {
  id: '7', lane: 'emergency', period: '2', recipient: guardian, amount: '100', memo: 'Replace the water pump',
  deadline: '140', status: 'reserved', canExpire: false, paid: false,
}
const proposalReceipt = { name: 'water-pump.txt', mimeType: 'text/plain', buffer: Buffer.from('Water pump replacement receipt') }
const proposalNonce = '73'.repeat(32)
const proposalDigest = createHash('sha256').update(Buffer.from(proposalNonce, 'hex')).update(proposalReceipt.buffer).digest('hex')
const proposalEvidence = createHash('sha256').update(`shared-budget/v1\n9\nemergency\n7\n${proposalDigest}\n`).digest('hex')

test('a link without a release opens the Onyx testnet fund it always meant, and a shared item stays on the selected v1 archive', async ({ page, context }) => {
  const releases: string[] = []
  const milestone: Reservation = {
    id: '1', lane: 'maintenance', recipient: guardian, status: 'approved', amount: '600', period: '0',
    deadline: '100', paid: true, canExpire: false,
  }
  // Links from before mainnet name no release, and they all meant the Onyx testnet.
  const current = LEGACY_LINK_RELEASE
  const workspace = (release: Release): Workspace => ({
    height: '101', refund: null,
    program: {
      id: '1', release, title: release === current ? 'Current treasury' : 'Archived treasury', sponsor,
      status: 'active', reserveFloor: '0', period: '0', startHeight: '100', issueEndHeight: '1900',
      periodBlocks: '300', maxHoldBlocks: '300', activeReservations: '0',
      balance: { funded: '1000000', available: '1000000', reserved: '0', claimable: '0', paid: '0' },
      policies: release !== '1' ? {} : {
        maintenance: { path: realms('1').maintenance, periodCap: '1000000', itemCap: '1000000', registered: true, used: '0' },
        reimbursements: { path: realms('1').reimbursements, periodCap: '1000000', itemCap: '1000000', registered: true, used: '0' },
      },
      policyList: release !== '1' ? [] : undefined,
    },
    activity: release === '1' ? { maintenance: { items: [milestone], next: null } } : {},
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const release = query.get('release')
    if (!query.get('view')) {
      releases.push(release ?? '')
      await route.fulfill({ json: workspace(release === '1' ? '1' : current) })
      return
    }
    if (query.get('view') === 'directory') {
      await route.fulfill({ json: { programs: [workspace(release === '1' ? '1' : current).program], next: null } })
      return
    }
    if (query.get('view') === 'policy') {
      await route.fulfill({ json: { submitter: '', reviewers: [] } })
      return
    }
    if (query.get('view') === 'item') {
      expect(release).toBe('1')
      await route.fulfill({ json: { reservation: milestone, votes: [], evidence: '' } })
      return
    }
    await route.fulfill({ json: {} })
  })

  await page.goto('/treasury?program=1')
  await expect(page.getByRole('heading', { level: 1, name: 'Current treasury' })).toBeVisible()
  expect(releases).toContain(current)
  await page.getByRole('button', { name: 'Switch fund. Open: Current treasury' }).click()
  const picker = page.getByRole('dialog', { name: 'Switch fund' })
  await expect(picker.getByLabel('Which funds')).toHaveValue(current)
  await expect(picker.getByLabel('Which funds').locator('option:checked')).toHaveText('Testnet funds · Onyx')
  await picker.getByLabel('Which funds').selectOption('1')
  await expect(picker.getByText('Funds made with an earlier version of Earmarked.')).toBeVisible()
  await picker.getByRole('button', { name: /Archived treasury/ }).click()
  await expect(page).toHaveURL('/treasury?program=1&release=1')
  await expect(page.getByRole('heading', { level: 1, name: 'Archived treasury' })).toBeVisible()
  expect(releases).toContain('1')

  await page.getByRole('button', { name: /Milestone #1/ }).click()
  const itemPath = '/treasury?program=1&release=1&lane=maintenance&item=1'
  await expect(page).toHaveURL(itemPath)
  const item = page.getByRole('dialog', { name: 'Milestone #1' })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await item.getByRole('button', { name: 'Copy link' }).click()
  await expect(item.getByRole('button', { name: 'Link copied' })).toBeVisible()
  const shared = await page.evaluate(() => navigator.clipboard.readText())
  expect(shared).toBe(page.url())
  await page.goto(shared)
  await expect(item.getByRole('link', { name: 'View on Onyx' })).toHaveAttribute('href', /\/treasury\/v1:1\/maintenance\/1$/)
})

test('v3 uses the on-chain spending verdict and exposes optimistic and pruning actions at the right times', async ({ page }) => {
  const workspace: Workspace = {
    height: '101', refund: null,
    program: {
      id: '9', release: '3', title: 'Emergency response fund', sponsor, status: 'active', reserveFloor: '125',
      period: '2', startHeight: '81', issueEndHeight: '181', periodBlocks: '10', maxHoldBlocks: '40',
      activeReservations: '1', balance: { funded: '500', available: '400', reserved: '100', claimable: '0', paid: '0' },
      policies: { emergency: policy }, policyList: [policy],
    },
    activity: { emergency: { items: [proposal], next: null } },
  }
  const checks: string[] = []
  const closedPath = '/treasury/check?program=9&release=3'
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'check':
        expect(query.get('release')).toBe('3')
        expect(query.get('program')).toBe('9')
        expect(query.get('lane')).toBe('emergency')
        expect(route.request().headers().referer).not.toBe(new URL(closedPath, route.request().url()).href)
        checks.push(query.get('amount')!)
        await route.fulfill({ json: {
          allowed: false, amount: query.get('amount'), itemRoom: '300', periodRoom: '400', poolRoom: '80',
          maxAllowed: '80', shortfall: String(Number(query.get('amount')) - 80), bindingConstraint: 'shared_balance',
        } })
        break
      case 'policy':
        await route.fulfill({ json: {
          kind: 'optimistic', submitter: proposer, reviewers: [], guardians: [guardian, sponsor], challengeBlocks: '10',
        } })
        break
      case 'item':
        await route.fulfill({ json: {
          evidence: proposalEvidence, votes: [], challengeEnd: '120', settled: false, reservation: proposal,
        } })
        break
      case 'directory':
        await route.fulfill({ json: { programs: [workspace.program], next: null } })
        break
      default:
        await route.fulfill({ json: workspace })
    }
  })
  await page.exposeFunction('pruneV3', (method: string, args: string[]) => {
    expect(method).toBe('PruneClosed')
    expect(args).toEqual(['9'])
    workspace.program.pruned = true
    workspace.activity.emergency.items = []
  })
  await page.addInitScript(({ guardian, chainId }) => {
    sessionStorage.setItem('earmarked-wallet', 'connected')
    const browser = window as unknown as {
      adena: { address: string }
      pruneV3: (method: string, args: string[]) => Promise<void>
    }
    const provider = {
      address: guardian,
      GetAccount: async () => ({ status: 'success', data: { address: provider.address, chainId } }),
      GetNetwork: async () => ({ status: 'success', data: { chainId } }),
      DoContract: async ({ messages }: { messages: { value: { func: string; args: string[] } }[] }) => {
        const { func, args } = messages[0].value
        await browser.pruneV3(func, args)
        return { status: 'success', data: { height: '150' } }
      },
    }
    browser.adena = provider
  }, { guardian, chainId: CHAIN_ID })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury?program=9&release=3')
  await expect(page.getByRole('heading', { level: 1, name: 'Emergency response fund' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Fund balance' }).getByText('Emergency reserve', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Emergency .*May use the emergency reserve/ })).toBeVisible()
  await page.goto('/treasury?program=9&release=3&amount=200')
  await expect(page).toHaveURL('/treasury/check?program=9&release=3&amount=200')
  const check = page.getByRole('region', { name: 'Live spending check' })
  await expect(check.getByText('Short by 0.00012 GNOT')).toBeVisible()
  await check.getByLabel('Amount in GNOT').fill('0.00025')
  await expect(check.getByText('Short by 0.00017 GNOT')).toBeVisible()
  expect(checks).toContain('250')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.goto('/treasury/teams/emergency?program=9&release=3')
  await page.getByRole('region', { name: 'Requests' }).getByRole('button', { name: /Proposal #7/ }).click()
  const item = page.getByRole('dialog', { name: 'Proposal #7' })
  await expect(item.getByText(proposal.memo!)).toBeVisible()
  await expect(item.getByText('Review window', { exact: true })).toBeVisible()
  await expect(item.getByRole('button', { name: 'Block proposal' })).toBeVisible()
  await item.getByText('Check the receipt before blocking', { exact: true }).click()
  await item.getByLabel('Receipt file').setInputFiles(proposalReceipt)
  await item.getByLabel('Secret code from the requester').fill(proposalNonce)
  await item.getByRole('button', { name: 'Check receipt and code' }).click()
  await expect(item.getByText('Matches the fingerprint on Onyx.')).toBeVisible()
  await item.getByRole('button', { name: 'Test tampered file mismatch' }).click()
  await expect(item.getByText(/Tampered file does not match/)).toBeVisible()
  workspace.height = '120'
  await page.reload()
  await expect(item.getByRole('button', { name: 'Finalize proposal' })).toBeVisible()
  await expect(item.getByRole('button', { name: 'Block proposal' })).toHaveCount(0)

  workspace.program.status = 'closed'
  workspace.program.activeReservations = '0'
  workspace.program.balance = { funded: '500', available: '0', reserved: '0', claimable: '0', paid: '500' }
  workspace.activity.emergency.items = [{ ...proposal, status: 'approved', paid: true }]
  await page.goto(closedPath)
  await expect(check.getByText('This fund no longer takes requests.')).toBeVisible()
  await expect(check.getByText('No amount can be reserved now. The meters show where each limit stands.')).toBeVisible()
  await expect(check.getByText(/Largest amount within the limits/)).toHaveCount(0)
  await expect(check.locator('.spend-limits dd:not(.spend-meter)')).toHaveText(['0.0003 GNOT', '0.0004 GNOT', '0.00 GNOT'])
  await expect(check.locator('.spend-result')).toHaveCount(1)
  await expect(check.getByText('Short by 0.19992 GNOT')).toHaveCount(0)
  await page.evaluate((address) => {
    const { adena } = window as unknown as { adena: { address: string } }
    adena.address = address
    window.dispatchEvent(new Event('focus'))
  }, sponsor)
  await expect(page.getByRole('button', { name: shortenAddress(sponsor), exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('dialog', { name: 'Workspace navigation' }).getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Manage fund' }).click()
  await page.getByRole('button', { name: 'Clear old request records' }).click()
  await page.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByRole('main').getByText('Records cleared', { exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('link', { name: 'Requests' }).click()
  await expect(page.getByText('Old request records were cleared.')).toBeVisible()

  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('button', { name: /^Switch fund/ }).click()
  const versions = page.getByLabel('Which funds').locator('option')
  await expect(versions).toHaveText([
    'Mainnet funds',
    'Testnet funds · Onyx',
    ...['5', '4', '3', '2', '1'].map((release) => `Older testnet funds · version ${release}`),
  ])
})

test('the v3 showcase shows its reserve, permissions and a live check that keeps its verdict while typing', async ({ page }) => {
  const emptyActivity = { items: [], next: null }
  const policies: LanePolicy[] = [
    ...V3_POLICY_PRESETS.map(({ lane, path, periodCap, itemCap, canBreachFloor }) => ({
      lane, path, periodCap, itemCap, canBreachFloor, registered: true,
      used: lane === 'maintenance' ? '500000' : lane === 'reimbursements' ? '300000' : '0',
    })),
    { lane: 'micro-grants', path: 'gno.land/r/example/micro_grants/v1', periodCap: '500000', itemCap: '100000', registered: true, used: '0' },
  ]
  const workspace: Workspace = {
    height: '101', refund: null,
    program: {
      id: V3_DEMO.program, release: V3_DEMO.release, title: V3_DEMO.title, sponsor,
      status: 'active', reserveFloor: V3_DEMO.reserveFloor, period: '0', startHeight: '100', issueEndHeight: '1900',
      periodBlocks: '300', maxHoldBlocks: '300', activeReservations: '1',
      balance: { funded: '1000000', available: '200000', reserved: '500000', claimable: '0', paid: '300000' },
      policies: Object.fromEntries(policies.map((entry) => [entry.lane, entry])),
      policyList: policies,
    },
    activity: Object.fromEntries(policies.map(({ lane }) => [lane, emptyActivity])),
  }
  const settled: Workspace = {
    height: '101', refund: null,
    program: {
      ...workspace.program, id: TESTNET_SHOWCASES.settled.program, release: TESTNET_SHOWCASES.settled.release, title: undefined, status: 'closed',
      reserveFloor: undefined, activeReservations: '0', asset: 'ugnot', assetSymbol: 'ugnot',
      balance: { funded: '1000000', available: '0', reserved: '0', claimable: '0', paid: '1000000' },
      ...(() => {
        const settledPolicies = policies.slice(0, 2).map((entry) => ({ ...entry, path: realms(TESTNET_SHOWCASES.settled.release)[entry.lane as 'maintenance' | 'reimbursements'] }))
        return { policies: Object.fromEntries(settledPolicies.map((entry) => [entry.lane, entry])), policyList: settledPolicies }
      })(),
    },
    activity: { maintenance: emptyActivity, reimbursements: emptyActivity },
  }
  const checks: string[] = []
  let releaseHeldCheck = () => {}
  const holdCheck = new Promise<void>((resolve) => { releaseHeldCheck = resolve })
  const staleAmounts = ['160000', '180000']
  let releaseStaleChecks = () => {}
  const holdStaleChecks = new Promise<void>((resolve) => { releaseStaleChecks = resolve })
  await page.addInitScript((staleAmounts) => {
    const fetch = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const ignoreAbort = typeof input === 'string' && input.startsWith('/api/treasury?view=check&') &&
        staleAmounts.some((amount) => input.endsWith(`&amount=${amount}`))
      return fetch(input, ignoreAbort ? { ...init, signal: undefined } : init)
    }
  }, staleAmounts)
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const current = query.get('release') === TESTNET_SHOWCASES.settled.release && query.get('program') === TESTNET_SHOWCASES.settled.program ? settled : workspace
    switch (query.get('view')) {
      case 'check': {
        const amount = query.get('amount')!
        const lane = query.get('lane')!
        const emergency = lane === 'emergency'
        const maxAllowed = emergency ? '200000' : '100000'
        const allowed = BigInt(amount) <= BigInt(maxAllowed)
        checks.push(`${lane}:${amount}`)
        if (lane === 'reimbursements' && amount === '150000') await holdCheck
        if (staleAmounts.includes(amount)) await holdStaleChecks
        if (amount === '180000') {
          await route.fulfill({ status: 500, json: { error: 'The old spending check failed.' } })
          break
        }
        if (amount === '170000') {
          await route.fulfill({ status: 502, json: { error: 'Onyx is temporarily unavailable.' } })
          break
        }
        await route.fulfill({ json: {
          amount, allowed, maxAllowed, shortfall: allowed ? '0' : String(BigInt(amount) - BigInt(maxAllowed)),
          itemRoom: emergency ? '250000' : '300000', periodRoom: emergency ? '400000' : '200000', poolRoom: maxAllowed,
          bindingConstraint: allowed ? '' : 'reserve_floor',
          period: amount === '120000' ? '1' : '0', height: emergency ? '1597520' : '1597519',
        } })
        break
      }
      case 'policy':
        await route.fulfill({ json: { submitter: '', reviewers: [] } })
        break
      case 'directory':
        await route.fulfill({ json: { programs: [current.program], next: null } })
        break
      default:
        await route.fulfill({ json: current })
    }
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.goto('/treasury?program=1&release=3')
  await expect(page.getByRole('region', { name: 'Wallet-free guided tour' })).toHaveCount(0)
  const balance = page.getByRole('region', { name: 'Fund balance' })
  await expect(balance.locator('.allocation-bar > .allocation-available')).toHaveCSS('flex-grow', '10')
  await expect(balance.locator('.allocation-bar > .allocation-reserve-floor')).toHaveCSS('flex-grow', '10')
  await expect(balance.locator('.allocation-legend > .allocation-reserve-floor')).toContainText('0.10 GNOT')

  await page.goto('/treasury/members?program=1&release=3')
  const preview = page.getByRole('region', { name: 'Who can do what' })
  const custom = preview.getByRole('region', { name: 'Teams with custom rules' })
  await expect(custom.getByRole('link', { name: 'View Micro Grants on Onyx' })).toHaveAttribute('href', explorerPath('3', policies[3].path, '1'))
  await expect(preview.getByText(/0 ready to do · \d+ locked/)).toBeVisible()
  await preview.getByLabel('View as').selectOption('sponsor')
  await expect(preview.getByText(/1 ready to do · \d+ locked/)).toBeVisible()

  await page.goto('/treasury/check?program=1&release=3')
  const check = page.getByRole('region', { name: 'Live spending check' })
  // The check is typed and read in GNOT; Onyx still gets the amount in ugnot, a millionth of a GNOT.
  const amount = check.getByRole('textbox', { name: 'Amount in GNOT' })
  await expect(amount).toHaveValue('0.20')
  await expect(check.getByText('Short by 0.10 GNOT')).toBeVisible()
  const meters = check.locator('.spend-limits dt .spend-limit-label')
  await expect(meters).toHaveText(['Limit per request', 'Budget per period', 'Shared fund left', 'After emergency reserve'])
  await expect(check.locator('.spend-limits dd:not(.spend-meter)')).toHaveText(['0.30 GNOT', '0.20 GNOT', '0.20 GNOT', '0.10 GNOT'])
  const gnot = (ugnot: string) => (Number(ugnot) / 1_000_000).toString()
  try {
    await amount.fill('')
    await amount.pressSequentially('0.15', { delay: 20 })
    await expect.poll(() => checks).toEqual(['reimbursements:200000', 'reimbursements:150000'])
    await expect(check.getByText('Updating on Onyx…')).toBeVisible()
    // The page works the new amount out itself, and says so, until Onyx answers for it.
    await expect(check.getByText('Short by 0.05 GNOT')).toBeVisible()
    await expect(check.locator('.spend-value')).toHaveText('0.15 GNOT')
    await expect(check.locator('.spend-value')).toHaveAttribute('title', '150,000 ugnot')
    await expect(check.getByText(/^Worked out on this page from block/)).toBeVisible()
    await expect(check.locator('.spend-observed')).toHaveCount(0)
    await expect(check.getByText('Checking spending limits on Onyx…')).toHaveCount(0)
  } finally {
    releaseHeldCheck()
  }
  await expect(check.getByText('Short by 0.05 GNOT')).toBeVisible()
  await expect(check.getByText(/Emergency reserve is protected for ordinary teams/)).toBeVisible()
  try {
    for (const staleAmount of staleAmounts) {
      await amount.fill(gnot(staleAmount))
      await expect.poll(() => checks).toContain(`reimbursements:${staleAmount}`)
    }
    await amount.fill('0.19')
    const verdict = check.getByText('Short by 0.09 GNOT')
    await expect(verdict).toBeVisible()
    const responses = staleAmounts.map((amount) => page.waitForResponse((response) =>
      response.url().includes('view=check&') && response.url().endsWith(`&amount=${amount}`),
    ))
    releaseStaleChecks()
    for (const response of await Promise.all(responses)) expect(await response.finished()).toBeNull()
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
    await expect(verdict).toBeVisible()
    await expect(check.getByText('Updating on Onyx…')).toHaveCount(0)
    await expect(check.getByRole('alert')).toHaveCount(0)
  } finally {
    releaseStaleChecks()
  }
  await check.getByRole('combobox', { name: /^Team\b/ }).selectOption('emergency')
  await expect(check.getByText('Fits all three limits')).toBeVisible()
  await expect(meters).toHaveCount(3)
  await expect(check.getByText('Page loaded · Period 0 · Block 101')).toBeVisible()
  const observed = check.locator('.spend-observed')
  await expect(observed).toHaveText(/^Checked on Onyx · Block 1,597,520 · Period 0 · \d{2}.\d{2}.\d{2}/)
  await expect(check.getByText(/Opening it runs a new Onyx check at the latest block/)).toBeVisible()
  await amount.fill('0.17')
  await expect(check.getByRole('alert')).toHaveText('Onyx is temporarily unavailable.')
  await expect(check.getByText(/^Last Onyx check · Emergency · Block 1,597,520 · Period 0 · /)).toBeVisible()
  await expect(observed).toHaveCount(0)
  await amount.fill('0.12')
  await expect(check.getByText('Onyx moved to period 1 after this page loaded. The verdict uses that period.')).toBeVisible()
  await expect(observed).toHaveText(/Block 1,597,520 · Period 1 ·/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('button', { name: 'Switch fund. Open: Gno Core Q4 Shared Grant' }).click()
  const picker = page.getByRole('dialog', { name: 'Switch fund' })
  await expect(picker.getByRole('button', { name: 'Settled showcase', exact: true })).toHaveAccessibleDescription('Closed · Fund #1')
  await picker.getByRole('button', { name: 'Settled showcase', exact: true }).click()
  await expect(page).toHaveURL(`/treasury/check?program=${TESTNET_SHOWCASES.settled.program}&release=${TESTNET_SHOWCASES.settled.release}`)
  await expect(check.getByText('This fund no longer takes requests.')).toBeVisible()
  // An earmark fund (release 5 or 6) adds its earmark and general-fund rooms after the three shared limits.
  await expect(check.locator('.spend-limits dd:not(.spend-meter), .spend-earmark-split dd')).toHaveText(['0.30 GNOT', '0.20 GNOT', '0.00 GNOT', '0.00 GNOT', '0.00 GNOT'])
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('button', { name: 'Switch fund. Open: Fund #1' }).click()
  await expect(picker.getByRole('button', { name: 'Open grants', exact: true })).toHaveAccessibleDescription(`Active · Fund #${TESTNET_SHOWCASES.grants.program}`)
  await expect(picker.getByRole('button', { name: 'Live showcase', exact: true })).toHaveAccessibleDescription(`Active · Fund #${TESTNET_SHOWCASES.live.program}`)
  // Mainnet funds have their own showcases.
  await picker.getByLabel('Which funds').selectOption('mainnet')
  await expect(picker.getByText('Funds on Gno.land mainnet. They hold real GNOT.')).toBeVisible()
  await expect(picker.getByRole('button', { name: 'Live showcase', exact: true })).toHaveAccessibleDescription(`Active · Fund #${SHOWCASES.live.program}`)
  await expect(picker.getByRole('button', { name: 'Settled showcase', exact: true })).toHaveAccessibleDescription(`Closed · Fund #${SHOWCASES.settled.program}`)
  await picker.getByLabel('Which funds').selectOption(TESTNET_SHOWCASES.live.release)
  await picker.getByRole('button', { name: 'Live showcase', exact: true }).click()
  await expect(page).toHaveURL(`/treasury/check?program=${TESTNET_SHOWCASES.live.program}&release=${TESTNET_SHOWCASES.live.release}`)
})

test('a v3 sponsor can preview units, fill a policy preset and batch the three standard lanes', async ({ page }) => {
  const workspace: Workspace = {
    height: '101', refund: null, activity: {},
    program: {
      id: '10', release: '3', title: 'Draft fund', sponsor, status: 'draft', reserveFloor: '0',
      period: '0', startHeight: '0', issueEndHeight: '0', periodBlocks: '300', maxHoldBlocks: '300', activeReservations: '0',
      balance: { funded: '0', available: '0', reserved: '0', claimable: '0', paid: '0' },
      policies: {}, policyList: [],
    },
  }
  type PolicyMessage = { value: { caller: string; pkg_path: string; func: string; args: string[] } }
  let signingRequests = 0
  await page.exposeFunction('addStandardV3', (messages: PolicyMessage[]) => {
    signingRequests++
    expect(messages).toHaveLength(3)
    const added = V3_POLICY_PRESETS.map(({ lane, path, periodCap, itemCap, canBreachFloor }, index) => {
      expect(messages[index].value).toMatchObject({
        caller: sponsor, pkg_path: realms('3').treasury, func: 'AddPolicy',
        args: ['10', lane, path, periodCap, itemCap, String(canBreachFloor)],
      })
      return { lane, path, periodCap, itemCap, canBreachFloor, registered: false, used: '0' }
    })
    workspace.program.policyList = added
    workspace.program.policies = Object.fromEntries(added.map((entry) => [entry.lane, entry]))
  })
  await page.addInitScript(({ address, chainId }) => {
    sessionStorage.setItem('earmarked-wallet', 'connected')
    const browser = window as unknown as { adena: unknown; addStandardV3: (messages: unknown[]) => Promise<void> }
    browser.adena = {
      GetAccount: async () => ({ status: 'success', data: { address, chainId } }),
      GetNetwork: async () => ({ status: 'success', data: { chainId } }),
      DoContract: async ({ messages }: { messages: unknown[] }) => {
        await browser.addStandardV3(messages)
        return { status: 'success', data: { height: '110' } }
      },
    }
  }, { address: sponsor, chainId: CHAIN_ID })
  await page.route('**/api/treasury?*', (route) => route.fulfill({ json: workspace }))
  await page.goto('/treasury?program=10&release=3')
  await page.getByRole('button', { name: 'New fund', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Create a fund' })
  await create.getByLabel('Emergency reserve (GNOT)', { exact: true }).fill('0.5')
  await create.getByLabel('Takes requests for (blocks)', { exact: true }).fill('300000')
  await expect(create.getByText('~12.8 days at ~3.7s/block', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Add a team', exact: true }).click()
  const policyDialog = page.getByRole('dialog', { name: 'Add a team' })
  await policyDialog.getByRole('button', { name: /Emergency · Guardians may block/ }).click()
  await expect(policyDialog.getByLabel('Team name')).toHaveValue('emergency')
  await expect(policyDialog.getByLabel('Rules realm')).toHaveValue(realms('3').optimistic)
  await expect(policyDialog.getByLabel('Budget per period (GNOT)')).toHaveValue('0.40')
  await expect(policyDialog.getByLabel('Limit per request (GNOT)')).toHaveValue('0.25')
  await expect(policyDialog.getByLabel('May use the emergency reserve')).toBeChecked()
  await policyDialog.getByRole('button', { name: 'Maintenance · 2 of 3 approvers' }).click()
  await expect(policyDialog.getByLabel('May use the emergency reserve')).not.toBeChecked()
  await page.keyboard.press('Escape')

  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Manage fund' }).click()
  await page.getByRole('button', { name: 'Add the standard teams (1 transaction)' }).click()
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()
  expect(signingRequests).toBe(1)
  await page.getByRole('button', { name: 'Manage fund' }).click()
  const settings = page.getByRole('dialog', { name: 'Draft fund' })
  await expect(settings.getByText('Choose people for Emergency')).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Add the standard teams (1 transaction)' })).toHaveCount(0)
})
