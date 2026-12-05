import { expect, test } from '@playwright/test'

test('an unknown address answers 404 with the Earmarked page and a way back into the app', async ({ page }) => {
  const response = await page.goto('/no-such-page')
  expect(response?.status()).toBe(404)
  await expect(page).toHaveTitle('Page not found · Earmarked')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Nothing is earmarked here.')
  await expect(main.getByRole('link', { name: 'Open the treasury' })).toHaveAttribute('href', '/treasury')
  await expect(main.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
  await expect(main.getByRole('navigation', { name: 'Elsewhere on Earmarked' }).getByRole('link')).toHaveText([
    'Spending check',
    'Sandbox',
    'Docs',
  ])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    await page.evaluate(() => document.documentElement.clientWidth),
  )
})
