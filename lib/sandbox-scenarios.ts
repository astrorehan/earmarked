import { evidenceCommitment, proofDigest, sampleReceiptFile } from './evidence'
import {
  attemptSandbox,
  createSandbox,
  SANDBOX_CHALLENGE_BLOCKS,
  SANDBOX_POLICIES,
  stepSandbox,
  type SandboxLane,
  type SandboxRole,
} from './sandbox'

export const SANDBOX_SAMPLE_NONCE = '5b'.repeat(32)
export const SANDBOX_PROGRAM_ID = '1'

export async function sampleSandboxDigest() {
  return proofDigest(sampleReceiptFile(), SANDBOX_SAMPLE_NONCE)
}

export const SANDBOX_SCENARIOS = {
  overspend: 'Try a 0.20 GNOT overspend',
  floor: 'Test emergency reserve protection',
  deadlock: 'Test 1–1 approver split',
  optimistic: 'Test guardian block vs finalize',
} as const
export type SandboxScenario = keyof typeof SANDBOX_SCENARIOS

export const SANDBOX_SCENARIO_STEPS: Record<SandboxScenario, string[]> = {
  overspend: [
    'Maintenance sets aside 0.60 GNOT.',
    'Reimbursements sets aside 0.30 GNOT from the same shared fund.',
    'A second expense of 0.20 GNOT is stopped because only 0.10 GNOT remains in the fund.',
  ],
  floor: [
    'Maintenance sets aside 0.60 GNOT.',
    'Reimbursements sets aside 0.30 GNOT.',
    'A second expense of 0.10 GNOT is stopped by the emergency reserve.',
    'Emergency draws the protected 0.10 GNOT emergency reserve.',
  ],
  deadlock: [
    'Maintenance sets aside 0.60 GNOT for Approver 3.',
    'Approver 3 is stopped from approving their own milestone.',
    'Approver 1 votes to approve.',
    'Approver 2 votes to reject, so the split vote releases the funds.',
  ],
  optimistic: [
    'Emergency sets aside 0.125 GNOT for an urgent request.',
    'A guardian blocks the request during the review window and returns the funds.',
    'Emergency files a second 0.125 GNOT request.',
    'The review window finishes unblocked and the viewer finalizes approval.',
  ],
}

export async function runSandboxScenario(scenario: SandboxScenario) {
  let state = createSandbox()
  const digest = await sampleSandboxDigest()

  async function hold(lane: SandboxLane, amount: bigint, recipient: SandboxRole = 'recipient', blocked = false) {
    const id = state.nextId[lane]
    const commitment = await evidenceCommitment(SANDBOX_PROGRAM_ID, lane, String(id), digest)
    const action = { type: 'reserve' as const, lane, amount, recipient, hold: 20, commitment, memo: 'Sandbox sample receipt' }
    const role = SANDBOX_POLICIES[lane].submitter
    state = blocked ? attemptSandbox(state, role, action).state : stepSandbox(state, role, action)
    return { id, lane, commitment }
  }

  switch (scenario) {
    case 'overspend':
    case 'floor':
      await hold('maintenance', 600_000n)
      await hold('reimbursements', 300_000n)
      await hold('reimbursements', scenario === 'overspend' ? 200_000n : 100_000n, 'recipient', true)
      if (scenario === 'floor') await hold('optimistic', 100_000n)
      break
    case 'deadlock': {
      const item = await hold('maintenance', 600_000n, 'reviewer3')
      state = attemptSandbox(state, 'reviewer3', { type: 'vote', ...item, approve: true }).state
      state = stepSandbox(state, 'reviewer1', { type: 'vote', ...item, approve: true })
      state = stepSandbox(state, 'reviewer2', { type: 'vote', ...item, approve: false })
      break
    }
    case 'optimistic': {
      const challenged = await hold('optimistic', 125_000n)
      state = stepSandbox(state, 'guardian', { type: 'veto', ...challenged, reason: 'Duplicate request' })
      const cleared = await hold('optimistic', 125_000n)
      state = stepSandbox(state, 'observer', { type: 'advance', blocks: SANDBOX_CHALLENGE_BLOCKS })
      state = stepSandbox(state, 'observer', { type: 'settle', ...cleared })
      break
    }
  }
  return state
}
