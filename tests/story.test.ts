import assert from 'node:assert/strict'
import test from 'node:test'
import { assertSandboxConserved } from '../lib/sandbox'
import { buildStory, formatStoryClock } from '../lib/story'

test('story engine runs all 6 scenes to the exact final ledger and conserves funds', async () => {
  const story = await buildStory()

  assert.equal(story.scenes.length, 6)
  assert.equal(story.finalLedger.funded, '1000000')
  assert.equal(story.finalLedger.paid, '925000')
  assert.equal(story.finalLedger.available, '75000')
  assert.equal(story.finalLedger.reserved, '0')
  assert.equal(story.finalLedger.claimable, '0')
  assertSandboxConserved(story.finalState)

  // Every intermediate step must conserve the 1.00 GNOT balance.
  for (const step of story.steps) {
    assertSandboxConserved(step.state)
  }

  // Final tallies match the story wrap-up.
  assert.equal(story.blockedCount, 2)
  assert.equal(story.vetoCount, 1)
  const lastStep = story.steps.at(-1)!
  assert.equal(lastStep.paidByPayee.cloudhost, 300_000n)
  assert.equal(lastStep.paidByPayee.sophie, 500_000n)
  assert.equal(lastStep.paidByPayee.netops, 125_000n)
  assert.ok(story.totalDurationMs >= 35_000 && story.totalDurationMs <= 46_000)
})

test('scenes 3 and 4 are refused by the expected self-approval and emergency reserve rules', async () => {
  const story = await buildStory()

  const scene3Refusal = story.steps.find((step) => step.sceneIndex === 2 && step.refused)
  assert.ok(scene3Refusal, 'expected a refused self-approval step in scene 3')
  assert.equal(scene3Refusal.actor, 'reviewer3')
  assert.match(scene3Refusal.refusalReason ?? '', /Self-approval blocked/)

  const scene4Refusal = story.steps.find((step) => step.sceneIndex === 3 && step.refused)
  assert.ok(scene4Refusal, 'expected a refused reserve-protection step in scene 4')
  assert.equal(scene4Refusal.actor, 'clerk')
  assert.equal(scene4Refusal.spendCheck?.bindingConstraint, 'reserve_floor')
  assert.equal(scene4Refusal.spendCheck?.maxAllowed, 100_000n)
  assert.match(scene4Refusal.refusalReason ?? '', /Emergency reserve is protected/)

  // Scene 5 exercises guardian block (veto) and review window finalization (settle).
  const scene5Steps = story.steps.filter((step) => step.sceneIndex === 4)
  assert.ok(scene5Steps.some((step) => step.kind === 'veto' && step.actor === 'guardian'))
  assert.ok(scene5Steps.some((step) => step.kind === 'window'))
  assert.ok(scene5Steps.some((step) => step.kind === 'settle'))
  assert.ok(scene5Steps.some((step) => step.kind === 'collect' && step.payeeId === 'netops'))
})

test('story captions avoid jargon like ugnot and raw block numbers', async () => {
  const story = await buildStory()
  for (const step of story.steps) {
    assert.doesNotMatch(step.caption, /\bugnot\b/i)
    assert.doesNotMatch(step.caption, /\bblock\s*\d/i)
    assert.doesNotMatch(step.caption, /Dana Darurat/i)
  }
  assert.equal(formatStoryClock(0), '0:00')
  assert.equal(formatStoryClock(14_500), '0:14')
})
