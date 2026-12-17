import { expect, test } from '@playwright/test'
import { FUND_7_URL, LIVE_PLACE, LIVE_PROGRAM, LIVE_PROGRAM_URL, liveCheckURL } from '../../components/landing/live-program'

test('hero shows the live fund CTA, Connect your AI CTA, and live What-If cases without overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1, name: 'Budgets the chain enforces.' })).toBeVisible()
  const primary = page.getByRole('link', { name: `Open live Fund #${LIVE_PROGRAM.id}` }).first()
  await expect(primary).toHaveAttribute('href', LIVE_PROGRAM_URL)
  await expect(page.getByRole('link', { name: 'Connect your AI' }).first()).toHaveAttribute('href', '/ai')

  const whatIf = page.locator('#what-if')
  await expect(whatIf).toContainText(`Live on ${LIVE_PLACE} · Fund #${LIVE_PROGRAM.id}`)
  await expect(whatIf).toContainText('Live on Gno.land mainnet')
  await whatIf.getByRole('button', { name: /AI agent asks 0\.08 GNOT/ }).click()
  await expect(whatIf.locator('.wi-scene.is-on .wi-open')).toHaveAttribute('href', liveCheckURL('agent', '80000'))
  await whatIf.getByRole('button', { name: /Reimbursements asks 0\.30 GNOT/ }).click()
  await expect(whatIf.locator('.wi-scene.is-on .wi-open')).toHaveAttribute('href', liveCheckURL('reimbursements', '300000'))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('a side card in the Built on ring comes to the front when clicked, then opens on Gno.land mainnet', async ({ page }) => {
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
  await expect(front.locator('.ecosystem-card')).toHaveAttribute('href', /^https:\/\/gno\.land\/p\/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6\/earmarked\/budget\/v4\$source$/)

  // Keyboard focus turns the ring as well.
  await page.keyboard.press('Shift+Tab')
  await expect(front.locator('strong')).toHaveText('Deposit addresses v6')
  await expect(front.locator('.ecosystem-card')).toBeFocused()
})

test('FAQ and Guarantees animate height smoothly and Built on cards are opaque', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  // Guarantees keep all collapsible panels mounted with CSS grid-template-rows transitions.
  const guarantees = page.locator('#guarantees')
  const tabs = guarantees.locator('.guarantee-tab')
  await expect(tabs).toHaveCount(4)
  await expect(guarantees.locator('.guarantee-tab-collapse')).toHaveCount(4)
  const collapseTransition = await guarantees
    .locator('.guarantee-tab-collapse')
    .first()
    .evaluate((el) => getComputedStyle(el).transitionProperty)
  expect(collapseTransition).toContain('grid-template-rows')
  await tabs.nth(1).click()
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'false')

  // Built on cards are solid/opaque (no backdrop blur or translucent side cards).
  const builtOn = page.locator('#built-on')
  await builtOn.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(builtOn).toHaveAttribute('data-state', 'in')
  const cardStyles = await builtOn.locator('.ecosystem-ring-item[data-front] .ecosystem-card').evaluate((el) => {
    const s = getComputedStyle(el)
    return { backdropFilter: s.backdropFilter, opacity: s.opacity, backgroundImage: s.backgroundImage }
  })
  expect(cardStyles.backdropFilter).toBe('none')
  expect(cardStyles.opacity).toBe('1')
  expect(cardStyles.backgroundImage).toContain('linear-gradient')

  // FAQ toggles smoothly via animated grid-template-rows panels.
  const faq = page.locator('#faq')
  const firstTrigger = faq.locator('.faq-trigger').first()
  const firstPanel = faq.locator('.faq-panel').first()
  const faqTransition = await firstPanel.evaluate((el) => getComputedStyle(el).transitionProperty)
  expect(faqTransition).toContain('grid-template-rows')
  await expect(firstTrigger).toHaveAttribute('aria-expanded', 'false')
  await firstTrigger.click()
  await expect(firstTrigger).toHaveAttribute('aria-expanded', 'true')
  await expect(firstPanel).toHaveAttribute('data-open', 'true')
  await faq.locator('.faq-trigger').nth(1).click()
  await expect(firstTrigger).toHaveAttribute('aria-expanded', 'false')
  await expect(faq.locator('.faq-trigger').nth(1)).toHaveAttribute('aria-expanded', 'true')
})

test('Who it is for scenes light up approval by approval, and stay lit with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const card = page.locator('.use-case-card[data-scene="hackathon"]')
  const lights = card.locator('.uc-light[data-on]')
  const lanterns = card.locator('.uc-pip[data-on]')

  // Out of sight the scene waits in the dark; once seen, two lanterns light the prize, then months 3 and 6 follow.
  await expect(lights).toHaveCount(0)
  await card.scrollIntoViewIfNeeded()
  await expect(card).toHaveAttribute('data-released', 'true', { timeout: 15_000 })
  await expect(lanterns).toHaveCount(2)
  await expect(lights).toHaveCount(5, { timeout: 15_000 })

  // Every picture of every scene exists.
  const pictures = page.locator('#use-cases img')
  await expect(pictures).toHaveCount(18)
  await expect.poll(() => pictures.evaluateAll((list) => list.filter((image) => !(image as HTMLImageElement).naturalWidth).length)).toBe(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await expect(page.locator('#use-cases .use-case-card[data-released="true"]')).toHaveCount(4)
  await expect(page.locator('#use-cases .uc-light[data-on]')).toHaveCount(14)
})

test('the shared balance lights one lane at a time, holds the lane pointed at, and rests with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const panel = page.locator('.flow-poster')
  const active = panel.locator('.diagram-node[data-active]')
  await expect(active).toHaveCount(0)
  await panel.scrollIntoViewIfNeeded()
  // A lane is one way in and its matching way out, with coins running between them.
  await expect(active).toHaveText([/^Donors/, /^Donor refunds/])
  await expect(panel.locator('.diagram-coins i')).toHaveCount(5)

  await panel.getByText('Approved payouts').hover()
  await expect(active).toHaveText([/^Reimbursements/, /^Approved payouts/])
  await page.waitForTimeout(5_000)
  await expect(active).toHaveText([/^Reimbursements/, /^Approved payouts/])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await panel.scrollIntoViewIfNeeded()
  await expect(panel.locator('.diagram-stream')).toHaveCount(8)
  await expect(active).toHaveCount(0)
  await expect(panel.locator('.diagram-coins')).toHaveCount(0)
})

test('the hero phone fades out before the copy below it at every width', async ({ page }) => {
  for (const width of [1440, 800, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const button = await page.locator('.phone-cta-bar').boundingBox()
    const copy = await page.locator('.hero-bottom .hero-description').boundingBox()
    expect(button!.y + button!.height, `${width}px`).toBeLessThan(copy!.y)
  }
})

test('Who it is for section shows four use cases, deep-links into the setup wizard, and drops setup on close', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const useCases = page.locator('#use-cases')
  await expect(useCases.getByRole('heading', { level: 2, name: 'Money more than one person puts in.' })).toBeVisible()
  const cards = useCases.locator('.use-case-card')
  await expect(cards).toHaveCount(4)

  await expect(cards.nth(0).getByRole('heading', { level: 3, name: 'Running a hackathon?' })).toBeVisible()
  await expect(cards.nth(0).getByRole('link', { name: /Testnet Fund #7 was set up from this template in one signature/ })).toHaveAttribute('href', FUND_7_URL)
  await expect(cards.nth(0).getByRole('link', { name: 'Start from the hackathon template' })).toHaveAttribute(
    'href',
    '/treasury?setup=hackathon-prize-pool',
  )
  await expect(cards.nth(1).getByRole('heading', { level: 3, name: 'Building as a team?' })).toBeVisible()
  await expect(cards.nth(2).getByRole('heading', { level: 3, name: 'Maintaining open source?' })).toBeVisible()
  await expect(cards.nth(3).getByRole('heading', { level: 3, name: 'Running a DAO or a grant program?' })).toBeVisible()

  await cards.nth(1).getByRole('link', { name: 'Start a team fund' }).click()
  await expect(page).toHaveURL(/\/treasury\?setup=hackathon-team$/, { timeout: 15_000 })

  const wizard = page.getByRole('dialog', { name: 'Create a fund' })
  await expect(wizard).toBeVisible()
  const teamFundCard = wizard.locator('.wizard-template-card', { hasText: 'Hackathon team fund' })
  await expect(teamFundCard).toHaveAttribute('aria-pressed', 'true')
  await expect(teamFundCard).toContainText('Pay back costs and split the prize.')

  // Closing the wizard drops the setup param so reloading stays on the lobby.
  await wizard.getByRole('button', { name: 'Close' }).click()
  await expect(wizard).toHaveCount(0)
  await expect(page).toHaveURL(/\/treasury$/)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Create a fund' })).toHaveCount(0)

  // An unknown setup template id leaves the lobby closed.
  await page.goto('/treasury?setup=not-a-real-template')
  await expect(page.getByRole('heading', { level: 1, name: 'Open a shared fund.' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Create a fund' })).toHaveCount(0)

  // Phone viewport has no horizontal overflow on the opened wizard from deep link.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury?setup=hackathon-team')
  await expect(page.getByRole('dialog', { name: 'Create a fund' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
