import { expect, test } from '@playwright/test'

test('a judge can click through the entire Releases 5–6 earmarks storyline without a wallet or Onyx calls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reads: string[] = []
  await page.route('**/api/treasury?*', (route) => {
    reads.push(route.request().url())
    return route.abort()
  })

  // Start on the shared fund story and open Releases 5–6 from the headline chapter list entry.
  await page.goto('/treasury/playground?story=core')
  await expect(page.getByRole('heading', { level: 1, name: 'Advanced walkthrough' })).toBeVisible()
  const editionPicker = page.getByRole('group', { name: 'Choose storyline' })
  const earmarksEdition = editionPicker.getByRole('button', { name: /Releases 5–6 · Earmarks/ })
  await expect(earmarksEdition).toBeVisible()
  await expect(earmarksEdition).not.toContainText('New')
  const headlineChapter = page.locator('.r5-headline-chapter')
  await expect(headlineChapter).toBeVisible()
  await expect(headlineChapter).toContainText('R5–6')
  await expect(headlineChapter).toContainText('Releases 5–6 · Earmarks & escalation')
  await headlineChapter.click()

  const stage = page.getByRole('region', { name: 'Releases 5–6 earmarks simulation stage' })
  const ruleInFocus = page.getByRole('region', { name: 'Rule in focus' })
  await expect(stage).toBeVisible()
  await expect(stage).toContainText('Releases 5–6 shared fund')

  // Pause auto-advance so every beat assertion is deterministic.
  const pauseBtn = page.getByRole('button', { name: 'Pause story' })
  if (await pauseBtn.isVisible()) {
    await pauseBtn.click()
  }

  // Beat 1: Opening 0.60 GNOT + Nora earmarks 0.30 GNOT for Reimbursements.
  await expect(stage).toContainText('0.60 GNOT')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('Nora gives 0.30 GNOT earmarked for Reimbursements')
  await expect(stage).toContainText('0.90 GNOT')

  // Beat 2: Maintenance 0.70 GNOT refused with earmarked_elsewhere.
  await page.getByRole('button', { name: 'Releases 5–6 beat 2: Earmark boundary' }).click()
  await expect(stage).toContainText('0.70 GNOT refused (earmarked elsewhere)')
  await expect(ruleInFocus).toContainText('Maintenance earmark room')
  await expect(ruleInFocus).toContainText('0.50 GNOT · Blocked')
  await expect(ruleInFocus).toContainText('0.30 GNOT · Locked')

  // Beat 3: Partial approval (0.20 of 0.25 GNOT with note, 0.05 GNOT back to earmark).
  await page.getByRole('button', { name: 'Releases 5–6 beat 3: Partial approval' }).click()
  await expect(stage).toContainText('0.25 GNOT')
  await expect(ruleInFocus).toContainText('From Reimbursements earmark')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('Receipt shows 0.20 GNOT')
  await expect(ruleInFocus).toContainText('+0.05 GNOT')

  // Beat 4: Anti-splitting approval matrix — second 0.08 GNOT escalates to Tier 3 (0.16 GNOT > 0.10 GNOT).
  await page.getByRole('button', { name: 'Releases 5–6 beat 4: Approval matrix' }).click()
  await expect(stage).toContainText('Tier 2')
  await page.getByRole('button', { name: 'Next step →' }).click() // Tier 2 approved
  await page.getByRole('button', { name: 'Next step →' }).click() // David collects #1
  await page.getByRole('button', { name: 'Next step →' }).click() // Second 0.08 GNOT -> Tier 3
  await expect(stage).toContainText('Anti-splitting: 0.16 GNOT exposure > 0.10 limit → Tier 3')
  await expect(ruleInFocus).toContainText('0.16 GNOT · Tier 3')

  // Beat 5: Instant freeze, blocked 0.04 GNOT request, approved 0.08 GNOT still withdraws, unfreeze timelock.
  await page.getByRole('button', { name: 'Releases 5–6 beat 5: Freeze & timelock' }).click()
  await expect(stage).toContainText('Frozen instantly')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('0.04 GNOT stopped — Escalation is frozen')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('David still collected 0.08 GNOT')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('waiting for governance timelock')
  await page.getByRole('button', { name: 'Next step →' }).click()
  await expect(stage).toContainText('Escalation unfrozen')

  // Beat 6: AI agent (optimistic policy, 0.05 GNOT item cap, 0.15 GNOT period cap, 30-block window, guardians Henrik & Darma).
  await page.getByRole('button', { name: 'Releases 5–6 beat 6: AI agent' }).click()
  const agentDesk = page.getByRole('article', { name: 'AI agent team desk' })
  await expect(agentDesk).toBeVisible()
  await expect(agentDesk).toContainText('AI agent')
  await expect(agentDesk).toContainText('Your own AI, its own key')
  await expect(agentDesk).toContainText('0.15 GNOT')

  await page.getByRole('button', { name: 'Next step →' }).click() // 0.04 GNOT proposed + sample digest
  await expect(agentDesk).toContainText('Sample decision digest')
  await expect(agentDesk).toContainText('a04d5a4d...03de')

  await page.getByRole('button', { name: 'Next step →' }).click() // 0.08 GNOT refused at 0.05 GNOT item cap
  await expect(agentDesk).toContainText('0.08 GNOT refused at the 0.05 GNOT item cap')
  await expect(ruleInFocus).toContainText('Item cap (per request)')
  await expect(ruleInFocus).toContainText('0.05 GNOT · Blocked')

  await page.getByRole('button', { name: 'Next step →' }).click() // 0.045 GNOT proposed to NetOps
  await expect(agentDesk).toContainText('0.045 GNOT held for NetOps')

  await page.getByRole('button', { name: 'Next step →' }).click() // Henrik vetoes with reason
  await expect(agentDesk).toContainText('No invoice yet. Resubmit with the invoice.')
  await expect(ruleInFocus).toContainText('No invoice yet. Resubmit with the invoice.')

  await page.getByRole('button', { name: 'Next step →' }).click() // Keeper settles after challenge window
  await expect(agentDesk).toContainText('Maya settled 0.04 GNOT for CloudHost')

  await page.getByRole('button', { name: 'Next step →' }).click() // CloudHost withdraws -> final chapter state + /ai CTA
  await expect(agentDesk).toContainText('0.15 GNOT')
  await expect(agentDesk).toContainText('0.04 GNOT')
  await expect(agentDesk).toContainText('0.11 GNOT')
  await expect(agentDesk).toContainText('0.04 / 0.15 GNOT')
  const connectAiLink = agentDesk.getByRole('link', { name: /Connect your AI/ })
  await expect(connectAiLink).toBeVisible()
  await expect(connectAiLink).toHaveAttribute('href', '/ai')

  // Beat 7 & 8: Close, pro-rata donor redeem, and Donor Receipt.
  await page.getByRole('button', { name: 'Releases 5–6 beat 8: Donor receipt' }).click()
  const receipts = page.getByRole('region', { name: 'Donor receipts' })
  await expect(receipts).toContainText('Nora’s donor receipt')
  await expect(receipts).toContainText('0.30 GNOT')
  await expect(receipts).toContainText('0.20 GNOT')
  await expect(receipts).toContainText('0.10 GNOT')
  await expect(receipts).toContainText('0.15 GNOT')
  await expect(receipts).toContainText('0.04 GNOT')
  await expect(receipts).toContainText('0.11 GNOT')
  await expect(receipts).toContainText('Claire’s treasurer receipt')
  await expect(receipts).toContainText('0.60 GNOT')
  await expect(receipts).toContainText('0.16 GNOT')
  await expect(receipts).toContainText('0.44 GNOT')

  const summary = page.getByRole('region', { name: 'Releases 5–6 run summary' })
  await expect(summary).toContainText('0.40 GNOT')
  await expect(summary).toContainText('0.65 GNOT')
  await expect(page.getByRole('button', { name: 'Replay story' })).toBeVisible()

  // Deep link ?story=release5 also opens Releases 5–6 directly and fits mobile (390px) cleanly, including the AI agent beat.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/treasury/playground?story=release5')
  await expect(page.getByRole('region', { name: 'Releases 5–6 earmarks simulation stage' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const mobilePause = page.getByRole('button', { name: 'Pause story' })
  if (await mobilePause.isVisible()) {
    await mobilePause.click()
  }
  await page.getByRole('button', { name: 'Releases 5–6 beat 6: AI agent' }).click()
  await expect(page.getByRole('article', { name: 'AI agent team desk' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  // Switching back to Core shared fund keeps existing 6 scenes working.
  await page.getByRole('group', { name: 'Choose storyline' }).getByRole('button', { name: /Shared fund/ }).click()
  await page.getByRole('button', { name: 'Scene 6: Final tally' }).click()
  await expect(page.getByRole('region', { name: 'Treasury run summary' })).toContainText('0.925 GNOT')
  expect(reads).toEqual([])
})
