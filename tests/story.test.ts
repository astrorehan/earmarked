import assert from 'node:assert/strict'
import test from 'node:test'
import { assertEarmarkConserved } from '../lib/earmark-model'
import { assertSandboxConserved } from '../lib/sandbox'
import {
  AGENT_SAMPLE_DECISION_HASH,
  AGENT_SAMPLE_DECISION_RECORD,
  AGENT_VETO_REASON,
  buildRelease5Story,
  buildStory,
  formatStoryClock,
} from '../lib/story'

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

test('release 5 storyline conserves every bucket at every step and matches all spec numbers', async () => {
  const story = buildRelease5Story()

  assert.equal(story.scenes.length, 8)
  assert.equal(story.scenes[5].title, 'AI agent')
  assert.equal(story.scenes[5].shortTitle, 'Agent')
  assert.equal(story.scenes[6].title, 'Close & redeem')
  assert.equal(story.scenes[7].title, 'Donor receipt')
  assert.ok(story.totalDurationMs >= 80_000 && story.totalDurationMs <= 140_000)

  // Verify the sample decision hash is the exact SHA-256 of the sample record.
  const digestBytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(AGENT_SAMPLE_DECISION_RECORD)),
  )
  const expectedDigest = Array.from(digestBytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  assert.equal(AGENT_SAMPLE_DECISION_HASH, expectedDigest)

  for (const step of story.steps) {
    assertEarmarkConserved(step.state)
    assert.doesNotMatch(step.caption, /\bugnot\b/i)
    assert.doesNotMatch(step.caption, /\bblock\s*\d/i)
    assert.doesNotMatch(step.caption, /Dana Darurat/i)
    assert.doesNotMatch(step.ruleNote, /Dana Darurat/i)
    assert.doesNotMatch(step.caption, /\bRelease 5\b/)
    assert.doesNotMatch(step.logTitle, /\bRelease 5\b/)
    assert.doesNotMatch(step.ruleNote, /\bRelease 5\b/)
  }

  // Opening and completion copy reflect releases 5–6 without treating release 5 as newest.
  assert.match(story.steps[0].ruleNote, /Since release 5.*reserve floor/)
  const closeStep = story.steps.find((step) => step.kind === 'close')
  assert.ok(closeStep, 'expected close step')
  assert.match(closeStep.ruleNote, /since release 5 each bucket is refunded pro rata/)
  const finalStep = story.steps.at(-1)!
  assert.match(finalStep.caption, /^Releases 5–6 earmarks run complete:/)
  assert.equal(finalStep.logTitle, 'Releases 5–6 earmarks walkthrough complete')

  // Beat 2: Maintenance 700k refused with earmarked_elsewhere (500k general room, 0 earmark room, 300k elsewhere).
  const beat2 = story.steps.find((step) => step.sceneIndex === 1 && step.refused)
  assert.ok(beat2, 'expected earmarked_elsewhere refusal in beat 2')
  assert.equal(beat2.spendCheck?.bindingConstraint, 'earmarked_elsewhere')
  assert.equal(beat2.spendCheck?.generalRoom, 500_000n)
  assert.equal(beat2.spendCheck?.earmarkRoom, 0n)
  assert.equal(beat2.spendCheck?.elsewhereEarmarked, 300_000n)

  // Beat 3: Reimbursements 250k earmark-first -> 200k partial approval, 50k flows back to earmark.
  const partialStep = story.steps.find((step) => step.kind === 'partial')
  assert.ok(partialStep, 'expected partial approval step in beat 3')
  assert.equal(partialStep.split?.fromEarmark, 200_000n)
  assert.equal(partialStep.split?.fromGeneral, 0n)
  assert.equal(partialStep.split?.released, 50_000n)
  assert.equal(partialStep.state.policies.reimbursements.earmark.ledger.available, 100_000n)

  // Beat 4: Escalation anti-splitting — second 80k becomes Tier 3 with 160k exposure > 100k standard limit.
  const escalated = story.steps.find((step) => step.kind === 'escalate')
  assert.ok(escalated, 'expected tier 3 escalation step in beat 4')
  assert.equal(escalated.escalation?.tier, 3)
  assert.equal(escalated.escalation?.exposure, 160_000n)
  assert.equal(escalated.escalation?.standardLimit, 100_000n)

  // Beat 5: Freeze blocks 40k request, allows approved 80k withdrawal, and unfreezes after timelock.
  const frozenRefusal = story.steps.find((step) => step.sceneIndex === 4 && step.refused)
  assert.equal(frozenRefusal?.spendCheck?.bindingConstraint, 'lane_frozen')
  const frozenWithdraw = story.steps.find((step) => step.sceneIndex === 4 && step.kind === 'collect')
  assert.equal(frozenWithdraw?.amount, 80_000n)
  assert.equal(frozenWithdraw?.state.policies.escalation.frozen, true)
  const unfrozen = story.steps.find((step) => step.sceneIndex === 4 && step.freeze?.timelockDone)
  assert.equal(unfrozen?.state.policies.escalation.frozen, false)

  // Beat 6: AI agent (optimistic policy, 150k period cap, 50k item cap, 30-block window, Henrik & Darma).
  const agentSteps = story.steps.filter((step) => step.sceneIndex === 5)
  assert.ok(agentSteps.length >= 6, 'expected all AI agent story beats')
  for (const step of agentSteps) {
    assert.doesNotMatch(step.caption, /—/)
    assert.doesNotMatch(step.logTitle, /—/)
    assert.doesNotMatch(step.logDetail, /—/)
    assert.doesNotMatch(step.ruleNote, /—/)
  }

  const agentProposed = agentSteps.find((step) => step.kind === 'reserve' && step.amount === 40_000n)
  assert.ok(agentProposed, 'expected 40k agent proposal step')
  assert.equal(agentProposed.agent?.evidenceHash, AGENT_SAMPLE_DECISION_HASH)

  const agentCapRefusal = agentSteps.find((step) => step.refused)
  assert.ok(agentCapRefusal, 'expected 80k item-cap refusal step')
  assert.equal(agentCapRefusal.amount, 80_000n)
  assert.equal(agentCapRefusal.spendCheck?.bindingConstraint, 'item_cap')
  assert.equal(agentCapRefusal.spendCheck?.itemRoom, 50_000n)
  assert.equal(agentCapRefusal.state.policies.agent?.earmark.ledger.reserved, 40_000n)

  const agentVeto = agentSteps.find((step) => step.kind === 'veto')
  assert.ok(agentVeto, 'expected guardian veto step')
  assert.equal(agentVeto.veto?.reason, AGENT_VETO_REASON)
  assert.equal(agentVeto.veto?.returnedAmount, 45_000n)
  assert.equal(agentVeto.state.policies.agent?.earmark.ledger.available, 110_000n)

  const agentFinal = agentSteps.at(-1)!
  assert.equal(agentFinal.kind, 'collect')
  assert.equal(agentFinal.agent?.chapterComplete, true)
  assert.deepEqual(agentFinal.state.policies.agent?.earmark.ledger, {
    funded: 150_000n,
    available: 110_000n,
    reserved: 0n,
    claimable: 0n,
    paid: 40_000n,
  })
  assert.equal(agentFinal.state.usage.agent?.[0], 40_000n)

  // Beat 7 & 8: Final ledger and exact donor receipts.
  assert.deepEqual(story.finalAggregate, {
    funded: 1_050_000n,
    available: 0n,
    reserved: 0n,
    claimable: 0n,
    paid: 1_050_000n,
  })
  assert.equal(story.blockedCount, 3)
  assert.equal(story.vetoCount, 1)
  assert.equal(story.noraReceipt.stakes.length, 2)
  assert.equal(story.noraReceipt.stakes[0].gave, 300_000n)
  assert.equal(story.noraReceipt.stakes[0].spentFromShare, 200_000n)
  assert.equal(story.noraReceipt.stakes[0].redeemed, 100_000n)
  assert.equal(story.noraReceipt.stakes[1].earmark, 'agent')
  assert.equal(story.noraReceipt.stakes[1].gave, 150_000n)
  assert.equal(story.noraReceipt.stakes[1].spentFromShare, 40_000n)
  assert.equal(story.noraReceipt.stakes[1].redeemed, 110_000n)
  assert.equal(story.claireReceipt.stakes[0].gave, 600_000n)
  assert.equal(story.claireReceipt.stakes[0].spentFromShare, 160_000n)
  assert.equal(story.claireReceipt.stakes[0].redeemed, 440_000n)
})
