import { expect, test } from '@playwright/test'
import { LIVE_PROGRAM, liveSpendingCheckURL } from '../../components/landing/live-program'
import { DEMO, realms, spendingCheckURL, transactionLink, type Workspace } from '../../lib/budget'

test('malformed recorded links show a recovery link without a substitute verdict', async ({ page }) => {
  const check = page.getByRole('region', { name: 'Can the fund cover this expense?' })
  for (const query of ['amount=0', 'amount=100000&amount=200000', 'lane=travel', 'reserve=invalid']) {
    await page.goto('/check?' + query)
    await expect(check.getByText(/does not describe a valid spending check/)).toBeVisible()
    await expect(check.locator('.spend-result')).toHaveCount(0)
    await expect(check.getByRole('button', { name: 'Copy this check' })).toHaveCount(0)
  }
  await check.getByRole('link', { name: 'Open the recorded spending check' }).click()
  await expect(check.getByText('Short by 100,000 ugnot')).toBeVisible()
})

test('a visitor can compare and share a proposed expense alongside the recorded reimbursement', async ({
  page, context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('link', { name: 'Check a 200,000 ugnot expense' }).click()
  const check = page.getByRole('region', { name: 'Can the fund cover this expense?' })
  const verdict = check.getByRole('status').filter({ hasText: 'Short by 100,000 ugnot' })
  await expect(verdict).toContainText('Why 200,000 is refused: it fits Reimbursements’ 300,000 limit per request')
  await expect(verdict.getByRole('link')).toHaveCount(0)
  const trail = check.getByRole('region', { name: 'Reimbursements team · Expense #1 · 300,000 ugnot' })
  await expect(trail.getByText(/real expense in Fund #1 \(v2\) was already reserved/)).toBeVisible()
  await expect(trail.getByRole('listitem')).toHaveText([
    /expense clerk submitted the bill and reserved the funds/,
    /finance officer approved the expense, making the funds claimable/,
    /recipient withdrew the funds by bank transfer and the expense was marked paid/,
  ])

  const smaller = check.getByRole('link', { name: '100,000 ugnot', exact: true })
  await smaller.focus()
  await page.keyboard.press('Enter')
  await expect(smaller).toHaveAttribute('aria-current', 'true')
  await expect(check.getByText('Fits all three limits')).toBeVisible()
  await expect(check.getByText(/Replay · At this block/)).toBeVisible()
  await expect(trail.getByRole('link', { name: 'Inspect the expense payout' })).toHaveAttribute(
    'href', transactionLink(DEMO.expensePayoutTx),
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await check.getByRole('button', { name: 'Copy this check' }).click()
  await expect(check.getByText('Link copied.')).toBeVisible()
  const shared = await page.evaluate(() => navigator.clipboard.readText())
  expect(shared).toBe(new URL(spendingCheckURL('100000'), page.url()).href)
  const sharedResponse = await context.request.get(shared)
  expect(await sharedResponse.text()).toContain('Fits all three limits')
  const recipient = await context.newPage()
  await recipient.goto(shared)
  await expect(recipient.getByText('Fits all three limits')).toBeVisible()

  await page.goBack()
  await expect(check.getByText('Short by 100,000 ugnot')).toBeVisible()
  await recipient.goto(shared.replace('block=1468630', 'block=42'))
  await recipient.getByRole('link', { name: 'Open the recorded spending check' }).click()
  await expect(recipient.getByText('Short by 100,000 ugnot')).toBeVisible()
})

test('a recorded selection opens the matching live fund check on a phone', async ({ page }) => {
  const checks: string[] = []
  const livePaths = realms(LIVE_PROGRAM.release)
  const liveLabel = `live Fund #${LIVE_PROGRAM.id} (v${LIVE_PROGRAM.release})`
  const expectedHref = liveSpendingCheckURL('100000', 'maintenance')
  const liveWorkspace: Workspace = {
    height: LIVE_PROGRAM.snapshotHeight,
    program: {
      id: LIVE_PROGRAM.id, release: LIVE_PROGRAM.release, asset: 'ugnot', title: LIVE_PROGRAM.title, sponsor: 'g1sponsor', status: 'active',
      reserveFloor: '100000', period: '0', startHeight: '1597000', issueEndHeight: '1598800',
      periodBlocks: '300', maxHoldBlocks: '300', activeReservations: '0',
      balance: { funded: '1000000', available: '200000', reserved: '500000', claimable: '0', paid: '300000' },
      policies: {
        maintenance: { path: livePaths.maintenance, registered: true, periodCap: '800000', itemCap: '600000', used: '0' },
        reimbursements: { path: livePaths.reimbursements, registered: true, periodCap: '500000', itemCap: '300000', used: '0' },
      },
    },
    refund: null,
    activity: { maintenance: { items: [], next: null }, reimbursements: { items: [], next: null } },
  }
  await page.route('**/api/treasury?*', async (route) => {
    const query = new URL(route.request().url()).searchParams
    switch (query.get('view')) {
      case 'directory':
        await route.fulfill({ json: { programs: [liveWorkspace.program], next: null } })
        break
      case 'policy':
        await route.fulfill({ json: { submitter: 'g1submitter', reviewers: [] } })
        break
      case 'check':
        expect(query.get('release')).toBe(LIVE_PROGRAM.release)
        expect(query.get('program')).toBe(LIVE_PROGRAM.id)
        checks.push(`${query.get('lane')}:${query.get('amount')}`)
        await route.fulfill({ json: {
          amount: query.get('amount'), allowed: true, maxAllowed: '100000', shortfall: '0', bindingConstraint: '',
          itemRoom: '600000', periodRoom: '800000', available: '200000', poolRoom: '100000',
        } })
        break
      default:
        await route.fulfill({ json: liveWorkspace })
    }
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/check?amount=200000')

  const recorded = page.getByRole('region', { name: 'Can the fund cover this expense?' })
  const amount = recorded.getByLabel('Proposed amount in ugnot')
  const compare = recorded.getByRole('link', { name: `Compare recorded Fund #${DEMO.program} with ${liveLabel}` })
  await amount.fill('100000')
  await recorded.getByRole('radio', { name: 'Maintenance' }).check()
  await recorded.getByLabel('Include 100,000 ugnot emergency reserve floor').check()
  await expect(compare).toHaveAttribute('href', expectedHref)

  await amount.fill('')
  await expect(compare).toHaveCount(0)
  await expect(recorded.getByText(`Enter a valid amount before comparing with ${liveLabel}.`)).toBeVisible()
  await amount.fill('100000')
  await expect(compare).toHaveAttribute('href', expectedHref)

  await compare.click()
  await expect(page).toHaveURL(expectedHref)
  const live = page.getByRole('region', { name: 'Live spending check' })
  await expect(live.getByLabel('Amount in GNOT')).toHaveValue('0.10')
  await expect(live.getByRole('combobox', { name: /^Team\b/ })).toHaveValue('maintenance')
  await expect(live.getByText('Fits all four limits')).toBeVisible()
  await expect(live.locator('.spend-value')).toHaveText('0.10 GNOT')
  await expect(live.locator('.spend-value')).toHaveAttribute('title', '100,000 ugnot')
  await expect.poll(() => checks).toEqual(['maintenance:100000'])
})
