import { expect, test } from '@playwright/test'

test('the demo looks the same opened from the landing page as opened directly', async ({ page }) => {
  await page.setViewportSize({ width: 1367, height: 877 })
  const stage = page.locator('.story-stage')
  const layout = () => stage.evaluate((element) => ({
    cutOff: element.scrollHeight - element.clientHeight,
    belowControls: Math.round(element.getBoundingClientRect().top - document.querySelector('.story-rail')!.getBoundingClientRect().top),
  }))

  // Landing page, live fund, then the demo in the navigation, without a reload: the landing page's styles stay loaded.
  await page.goto('/')
  await page.getByRole('link', { name: /^Open live Fund/ }).first().click()
  await page.waitForURL('**/treasury?**')
  await page.getByLabel('Primary sidebar').getByRole('link', { name: 'Guided demo' }).click()
  await expect(page.getByRole('heading', { name: 'You’re the treasurer' })).toBeVisible()
  await page.getByRole('tab', { name: 'Advanced' }).click()
  await expect(stage).toBeVisible()
  await expect.poll(layout).toEqual({ cutOff: 0, belowControls: 0 })
})
