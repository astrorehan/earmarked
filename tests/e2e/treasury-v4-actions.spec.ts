import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { explorerPath, MAX_INT64, programURL, realms, shortenAddress, transactionLink, type HistoryPage, type PeriodReport, type ProgramStatus, type Reservation, type Workspace } from '../../lib/budget'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const clerk = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const officer = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer = 'g1vd3kxcmrvd3kxcmrvd3kxcmrvd3kxcmra2rlnw'
const payee = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const funder = 'g1vd3kxcmrvd3kxcmrvd3kxcmrvd3kxcmra2rlnw'
const treasury = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const dao = 'g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs'
const paths = realms('4')
const proof = 'd1'.repeat(32)
const receiptHash = 'ad'.repeat(32)
const expense: Reservation = {
  id: '1', lane: 'travel', recipient: payee, amount: '125', status: 'reserved', period: '0', deadline: '180',
  canExpire: false, paid: false,
}
const lane = {
  lane: 'travel', path: paths.reimbursements, registered: false, periodCap: '500', itemCap: '300', used: '0',
  address: treasury, canBreachFloor: false, pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
}
type Message = { caller: string; send: string; pkg_path: string; func: string; args: string[] }

function workspace() {
  return {
    height: '150', refund: null, activity: {} as Workspace['activity'],
    program: {
      id: '9', release: '4' as const, title: 'Travel budget', sponsor, status: 'draft' as ProgramStatus,
      asset: 'uother', assetSymbol: 'uother', assetDecimals: 0, govDelay: '0', pendingSponsor: '', pendingFloor: '0', pendingFloorETA: '0',
      startHeight: '0', issueEndHeight: '0', issueClosedHeight: '0', currentHeight: '150',
      periodBlocks: '300', maxHoldBlocks: '300', period: '0', activeReservations: '0', reserveFloor: '0', pruned: false,
      balance: { funded: '0', available: '0', reserved: '0', claimable: '0', paid: '0' },
      policies: {}, policyList: [] as (typeof lane)[],
    },
  }
}

async function stubWallet(page: Page, address: string, { connected = true } = {}) {
  await page.addInitScript(({ address, chainId, connected }) => {
    if (connected) sessionStorage.setItem('earmarked-wallet', 'connected')
    const provider = {
      address,
      AddEstablish: () => ({ status: 'success', data: null }),
      GetNetwork: () => ({ status: 'success', data: { chainId } }),
      GetAccount: () => ({ status: 'success', data: { chainId, address: provider.address } }),
      DoContract: async (tx: unknown) => {
        const response = await fetch('/wallet-fixture', { method: 'POST', body: JSON.stringify(tx) })
        return response.json()
      },
    }
    Object.assign(window, { adena: provider })
  }, { address, chainId: CHAIN_ID, connected })
}

function workspaceLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name, exact: true })
}

async function openTeamPolicy(page: Page, title: string) {
  await page.getByRole('button', { name: 'Choose a team', exact: true }).click()
  await workspaceLink(page, title).click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await page.getByRole('button', { name: 'Team rules' }).click()
  return page.getByRole('dialog', { name: title, exact: true })
}

async function openProgramSettings(page: Page) {
  await workspaceLink(page, 'Settings').click()
  await page.getByRole('button', { name: /^(Manage fund|Fund details)$/ }).click()
  return page.getByRole('dialog')
}

async function useWallet(page: Page, address: string) {
  await page.evaluate((address) => {
    const { adena } = window as unknown as { adena: { address: string } }
    adena.address = address
    window.dispatchEvent(new Event('focus'))
  }, address)
  await expect(page.getByRole('button', { name: shortenAddress(address), exact: true })).toBeVisible()
}

test('v4 governance controls cover ETA, cancellation, execution, and zero delay', async ({ page }) => {
  await stubWallet(page, sponsor)
  const current = workspace()
  let height = 150
  Object.assign(current.program, {
    status: 'active', govDelay: '10', reserveFloor: '100',
    policyList: [{ ...lane, registered: true, periodCap: '500', itemCap: '300' }],
  })
  const submitted: Message[] = []
  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    const policy = current.program.policyList[0]
    switch (call.func) {
      case 'QueueReserveFloor':
        current.program.pendingFloor = call.args[1]
        current.program.pendingFloorETA = String(height + 10)
        break
      case 'CancelPendingReserveFloor':
        current.program.pendingFloor = '0'
        current.program.pendingFloorETA = '0'
        break
      case 'ExecuteReserveFloor':
        current.program.reserveFloor = current.program.pendingFloor
        current.program.pendingFloor = '0'
        current.program.pendingFloorETA = '0'
        break
      case 'QueuePolicyCaps':
        policy.pendingPeriodCap = call.args[2]
        policy.pendingItemCap = call.args[3]
        policy.pendingCapsETA = String(height + 10)
        break
      case 'CancelPendingPolicyCaps':
        policy.pendingPeriodCap = '0'
        policy.pendingItemCap = '0'
        policy.pendingCapsETA = '0'
        break
      case 'ExecutePolicyCaps':
        policy.periodCap = policy.pendingPeriodCap
        policy.itemCap = policy.pendingItemCap
        policy.pendingPeriodCap = '0'
        policy.pendingItemCap = '0'
        policy.pendingCapsETA = '0'
        break
      case 'UpdateReserveFloor':
        current.program.reserveFloor = call.args[1]
        break
    }
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: String(height) } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (query.get('view') === 'check') {
      await route.fulfill({ json: {
        amount: query.get('amount') ?? '1', allowed: true, maxAllowed: '500', shortfall: '0', bindingConstraint: '',
        itemRoom: '300', periodRoom: '500', available: '0', poolRoom: '0', height: String(height), period: '0',
      } })
      return
    }
    current.height = String(height)
    await route.fulfill({ json: current })
  })
  const openSettings = () => openProgramSettings(page)
  const openTravel = () => openTeamPolicy(page, 'Travel')
  const sign = async () => {
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Review in Adena' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Transaction confirmed.')).toBeVisible()
  }

  await page.goto('/treasury?program=9&release=4')
  let dialog = await openSettings()
  await expect(dialog.getByRole('button', { name: 'Queue emergency reserve change' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Apply emergency reserve change' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Queue emergency reserve change' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Emergency reserve (uother)').fill('200')
  await sign()

  dialog = await openSettings()
  await expect(dialog).toContainText('Queued emergency reserve')
  await expect(dialog).toContainText('160')
  await dialog.getByRole('button', { name: 'Cancel emergency reserve change' }).click()
  await sign()

  dialog = await openSettings()
  await dialog.getByRole('button', { name: 'Queue emergency reserve change' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Emergency reserve (uother)').fill('250')
  await sign()
  height = 160
  await page.reload()
  dialog = await openSettings()
  await expect(dialog.getByRole('button', { name: 'Apply emergency reserve change' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Apply emergency reserve change' }).click()
  await sign()

  dialog = await openTravel()
  await expect(dialog).toContainText('of 500 uother')
  await dialog.getByRole('button', { name: 'Queue team budget change' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Budget per period (uother)').fill('900')
  await dialog.getByLabel('Limit per request (uother)').fill('800')
  await sign()
  dialog = await openTravel()
  await expect(dialog).toContainText('New budget per period')
  await expect(dialog).toContainText('900 uother')
  await expect(dialog.getByRole('button', { name: 'Apply team budget change' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Cancel team budget change' }).click()
  await sign()

  dialog = await openTravel()
  await dialog.getByRole('button', { name: 'Queue team budget change' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Budget per period (uother)').fill('950')
  await dialog.getByLabel('Limit per request (uother)').fill('850')
  await sign()
  height = 170
  await page.reload()
  dialog = await openTravel()
  await expect(dialog.getByRole('button', { name: 'Apply team budget change' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Apply team budget change' }).click()
  await sign()

  current.program.govDelay = '0'
  await page.reload()
  dialog = await openSettings()
  await expect(dialog.getByRole('button', { name: 'Change emergency reserve' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Queue emergency reserve change' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Change emergency reserve' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Emergency reserve (uother)').fill('300')
  await sign()
  dialog = await openTravel()
  await expect(dialog.getByRole('button', { name: 'Change team budget' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Queue team budget change' })).toHaveCount(0)
  expect(submitted.map(({ func }) => func)).toEqual([
    'QueueReserveFloor', 'CancelPendingReserveFloor', 'QueueReserveFloor', 'ExecuteReserveFloor',
    'QueuePolicyCaps', 'CancelPendingPolicyCaps', 'QueuePolicyCaps', 'ExecutePolicyCaps', 'UpdateReserveFloor',
  ])
})

test('v4 policy dialogs link to the selected registered lane on Onyx', async ({ page }) => {
  const current = workspace()
  const cases = [
    { name: 'security', title: 'Security', path: paths.maintenance, registered: true, suffix: '1/security' },
    { name: 'maintenance', title: 'Maintenance', path: paths.maintenance, registered: true, suffix: '1/maintenance' },
    { name: 'micro-grants', title: 'Micro Grants', path: 'gno.land/r/example/micro_grants/v1', registered: true, suffix: '1' },
    { name: 'staged', title: 'Staged', path: paths.maintenance, registered: false, suffix: '1' },
  ]
  Object.assign(current.program, {
    id: '1', policyList: cases.map(({ name, path, registered }) => ({ ...lane, lane: name, path, registered })),
  })
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    await route.fulfill({ json: view === 'policy' ? { kind: 'maintenance', submitter: clerk, reviewers: [officer] } : current })
  })

  await page.goto('/treasury?program=1&release=4')
  for (const { title, path, registered, suffix } of cases) {
    const dialog = await openTeamPolicy(page, title)
    if (registered) await expect(dialog.getByText('Requester', { exact: true })).toBeVisible()
    const link = dialog.getByRole('link')
    await expect(link).toHaveAttribute('href', explorerPath('4', path, suffix))
    await expect(link).toHaveAccessibleName(`View ${title} rules on Onyx`)
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
  }
})

test('v4 shared spending checks require a valid lane and amount', async ({ page, context }) => {
  const current = workspace()
  Object.assign(current.program, {
    status: 'active', policyList: [{ ...lane, registered: true }, { ...lane, lane: 'reimbursements', registered: true }],
  })
  const other = { ...current.program, id: '10', title: 'Another program' }
  const checks: string[] = []
  await page.clock.install()
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'check') {
      const amount = query.get('amount')!
      checks.push(`${query.get('program')}:${query.get('lane')}:${amount}`)
      await route.fulfill({ json: {
        amount, allowed: true, maxAllowed: '300000', shortfall: '0', bindingConstraint: '',
        itemRoom: '300000', periodRoom: '400000', available: '500000', poolRoom: '500000',
        height: current.height, period: current.program.period,
      } })
      return
    }
    if (query.get('view') === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (query.get('view') === 'directory') {
      await route.fulfill({ json: { programs: [other], next: null } })
      return
    }
    await route.fulfill({ json: query.get('program') === '10' ? { ...current, program: other } : current })
  })

  const path = '/treasury/check?program=9&release=4'
  const check = page.getByRole('region', { name: 'Live spending check' })
  const input = check.getByLabel('Proposed amount in uother')
  const picker = check.getByRole('combobox', { name: /^Team\b/ })
  const verdict = check.locator('.spend-result')
  const copy = check.getByRole('button', { name: 'Copy this check' })
  const expectBlocked = async () => {
    await page.clock.runFor(500)
    await expect(verdict).toHaveCount(0)
    await expect(copy).toHaveCount(0)
    expect(checks).toEqual([])
  }
  const expectChecked = async (selection: string) => {
    await expect(verdict).toContainText('Fits all three limits')
    expect(checks.splice(0)).toEqual([selection])
  }
  const copyTravelCheck = async (amount: string) => {
    await copy.click()
    await expect(check.getByText('Link copied.')).toBeVisible()
    const shared = await page.evaluate(() => navigator.clipboard.readText())
    expect(shared).toBe(new URL(`${path}&amount=${amount}&checkLane=travel`, page.url()).href)
    return shared
  }

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(`${path}&amount=125&checkLane=missing`)
  await expect(check.getByRole('status')).toHaveText('Team “missing” is unavailable. Choose an existing team.')
  await expect(input).toHaveValue('125')
  await expect(picker).toHaveValue('')
  await expectBlocked()
  await picker.selectOption('travel')
  await expectChecked('9:travel:125')
  await copyTravelCheck('125')

  for (const ambiguous of ['amount=125&amount=250&checkLane=travel', 'amount=125&checkLane=travel&checkLane=reimbursements']) {
    await page.goto(`${path}&${ambiguous}`)
    await expect(check.getByRole('status')).toBeVisible()
    await expectBlocked()
  }

  for (const invalid of ['0', (MAX_INT64 + 1n).toString(), 'invalid', '']) {
    await page.goto(`${path}&amount=${invalid}&checkLane=travel`)
    await expect(check.getByText(/^Enter a positive whole amount in uother/)).toBeVisible()
    await expect(input).toHaveValue(invalid)
    await expect(picker).toHaveValue('travel')
    await expectBlocked()
  }
  await input.fill('100')
  await expectChecked('9:travel:100')
  const shared = await copyTravelCheck('100')
  await page.goto(shared)
  await expect(input).toHaveValue('100')
  await expectChecked('9:travel:100')
  await input.fill('0')
  await expectBlocked()

  await page.goto(`${path}&amount=null`)
  await expect(input).toHaveValue('null')
  await expectBlocked()
  await page.evaluate((path) => window.history.replaceState(null, '', path), path)
  await expect(input).toHaveValue('200000')
  await expect(picker).toHaveValue('reimbursements')
  await expectChecked('9:reimbursements:200000')

  await page.goto(`${path}&checkLane=missing`)
  await expect(picker).toHaveValue('')
  await expectBlocked()
  await page.getByRole('button', { name: 'Switch fund. Open: Travel budget' }).click()
  await page.getByRole('dialog', { name: 'Switch fund' }).getByRole('button', { name: /Another program/ }).click()
  await expect(page).toHaveURL('/treasury/check?program=10&release=4')
  await expectChecked('10:reimbursements:200000')
})

test('v4 spending check, ledger and cap rows use the program asset', async ({ page }) => {
  const current = workspace()
  Object.assign(current.program, {
    status: 'active', reserveFloor: '1200', policyList: [
      { ...lane, registered: true, itemCap: '100', periodCap: '1500' },
    ],
  })
  Object.assign(current.program.balance, { funded: '2000', available: '2000' })
  const checks: string[] = []
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (view === 'period') {
      await route.fulfill({ json: {
        period: '0', currentPeriod: '0', startHeight: '150', endHeight: '450', status: 'empty',
        lanes: [{ lane: 'travel', used: '0', periodCap: '1500', capBasis: 'applied' }],
      } satisfies PeriodReport })
      return
    }
    if (view === 'check') {
      const amount = query.get('amount')!
      checks.push(amount)
      const allowed = amount === '100'
      await route.fulfill({ json: {
        amount, allowed, maxAllowed: '100', shortfall: allowed ? '0' : '25',
        bindingConstraint: allowed ? '' : 'item_cap',
        itemRoom: '100', periodRoom: '1500', available: '2000', poolRoom: '800',
        height: current.height, period: current.program.period,
      } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury?program=9&release=4&amount=125&checkLane=travel')
  const check = page.getByRole('region', { name: 'Live spending check' })
  const input = check.getByRole('spinbutton', { name: 'Proposed amount in uother' })
  const verdict = check.getByRole('status').filter({ has: page.locator('.spend-value') })
  const limits = check.locator('.spend-limits dd:not(.spend-meter)')
  const itemMeter = check.getByRole('progressbar', { name: 'Proposed amount against limit per request' })
  const balance = page.getByRole('region', { name: 'Fund balance' })
  const policies = page.getByRole('region', { name: 'Teams' })
  await expect(input).toHaveValue('125')
  await expect(verdict).toContainText('Short by 25 uother')
  await expect(verdict).toContainText('125 uother')
  await expect(verdict).toContainText('Largest amount within the limits is 100 uother.')
  await expect(limits).toHaveText(['100 uother', '1,500 uother', '2,000 uother', '800 uother'])
  await expect(itemMeter).toHaveAttribute('aria-valuetext', '125 of 100 uother, over limit')
  await expect(check).not.toContainText(/ugnot|GNOT/i)

  await input.fill('100')
  await expect(verdict).toContainText('Fits all four limits')
  await expect(verdict).toContainText('100 uother')
  await expect(itemMeter).toHaveAttribute('aria-valuetext', '100 of 100 uother')
  await expect(check).not.toContainText(/ugnot|GNOT/i)
  // The page answers first, and Onyx is asked to confirm once the typing stops.
  await expect.poll(() => checks).toEqual(['125', '100'])

  await page.getByRole('button', { name: /^(This period|Past periods)/ }).click()
  const period = page.getByRole('dialog', { name: 'Spending by period' })
  await expect(period.getByText('0 uother', { exact: true })).toBeVisible()
  await expect(period.getByText('of 1,500 uother', { exact: true })).toBeVisible()
  await expect(period).not.toContainText(/ugnot|GNOT/i)
  await page.keyboard.press('Escape')

  await workspaceLink(page, 'Overview').click()
  await expect(balance.locator('.ledger-balances dd')).toHaveText(['2,000 uother', '2,000 uother'])
  await expect(balance.locator('.allocation-legend dd')).toHaveText(['800 uother', '1,200 uother', '0 uother', '0 uother', '0 uother'])
  await expect(policies).toContainText('0 of 1,500 uother used')
  await expect(balance).not.toContainText(/ugnot|GNOT/i)
  await expect(policies).not.toContainText(/ugnot|GNOT/i)

  Object.assign(current.program, { asset: undefined, assetSymbol: undefined, assetDecimals: undefined, reserveFloor: '2100' })
  await page.goto('/treasury/check?program=9&release=4&amount=125&checkLane=travel')
  await expect(check.getByRole('spinbutton', { name: 'Proposed amount in unknown asset units' })).toHaveValue('125')
  await expect(verdict).toContainText('Short by 25 unknown asset units')
  await expect(check).not.toContainText(/ugnot|GNOT|uother/i)
  await page.goto('/treasury?program=9&release=4')
  await expect(balance.locator('.ledger-balances dd')).toHaveText(['2,000 unknown asset units', '2,000 unknown asset units'])
  await expect(balance).toContainText('Emergency reserve target 2,100 unknown asset units')
  await expect(policies).toContainText('0 of 1,500 unknown asset units used')
  await expect(balance).not.toContainText(/ugnot|GNOT|uother/i)
  await expect(policies).not.toContainText(/ugnot|GNOT|uother/i)

  current.program.asset = 'ugnot'
  await page.reload()
  await expect(balance.locator('.ledger-available').getByText('0.002 GNOT', { exact: true })).toBeVisible()
  // ugnot stays out of sight and is kept for the curious in the amount's tooltip.
  await expect(balance.locator('.ledger-available [title="2,000 ugnot"]')).toBeVisible()
})

test('v4 wallet follows a non-ugnot budget from creation to withdrawal and receipt', async ({ page }) => {
  await stubWallet(page, sponsor)
  const current = workspace()
  const submitted: Message[] = []
  let item = { ...expense }
  const largeAmount = MAX_INT64.toString()
  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    switch (call.func) {
      case 'AddPolicy':
        current.program.policyList = [{ ...lane }]
        break
      case 'Configure':
        current.program.policyList = [{ ...lane, registered: true }]
        break
      case 'Open':
        Object.assign(current.program, { status: 'active', startHeight: '150', issueEndHeight: '1950' })
        Object.assign(current.program.balance, { funded: '600', available: '600' })
        break
      case 'Fund':
        Object.assign(current.program.balance, { funded: '750', available: '750' })
        break
      case 'SubmitExpense':
        current.program.activeReservations = '1'
        current.activity.travel = { items: [item], next: null }
        Object.assign(current.program.balance, { available: '625', reserved: '125' })
        break
      case 'Decide':
        current.program.activeReservations = '0'
        item = { ...item, status: 'approved' }
        current.activity.travel.items = [item]
        Object.assign(current.program.balance, { reserved: '0', claimable: '125' })
        break
      case 'Withdraw':
        item = { ...item, paid: true }
        current.activity.travel.items = [item]
        Object.assign(current.program.balance, { claimable: '0', paid: '125' })
        break
    }
    const Events = call.func === 'CreateProgram'
      ? [{ type: 'ProgramCreated', pkg_path: paths.treasury, attrs: [{ key: 'program', value: '9' }] }]
      : []
    const hash = call.func === 'Withdraw' ? receiptHash : submitted.length.toString(16).padStart(64, '0')
    await route.fulfill({ json: { status: 'success', data: { hash, deliver_tx: { ResponseBase: { Events } } } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'proof') {
      const hash = query.get('hash')!
      const transfers = hash === receiptHash ? [{ source: 'bank', amount: '125', denom: 'uother', sender: treasury, recipient: payee }]
        : [{ source: 'ledger', amount: '125', sender: treasury, recipient: payee }]
      await route.fulfill({ json: { hash, height: '160', status: 'success', rawRpcUrl: transactionLink(hash, '4'), events: [], transfers } })
      return
    }
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (view === 'item') {
      await route.fulfill({ json: { evidence: proof, votes: [item.status === 'reserved' ? '' : 'approved'], reservation: item } })
      return
    }
    if (view === 'history') {
      await route.fulfill({ json: {
        indexedHeight: 160, next: null, transactions: item.paid ? [
          { hash: receiptHash, height: 160, index: 0, events: [
            { type: 'Withdrawn', lane: item.lane, item: item.id, amount: item.amount, actor: item.recipient },
          ] },
          { hash: 'ac'.repeat(32), height: 149, index: 0, events: [
            { type: 'ReserveFloorUpdated', amount: largeAmount },
          ] },
        ] : [],
      } satisfies HistoryPage })
      return
    }
    if (view === 'adapter') { await route.fulfill({ json: { valid: true } }); return }
    if (view === 'activity') { await route.fulfill({ json: current.activity.travel ?? { items: [], next: null } }); return }
    await route.fulfill({ json: query.get('program') === '9' ? current : {
      ...current, program: { ...current.program, id: '1', status: 'closed', title: 'Previous program' },
    } })
  })

  await page.goto('/treasury?program=1&release=4')
  const dialog = page.getByRole('dialog')
  const sign = async () => {
    await dialog.getByRole('button', { name: 'Review in Adena' }).click()
    await expect(dialog).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Create a fund' }).click()
  await dialog.getByRole('button', { name: 'Fill sample settings' }).click()
  await dialog.getByLabel('Fund name').fill('Travel budget')
  await dialog.getByLabel('Currency (bank denom or grc20:key)').fill('uother')
  await dialog.getByLabel('Emergency reserve (asset units)').fill('0')
  await sign()
  await page.getByRole('button', { name: 'Open fund #9' }).click()
  await page.getByRole('button', { name: 'Add a team' }).click()
  await dialog.getByRole('button', { name: 'Reimbursements · Finance approver decides' }).click()
  await dialog.getByLabel('Team name').fill('travel')
  await dialog.getByLabel('Budget per period (uother)').fill('500')
  await dialog.getByLabel('Limit per request (uother)').fill('300')
  await sign()
  await page.getByRole('button', { name: 'Set up Travel', exact: true }).click()
  await dialog.getByRole('button', { name: 'Choose the people' }).click()
  await dialog.getByLabel('Requester address').fill(clerk)
  await dialog.getByLabel('Finance approver address').fill(officer)
  await sign()

  await useWallet(page, payee)
  await expect(page.getByRole('button', { name: 'Add money and open' })).toHaveCount(0)
  await useWallet(page, sponsor)
  await page.getByRole('button', { name: 'Add money and open' }).click()
  await dialog.getByLabel('Amount (uother)').fill('600')
  await dialog.getByText('Copy gnokey CLI command').click()
  await expect(dialog.locator('.cli-disclosure code')).toContainText('-send 600uother')
  await sign()

  await useWallet(page, payee)
  await page.getByRole('button', { name: 'Add money', exact: true }).click()
  await expect(dialog).toContainText('Add uother to Fund #9. It joins the shared pot')
  await expect(dialog).toContainText(`goes to the treasurer, ${sponsor}.`)
  await expect(dialog).toContainText('It joins the shared pot and cannot be taken back.')
  await expect(dialog).toContainText('Whatever is left when the fund closes goes to the treasurer')
  await dialog.getByLabel('Amount (uother)').fill('150')
  await sign()

  await useWallet(page, clerk)
  await page.getByRole('button', { name: 'Choose a team', exact: true }).click()
  await workspaceLink(page, 'Travel').click()
  await page.getByRole('button', { name: 'New expense' }).click()
  await dialog.getByLabel('Payee address').fill(payee)
  await dialog.getByLabel('Amount (uother)').fill('125')
  await dialog.getByLabel('Time to decide (blocks)', { exact: true }).fill('30')
  await dialog.getByRole('button', { name: 'Type the fingerprint instead' }).click()
  await dialog.getByLabel('Receipt fingerprint').fill(proof)
  await sign()
  const expenseRow = page.getByRole('button', { name: /Expense #1/ })
  await expect(expenseRow.getByText('125 uother', { exact: true })).toBeVisible()
  await expect(expenseRow).not.toContainText(/ugnot|GNOT/i)
  await expenseRow.click()
  await expect(dialog.getByText('125 uother', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)

  await useWallet(page, officer)
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click()
  await dialog.getByRole('button', { name: 'I checked the receipt elsewhere' }).click()
  await dialog.getByLabel('Fingerprint checked outside this app').fill(proof)
  await sign()

  await page.getByRole('button', { name: /Expense #1/ }).click()
  await expect(dialog.getByRole('button', { name: 'Collect payment' })).toHaveCount(0)
  await useWallet(page, payee)
  await dialog.getByRole('button', { name: 'Collect payment' }).click()
  await expect(dialog.getByText(/Send 125 uother to the payee/)).toBeVisible()
  await sign()
  await page.getByRole('link', { name: 'Inspect transaction receipt' }).first().click()
  await expect(dialog.getByText('125 uother', { exact: true })).toHaveCount(1)
  await expect(dialog.getByText('Bank transfer', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(expenseRow).toContainText('Paid')
  await expect(expenseRow.getByText('125 uother', { exact: true })).toBeVisible()
  await workspaceLink(page, 'Transactions').click()
  const history = page.locator('.history-list')
  const withdrawal = history.locator('.history-event').filter({ hasText: 'Payment collected' })
  await expect(withdrawal.getByText('125 uother', { exact: true })).toBeVisible()
  await expect(history).not.toContainText(/ugnot|GNOT/i)
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download page CSV' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('earmarked-v4-9.csv')
  expect((await readFile(await download.path(), 'utf8')).split('\r\n')).toEqual([
    'block,tx_hash,event,lane,item,amount_raw,program_asset,origin_period,actor,decision',
    `"160","${receiptHash}","Withdrawn","travel","1","125","uother","","${payee}",""`,
    `"149","${'ac'.repeat(32)}","ReserveFloorUpdated","","","${largeAmount}","uother","","",""`,
  ])
  expect(submitted.map(({ caller, func, send, pkg_path, args }) => [caller, func, send, pkg_path, args])).toEqual([
    [sponsor, 'CreateProgram', '', paths.treasury, ['Travel budget', 'uother', '0', '300', '1800', '300', '0']],
    [sponsor, 'AddPolicy', '', paths.treasury, ['9', 'travel', paths.reimbursements, '500', '300', 'false']],
    [sponsor, 'Configure', '', paths.reimbursements, ['9', 'travel', clerk, officer]],
    [sponsor, 'Open', '600uother', paths.treasury, ['9']],
    [payee, 'Fund', '150uother', paths.treasury, ['9']],
    [clerk, 'SubmitExpense', '', paths.reimbursements, ['9', 'travel', payee, '125', '30', proof, '']],
    [officer, 'Decide', '', paths.reimbursements, ['9', 'travel', '1', proof, 'true']],
    [payee, 'Withdraw', '', paths.treasury, ['9', 'travel', '1']],
  ])
})

test('v4 links DAO sponsor actions and blocks v5 finance review by the original clerk', async ({ page }) => {
  await stubWallet(page, clerk)
  const current = workspace()
  const policy = { ...lane, registered: true, path: paths.reimbursements.replace(/\/v4$/, '/v5') }
  Object.assign(current.program, { sponsor: dao, status: 'active', activeReservations: '1', policyList: [policy] })
  current.activity.travel = { items: [expense], next: null }
  let currentOfficer = clerk
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    await route.fulfill({ json: view === 'policy' ? { kind: 'reimbursements', submitter: sponsor, reviewers: [currentOfficer] }
      : view === 'item' ? { evidence: proof, votes: [''], submittedBy: clerk, reservation: expense }
      : current })
  })

  await page.goto('/treasury?program=9&release=4')
  await expect(page.getByText('DAO treasurer', { exact: true })).toBeVisible()
  const settings = await openProgramSettings(page)
  await expect(settings.getByRole('link', { name: 'View the DAO realm' })).toHaveAttribute('href', /\/dao_sponsor\/v1$/)
  await expect(settings.getByRole('button', { name: 'Stop new requests' })).toHaveCount(0)
  await expect(settings.getByRole('button', { name: 'Add money', exact: true })).toBeVisible()
  await settings.getByRole('button', { name: 'Close dialog' }).click()
  await workspaceLink(page, 'Requests').click()
  await page.getByRole('button', { name: /Expense #1/ }).click()
  const item = page.getByRole('dialog', { name: 'Expense #1' })
  await expect(item.getByText('Finance approver · ' + shortenAddress(clerk) + ' · You')).toBeVisible()
  await expect(item.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)

  currentOfficer = officer
  await page.reload()
  await useWallet(page, officer)
  await expect(item.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
})

test('v4 previews and signs approval before a token top-up', async ({ page }) => {
  await stubWallet(page, payee)
  const current = workspace()
  const asset = 'grc20:credits'
  const tokenRealm = 'gno.land/r/example/credits/v1'
  Object.assign(current.program, { status: 'active', asset, assetSymbol: 'CRED', assetDecimals: 2 })
  Object.assign(current.program.balance, { funded: '125', available: '125' })
  const submitted: Message[][] = []
  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages.map(({ value }) => value))
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: '150' } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'token-funding') {
      expect(Object.fromEntries(query)).toEqual({ view: 'token-funding', release: '4', program: '9', address: payee })
      await route.fulfill({ json: { asset, tokenRealm, approvalMethod: 'Allow', allowance: '0', spender: treasury } })
      return
    }
    await route.fulfill({ json: current })
  })
  await page.goto('/treasury?program=9&release=4')
  await expect(page.getByRole('region', { name: 'Fund balance' }).locator('.ledger-balances dd')).toHaveText([
    '125 grc20:credits', '125 grc20:credits',
  ])
  await page.getByRole('button', { name: 'Add money', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(`Add ${asset} to Fund #9. It joins the shared pot`)
  await expect(dialog).toContainText(`goes to the treasurer, ${sponsor}.`)
  await expect(dialog).toContainText('It joins the shared pot and cannot be taken back.')
  await expect(dialog).toContainText('Whatever is left when the fund closes goes to the treasurer')
  await expect(dialog).toContainText('Adena will include an approval if this funding needs more allowance.')
  await dialog.getByLabel('Amount (grc20:credits)').fill('125')
  await dialog.getByText('Copy gnokey CLI command').click()
  const command = dialog.locator('.cli-disclosure code')
  await expect(command).toContainText(`-func Allow -args ${treasury} -args 125`)
  await expect(command).toContainText('-func FundToken -args 9 -args 125')
  await expect(command).not.toContainText(' -send ')
  await dialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()
  expect(submitted).toHaveLength(1)
  expect(submitted[0].map(({ caller, send, func, pkg_path, args }) => [caller, send, func, pkg_path, args])).toEqual([
    [payee, '', 'Allow', tokenRealm, [treasury, '125']],
    [payee, '', 'FundToken', paths.treasury, ['9', '125']],
  ])
})

test('legacy active programs keep sponsor-only top-ups and program-level policy links', async ({ page }) => {
  const current = workspace() as Workspace
  Object.assign(current.program, {
    status: 'active', asset: undefined, assetSymbol: undefined, assetDecimals: undefined,
  })
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (view === 'activity') {
      await route.fulfill({ json: { items: [], next: null } })
      return
    }
    await route.fulfill({ json: current })
  })

  const preview = page.getByRole('region', { name: 'Who can do what' })
  const topUp = preview.getByRole('listitem').filter({ hasText: 'Add money to the fund' })
  const role = preview.getByLabel('View as')
  for (const release of ['1', '2', '3'] as const) {
    current.program.release = release
    const path = realms(release).reimbursements
    current.program.policyList = [{ ...lane, lane: 'reimbursements', path, registered: true }]
    await page.goto(`/treasury?program=9&release=${release}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Travel budget' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add money', exact: true })).toHaveCount(0)
    await page.goto(`/treasury/members?program=9&release=${release}`)
    await expect(topUp).toContainText('Only the treasurer can add money to older funds.')
    await role.selectOption('sponsor')
    await expect(topUp).toHaveAttribute('data-assigned', 'true')
    await expect(topUp).toHaveAttribute('data-ready', 'true')
    const dialog = await openTeamPolicy(page, 'Reimbursements')
    await expect(dialog.getByRole('link', { name: 'View Reimbursements rules on Onyx', exact: true })).toHaveAttribute('href', explorerPath('4', path, '9'))
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
  }
})

test('the role preview requires a represented signer for active v4 top-ups', async ({ page }) => {
  const current = workspace()
  Object.assign(current.program, { status: 'active', activeReservations: '1', policyList: [{ ...lane, registered: true }] })
  current.activity.travel = { items: [expense], next: null }
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    if (view === 'activity') {
      await route.fulfill({ json: { items: [], next: null } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/members?program=9&release=4')
  const preview = page.getByRole('region', { name: 'Who can do what' })
  const topUp = preview.getByRole('listitem').filter({ hasText: 'Add money to the fund' })
  const role = preview.getByLabel('View as')
  await expect(topUp).toBeVisible()
  await expect(topUp).not.toHaveAttribute('data-assigned')
  await expect(topUp).not.toHaveAttribute('data-ready')
  await expect(topUp).toContainText('Connect a wallet to add money to this fund.')

  await role.selectOption('recipient')
  await expect(preview.getByText(shortenAddress(payee))).toBeVisible()
  await expect(topUp).toHaveAttribute('data-assigned', 'true')
  await expect(topUp).toHaveAttribute('data-ready', 'true')
  await expect(topUp).toContainText('Anyone with a wallet can add money to an open fund.')

  await role.selectOption('sponsor')
  await expect(topUp).toHaveAttribute('data-assigned', 'true')
  await expect(topUp).toHaveAttribute('data-ready', 'true')
})

test('a wallet outside the program roles is assigned and ready for v4 top-up after connecting', async ({ page }) => {
  await stubWallet(page, funder, { connected: false })
  const current = workspace()
  Object.assign(current.program, { status: 'active', activeReservations: '1', policyList: [{ ...lane, registered: true }] })
  current.activity.travel = { items: [expense], next: null }
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/members?program=9&release=4')
  const preview = page.getByRole('region', { name: 'Who can do what' })
  const topUp = preview.getByRole('listitem').filter({ hasText: 'Add money to the fund' })
  await expect(preview.getByLabel('View as')).toHaveValue('observer')
  await expect(topUp).not.toHaveAttribute('data-assigned')
  await expect(topUp).not.toHaveAttribute('data-ready')

  await page.getByRole('button', { name: 'Connect Adena wallet', exact: true }).click()
  await page.getByRole('button', { name: 'Connect Adena', exact: true }).click()
  await expect(page.getByRole('button', { name: shortenAddress(funder), exact: true })).toBeVisible()
  await expect(preview.getByText('Connected wallet', { exact: true })).toBeVisible()
  await expect(preview.getByLabel('View as')).toHaveCount(0)
  await expect(topUp).toHaveAttribute('data-assigned', 'true')
  await expect(topUp).toHaveAttribute('data-ready', 'true')
  await expect(topUp.getByText('Assigned', { exact: true })).toBeVisible()
  await expect(preview.getByRole('status')).toHaveText('1 ready to do')
  await workspaceLink(page, 'Overview').click()
  await page.getByRole('button', { name: 'Add money', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Add money', exact: true })).toBeVisible()
})

test('connected role previews keep the assigned action and its destination', async ({ page }) => {
  await stubWallet(page, reviewer)
  const current = workspace()
  const maintenanceItem: Reservation = { ...expense, lane: 'maintenance', id: '1' }
  const reimbursementItem: Reservation = { ...expense, lane: 'travel', id: '2' }
  Object.assign(current.program, {
    status: 'active',
    activeReservations: '1',
    policyList: [
      { ...lane, lane: 'maintenance', path: paths.maintenance, registered: true },
      { ...lane, lane: 'travel', path: paths.reimbursements, registered: true },
    ],
  })
  current.activity.maintenance = { items: [maintenanceItem], next: null }
  current.activity.travel = { items: [reimbursementItem], next: null }
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'policy') {
      await route.fulfill({ json: query.get('lane') === 'maintenance'
        ? { kind: 'maintenance', submitter: clerk, reviewers: [reviewer] }
        : { kind: 'reimbursements', submitter: clerk, reviewers: [officer] } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/members?program=9&release=4')
  const preview = page.getByRole('region', { name: 'Who can do what' })
  const vote = preview.getByRole('listitem').filter({ hasText: 'Approve a milestone' })
  await expect(preview).toContainText('Your roles: Approver 1')
  await expect(vote).toHaveAttribute('data-assigned', 'true')
  await expect(vote).toHaveAttribute('data-ready', 'true')
  await expect(vote).toHaveAttribute('data-primary', 'true')
  await expect(vote.getByRole('link', { name: 'Open Milestone #1' })).toHaveAttribute('href', programURL('4', '9', maintenanceItem).replace('/treasury?', '/treasury/members?'))

  await useWallet(page, officer)
  const decide = preview.getByRole('listitem').filter({ hasText: 'Approve or reject an expense' })
  await expect(preview).toContainText('Your roles: Finance approver')
  await expect(decide).toHaveAttribute('data-assigned', 'true')
  await expect(decide).toHaveAttribute('data-ready', 'true')
  await expect(decide).toHaveAttribute('data-primary', 'true')
  await expect(decide.getByRole('link', { name: 'Open Expense #2' })).toHaveAttribute('href', programURL('4', '9', reimbursementItem).replace('/treasury?', '/treasury/members?'))

  reimbursementItem.status = 'approved'
  current.activity.travel = { items: [reimbursementItem], next: null }
  await page.reload()
  await useWallet(page, payee)
  const withdraw = preview.getByRole('listitem').filter({ hasText: 'Collect payment' })
  await expect(preview).toContainText('Your roles: Payee')
  await expect(withdraw).toHaveAttribute('data-ready', 'true')
  await expect(withdraw).toHaveAttribute('data-primary', 'true')
  await expect(withdraw.getByRole('link', { name: 'Open Expense #2' })).toHaveAttribute('href', programURL('4', '9', reimbursementItem).replace('/treasury?', '/treasury/members?'))

  await useWallet(page, sponsor)
  const topUp = preview.getByRole('listitem').filter({ hasText: 'Add money to the fund' })
  await expect(preview).toContainText('Your roles: Treasurer')
  await expect(topUp).toHaveAttribute('data-assigned', 'true')
  await expect(topUp).toHaveAttribute('data-ready', 'true')
  await expect(topUp).toHaveAttribute('data-primary', 'true')
})
