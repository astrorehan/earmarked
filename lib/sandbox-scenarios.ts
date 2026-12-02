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
  overspend: 'Run 200k overspend check',
  floor: 'Test reserve floor block',
  deadlock: 'Test 1-1 reviewer deadlock',
  optimistic: 'Test optimistic veto vs settle',
} as const
export type SandboxScenario = keyof typeof SANDBOX_SCENARIOS

export const SANDBOX_SCENARIO_STEPS: Record<SandboxScenario, string[]> = {
  overspend: [
    'Maintenance reserves 600,000 ugnot.',
    'The Reimbursements lane reserves 300,000 ugnot from the same pool.',
    'A second expense of 200,000 ugnot is blocked because only 100,000 ugnot remains.',
  ],
  floor: [
    'Maintenance reserves 600,000 ugnot.',
    'The Reimbursements lane reserves 300,000 ugnot.',
    'A second expense of 100,000 ugnot is blocked by the reserve floor.',
    'Emergency reserves the protected 100,000 ugnot.',
  ],
  deadlock: [
    'Maintenance reserves 600,000 ugnot for Reviewer 3.',
    'Reviewer 3 is blocked from voting on their own milestone.',
    'Reviewer 1 votes to approve.',
    'Reviewer 2 votes to reject, so the deadlock releases the hold.',
  ],
  optimistic: [
    'Emergency proposes a 125,000 ugnot reservation.',
    'A guardian vetoes the proposal in the challenge window and releases the hold.',
    'Emergency proposes a second 125,000 ugnot reservation.',
    'The observer advances to the end of the challenge window and settles the proposal.',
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
