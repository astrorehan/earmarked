import { expect, test } from '@playwright/test'
import { CHAIN_ID, realms, shortenAddress, type LanePolicy, type Reservation, type Workspace } from '../../lib/budget'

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
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'check':
        expect(query.get('release')).toBe('3')
        expect(query.get('program')).toBe('9')
        expect(query.get('lane')).toBe('emergency')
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
          evidence: 'ab'.repeat(32), votes: [], challengeEnd: '120', settled: false, reservation: proposal,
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
    sessionStorage.setItem('shared-budget-wallet', 'connected')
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
  await page.goto('/treasury?program=9&release=3&amount=200')
  await expect(page.getByText('Emergency response fund')).toBeVisible()
  await expect(page.getByText('Protected reserve floor')).toBeVisible()
  await expect(page.getByText('Can breach floor')).toBeVisible()
  const check = page.getByRole('region', { name: 'Live spending check' })
  await expect(check.getByText('Short by 120 ugnot')).toBeVisible()
  await check.getByLabel('Proposed amount in ugnot').fill('250')
  await expect(check.getByText('Short by 170 ugnot')).toBeVisible()
  expect(checks).toContain('250')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await page.getByRole('button', { name: /Proposal #7/ }).click()
  const item = page.getByRole('dialog', { name: 'Proposal #7' })
  await expect(item.getByText(proposal.memo!)).toBeVisible()
  await expect(item.getByText('Challenge ends at block')).toBeVisible()
  await expect(item.getByRole('button', { name: 'Veto proposal' })).toBeVisible()
  workspace.height = '120'
  await page.reload()
  await expect(item.getByRole('button', { name: 'Settle proposal' })).toBeVisible()
  await expect(item.getByRole('button', { name: 'Veto proposal' })).toHaveCount(0)

  workspace.program.status = 'closed'
  workspace.program.activeReservations = '0'
  workspace.program.balance = { funded: '500', available: '0', reserved: '0', claimable: '0', paid: '500' }
  workspace.activity.emergency.items = [{ ...proposal, status: 'approved', paid: true }]
  const count = checks.length
  await page.goto('/treasury?program=9&release=3')
  await expect(check.getByText('This program is closed to new reservations.')).toBeVisible()
  expect(checks).toHaveLength(count)
  await page.evaluate((address) => {
    const { adena } = window as unknown as { adena: { address: string } }
    adena.address = address
    window.dispatchEvent(new Event('focus'))
  }, sponsor)
  await expect(page.getByRole('button', { name: shortenAddress(sponsor), exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Program settings' }).click()
  await page.getByRole('button', { name: 'Prune closed program' }).click()
  await page.getByRole('button', { name: 'Review in Adena' }).click()
  await expect(page.getByText('Reservation records were pruned.')).toBeVisible()
  await expect(page.getByText('Pruned', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Program #9 · v3' }).click()
  const versions = page.getByLabel('Treasury version').locator('option')
  await expect(versions).toHaveText(['v1 · Archive', 'v2 · Current', 'v3 · Next / Custom'])
})
