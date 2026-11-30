import { expect, test } from '@playwright/test'
import { DEMO, spendingCheckURL, transactionLink } from '../../lib/budget'

test('a visitor can compare, share and verify a historical expense without a wallet', async ({
  page, context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('link', { name: 'Check a 200,000 ugnot expense' }).click()
  const check = page.getByRole('region', { name: 'Can the fund cover this expense?' })
  await expect(check.getByText('Short by 100,000 ugnot')).toBeVisible()
  await expect(check.getByText(/Onyx simulation · shared balance exceeded/)).toBeVisible()

  const smaller = check.getByRole('link', { name: '100,000 ugnot', exact: true })
  await smaller.focus()
  await page.keyboard.press('Enter')
  await expect(smaller).toHaveAttribute('aria-current', 'true')
  await expect(check.getByText('Fits all three limits')).toBeVisible()
  await expect(check.getByText(/What if · At this block/)).toBeVisible()
  await expect(check.getByRole('link', { name: 'Verify the 600,000 payout' })).toHaveAttribute(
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
