import { expect, test } from '@playwright/test'

test('a side card in the Built on ring comes to the front when clicked, then opens on Onyx', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const section = page.locator('#built-on')
  await section.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(section).toHaveAttribute('data-state', 'in')

  // Pointing at the stage pauses the rotation, so the ring holds still for the click.
  const stage = section.locator('.ecosystem-stage')
  await stage.hover({ position: { x: 20, y: 10 } })
  const front = section.locator('.ecosystem-ring-item[data-front]')
  const before = await front.locator('strong').textContent()
  const side = section.locator('.ecosystem-ring-item:not([data-front])').filter({ hasText: 'Budget v4' })
  const card = side.locator('.ecosystem-card')
  const box = (await card.boundingBox())!
  const stageBox = (await stage.boundingBox())!
  // Its outer edge is the part no other card covers.
  const leftOfCentre = box.x + box.width / 2 < stageBox.x + stageBox.width / 2
  await card.click({ position: { x: leftOfCentre ? 16 : box.width - 16, y: box.height / 2 } })
  await expect(front.locator('strong')).toHaveText('Budget v4')
  expect(before).not.toBe('Budget v4')
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(front.locator('.ecosystem-card')).toHaveAttribute('href', /^https:\/\/onyx\.testnets\.gno\.land\//)

  // Keyboard focus turns the ring as well.
  await page.keyboard.press('Shift+Tab')
  await expect(front.locator('strong')).toHaveText('Optimistic v5')
  await expect(front.locator('.ecosystem-card')).toBeFocused()
})
