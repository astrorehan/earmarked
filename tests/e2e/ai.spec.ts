import { expect, test } from '@playwright/test'
import { AI_CLIENTS, AI_EXAMPLE_PROMPTS, MCP_SERVER_URL } from '../../lib/ai-connect'

test('/ai renders the server URL, all clients with copy buttons, prompts, tools, and safety notes', async ({ page }) => {
  await page.addInitScript(() => {
    const copied: string[] = []
    Object.assign(window, { __copiedValues: copied })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          copied.push(text)
        },
      },
    })
  })

  await page.goto('/ai')

  await expect(page).toHaveTitle(/Connect your AI/)
  await expect(page.getByRole('heading', { level: 1, name: 'Connect your AI' })).toBeVisible()
  await expect(page.getByText(MCP_SERVER_URL).first()).toBeVisible()

  const urlCopy = page.getByRole('button', { name: 'Copy Earmarked MCP server URL' })
  await expect(urlCopy).toBeVisible()
  await urlCopy.click()
  await expect(urlCopy).toHaveText('Copied')

  for (const client of AI_CLIENTS) {
    const card = page.locator(`article#${client.id}`)
    await expect(card.getByRole('heading', { level: 3, name: client.name })).toBeVisible()
    await expect(card.getByRole('button', { name: `Copy ${client.name} setup snippet` })).toBeVisible()
    await expect(card.getByRole('link', { name: client.helpLabel })).toHaveAttribute('href', client.helpUrl)
  }

  await page.getByRole('button', { name: 'Copy Claude Code setup snippet' }).click()
  await page.getByRole('button', { name: `Copy prompt: ${AI_EXAMPLE_PROMPTS[0].text}` }).click()

  const copied = await page.evaluate(() => (window as unknown as { __copiedValues: string[] }).__copiedValues)
  expect(copied).toEqual([
    MCP_SERVER_URL,
    `claude mcp add --transport http earmarked ${MCP_SERVER_URL}`,
    AI_EXAMPLE_PROMPTS[0].text,
  ])

  await expect(page.getByText('list_funds', { exact: true })).toBeVisible()
  await expect(page.getByText('prepare_fund', { exact: true })).toBeVisible()
  await expect(page.getByText('sign_and_broadcast', { exact: true })).toBeVisible()
  await expect(page.getByText('treasurer_report', { exact: true })).toBeVisible()
  await expect(page.getByText('Your AI never gets your keys.')).toBeVisible()
})

test('/ai has no horizontal scroll at 390px width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ai')

  await expect(page.getByRole('heading', { level: 1, name: 'Connect your AI' })).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('treasury workspace navigation links to /ai', async ({ page }) => {
  await page.route('**/api/treasury?*', (route) => route.abort())
  await page.goto('/treasury/playground')

  const link = page.getByRole('link', { name: 'Connect your AI' })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', '/ai')
})
