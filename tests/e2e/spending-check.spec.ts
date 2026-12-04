import { expect, test } from '@playwright/test'
import { DEMO, spendingCheckURL, transactionLink } from '../../lib/budget'

test('malformed recorded links show a recovery link without a substitute verdict', async ({ page }) => {
  const check = page.getByRole('region', { name: 'Can the fund cover this expense?' })
  for (const query of ['amount=0', 'amount=100000&amount=200000', 'lane=travel', 'reserve=invalid']) {
    await page.goto('/?' + query + '#live')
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
  await expect(verdict).toContainText('Onyx simulation · shared balance exceeded. The proposed next bill')
  await expect(verdict.getByRole('link')).toHaveCount(0)
  const trail = check.getByRole('region', { name: 'Reimbursements lane · Expense #1 · 300,000 ugnot' })
  await expect(trail.getByText(/original expense in v2 Program 1 was already reserved/)).toBeVisible()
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
  await expect(check.getByText(/What if · At this block/)).toBeVisible()
  await expect(check.getByRole('link', { name: 'Inspect the 600,000 ugnot Maintenance payout' })).toHaveAttribute(
    'href', transactionLink(DEMO.payoutTx),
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
