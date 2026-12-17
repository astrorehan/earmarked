import { expect, test, type Page } from '@playwright/test'
import {
  realms,
  shortenAddress,
  type Bucket,
  type DonorEntry,
  type DonorReceipt,
  type LanePolicy,
  type ProgramStatus,
  type Reservation,
  type Workspace,
} from '../../lib/budget'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const requester = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const petty = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
const finance = 'g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt'
const reviewer1 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
const reviewer2 = 'g1cfjr0j0cgrzgqe8eslae7x546kxf5lj9jtl9g7'
const reviewer3 = 'g1774whqzhz722ul0zypu5gv7j9ud76eydg8w9wt'
const donor = 'g1vd3kxcmrvd3kxcmrvd3kxcmrvd3kxcmra2rlnw'
const treasury = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const paths = realms('5')
const proof = 'd5'.repeat(32)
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

function v5Workspace({ status = 'active' as ProgramStatus, height = '1600200' } = {}): Workspace {
  const reimb: LanePolicy = {
    lane: 'reimbursements', path: paths.reimbursements, address: treasury, registered: true,
    periodCap: '500', itemCap: '300', canBreachFloor: false, used: '0',
    pendingPeriodCap: '600', pendingItemCap: '350', pendingCapsETA: '1600250',
    frozen: false, pendingUnfreezeETA: '0', retired: false,
    earmark: makeBucket('reimbursements', '150', '200', 2, true),
  }
  const grants: LanePolicy = {
    lane: 'grants', path: paths.escalation, address: treasury, registered: true,
    periodCap: '1000', itemCap: '600', canBreachFloor: false, used: '150',
    pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
    frozen: false, pendingUnfreezeETA: '0', retired: false,
    earmark: makeBucket('grants', '300', '300', 1, false),
  }
  const retired: LanePolicy = {
    lane: 'old-ops', path: paths.maintenance, address: treasury, registered: true,
    periodCap: '200', itemCap: '100', canBreachFloor: false, used: '0',
    pendingPeriodCap: '0', pendingItemCap: '0', pendingCapsETA: '0',
    frozen: false, pendingUnfreezeETA: '0', retired: true,
    earmark: makeBucket('old-ops', '0', '0', 0, false),
  }
  const policies = [reimb, grants, retired]
  return {
    height,
    refund: null,
    program: {
      id: '5', release: '5', title: 'Earmarked Release 5 Fund', sponsor, status,
      asset: 'uother', assetSymbol: 'uother', assetDecimals: 0, govDelay: '20', reserveFloor: '100',
      pendingFloor: '0', pendingFloorETA: '0', startHeight: '1600000', issueEndHeight: '1601800',
      issueClosedHeight: '0', periodBlocks: '300', maxHoldBlocks: '300', period: '0',
      activeReservations: '0', pruned: false,
      balance: { funded: '700', available: '650', reserved: '0', claimable: '0', paid: '50' },
      policies: Object.fromEntries(policies.map((p) => [p.lane, p])),
      policyList: policies,
      general: makeBucket('', '200', '200', 1, status === 'closed'),
      pendingPolicies: [],
      unpaidClaims: '0',
    },
    activity: {
      reimbursements: { items: [], next: null },
      grants: { items: [], next: null },
      'old-ops': { items: [], next: null },
    },
  }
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

test('v5 earmarked funding shows earmarks, exit window tags, v5 promise, and signs Fund with earmark', async ({ page }) => {
  await stubWallet(page, donor)
  const current = v5Workspace()
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    if (call.func === 'Fund' && call.args[1] === 'grants') {
      const earmark = current.program.policyList![1].earmark!
      earmark.balance.available = '550'
      earmark.contributed = '550'
      current.program.policies.grants.earmark = earmark
    }
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: current.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor, stakes: [] } satisfies DonorReceipt })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury?program=5&release=5')
  const earmarks = page.getByRole('region', { name: 'Earmarks' })
  await expect(earmarks).toContainText('General fund')
  await expect(earmarks).toContainText('Reimbursements')
  await expect(earmarks).toContainText('Exit window · until block 1,600,250')
  await expect(earmarks).toContainText('Retired')
  await expect(earmarks).toContainText('2 donors')

  await page.getByRole('button', { name: 'Add money', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add money' })
  await expect(dialog).toContainText('Money earmarked for a team can only be spent by that team')
  await expect(dialog).toContainText('returned pro rata to the people who gave it')
  await expect(dialog).not.toContainText('goes to the treasurer')

  const select = dialog.getByLabel('Direct money to')
  await expect(select.locator('option')).toHaveText(['General fund', 'Reimbursements (earmarked)', 'Grants (earmarked)'])

  // Choosing a team with a queued cap change explains why deposits are paused and disables submit.
  await select.selectOption('reimbursements')
  await expect(dialog.getByRole('alert')).toContainText('queued limit change')
  await expect(dialog.getByRole('alert')).toContainText('1,600,250')
  await expect(dialog.getByRole('button', { name: 'Review in Adena' })).toBeDisabled()

  // Switching to an active team without a queued cap change enables signing.
  await select.selectOption('grants')
  await expect(dialog.getByRole('button', { name: 'Review in Adena' })).toBeEnabled()
  await dialog.getByLabel('Amount (uother)').fill('250')
  await dialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()

  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    caller: donor,
    pkg_path: paths.treasury,
    func: 'Fund',
    args: ['5', 'grants'],
    send: '250uother',
  })
  await expect(earmarks).toContainText('550 uother')
})

test('v5 ready cap change keeps exit window open after ETA and deposit dialog previews diluted leftovers', async ({ page }) => {
  await stubWallet(page, donor)
  const current = v5Workspace({ height: '1600260' })
  // Make grants diluted: 120 unspent out of 1,000 contributed (12% backed).
  current.program.policyList![1].earmark = makeBucket('grants', '120', '1000', 2, false)
  current.program.policies.grants.earmark = current.program.policyList![1].earmark

  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor, stakes: [] } satisfies DonorReceipt })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury?program=5&release=5')
  const earmarks = page.getByRole('region', { name: 'Earmarks' })
  await expect(earmarks).toContainText('Exit window · ready to apply')

  await page.getByRole('button', { name: 'Add money', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add money' })
  await dialog.getByLabel('Direct money to').selectOption('grants')
  await dialog.getByLabel('Amount (uother)').fill('200')
  // floor(200 * (120 + 200) / (1000 + 200)) = floor(64000 / 1200) = 53
  await expect(dialog).toContainText("This team's earmark is backed at 12% (120 of 1,000 uother contributed is still unspent).")
  await expect(dialog).toContainText('about 53 uother')
})

test('v5 spending check explains earmarked_elsewhere and displays earmark and general rooms', async ({ page }) => {
  const current = v5Workspace()
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'check') {
      const amount = query.get('amount') ?? '450'
      await route.fulfill({
        json: {
          amount, allowed: false, available: '350', maxAllowed: '250', shortfall: '200',
          bindingConstraint: 'earmarked_elsewhere',
          itemRoom: '300', periodRoom: '500', poolRoom: '250',
          earmarkRoom: '150', generalRoom: '100', elsewhereEarmarked: '300',
          period: '0', height: current.height,
        },
      })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/check?program=5&release=5&amount=450&checkLane=reimbursements')
  const check = page.getByRole('region', { name: 'Live spending check' })
  await expect(check).toContainText('Short by 200 uother')
  await expect(check).toContainText('The fund has the money, but it is earmarked for other teams.')
  await expect(check).toContainText('Earmarked for this team')
  await expect(check).toContainText('150 uother')
  await expect(check).toContainText('General fund room')
  await expect(check).toContainText('100 uother')
  await expect(check).toContainText('Earmarked for other teams')
  await expect(check).toContainText('300 uother')
})

test('v5 reimbursements partial approval requires a reason when smaller and shows requested vs approved with note', async ({ page }) => {
  await stubWallet(page, finance)
  const current = v5Workspace()
  let expense: Reservation = {
    id: '1', lane: 'reimbursements', recipient: donor, amount: '200', requested: '200',
    fromEarmark: '150', fromGeneral: '50', status: 'reserved', period: '0', deadline: '1600500',
    memo: 'Conference travel', canExpire: false, paid: false,
  }
  let expenseReason = ''
  let expenseApproved = '0'
  current.activity.reimbursements = { items: [expense], next: null }
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    if (call.func === 'DecidePartial') {
      expenseApproved = call.args[4]
      expenseReason = call.args[5]
      expense = { ...expense, status: 'approved', amount: expenseApproved, fromEarmark: '150', fromGeneral: '0', note: expenseReason }
      current.activity.reimbursements = { items: [expense], next: null }
    }
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: current.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'item') {
      await route.fulfill({
        json: {
          evidence: proof,
          submittedBy: requester,
          votes: [expense.status === 'reserved' ? '' : 'approved'],
          ...(expenseApproved !== '0' && { approvedAmount: expenseApproved }),
          ...(expenseReason && { reason: expenseReason }),
          reservation: expense,
        },
      })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: finance, stakes: [] } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/requests?program=5&release=5')
  await page.getByRole('button', { name: /Conference travel/ }).click()
  const itemDialog = page.getByRole('dialog', { name: 'Expense #1' })
  await itemDialog.getByRole('button', { name: 'Approve partial' }).click()

  const actionDialog = page.getByRole('dialog', { name: 'Approve partial amount' })
  await actionDialog.getByRole('button', { name: 'I checked the receipt elsewhere' }).click()
  await actionDialog.getByLabel('Fingerprint checked outside this app').fill(proof)
  await actionDialog.getByLabel('Approved amount (uother)').fill('150')
  await actionDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(actionDialog.getByRole('alert')).toContainText('Explain why the approved amount is smaller than requested.')

  await actionDialog.getByLabel('Reason for partial amount (public)').fill('Hotel only')
  await actionDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(actionDialog).toHaveCount(0)
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()

  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    caller: finance,
    pkg_path: paths.reimbursements,
    func: 'DecidePartial',
    args: ['5', 'reimbursements', '1', proof, '150', 'Hotel only'],
  })

  await page.getByRole('button', { name: /Conference travel/ }).click()
  const approvedDialog = page.getByRole('dialog', { name: 'Expense #1' })
  await expect(approvedDialog).toContainText('Requested')
  await expect(approvedDialog).toContainText('200 uother')
  await expect(approvedDialog).toContainText('Approved')
  await expect(approvedDialog).toContainText('150 uother')
  await expect(approvedDialog).toContainText('Decision note')
  await expect(approvedDialog).toContainText('Hotel only')
})

test('v5 escalation tier-3 request explains anti-splitting exposure and completes finance + reviewer quorum', async ({ page }) => {
  await stubWallet(page, finance)
  const current = v5Workspace()
  let req: Reservation = {
    id: '2', lane: 'grants', recipient: donor, amount: '400', requested: '400',
    fromEarmark: '300', fromGeneral: '100', status: 'reserved', period: '0', deadline: '1600500',
    memo: 'Hardware cluster', canExpire: false, paid: false,
  }
  let financeVote = ''
  const votes = ['', '', '']
  const voters = ['', '', '']
  current.activity.grants = { items: [req], next: null }
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    if (call.func === 'Review') {
      if (call.caller === finance) financeVote = 'approved'
      else if (call.caller === reviewer1) { votes[0] = 'approved'; voters[0] = reviewer1 }
      else if (call.caller === reviewer2) {
        votes[1] = 'approved'
        voters[1] = reviewer2
        req = { ...req, status: 'approved' }
        current.activity.grants = { items: [req], next: null }
      }
    }
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: current.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy' && query.get('lane') === 'grants') {
      await route.fulfill({
        json: {
          kind: 'escalation',
          submitter: requester,
          pettyApprover: petty,
          financeOfficer: finance,
          reviewers: [reviewer1, reviewer2, reviewer3],
          quorum: 2,
          limits: { pettyLimit: '100', standardLimit: '400', pendingPetty: '0', pendingStandard: '0', pendingETA: '0' },
        },
      })
      return
    }
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'item') {
      await route.fulfill({
        json: {
          evidence: proof,
          tier: 3,
          exposure: '550',
          financeVote,
          votes,
          voters,
          reservation: req,
        },
      })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: finance, stakes: [] } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/teams/grants?program=5&release=5')
  const matrix = page.getByRole('region', { name: 'Approval matrix' })
  await expect(matrix).toContainText('Tier 1 · Petty')
  await expect(matrix).toContainText('Tier 2 · Standard')
  await expect(matrix).toContainText('Tier 3 · Major')
  await expect(matrix).toContainText('Anti-splitting rule')

  await page.getByRole('button', { name: /Hardware cluster/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Request #2' })
  await expect(dialog).toContainText('Tier 3 · Major')
  await expect(dialog).toContainText('550 uother')
  await expect(dialog).toContainText('already had 150 uother filed this period')

  const signReview = async (buttonName: string) => {
    await dialog.getByRole('button', { name: buttonName, exact: true }).click()
    const actionDialog = page.getByRole('dialog')
    await actionDialog.getByRole('button', { name: 'I checked the receipt elsewhere' }).click()
    await actionDialog.getByLabel('Fingerprint checked outside this app').fill(proof)
    await actionDialog.getByRole('button', { name: 'Review in Adena' }).click()
    await expect(actionDialog).toHaveCount(0)
  }

  await signReview('Approve')
  await useWallet(page, reviewer1)
  await page.getByRole('button', { name: /Hardware cluster/ }).click()
  await signReview('Vote to approve')
  await useWallet(page, reviewer2)
  await page.getByRole('button', { name: /Hardware cluster/ }).click()
  await signReview('Vote to approve')

  expect(submitted.map(({ caller, pkg_path, func, args }) => [caller, pkg_path, func, args])).toEqual([
    [finance, paths.escalation, 'Review', ['5', 'grants', '2', proof, 'true']],
    [reviewer1, paths.escalation, 'Review', ['5', 'grants', '2', proof, 'true']],
    [reviewer2, paths.escalation, 'Review', ['5', 'grants', '2', proof, 'true']],
  ])
})

test('v5 freeze pauses approvals and offers timelocked unfreeze', async ({ page }) => {
  await stubWallet(page, sponsor)
  const current = v5Workspace()
  const pendingExpense: Reservation = {
    id: '3', lane: 'reimbursements', recipient: donor, amount: '100', requested: '100',
    fromEarmark: '100', fromGeneral: '0', status: 'reserved', period: '0', deadline: '1600500',
    memo: 'Frozen check', canExpire: false, paid: false,
  }
  current.activity.reimbursements = { items: [pendingExpense], next: null }
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    if (call.func === 'FreezeLane') {
      current.program.policyList![0].frozen = true
      current.program.policies.reimbursements.frozen = true
    } else if (call.func === 'QueueUnfreezeLane') {
      current.program.policyList![0].pendingUnfreezeETA = '1600220'
      current.program.policies.reimbursements.pendingUnfreezeETA = '1600220'
    }
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: current.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'item') {
      await route.fulfill({ json: { evidence: proof, submittedBy: requester, votes: [''], reservation: pendingExpense } })
      return
    }
    if (view === 'donor') {
      await route.fulfill({ json: { donor: sponsor, stakes: [] } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/teams/reimbursements?program=5&release=5')
  await page.getByRole('button', { name: 'Team rules' }).click()
  const rulesDialog = page.getByRole('dialog', { name: 'Reimbursements' })
  await rulesDialog.getByRole('button', { name: 'Freeze team' }).click()
  const confirmDialog = page.getByRole('dialog', { name: 'Freeze Reimbursements' })
  await confirmDialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(confirmDialog).toHaveCount(0)

  await expect(page.getByText('Frozen', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Team rules' }).click()
  await expect(page.getByRole('button', { name: 'Queue unfreeze' })).toBeVisible()
  await page.getByRole('button', { name: 'Queue unfreeze' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByText('Unfreeze queued · block 1,600,220').first()).toBeVisible()

  await useWallet(page, finance)
  await page.getByRole('button', { name: /Frozen check/ }).click()
  const itemDialog = page.getByRole('dialog', { name: 'Expense #3' })
  await expect(itemDialog).toContainText('This team is frozen. Approvals are paused')
  await expect(itemDialog.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
  await expect(itemDialog.getByRole('button', { name: 'Reject', exact: true })).toBeVisible()

  expect(submitted.map(({ func, args }) => [func, args])).toEqual([
    ['FreezeLane', ['5', 'reimbursements']],
    ['QueueUnfreezeLane', ['5', 'reimbursements']],
  ])
})

test('v5 donor redeems pro-rata share after close and inspects paged donor list and shareable receipt', async ({ page }) => {
  await stubWallet(page, donor)
  const current = v5Workspace({ status: 'closed' })
  let redeemed = false
  const submitted: Message[] = []

  const donorReceipt = (): DonorReceipt => ({
    donor,
    stakes: [
      {
        earmark: 'reimbursements',
        contributed: redeemed ? '0' : '200',
        shareBps: redeemed ? 0 : 5000,
        estimate: redeemed ? '0' : '140',
        redeemed: redeemed ? '140' : '0',
        redeemable: !redeemed,
      },
    ],
  })

  const donorList: DonorEntry[] = [
    { donor, contributed: '200', redeemed: '0' },
    { donor: sponsor, contributed: '200', redeemed: '0' },
  ]

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    const [{ value: call }] = messages
    submitted.push(call)
    if (call.func === 'Redeem') redeemed = true
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: current.height } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    const view = query.get('view')
    if (view === 'policy') {
      await route.fulfill({ json: { kind: 'reimbursements', submitter: requester, reviewers: [finance] } })
      return
    }
    if (view === 'donor') {
      const addr = query.get('address')!
      if (addr === donor) await route.fulfill({ json: donorReceipt() })
      else {
        await route.fulfill({
          json: {
            donor: addr,
            stakes: [{ earmark: '', contributed: '200', shareBps: 10000, estimate: '200', redeemed: '0', redeemable: true }],
          } satisfies DonorReceipt,
        })
      }
      return
    }
    if (view === 'donors') {
      await route.fulfill({ json: { earmark: query.get('earmark') ?? '', donors: donorList, next: null } })
      return
    }
    if (view === 'wallet-programs') {
      await route.fulfill({ json: { ids: ['5'], next: null } })
      return
    }
    await route.fulfill({ json: current })
  })

  await page.goto('/treasury/for-me?program=5&release=5')
  const receiptSection = page.getByRole('region', { name: 'Your contributions' })
  await expect(receiptSection).toContainText('Reimbursements')
  await expect(receiptSection).toContainText('50.00%')
  await expect(receiptSection).toContainText('140 uother')
  await receiptSection.getByRole('button', { name: 'Redeem' }).click()
  const dialog = page.getByRole('dialog', { name: 'Redeem from Reimbursements' })
  await dialog.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Transaction confirmed.')).toBeVisible()
  await expect(receiptSection).toContainText('Redeemed')
  await expect(receiptSection.getByRole('button', { name: 'Redeem' })).toHaveCount(0)

  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    caller: donor,
    pkg_path: paths.treasury,
    func: 'Redeem',
    args: ['5', 'reimbursements'],
  })

  // Shareable receipt for another address + donor list per earmark
  await page.goto(`/treasury/members?program=5&release=5&by=donors&earmark=reimbursements&donor=${sponsor}`)
  await expect(page.getByRole('region', { name: `Receipt for ${shortenAddress(sponsor)}` })).toContainText('100.00%')
  const donorsPanel = page.getByRole('region', { name: 'Donors by earmark' })
  await expect(donorsPanel).toContainText(shortenAddress(donor))
  await expect(donorsPanel).toContainText(shortenAddress(sponsor))
})
