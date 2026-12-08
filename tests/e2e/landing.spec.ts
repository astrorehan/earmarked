import { expect, test } from '@playwright/test'
import { LIVE_PROGRAM, LIVE_PROGRAM_URL, liveCheckURL } from '../../components/landing/live-program'

test('hero shows the live fund CTA, Connect your AI CTA, and live What-If cases without overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Budgets the chain enforces.' })).toBeVisible()
  const primary = page.getByRole('link', { name: `Open live Fund #${LIVE_PROGRAM.id}` }).first()
  await expect(primary).toHaveAttribute('href', LIVE_PROGRAM_URL)
  await expect(page.getByRole('link', { name: 'Connect your AI' }).first()).toHaveAttribute('href', '/ai')

  const whatIf = page.locator('#what-if')
  await expect(whatIf).toContainText(`Live on Onyx · v${LIVE_PROGRAM.release} Fund #${LIVE_PROGRAM.id}`)
  await whatIf.getByRole('button', { name: /AI agent asks 0\.08 GNOT/ }).click()
  await expect(whatIf.locator('.wi-scene.is-on .wi-open')).toHaveAttribute('href', liveCheckURL('agent', '80000'))
  await whatIf.getByRole('button', { name: /Reimbursements asks 0\.30 GNOT/ }).click()
  await expect(whatIf.locator('.wi-scene.is-on .wi-open')).toHaveAttribute('href', liveCheckURL('reimbursements', '300000'))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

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
  await expect(front.locator('strong')).toHaveText('Deposit addresses v6')
  await expect(front.locator('.ecosystem-card')).toBeFocused()
})
