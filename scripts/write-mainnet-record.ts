/**
 * Writes docs/MAINNET.md from docs/evidence/mainnet.json and the mainnet records the docs site shows
 * (components/docs/mainnet.ts), so the two never disagree. Run: npx tsx scripts/write-mainnet-record.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { explorerPath, programURL, transactionLink } from '../lib/budget'
import {
  MAINNET,
  MAINNET_CHECKS,
  MAINNET_DEPLOYER,
  MAINNET_LEDGERS,
  MAINNET_PACKAGES,
  MAINNET_RECORDED,
} from '../components/docs/mainnet'

const root = resolve(import.meta.dirname, '..')
const evidence = JSON.parse(readFileSync(resolve(root, 'docs/evidence/mainnet.json'), 'utf8'))
const site = 'https://earmarked.space'

type Step = {
  id: string
  program: string
  module: string
  function: string
  signer_role: string
  simulated: boolean
  status: string
  expected_error?: string
  error: string | null
  tx_hash: string | null
  block_height: number | null
}

const formatBlock = (height: number) => height.toLocaleString('en-US')
const tx = (hash: string, block: string) => `[${block}](${transactionLink(hash.replace(/^0x/, ''), 'mainnet')})`
const recorded = (key: keyof typeof MAINNET_RECORDED) => MAINNET_RECORDED[key].map(({ block, hash }) => tx(hash, block)).join(', ')

const fundNames: Record<string, string> = {
  program_c: 'Fund #1',
  program_d: 'Fund #2',
  stipends_showcase: 'Fund #3',
  stipends_judges: 'Fund #3',
  program_a: 'Fund #4',
  govdao_return: 'Fund #5',
}

const session = evidence.agent_session
// The agent's session key and its proposal are recorded beside the steps, not among them.
const steps: Step[] = [
  ...evidence.steps,
  { id: 'program_c.agent.session_create', program: 'program_c', module: 'gnokey', function: 'session create', signer_role: 'agent', simulated: false, status: session.create.status, error: null, tx_hash: session.create.tx_hash, block_height: session.create.block_height },
  { id: 'program_c.agent.propose_4_session_key', program: 'program_c', module: 'optimistic', function: 'Propose', signer_role: 'agent session key', simulated: false, status: session.proposal.status, error: null, tx_hash: session.proposal.tx_hash, block_height: session.proposal.block_height },
].sort((a, b) => (a.block_height ?? 0) - (b.block_height ?? 0))
const sent = steps.filter((step) => step.tx_hash)
const refused = steps.filter((step) => step.simulated && step.status === 'expected_error')
const judges = evidence.stipends_judges
const govdao = evidence.govdao_return
const budget = evidence.packages.budget

const byId = new Map(steps.map((step) => [step.id, step]))
/** Links to the transactions of the named steps, in order. */
const at = (...ids: string[]) => ids.map((id) => {
  const step = byId.get(id)
  if (!step?.tx_hash || !step.block_height) throw new Error(`no transaction for ${id}`)
  return tx(step.tx_hash, formatBlock(step.block_height))
}).join(', ')
/** How many of the run's checks on a fund's final state passed. */
const assertions = (program: string) => {
  const { checks = [] } = (evidence.assertions as Record<string, { checks?: { ok: boolean }[] }>)[program] ?? {}
  const passed = checks.filter((check) => check.ok).length
  if (!checks.length || passed !== checks.length) throw new Error(`assertions for ${program}: ${passed}/${checks.length}`)
  return `${passed} checks on its final state passed`
}

const lines: string[] = []
const push = (...text: string[]) => lines.push(...text)

push(
  '# Gno.land mainnet record',
  '',
  'Release 6 of Earmarked runs on **Gno.land mainnet** (`gnoland-1`), deployed by',
  `\`${MAINNET_DEPLOYER}\`, the same address and the same package paths as on the Onyx testnet. The five showcase funds`,
  'were built on 17 December 2026 by the script that built the Onyx ones (`scripts/onyx_release6.py`), with real GNOT.',
  '',
  'Every block number below links to the raw transaction receipt on the mainnet RPC. The data comes from',
  '[`evidence/mainnet.json`](evidence/mainnet.json), which the run wrote as it went. The Onyx record is',
  '[`ONYX.md`](ONYX.md).',
  '',
  '## Open it',
  '',
  '| Fund | What it shows | In the app | In gnoweb |',
  '|---|---|---|---|',
  `| **#1** Gno Ecosystem Q1 Earmarked Grant | Five teams, donor earmarks, a capped AI agent with a guardian veto; open for requests | [Workspace](${site}${programURL('mainnet', '1')}) | [Ledger](${MAINNET_LEDGERS.fund1}) |`,
  `| **#2** Gnome Tavern Open Micro-Grants Pool | Anyone on Gno.land applies; a committee decides by quorum and can grant less | [Workspace](${site}${programURL('mainnet', '2')}) | [Ledger](${MAINNET_LEDGERS.fund2}) |`,
  `| **#3** Contributor Stipends | Recurring payments; anyone runs \`PayDue\` when one is due | [Stipends](${site}/treasury/teams/stipends?program=3&release=mainnet) | [Schedules](${MAINNET_LEDGERS.fund3Stipends}) |`,
  `| **#4** Settled Earmark Showcase | A whole life: partial approval, three-tier approval, freeze, close, pro-rata redeem | [Workspace](${site}${programURL('mainnet', '4')}) | [Ledger](${MAINNET_LEDGERS.fund4}) |`,
  `| **#5** GovDAO Return Proof | The unspent share of a GovDAO-refunded earmark went back to the real GovDAO treasury | [Workspace](${site}${programURL('mainnet', '5')}) | [Ledger](${MAINNET_LEDGERS.fund5}) |`,
  '',
  '## The packages',
  '',
  '| Package | Path | Live at block |',
  '|---|---|---|',
  ...MAINNET_PACKAGES.map(({ name, path, deploy }) => `| ${name} | [\`${path}\`](${explorerPath('mainnet', path)}) | ${tx(deploy.hash, deploy.block)} |`),
  '',
  'Mainnet keeps a new package inert until its automatic code review ([GPAS](https://gpas.gno.land/)) passes it, and enables',
  `it an hour later. Enabling Budget v4 failed twice (uploads at blocks ${budget.superseded_uploads.map((upload: { height: number }) => formatBlock(upload.height)).join(' and ')}): mainnet's type check`,
  'refuses a package that declares a name of a Gno builtin, and one of its function parameters was named `cap`. Onyx',
  'never ran that check. The treasury, policy, stipends and deposit code on mainnet is byte-identical to Onyx release 6; only',
  '`presentation.gno` in `budget/v4` changed to pass mainnet\'s check (renaming `cap` to `limit`, hoisting two named segment types and adding an `svgText` helper), affecting only how the budget bar is drawn.',
  'The third upload went live, and GPAS reviewed the realms above once their import was live. Some small probe',
  'packages under `.../earmarked/probe/` were used to find the cause; they hold no funds and nothing imports them.',
  '',
  'The deployed files match this repository byte for byte. This reads each one back with `vm/qfile`:',
  '',
  '```sh',
  'node scripts/verify-release-hashes.mjs --mainnet',
  '# mainnet: 14/14 files match vm/qfile on Gno.land mainnet',
  '```',
  '',
  '## What the chain refuses, live',
  '',
  'Fund #1 holds the same balances as Onyx Fund #3, so its spending check gives the same verdicts. Each link renders the',
  'check on chain, with no wallet:',
  '',
  `- [Maintenance asks 0.30 GNOT](${MAINNET_CHECKS.earmarkedElsewhere}): refused, the money is earmarked for other teams.`,
  `- [Maintenance asks 0.15 GNOT](${MAINNET_CHECKS.reserveFloor}): refused, it would dig into the reserve floor.`,
  `- [The AI agent asks 0.08 GNOT](${MAINNET_CHECKS.agentItemCap}): refused, above its item cap.`,
  `- [Reimbursements asks 0.30 GNOT](${explorerPath('mainnet', MAINNET.treasury, '1/check/reimbursements/300000')}): allowed, 0.25 GNOT from its earmark and 0.05 GNOT from the general pool.`,
  '',
  '## What each fund did',
  '',
  `**Fund #1, live** (${assertions('program_c')}). Five teams, donor earmarks for Reimbursements and the AI agent, and`,
  `requests waiting in each team. A donor earmarked money at ${at('program_c.fund_earmark_reimbursements', 'program_c.fund_earmark_agent')}; a maintenance`,
  `reviewer voted at ${at('program_c.maintenance.vote_1_reviewer1')}. The \`agent\` team: proposal #1 settled by a keeper and collected by`,
  `the payee (${at('program_c.agent.propose_1', 'program_c.agent.settle_1_keeper', 'program_c.agent.withdraw_1_payee2')}), #2 vetoed by a guardian`,
  `(${at('program_c.agent.propose_2', 'program_c.agent.veto_2_guardian1')}), #3 open (${at('program_c.agent.propose_3')}), and #4 proposed with a gnokey session key`,
  `that may only call \`optimistic/v6\`, spend at most ${session.spend_limit} and expires in ${session.expires} (${recorded('liveAgentSession')}).`,
  'A bank send with that session key was refused by the chain (`session not allowed`).',
  '',
  `**Fund #2, open micro-grants** (${assertions('program_d')}). 200,000 ugnot sent to the \`docs\` deposit address with a plain`,
  `\`bank/send\` and swept in by a keeper (${at('program_d.docs.deposit_send', 'program_d.docs.deposit_sweep')}). Grant #1 asked for 60,000; one reviewer`,
  `approved 50,000 with a reason, a second agreed, and the applicant collected (${at('program_d.docs.apply_1', 'program_d.docs.partial_1_reviewer1', 'program_d.docs.approve_1_reviewer2', 'program_d.docs.withdraw_1')}).`,
  `Two \`tooling\` applications wait for the committee (${at('program_d.tooling.apply_1', 'program_d.tooling.apply_2_reviewer3')}).`,
  '',
  `**Fund #3, stipends** (${assertions('stipends_showcase')}). Schedule #1 pays 20,000 ugnot every 30 blocks, 3 times, approved once by`,
  `two approvers (${at('stipends_showcase.stipends.propose_1', 'stipends_showcase.stipends.approve_1_reviewer1', 'stipends_showcase.stipends.approve_1_reviewer2')}); payment 1 was run by a third`,
  `account and collected by the payee (${at('stipends_showcase.stipends.pay_due_1', 'stipends_showcase.stipends.withdraw_1')}).`,
  `**Schedule #2 is left for judges:** ${judges.amount_per_payment} ugnot every ${formatBlock(judges.every_blocks)} blocks (about six hours), ${judges.payments} payments, approved at`,
  `${at('stipends_judges.stipends.propose_2', 'stipends_judges.stipends.approve_2_reviewer2', 'stipends_judges.stipends.approve_2_reviewer3')}. Its first payment is due at block ${formatBlock(judges.first_due_height)}; from then on`,
  'anyone can run it from the stipends page with any wallet, and only the recipient receives the money.',
  '',
  `**Fund #4, settled** (${assertions('program_a')}). 950,000 ugnot funded: 600,000 to open, a 300,000 Reimbursements`,
  `earmark, and 50,000 by plain transfer to an emergency deposit address (${at('program_a.open', 'program_a.fund_earmark_reimbursements', 'program_a.deposit.bank_send', 'program_a.deposit.sweep')}).`,
  `A 250,000 expense approved for 200,000 with a reason (${at('program_a.reimbursements.submit_1', 'program_a.reimbursements.decide_partial_1')}); an operations payment`,
  `large enough for all three tiers (${at('program_a.operations.review_2_finance', 'program_a.operations.review_2_reviewer1', 'program_a.operations.review_2_reviewer2')}); a team frozen at once and unfrozen`,
  `only after its timelock (${at('program_a.freeze_maintenance', 'program_a.queue_unfreeze_maintenance', 'program_a.execute_unfreeze_maintenance')}). Then it closed`,
  `(${at('program_a.close_issuance', 'program_a.finalize_close')}), the deposit address returned its 50,000 to its refund address (${at('program_a.deposit.return')}),`,
  `and the donor and the sponsor redeemed 100,000 and 440,000, their pro-rata shares (${at('program_a.redeem_donor_reimbursements', 'program_a.redeem_sponsor_general')}).`,
  '',
  `**Fund #5, GovDAO return** (${assertions('govdao_return')}). The \`ops\` deposit address names the GovDAO treasury`,
  `(\`${govdao.govdao_treasury_address}\`) as its refund address. ${formatBlock(govdao.allocated_ugnot)} ugnot sent and swept (${at('govdao_return.deposit.bank_send', 'govdao_return.deposit.sweep')}),`,
  `${formatBlock(govdao.spent_ugnot)} spent under dual control (${at('govdao_return.ops.submit_1', 'govdao_return.ops.decide_1', 'govdao_return.ops.withdraw_1')}), and at close the unspent`,
  `${formatBlock(govdao.returned_ugnot)} went straight back (${at('govdao_return.deposit.return')}): the [GovDAO treasury](${MAINNET_LEDGERS.govdaoTreasury}) went from`,
  `${formatBlock(govdao.govdao_balance_before_ugnot)} to ${formatBlock(govdao.govdao_balance_after_ugnot)} ugnot. Only GovDAO members can vote to send GovDAO money, so this proves the return leg;`,
  '[`examples/govdao_funding/`](../examples/govdao_funding/) has the proposal and its end-to-end test.',
  '',
  '## Refused before anything was sent',
  '',
  'The run also asked the chain to simulate calls that must fail, and recorded the refusal. No transaction exists for these.',
  '',
  '| Fund | Who | Call | Refusal |',
  '|---|---|---|---|',
  ...refused.map((step) => `| ${fundNames[step.program] ?? step.program} | ${step.signer_role} | \`${step.module}.${step.function}\` | ${step.expected_error ?? step.error} |`),
  '',
  `## Every transaction (${sent.length})`,
  '',
  '| Fund | Step | Signer | Call | Block |',
  '|---|---|---|---|---|',
  ...sent.map((step) => `| ${fundNames[step.program] ?? step.program} | \`${step.id.split('.').slice(1).join('.')}\` | ${step.signer_role} | \`${step.module}.${step.function}\` | ${tx(step.tx_hash!, formatBlock(step.block_height!))} |`),
  '',
)

writeFileSync(resolve(root, 'docs/MAINNET.md'), lines.join('\n'))
console.log(`wrote docs/MAINNET.md: ${sent.length} transactions, ${refused.length} refusals`)
