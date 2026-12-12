import { expect, test } from '@playwright/test'

test('scrollbars float over the page and the event log as a draggable pill', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 })
  await page.goto('/treasury/playground?story=core')
  // The last scene stops the run, so the page keeps one height while it is scrolled.
  await page.getByRole('button', { name: /Scene 6: Final tally/ }).click()
  await expect(page.getByRole('button', { name: 'Replay story' })).toBeVisible()

  // No room is kept for a native bar.
  const widths = await page.evaluate(() => ({ client: document.documentElement.clientWidth, inner: window.innerWidth }))
  expect(widths.client).toBe(widths.inner)

  const pageThumb = page.locator('.os-thumb[data-axis="y"][data-visible]')
  await expect(pageThumb).toHaveCount(0)
  await page.mouse.move(640, 400)
  await page.mouse.wheel(0, 400)
  await expect(pageThumb).toHaveCount(1)
  const box = await pageThumb.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x + box!.width).toBeGreaterThan(1280 - 14)
  // It fades again once scrolling stops.
  await expect(pageThumb).toHaveCount(0, { timeout: 3000 })

  // Dragging the pill scrolls the page.
  await page.mouse.move(1278, 300)
  await expect(pageThumb).toHaveCount(1)
  const before = await page.evaluate(() => window.scrollY)
  const thumb = (await pageThumb.boundingBox())!
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
  // The pill thickens under the pointer before it is grabbed.
  await expect.poll(async () => (await pageThumb.boundingBox())?.width ?? 0).toBeGreaterThan(thumb.width)
  await page.mouse.down()
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2 + 120, { steps: 6 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50)

  // A scrolling panel gets its own pill along its right edge while hovered.
  const log = page.locator('.story-log-list')
  await log.scrollIntoViewIfNeeded()
  await expect.poll(() => log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await log.hover()
  const logBox = (await log.boundingBox())!
  const thumbs = page.locator('.os-thumb[data-axis="y"][data-visible]')
  await expect
    .poll(async () => {
      for (const candidate of await thumbs.all()) {
        const b = await candidate.boundingBox()
        if (b && Math.abs(b.x + b.width + 3 - (logBox.x + logBox.width)) < 2) return true
      }
      return false
    })
    .toBe(true)
})
