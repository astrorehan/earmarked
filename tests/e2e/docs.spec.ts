import { expect, test, type Page } from '@playwright/test'
import { RECORDED } from '../../components/docs/evidence'
import { TESTNET_RELEASE, transactionLink } from '../../lib/budget'

/** The explorer marks its tab pill ready in a layout effect, so the page has hydrated and keys and clicks land. */
async function hydrated(page: Page) {
  await expect(page.locator('.lx-tabs-thumb')).toHaveAttribute('data-ready', '')
}

test('the docs follow a request through each lane and link its Onyx receipts', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Docs', exact: true }).click()
  await expect(page).toHaveURL(/\/docs$/)
  await expect(page).toHaveTitle(/^Docs · Earmarked/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One fund. Every spend earmarked.')
  await hydrated(page)
  const header = page.locator('header.docs-header')
  await expect(header.getByRole('link', { name: 'Earmarked home' })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Search the docs' })).toBeVisible()
  await expect(header.getByRole('link', { name: /Open the app/ })).toHaveAttribute('href', '/treasury')
  await expect(header.getByRole('link', { name: 'Earmarked on GitHub' })).toBeVisible()

  const explorer = page.getByRole('region', { name: 'Request explorer' })
  const tabs = explorer.getByRole('tab')
  await expect(tabs).toHaveText([
    'Maintenance', 'Reimbursements', 'Open grants', 'Emergency', 'AI agent', 'Stipends', 'Deposit addresses', 'Spending check', 'Close & refund',
  ])
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
  const panel = explorer.getByRole('tabpanel')
  await expect(panel).toHaveAccessibleName('Maintenance')
  await expect(panel.getByRole('link', { name: '1,552,738' })).toHaveAttribute('href', transactionLink(RECORDED.quorum[0].hash, TESTNET_RELEASE))

  // Arrow keys move along the tabs and wrap around.
  await tabs.first().focus()
  await page.keyboard.press('ArrowLeft')
  await expect(tabs.last()).toBeFocused()
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(panel).toHaveAccessibleName('Open grants')
  await page.keyboard.press('ArrowRight')
  await expect(panel).toHaveAccessibleName('Emergency')

  const outcomes = panel.getByRole('group', { name: 'Outcome' }).getByRole('button')
  await expect(outcomes.first()).toHaveAttribute('aria-pressed', 'true')
  await outcomes.filter({ hasText: 'A guardian vetoes' }).click()
  await expect(outcomes.filter({ hasText: 'A guardian vetoes' })).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByRole('img', { name: /Veto\(\) on the optimistic realm/ })).toBeVisible()
  await expect(panel.getByRole('link', { name: '1,552,761' })).toHaveAttribute('href', transactionLink(RECORDED.veto[1].hash, TESTNET_RELEASE))

  // The spec link lands on its section in the reader, which the sidebar marks as current.
  await panel.getByRole('link', { name: 'Read the spec' }).click()
  await expect(page).toHaveURL(/#emergency-challenge-veto$/)
  await expect(page.getByRole('heading', { level: 3, name: /Emergency: optimistic challenge-veto/ })).toBeInViewport()
  const sidebar = page.getByRole('complementary', { name: 'Docs sections' }).getByRole('navigation', { name: 'Sections' })
  await expect(sidebar.getByRole('link', { name: 'Emergency: optimistic challenge-veto' }))
    .toHaveAttribute('aria-current', 'location')
})

test('the reader searches every section and copies a part as Markdown with working links', async ({ page, context }) => {
  await page.goto('/docs')
  await hydrated(page)
  const reader = page.getByRole('region', { name: 'The full reference, on one page.' })
  const search = reader.getByRole('searchbox', { name: 'Search the docs' })
  const count = reader.getByRole('complementary').getByRole('status')
  await expect(count).toHaveText('39 sections')

  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await page.keyboard.type('quorum')
  await expect(count).toHaveText(/^\d+ matching sections?$/)
  await expect(reader.getByRole('heading', { level: 3, name: /Maintenance: M-of-N quorum/ })).toBeVisible()
  await expect(reader.getByRole('heading', { level: 3, name: /Read a treasury/ })).toBeHidden()

  await search.fill('zzzz')
  await expect(count).toHaveText('No matching sections')
  await expect(reader.getByText('No sections match “zzzz”.')).toBeVisible()
  await reader.getByRole('button', { name: 'PruneClosed' }).click()
  await expect(search).toHaveValue('PruneClosed')
  await expect(search).toBeFocused()
  await expect(reader.getByRole('heading', { level: 3, name: /Storage reclaimed/ })).toBeVisible()

  await search.fill('')
  await expect(count).toHaveText('39 sections')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const guide = reader.getByRole('article', { name: 'Using Earmarked, start to finish' })
  await guide.getByRole('button', { name: 'Copy Guide as Markdown' }).click()
  await expect(guide.getByRole('button', { name: 'Copy Guide as Markdown' })).toHaveAttribute('data-state', 'copied')
  const markdown = await page.evaluate(() => navigator.clipboard.readText())
  expect(markdown).toMatch(/^# 01 · Guide: Using Earmarked, start to finish\n/)
  expect(markdown).toContain('\n## Check a spend first\n')
  const origin = new URL(page.url()).origin
  expect(markdown).toContain(`](${origin}/treasury`)
  expect(markdown).not.toMatch(/\]\((?:#|\/)/)
})

test('on a phone the docs fit the width and the Sections menu jumps to a section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/docs')
  await hydrated(page)

  // The explorer stacks its rail, and the blueprint scrolls inside its own frame.
  const frame = page.locator('.bp-frame')
  await expect(frame).toBeVisible()
  const overflow = await frame.evaluate((node) => node.scrollWidth - node.clientWidth)
  expect(overflow).toBeGreaterThan(0)
  for (const top of [0, 4000, 8000, 12000, 20000]) {
    await page.evaluate((y) => window.scrollTo(0, y), top)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }

  const menu = page.getByRole('button', { name: 'Sections', exact: true })
  await menu.scrollIntoViewIfNeeded()
  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  const list = page.locator('.dx-sections-pop').getByRole('navigation', { name: 'Sections' })
  await list.getByRole('link', { name: 'The spending limits' }).click()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page).toHaveURL(/#four-limits$/)
  const heading = page.getByRole('heading', { level: 3, name: /The spending limits/ })
  await expect(heading).toBeInViewport()
  // The heading clears both the floating header and the sticky search bar.
  const bar = await page.locator('.dx-sidebar').boundingBox()
  const box = await heading.boundingBox()
  expect(box!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1)

  await menu.click()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(menu).toBeFocused()
})
