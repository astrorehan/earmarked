import { expect, test, type Page } from '@playwright/test'
import {
  realms,
  transactionLink,
  type Bucket,
  type LanePolicy,
  type Workspace,
} from '../../lib/budget'
import { NETWORKS } from '../../lib/network'

/** These funds live on the Onyx testnet, so the mocked wallet answers on it. */
const { chainId: CHAIN_ID } = NETWORKS.testnet

const sponsor = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
const signerA = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const signerB = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
const treasuryAddr = 'g1nt6v2ymztws9fqgqehx6u0jcvhjhtr8lvjynzm'
const paths = realms('5')
const digest = 'ab'.repeat(32)
const receiptHash = 'ef'.repeat(32)

type Message = { caller: string; send: string; pkg_path: string; func: string; args: string[] }

function makeBucket(earmark: string, available: string): Bucket {
  return {
    earmark,
    balance: { funded: available, available, reserved: '0', claimable: '0', paid: '0' },
    contributed: available,
    donors: 1,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  }
}

function v5FundWorkspace(): Workspace {
  const maintenance: LanePolicy = {
    lane: 'maintenance',
    path: paths.maintenance,
    address: treasuryAddr,
    registered: true,
    periodCap: '5000000',
    itemCap: '2000000',
    canBreachFloor: false,
    used: '0',
    pendingPeriodCap: '0',
    pendingItemCap: '0',
    pendingCapsETA: '0',
    frozen: false,
    pendingUnfreezeETA: '0',
    retired: false,
    earmark: makeBucket('maintenance', '1000000'),
  }
  const reimbursements: LanePolicy = {
    lane: 'reimbursements',
    path: paths.reimbursements,
    address: treasuryAddr,
    registered: true,
    periodCap: '300000',
    itemCap: '100000',
    canBreachFloor: false,
    used: '0',
    pendingPeriodCap: '0',
    pendingItemCap: '0',
    pendingCapsETA: '0',
    frozen: false,
    pendingUnfreezeETA: '0',
    retired: false,
    earmark: makeBucket('reimbursements', '500000'),
  }
  const policies = [maintenance, reimbursements]
  return {
    height: '1600200',
    refund: null,
    program: {
      id: '1',
      release: '5',
      title: 'Gno Open-Source Fund',
      sponsor,
      status: 'active',
      asset: 'ugnot',
      assetSymbol: 'GNOT',
      assetDecimals: 6,
      govDelay: '20',
      reserveFloor: '100000',
      pendingFloor: '0',
      pendingFloorETA: '0',
      startHeight: '1600000',
      issueEndHeight: '1601800',
      issueClosedHeight: '0',
      periodBlocks: '300',
      maxHoldBlocks: '300',
      period: '0',
      activeReservations: '0',
      pruned: false,
      balance: { funded: '3000000', available: '2500000', reserved: '0', claimable: '0', paid: '500000' },
      policies: Object.fromEntries(policies.map((p) => [p.lane, p])),
      policyList: policies,
      general: makeBucket('', '1000000'),
      pendingPolicies: [],
      unpaidClaims: '0',
    },
    activity: {
      maintenance: { items: [], next: null },
      reimbursements: { items: [], next: null },
    },
  }
}

async function stubWallet(page: Page, address: string, options: { connected?: boolean; chainId?: string } = {}) {
  const { connected = true, chainId = CHAIN_ID } = options
  await page.addInitScript(
    ({ address, chainId, connected }) => {
      if (connected) sessionStorage.setItem('earmarked-wallet', 'connected')
      else sessionStorage.removeItem('earmarked-wallet')
      let currentChain = chainId
      const provider = {
        address,
        AddEstablish: () => ({ status: 'success', data: null }),
        GetNetwork: () => ({ status: 'success', data: { chainId: currentChain } }),
        GetAccount: () => ({ status: 'success', data: { chainId: currentChain, address: provider.address } }),
        SwitchNetwork: (nextChain: string) => {
          currentChain = nextChain
          return { status: 'success', data: null }
        },
        AddNetwork: () => ({ status: 'success', data: null }),
        DoContract: async (tx: unknown) => {
          const response = await fetch('/wallet-fixture', { method: 'POST', body: JSON.stringify(tx) })
          return response.json()
        },
      }
      Object.assign(window, { adena: provider })
    },
    { address, chainId, connected },
  )
}

test('invalid sign link shows friendly error state with navigation links', async ({ page }) => {
  await page.goto('/sign?release=4&realm=treasury&func=Withdraw&programID=1&lane=maintenance&itemID=3')

  await expect(page.getByRole('heading', { name: "This link can't be signed" })).toBeVisible()
  await expect(page.locator('.sign-invalid').getByRole('alert')).toContainText('release the sign page does not support')
  await expect(page.getByRole('link', { name: 'Open treasury' })).toHaveAttribute('href', '/treasury')
  await expect(page.getByRole('link', { name: 'Connect your AI' })).toHaveAttribute('href', '/ai')
})

test('valid Withdraw link shows summary and signs with exact DoContract message', async ({ page }) => {
  await stubWallet(page, signerA)
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages[0].value)
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: '1600201' } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto('/sign?release=5&realm=treasury&func=Withdraw&programID=1&lane=maintenance&itemID=3')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Withdraw the approved payout for request #3 in team “maintenance” of Fund #1.',
  )
  await expect(page.getByRole('link', { name: /Gno Open-Source Fund/ })).toHaveAttribute(
    'href',
    '/treasury?program=1&release=5',
  )
  await expect(page.locator('.sign-realm-path')).toHaveText(paths.treasury)

  await page.getByRole('button', { name: 'Review and sign in Adena' }).click()

  await expect(page.getByRole('heading', { name: 'Transaction confirmed' })).toBeVisible()
  const hashLink = page.getByRole('link', { name: receiptHash })
  await expect(hashLink).toHaveAttribute('href', transactionLink(receiptHash, '5'))
  await expect(page.getByRole('link', { name: /Back to Gno Open-Source Fund/ })).toHaveAttribute(
    'href',
    '/treasury?program=1&release=5',
  )

  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    caller: signerA,
    pkg_path: paths.treasury,
    func: 'Withdraw',
    args: ['1', 'maintenance', '3'],
    send: '',
  })
})

test('Fund link with send connects Adena, switches to Onyx, and attaches coins', async ({ page }) => {
  await stubWallet(page, signerA, { connected: false, chainId: 'portal-loop' })
  const submitted: Message[] = []

  await page.route('**/wallet-fixture', async (route) => {
    const { messages } = route.request().postDataJSON() as { messages: { value: Message }[] }
    submitted.push(messages[0].value)
    await route.fulfill({ json: { status: 'success', data: { hash: receiptHash, height: '1600202' } } })
  })
  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto(
    '/sign?release=5&realm=treasury&func=Fund&programID=1&earmark=maintenance&send=2000000ugnot',
  )

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Deposit 2.00 GNOT into Fund #1, earmarked for team “maintenance”.',
  )
  await expect(page.getByText('2.00 GNOT (2,000,000 ugnot)')).toBeVisible()

  await page.getByRole('button', { name: 'Connect Adena' }).click()
  await page.getByRole('button', { name: 'Switch to Onyx' }).click()
  await page.getByRole('button', { name: 'Review and sign in Adena' }).click()

  await expect(page.getByRole('heading', { name: 'Transaction confirmed' })).toBeVisible()
  expect(submitted).toHaveLength(1)
  expect(submitted[0]).toMatchObject({
    caller: signerA,
    pkg_path: paths.treasury,
    func: 'Fund',
    args: ['1', 'maintenance'],
    send: '2000000ugnot',
  })
})

test('signer mismatch shows a warning naming both addresses', async ({ page }) => {
  await stubWallet(page, signerB)
  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto(
    `/sign?release=5&realm=treasury&func=Withdraw&programID=1&lane=maintenance&itemID=3&signer=${signerA}`,
  )

  const warning = page.getByRole('region', { name: 'Sign with Adena' }).getByRole('alert')
  await expect(warning).toContainText(signerA)
  await expect(warning).toContainText(signerB)
})

test('request whose spending check fails explains why and disables signing', async ({ page }) => {
  await stubWallet(page, signerA)
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'check') {
      await route.fulfill({
        json: {
          amount: '150000',
          allowed: false,
          available: '1400000',
          maxAllowed: '100000',
          shortfall: '50000',
          bindingConstraint: 'item_cap',
          itemRoom: '100000',
          periodRoom: '300000',
          poolRoom: '1400000',
          earmarkRoom: '500000',
          generalRoom: '900000',
          elsewhereEarmarked: '1000000',
          period: '0',
          height: '1600200',
        },
      })
      return
    }
    await route.fulfill({ json: v5FundWorkspace() })
  })

  const params = new URLSearchParams({
    release: '5',
    realm: 'reimbursements',
    func: 'SubmitExpense',
    programID: '1',
    lane: 'reimbursements',
    recipient: signerB,
    amount: '150000',
    holdBlocks: '600',
    proofDigest: digest,
    memo: 'Conference hotel',
  })
  await page.goto(`/sign?${params}`)

  const spendSection = page.getByRole('region', { name: 'On-chain spending check' })
  await expect(spendSection).toContainText('Short by 0.05 GNOT')
  await expect(spendSection).toContainText('Exceeds the limit per request.')
  await expect(page.getByText('Signing is disabled because Onyx would refuse this request.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeDisabled()
})

test('missing Adena tells the user to open in a desktop browser with Adena installed', async ({ page }) => {
  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto('/sign?release=5&realm=treasury&func=Withdraw&programID=1&lane=maintenance&itemID=3')

  await expect(page.getByText(/desktop browser with Adena installed/i)).toBeVisible()
})

test('/sign has no horizontal scroll at 390px width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await stubWallet(page, signerB)
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (query.get('view') === 'check') {
      await route.fulfill({
        json: {
          amount: '50000',
          allowed: true,
          available: '1400000',
          maxAllowed: '100000',
          shortfall: '0',
          bindingConstraint: '',
          itemRoom: '100000',
          periodRoom: '300000',
          poolRoom: '1400000',
          period: '0',
          height: '1600200',
        },
      })
      return
    }
    await route.fulfill({ json: v5FundWorkspace() })
  })

  const params = new URLSearchParams({
    release: '5',
    realm: 'reimbursements',
    func: 'SubmitExpense',
    programID: '1',
    lane: 'reimbursements',
    recipient: signerA,
    amount: '50000',
    holdBlocks: '600',
    proofDigest: digest,
    memo: 'March hardware reimbursement',
    signer: signerA,
  })
  await page.goto(`/sign?${params}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('Fund link into a team with a queued cap change warns and disables signing', async ({ page }) => {
  await stubWallet(page, signerA)
  const ws = v5FundWorkspace()
  ws.program.policyList![1].pendingPeriodCap = '400000'
  ws.program.policyList![1].pendingItemCap = '150000'
  ws.program.policyList![1].pendingCapsETA = '1600250'

  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: ws })
  })

  await page.goto(
    '/sign?release=5&realm=treasury&func=Fund&programID=1&earmark=reimbursements&send=500000ugnot',
  )

  const warning = page.locator('.sign-container').getByRole('alert')
  await expect(warning).toContainText('This deposit will be refused on Onyx')
  await expect(warning).toContainText('1,600,250')
  await expect(page.getByText('Signing is disabled because Onyx would refuse this deposit.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeDisabled()
})

test('Fund link into a diluted bucket shows pooled leftover preview', async ({ page }) => {
  await stubWallet(page, signerA)
  const ws = v5FundWorkspace()
  ws.program.policyList![0].earmark = {
    earmark: 'maintenance',
    balance: { funded: '10000000', available: '1200000', reserved: '0', claimable: '0', paid: '8800000' },
    contributed: '10000000',
    donors: 2,
    refunded: '0',
    lapsed: '0',
    redeemable: false,
  }

  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: ws })
  })

  await page.goto(
    '/sign?release=5&realm=treasury&func=Fund&programID=1&earmark=maintenance&send=2000000ugnot',
  )

  await expect(page.getByText(/This team's earmark is backed at 12%/)).toBeVisible()
  await expect(page.getByText(/1\.20 of 10\.00 GNOT contributed is still unspent/)).toBeVisible()
  await expect(page.getByText(/about 0\.533333 GNOT/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeEnabled()
})

test('Fund link attaching a coin the fund does not hold names both coins and disables signing', async ({ page }) => {
  await stubWallet(page, signerA)
  await page.route('**/api/treasury?*', async (route) => {
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto('/sign?release=5&realm=treasury&func=Fund&programID=1&earmark=&send=5000000000ufoo')

  // The headline shows the coin the wallet would attach, not the fund's asset.
  await expect(page.getByRole('heading', { level: 1 })).toContainText('5,000,000,000 ufoo')
  const warning = page.locator('.sign-container').getByRole('alert')
  await expect(warning).toContainText('This link attaches ufoo, but Fund #1 only accepts ugnot.')
  await expect(page.getByText(/This team's earmark is backed|general fund is backed/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeDisabled()
})

test('Fund link stays unsignable until the fund loads, and Retry reads it again', async ({ page }) => {
  await stubWallet(page, signerA)
  // Dev mode runs effects twice, so fail by flag rather than by counting reads.
  let failing = true
  await page.route('**/api/treasury?*', async (route) => {
    if (failing) {
      await route.fulfill({ status: 502, json: { error: 'Onyx is not answering.' } })
      return
    }
    await route.fulfill({ json: v5FundWorkspace() })
  })

  await page.goto('/sign?release=5&realm=treasury&func=Fund&programID=1&earmark=maintenance&send=2000000ugnot')

  await expect(page.getByText('Signing is disabled until the fund loads from Onyx.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeDisabled()

  failing = false
  await page.getByRole('button', { name: 'Retry reading the fund' }).click()
  await expect(page.getByRole('button', { name: 'Review and sign in Adena' })).toBeEnabled()
  await expect(page.getByText('Signing is disabled until the fund loads from Onyx.')).toHaveCount(0)
})
