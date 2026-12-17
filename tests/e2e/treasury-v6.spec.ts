import { expect, test, type Page } from '@playwright/test'
import {
  realms,
  shortenAddress,
  type Bucket,
  type DepositView,
  type Directory,
  type DonorReceipt,
  type ItemDetails,
  type LanePolicy,
  type PolicyDetails,
  type Reservation,
  type SpendCheckResult,
  type StipendSchedule,
  type Workspace,
} from '../../lib/budget'
import { depositAddress, depositSubpath, packageAddress } from '../../lib/deposit'
import { buildSignUrl } from '../../lib/sign-link'
import { NETWORKS } from '../../lib/network'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL } from '../../components/landing/live-program'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const reviewer1 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const reviewer2 = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const applicant = 'g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5'
const outsider = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const paths = realms('6')
const commitment = 'c6'.repeat(32)
const receiptHash = 'ef'.repeat(32)

type Message = { caller: string; send: string; pkg_path: string; func: string; args: string[] }

function makeBucket(earmark: string, available: string, contributed = available, donors = 1, redeemable = false): Bucket {
  return {
    earmark,
    balance: { funded: contributed, available, reserved: '0', claimable: '0', paid: '0' },
    contributed,
    donors,
    refunded: '0',
    lapsed: '0',
    redeemable,
  }
}

function v6Workspace(): {
  workspace: Workspace
  roles: PolicyDetails
  itemDetails: ItemDetails & { reservation: Reservation }
} {
  const grantsPolicy: LanePolicy = {
    lane: 'grants',
    path: paths.openGrants,
    address: packageAddress(paths.openGrants),
    registered: true,
    periodCap: '500000',
    itemCap: '250000',
    canBreachFloor: false,
    used: '100000',
    pendingPeriodCap: '0',
    pendingItemCap: '0',
    pendingCapsETA: '0',
    frozen: false,
    pendingUnfreezeETA: '0',
    retired: false,
    earmark: makeBucket('grants', '300000', '400000', 2, false),
  }
  const application: Reservation = {
    id: '1',
    lane: 'grants',
    recipient: applicant,
    amount: '100000',
    status: 'reserved',
    period: '0',
    deadline: '1800400',
    memo: 'Onyx micro-grant widget',
    canExpire: false,
    paid: false,
    requested: '100000',
    fromEarmark: '100000',
    fromGeneral: '0',
  }
  const workspace: Workspace = {
    height: '1800100',
    refund: null,
    program: {
      id: '6',
      release: '6',
      title: 'Release 6 Open Grants Fund',
      sponsor,
      status: 'active',
      asset: 'ugnot',
      assetSymbol: 'GNOT',
      assetDecimals: 6,
      govDelay: '20',
      reserveFloor: '100000',
      pendingFloor: '0',
      pendingFloorETA: '0',
      startHeight: '1800000',
      issueEndHeight: '1810000',
      issueClosedHeight: '0',
      periodBlocks: '500',
      maxHoldBlocks: '400',
      period: '0',
      activeReservations: '1',
      pruned: false,
      balance: { funded: '1000000', available: '700000', reserved: '100000', claimable: '0', paid: '200000' },
      policies: { grants: grantsPolicy },
      policyList: [grantsPolicy],
      general: makeBucket('', '400000', '600000', 1, false),
      pendingPolicies: [],
      unpaidClaims: '0',
    },
    activity: {
      grants: { items: [application], next: null },
    },
  }
  const roles: PolicyDetails = {
    kind: 'open_grants',
    submitter: '',
    reviewers: [reviewer1, reviewer2],
    quorum: 2,
    maxOpen: 10,
    maxHoldBlocks: '300',
    openApplications: ['1'],
  }
  const itemDetails: ItemDetails & { reservation: Reservation } = {
    evidence: commitment,
    applicant,
    votes: ['approved', ''],
    voters: [reviewer1, ''],
    amounts: ['80000', '0'],
    reasons: ['Phase 1 scope', ''],
    reservation: application,
  }
  return { workspace, roles, itemDetails }
}

async function stubWallet(page: Page, address: string) {
  await page.addInitScript(({ address, chainId }) => {
    sessionStorage.setItem('earmarked-wallet', 'connected')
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
  }, { address, chainId: CHAIN_ID })
}

async function useWallet(page: Page, address: string) {
  await page.evaluate((next) => {
    const { adena } = window as unknown as { adena: { address: string } }
    adena.address = next
    window.dispatchEvent(new Event('focus'))
  }, address)
  await expect(page.getByRole('button', { name: shortenAddress(address), exact: true })).toBeVisible()
}

test('Treasury Map on mobile connects earmarks, checks amounts on Onyx and opens requests', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { workspace, roles, itemDetails } = v6Workspace()
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'donors') {
      const earmark = query.get('earmark')
      return route.fulfill({ json: { earmark, next: null, donors: [{ donor: earmark ? outsider : sponsor, contributed: earmark ? '400000' : '600000', redeemed: '0' }] } })
    }
    if (view === 'item') return route.fulfill({ json: itemDetails })
    if (view === 'check') {
      expect(query.get('lane')).toBe('grants')
      const amount = query.get('amount')!
      const allowed = amount === '50000'
      const result: SpendCheckResult = {
        amount, allowed, maxAllowed: '250000', bindingConstraint: allowed ? '' : 'item_cap',
        shortfall: allowed ? '0' : '50000', itemRoom: '250000', periodRoom: '400000', poolRoom: '600000',
      }
      return route.fulfill({ json: result })
    }
    return route.fulfill({ json: { ...workspace, roles: { grants: roles } } })
  })
  await page.goto('/treasury/map?program=6&release=6')
  const graph = page.getByRole('group', { name: 'Treasury network' })
  const panel = page.getByLabel('Map details')
  await graph.getByRole('button', { name: /^Donor/ }).click()
  await expect(panel).toContainText('Earmarked 0.40 GNOT')
  await expect(panel.getByRole('link', { name: 'Donor receipt' })).toHaveAttribute('href', `/treasury/members?program=6&release=6&by=donors&donor=${outsider}`)
  await graph.getByRole('button', { name: 'Grants', exact: true }).click()
  await panel.getByLabel('Amount in GNOT').fill('0.3')
  await expect(panel).toContainText('Exceeds the limit per request.')
  await expect(graph.locator('[data-wire="team"]')).toHaveAttribute('data-focus', 'blocked')
  await panel.getByLabel('Amount in GNOT').fill('0.05')
  await expect(panel).toContainText('Onyx · Fits')
  await expect(graph.locator('[data-wire="team"]')).toHaveAttribute('data-focus', 'allowed')
  await panel.getByRole('button', { name: /Grants #1/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Phase 1 scope')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('v6 open_grants team renders committee metadata, lets reviewer partially approve, and lets any user apply', async ({ page }) => {
  await stubWallet(page, reviewer2)
  const { workspace, roles, itemDetails } = v6Workspace()
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages[0].value)
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: workspace.height } } })
  })

  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'item') {
      await route.fulfill({ json: itemDetails })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: query.get('donor') ?? reviewer2, stakes: [] } satisfies DonorReceipt })
      return
    }
    if (view === 'donors') {
      await route.fulfill({ json: { donors: [], next: null } })
      return
    }
    await route.fulfill({ json: workspace })
  })

  // Open the open_grants team page
  await page.goto('/treasury/teams/grants?program=6&release=6')
  await expect(page.getByRole('heading', { name: 'Grants', exact: true })).toBeVisible()
  await expect(page.getByText('Anyone applies', { exact: true })).toBeVisible()
  await expect(page.getByText('Onyx micro-grant widget')).toBeVisible()

  // Open Application #1 details: see applicant, reviewer 1's partial amount & reason, and ApprovePartial button
  await page.getByText('Onyx micro-grant widget').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Phase 1 scope')
  await expect(dialog).toContainText('0.08 GNOT')
  await expect(dialog.getByRole('button', { name: 'Approve partial' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Close' }).click()

  // Switch to an outsider (not a configured role) and verify they can still click Apply for a grant
  await useWallet(page, outsider)
  await expect(page.getByRole('button', { name: 'Apply for a grant' })).toBeVisible()
})

test('v6 donors page renders derived deposit addresses, live GetDeposit state, and signs Sweep and Return', async ({ page }) => {
  await stubWallet(page, outsider)
  const { workspace, roles } = v6Workspace()
  const submitted: Message[] = []
  const grantsDepositAddr = depositAddress('6', 'grants', outsider, '6')
  const generalDepositAddr = depositAddress('6', '', outsider, '6')

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages[0].value)
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: workspace.height } } })
  })

  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'deposit') {
      const earmark = query.get('earmark') ?? ''
      const refundTo = query.get('address') ?? outsider
      const viewData: DepositView = earmark === 'grants'
        ? {
            address: depositAddress('6', 'grants', refundTo, '6'),
            subpath: depositSubpath('6', 'grants', refundTo),
            asset: 'ugnot',
            waiting: '250000',
            state: 'fund',
            reason: '',
            contributed: '150000',
            redeemed: '0',
            redeemable: true,
          }
        : {
            address: depositAddress('6', '', refundTo, '6'),
            subpath: depositSubpath('6', '', refundTo),
            asset: 'ugnot',
            waiting: '0',
            state: 'fund',
            reason: '',
            contributed: '0',
            redeemed: '0',
            redeemable: false,
          }
      await route.fulfill({ json: viewData })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: outsider, stakes: [] } satisfies DonorReceipt })
      return
    }
    if (view === 'donors') {
      await route.fulfill({ json: { donors: [], next: null } })
      return
    }
    await route.fulfill({ json: workspace })
  })

  await page.goto('/treasury/members?program=6&release=6&by=donors')
  const panel = page.getByRole('region', { name: 'Deposit addresses' })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText(generalDepositAddr)
  await expect(panel).toContainText(grantsDepositAddr)
  await expect(panel).toContainText('0.25 GNOT')

  // Sweep the waiting 0.25 GNOT into grants
  await panel.getByRole('button', { name: 'Sweep into fund' }).click()
  const sweepDialog = page.getByRole('dialog')
  await sweepDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(sweepDialog).toHaveCount(0)
  expect(submitted).toHaveLength(1)
  expect(submitted[0].pkg_path).toBe(paths.deposit)
  expect(submitted[0].func).toBe('Sweep')
  expect(submitted[0].args).toEqual(['6', 'grants', outsider])

  // Return pro-rata share
  await panel.getByRole('button', { name: 'Return share' }).click()
  const returnDialog = page.getByRole('dialog')
  await returnDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(returnDialog).toHaveCount(0)
  expect(submitted).toHaveLength(2)
  expect(submitted[1].pkg_path).toBe(paths.deposit)
  expect(submitted[1].func).toBe('Return')
  expect(submitted[1].args).toEqual(['6', 'grants', outsider])
})

test('v6 fund picker shows four showcase shortcuts in two even rows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { workspace, roles } = v6Workspace()
  const directory: Directory = {
    programs: [
      {
        id: '6',
        release: '6',
        title: workspace.program.title,
        status: workspace.program.status,
        sponsor: workspace.program.sponsor,
        balance: workspace.program.balance,
        asset: workspace.program.asset,
        assetSymbol: workspace.program.assetSymbol,
        assetDecimals: workspace.program.assetDecimals,
      },
    ],
    next: null,
  }

  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'directory') {
      await route.fulfill({ json: directory })
      return
    }
    await route.fulfill({ json: workspace })
  })

  await page.goto('/treasury?program=6&release=6')
  await page.getByRole('button', { name: /^Switch fund\./ }).click()
  const dialog = page.getByRole('dialog', { name: 'Switch fund' })
  await expect(dialog).toBeVisible()

  const liveBtn = dialog.getByRole('button', { name: 'Live showcase', exact: true })
  const settledBtn = dialog.getByRole('button', { name: 'Settled showcase', exact: true })
  const grantsBtn = dialog.getByRole('button', { name: 'Open grants', exact: true })
  const stipendsBtn = dialog.getByRole('button', { name: 'Recurring stipends', exact: true })
  await expect(liveBtn).toBeVisible()
  await expect(settledBtn).toBeVisible()
  await expect(grantsBtn).toBeVisible()
  await expect(stipendsBtn).toHaveAccessibleDescription('Active · Fund #6')

  const [liveBox, settledBox, grantsBox, stipendsBox] = await Promise.all([
    liveBtn.boundingBox(),
    settledBtn.boundingBox(),
    grantsBtn.boundingBox(),
    stipendsBtn.boundingBox(),
  ])
  expect(liveBox && settledBox && grantsBox && stipendsBox).toBeTruthy()
  expect(Math.abs(liveBox!.y - settledBox!.y)).toBeLessThan(4)
  expect(Math.abs(grantsBox!.y - stipendsBox!.y)).toBeLessThan(4)
  expect(grantsBox!.y).toBeGreaterThan(liveBox!.y + liveBox!.height - 2)
  expect(Math.abs(grantsBox!.width - liveBox!.width)).toBeLessThan(4)
})

test('v6 open_grants guest overview, new request copy, and team apply CTA work cleanly', async ({ page }) => {
  const { workspace, roles } = v6Workspace()

  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    await route.fulfill({ json: workspace })
  })

  await page.goto('/treasury?program=6&release=6')
  await expect(page.getByText('Anyone submits a grant application with proof')).toBeVisible()

  // A fund whose only team takes open applications skips the team picker: a guest goes straight to Connect.
  await expect(page.getByRole('button', { name: 'New request' })).toHaveCount(0)
  await page.getByRole('main').getByRole('button', { name: 'Apply for a grant' }).click()
  const connect = page.getByRole('dialog', { name: /Connect/i })
  await expect(connect).toBeVisible()
  await connect.getByRole('button', { name: 'Close' }).click()

  // Guest visiting an open_grants team directly sees Apply for a grant and is prompted to connect Adena
  await page.goto('/treasury/teams/grants?program=6&release=6')
  const applyBtn = page.getByRole('button', { name: 'Apply for a grant' })
  await expect(applyBtn).toBeVisible()
  await applyBtn.click()
  await expect(page.getByRole('dialog', { name: /Connect/i })).toBeVisible()
})

test('v6 stipends team lists schedules and lets an approver run a due payment and vote on a new one', async ({ page }) => {
  await stubWallet(page, reviewer2)
  const { workspace } = v6Workspace()
  const stipendsPolicy: LanePolicy = {
    lane: 'stipends',
    path: paths.stipends,
    address: packageAddress(paths.stipends),
    registered: true,
    periodCap: '300000',
    itemCap: '100000',
    canBreachFloor: false,
    used: '20000',
    pendingPeriodCap: '0',
    pendingItemCap: '0',
    pendingCapsETA: '0',
    frozen: false,
    pendingUnfreezeETA: '0',
    retired: false,
    earmark: makeBucket('stipends', '0', '0', 0, false),
  }
  workspace.program = {
    ...workspace.program,
    title: 'Contributor stipends',
    activeReservations: '0',
    policies: { stipends: stipendsPolicy },
    policyList: [stipendsPolicy],
  }
  workspace.activity = { stipends: { items: [], next: null } }
  const due: StipendSchedule = {
    id: '2', proposer: reviewer1, recipient: applicant, amount: '20000', everyBlocks: '23352', totalPayments: '3', paidCount: '1',
    approvedHeight: '1776700', nextDueHeight: '1800052', dueNow: true, status: 'active', memo: 'Docs maintainer stipend',
    votes: ['approved', 'approved'], voters: [reviewer1, reviewer2], stoppedBy: '', stopReason: '', lastItemId: '4', paidItems: ['4'],
  }
  const pending: StipendSchedule = {
    id: '3', proposer: reviewer1, recipient: outsider, amount: '30000', everyBlocks: '23352', totalPayments: '6', paidCount: '0',
    approvedHeight: '0', nextDueHeight: '0', dueNow: false, status: 'pending', memo: 'Translation stipend',
    votes: ['approved', ''], voters: [reviewer1, ''], stoppedBy: '', stopReason: '', lastItemId: '0', paidItems: [],
  }
  const roles: PolicyDetails = {
    kind: 'stipends', submitter: '', reviewers: [reviewer1, reviewer2], quorum: 2, scheduleCount: '3', schedules: [pending, due],
  }
  const submitted: Message[] = []
  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages[0].value)
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: workspace.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'donors') {
      await route.fulfill({ json: { donors: [], next: null } })
      return
    }
    await route.fulfill({ json: workspace })
  })

  await page.goto('/treasury/teams/stipends?program=6&release=6')
  const panel = page.getByRole('region', { name: 'Recurring payments' })
  await expect(panel).toContainText('Schedule #2')
  await expect(panel).toContainText('Docs maintainer stipend')
  await expect(panel).toContainText('1 of 3')
  await expect(panel).toContainText('Payment due')
  await expect(panel).toContainText('1 of 2 approvals')
  await expect(page.getByRole('button', { name: 'Propose a recurring payment' })).toBeVisible()

  // Anyone may run a due installment; the approver does it from the schedule card.
  const dueCard = panel.getByRole('listitem').filter({ hasText: 'Schedule #2' })
  await dueCard.getByRole('button', { name: 'Run payment' }).click()
  const payDialog = page.getByRole('dialog')
  await expect(payDialog).toContainText('Run payment 2 of 3')
  await payDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(payDialog).toHaveCount(0)
  expect(submitted[0]).toMatchObject({ pkg_path: paths.stipends, func: 'PayDue', args: ['6', 'stipends', '2'] })

  // The second approver casts the deciding vote on the pending schedule.
  const pendingCard = panel.getByRole('listitem').filter({ hasText: 'Schedule #3' })
  await expect(dueCard.getByRole('button', { name: 'Approve' })).toHaveCount(0)
  await pendingCard.getByRole('button', { name: 'Approve' }).click()
  const voteDialog = page.getByRole('dialog')
  await voteDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(voteDialog).toHaveCount(0)
  expect(submitted[1]).toMatchObject({ pkg_path: paths.stipends, func: 'ApproveSchedule', args: ['6', 'stipends', '3'] })

  // A keeper's sign link shows the live schedule, and holds a payment Onyx would refuse.
  const signLink = (scheduleID: string) => {
    const url = new URL(buildSignUrl({ realm: paths.stipends, method: 'PayDue', args: ['6', 'stipends', scheduleID], release: '6', program: '6' })!)
    return `${url.pathname}${url.search}`
  }
  await page.goto(signLink('2'))
  const details = page.getByRole('region', { name: 'Transaction details' })
  await expect(details).toContainText(applicant)
  await expect(details).toContainText('0.02 GNOT (20,000 ugnot)')
  await expect(details).toContainText('1 of 3 paid')
  await expect(details).toContainText('Payment 2 is due now')
  await expect(details).toContainText('Docs maintainer stipend')
  await expect(page.getByRole('alert').filter({ hasText: 'Onyx would refuse' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeEnabled()

  await page.goto(signLink('3'))
  await expect(page.getByRole('alert').filter({ hasText: 'Onyx would refuse' })).toContainText('Schedule #3 is not approved yet')
  await expect(page.getByRole('region', { name: 'Transaction details' })).toContainText('Waiting for approval (1 of 2)')
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeDisabled()
})

test('v6 deposit addresses sync when wallet connects after load and wrap cleanly at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { workspace, roles } = v6Workspace()
  const grantsDepositAddr = depositAddress('6', 'grants', outsider, '6')

  // Provide Adena without marking sessionStorage connected yet, so the page loads as a guest first
  await page.addInitScript(({ address, chainId }) => {
    Object.assign(window, {
      adena: {
        AddEstablish: () => ({ status: 'success', data: null }),
        GetNetwork: () => ({ status: 'success', data: { chainId } }),
        GetAccount: () => ({ status: 'success', data: { chainId, address } }),
      },
    })
  }, { address: outsider, chainId: CHAIN_ID })

  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'deposit') {
      const earmark = query.get('earmark') ?? ''
      const refundTo = query.get('address') ?? outsider
      await route.fulfill({
        json: {
          address: depositAddress('6', earmark, refundTo, '6'),
          subpath: depositSubpath('6', earmark, refundTo),
          asset: 'ugnot',
          waiting: '0',
          state: 'fund',
          reason: '',
          contributed: '0',
          redeemed: '0',
          redeemable: false,
        } satisfies DepositView,
      })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: query.get('donor') ?? outsider, stakes: [] } satisfies DonorReceipt })
      return
    }
    if (view === 'donors') {
      await route.fulfill({ json: { donors: [], next: null } })
      return
    }
    await route.fulfill({ json: workspace })
  })

  await page.goto('/treasury/members?program=6&release=6&by=donors')
  const panel = page.getByRole('region', { name: 'Deposit addresses' })
  await expect(panel).toContainText('Enter a Gno address (or connect Adena)')

  // Connect Adena after mount and verify deposit addresses populate automatically
  await page.getByRole('button', { name: 'Connect' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Connect Adena' }).click()
  await expect(panel).toContainText(grantsDepositAddr)

  // Verify no horizontal overflow and Deposit page link stays on one line
  const metrics = await page.evaluate(() => ({
    vw: window.innerWidth,
    sw: document.documentElement.scrollWidth,
  }))
  expect(metrics.sw).toBeLessThanOrEqual(metrics.vw)
  const linkBox = await panel.getByRole('link', { name: 'Deposit page on Onyx' }).first().boundingBox()
  expect(linkBox).toBeTruthy()
  expect(linkBox!.height).toBeLessThanOrEqual(44)
})

test('v6 /sign renders summaries for deposit Sweep and open_grants Apply links', async ({ page }) => {
  const { workspace, roles } = v6Workspace()
  const spendCheck: SpendCheckResult = {
    allowed: true,
    amount: '50000',
    available: '700000',
    maxAllowed: '250000',
    shortfall: '0',
    bindingConstraint: '',
    itemRoom: '250000',
    periodRoom: '400000',
    poolRoom: '600000',
    earmarkRoom: '300000',
    generalRoom: '300000',
    elsewhereEarmarked: '0',
    period: '0',
    height: workspace.height,
  }

  await page.route('**/api/treasury?*', async (route) => {
    const view = new URL(route.request().url()).searchParams.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: roles })
      return
    }
    if (view === 'check') {
      await route.fulfill({ json: spendCheck })
      return
    }
    await route.fulfill({ json: workspace })
  })

  const sweepUrl = new URL(
    buildSignUrl({
      realm: paths.deposit,
      method: 'Sweep',
      args: ['6', 'grants', outsider],
      release: '6',
      program: '6',
    })!,
  )
  await page.goto(`${sweepUrl.pathname}${sweepUrl.search}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    `Sweep waiting coins into team “grants” of Fund #6, or back to ${outsider} if it no longer takes deposits.`,
  )
  await expect(page.getByText('Release 6 Open Grants Fund (Fund #6)')).toBeVisible()

  const applyUrl = new URL(
    buildSignUrl({
      realm: paths.openGrants,
      method: 'Apply',
      args: ['6', 'grants', '50000', '300', commitment, 'Test micro-grant application'],
      release: '6',
      program: '6',
    })!,
  )
  await page.goto(`${applyUrl.pathname}${applyUrl.search}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Apply to team “grants” of Fund #6 for 0.05 GNOT with a 300-block review window. Memo: “Test micro-grant application”.',
  )
  await expect(page.getByText('Fits all four limits')).toBeVisible()
})

test('landing what-if cases show the live fund figures with clean grammar and stay visible on click', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')

  // The live fund is mainnet Fund #1, which holds the same balances as Onyx Fund #3.
  const heroCta = page.getByRole('link', { name: `Open live Fund #${LIVE_PROGRAM.id}` }).first()
  await expect(heroCta).toHaveAttribute('href', LIVE_PROGRAM_URL)

  const whatIf = page.locator('#what-if')
  await whatIf.getByRole('button', { name: /AI agent asks 0\.08 GNOT/i }).click()
  await expect(whatIf).toHaveAttribute('data-seen', 'true')
  const activeScene = whatIf.locator('.wi-scene.is-on')
  await expect(activeScene).toContainText('for an agent proposal')
  await expect(activeScene).toContainText('0.06 GNOT')
  await expect(activeScene).toContainText('0.05 GNOT')

  await whatIf.getByRole('button', { name: /Maintenance asks 0\.30 GNOT/i }).click()
  await expect(activeScene).toContainText('0.51 GNOT')
  await expect(activeScene).toContainText('0.31 GNOT')

  await whatIf.getByRole('button', { name: /Emergency asks 0\.15 GNOT/i }).click()
  await expect(activeScene).toContainText('for an urgent proposal')
})
