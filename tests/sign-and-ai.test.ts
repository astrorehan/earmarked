import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SHOWCASES, type Program } from '../lib/budget'
import { buildSetupCalls, cloneTemplatePlan, type SetupPlan } from '../lib/setup-plan'
import { buildBatchSignUrl } from '../lib/sign-link'
import {
  batchAmountUnit,
  depositRefusal,
  formatAttachedCoins,
  formatSignAmount,
  formatSignArgumentValue,
  parseSignLink,
  requiresSpendCheck,
  signAmountUnit,
  signArgumentLabel,
  signGroupLabel,
  signGroupNote,
} from '../components/sign/helpers'
import { SignBatchWorkbench } from '../components/sign/sign-workbench'
import { PREPARE_TOOL_NAMES, PROMPT_NAMES, READ_TOOL_NAMES, SIGNER_TOOL_NAMES } from '../lib/mcp/server'
import {
  AI_CAPABILITY_GROUPS,
  AI_CLIENTS,
  AI_EXAMPLE_PROMPTS,
  AI_SAFETY_POINTS,
  MCP_SERVER_URL,
} from '../lib/ai-connect'

const recipient = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
const digest = 'a'.repeat(64)

/** Reads a sign link with this query, in which a key can repeat. */
function parseLink(query: Record<string, string | string[]>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    for (const item of [value].flat()) params.append(key, item)
  }
  return parseSignLink(params)
}

test('parseSignLink validates links and rejects repeated parameters', () => {
  const valid = parseLink({
    release: '5',
    realm: 'treasury',
    func: 'Withdraw',
    programID: '1',
    lane: 'maintenance',
    itemID: '3',
  })
  assert.equal(valid.ok, true)
  if (valid.ok) {
    assert.equal(valid.request.call.method, 'Withdraw')
    assert.deepEqual(valid.request.call.args, ['1', 'maintenance', '3'])
  }

  const repeated = parseLink({
    release: '5',
    realm: 'treasury',
    func: 'Withdraw',
    programID: '1',
    lane: 'maintenance',
    itemID: ['3', '4'],
  })
  assert.equal(repeated.ok, false)
  if (!repeated.ok) {
    assert.match(repeated.error, /repeats itemID/)
  }
})

test('sign helpers format amounts, attached coins, and arguments cleanly', () => {
  const fund = parseLink({
    release: '5',
    realm: 'treasury',
    func: 'Fund',
    programID: '1',
    earmark: '',
    send: '2000000ugnot',
  })
  assert.equal(fund.ok, true)
  if (!fund.ok) return

  assert.equal(signAmountUnit(fund.request), 'ugnot')
  // A deposit shows the coins it attaches, never the fund's asset.
  assert.equal(signAmountUnit(fund.request, { release: '5', asset: 'uother' }), 'ugnot')
  const cancel = parseLink({ release: '5', realm: 'treasury', func: 'Expire', programID: '1', lane: 'ops', itemID: '2' })
  assert.equal(cancel.ok, true)
  if (cancel.ok) {
    assert.equal(signAmountUnit(cancel.request), undefined)
    assert.equal(signAmountUnit(cancel.request, { release: '5', asset: 'uother' }), 'uother')
  }
  assert.equal(formatSignAmount('2000000', 'ugnot'), '2.00 GNOT')
  assert.equal(formatSignAmount('250', 'uother'), '250 uother')
  assert.equal(formatSignAmount('250'), '250 raw units')
  assert.equal(formatAttachedCoins(fund.request.call), '2.00 GNOT (2,000,000 ugnot)')
  assert.equal(formatAttachedCoins({}), 'None')

  assert.equal(signArgumentLabel('proofDigest'), 'Receipt fingerprint')
  assert.equal(formatSignArgumentValue('earmark', ''), 'General fund')
  assert.equal(formatSignArgumentValue('earmark', 'maintenance'), 'Maintenance (maintenance)')
  assert.equal(formatSignArgumentValue('approve', 'true'), 'Approve')
  assert.equal(formatSignArgumentValue('approve', 'false'), 'Reject')
  assert.equal(formatSignArgumentValue('memo', ''), 'None')
  assert.match(formatSignArgumentValue('holdBlocks', '600'), /600 blocks/)
})

test('requiresSpendCheck and signGroupNote handle every sign group', () => {
  const submit = parseLink({
    release: '5',
    realm: 'reimbursements',
    func: 'SubmitExpense',
    programID: '1',
    lane: 'reimbursements',
    recipient,
    amount: '150000',
    holdBlocks: '600',
    proofDigest: digest,
    memo: 'March receipts',
  })
  assert.equal(submit.ok, true)
  if (submit.ok) {
    assert.equal(requiresSpendCheck(submit.request), true)
    assert.equal(signGroupLabel(submit.request.method.group), 'Request')
    assert.equal(signGroupNote(submit.request).tone, 'neutral')
  }

  const cancel = parseLink({
    release: '5',
    realm: 'reimbursements',
    func: 'CancelExpense',
    programID: '1',
    lane: 'reimbursements',
    itemID: '2',
  })
  assert.equal(cancel.ok, true)
  if (cancel.ok) {
    assert.equal(requiresSpendCheck(cancel.request), false)
  }

  const keeper = parseLink({
    release: '5',
    realm: 'optimistic',
    func: 'Settle',
    programID: '1',
    lane: 'grants',
    itemID: '4',
  })
  assert.equal(keeper.ok, true)
  if (keeper.ok) {
    assert.equal(signGroupNote(keeper.request).text, "Anyone can do this once it's due.")
  }

  // deposit.Return is refundTo-only while the team's exit window is open, so the note must not say "anyone".
  const depositReturn = parseLink({
    release: '6',
    realm: 'deposit',
    func: 'Return',
    programID: '3',
    earmark: 'reimbursements',
    refundTo: 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6',
  })
  assert.equal(depositReturn.ok, true)
  if (depositReturn.ok) {
    assert.match(signGroupNote(depositReturn.request).text, /only the refund address/)
  }

  const governance = parseLink({
    release: '5',
    realm: 'treasury',
    func: 'FreezeLane',
    programID: '1',
    lane: 'maintenance',
  })
  assert.equal(governance.ok, true)
  if (governance.ok) {
    assert.equal(signGroupNote(governance.request).tone, 'warning')
    assert.match(signGroupNote(governance.request).text, /Caution/i)
  }

  const review = parseLink({
    release: '5',
    realm: 'maintenance',
    func: 'Vote',
    programID: '1',
    lane: 'maintenance',
    itemID: '7',
    evidence: digest,
    approve: 'true',
  })
  assert.equal(review.ok, true)
  if (review.ok) {
    const note = signGroupNote(review.request)
    assert.equal(note.tone, 'warning')
    assert.equal(note.requestHref, '/treasury?program=1&release=5&lane=maintenance&item=7')
  }
})

test('ai-connect data includes all clients, verified snippets, prompts, tools, and safety notes', () => {
  assert.equal(MCP_SERVER_URL, 'https://earmarked.space/api/mcp')
  assert.deepEqual(
    AI_CLIENTS.map((client) => client.id),
    ['claude', 'chatgpt', 'gemini', 'claude-code', 'cursor', 'vscode', 'local'],
  )

  for (const client of AI_CLIENTS) {
    assert.ok(client.helpUrl.startsWith('https://'), `${client.id} help URL should be https`)
    assert.ok(client.steps.length > 0, `${client.id} should have setup steps`)
    assert.ok(client.snippet, `${client.id} should have a copyable snippet`)
  }

  const byId = Object.fromEntries(AI_CLIENTS.map((client) => [client.id, client]))
  const geminiJson = JSON.parse(byId.gemini.snippet!) as { mcpServers: { earmarked: { httpUrl: string } } }
  assert.equal(geminiJson.mcpServers.earmarked.httpUrl, MCP_SERVER_URL)

  const cursorJson = JSON.parse(byId.cursor.snippet!) as { mcpServers: { earmarked: { url: string } } }
  assert.equal(cursorJson.mcpServers.earmarked.url, MCP_SERVER_URL)

  const vscodeJson = JSON.parse(byId.vscode.snippet!) as { servers: { earmarked: { type: string; url: string } } }
  assert.equal(vscodeJson.servers.earmarked.type, 'http')
  assert.equal(vscodeJson.servers.earmarked.url, MCP_SERVER_URL)

  const localJson = JSON.parse(byId.local.snippet!) as {
    mcpServers: { earmarked: { command: string; args: string[]; env: Record<string, string> } }
  }
  assert.equal(localJson.mcpServers.earmarked.command, 'npm')
  assert.ok(localJson.mcpServers.earmarked.args.includes('mcp'))
  assert.ok('EARMARKED_AGENT_KEY' in localJson.mcpServers.earmarked.env)
  assert.ok('EARMARKED_AGENT_PASSWORD_FILE' in localJson.mcpServers.earmarked.env)

  assert.equal(
    byId['claude-code'].snippet,
    'claude mcp add --transport http earmarked https://earmarked.space/api/mcp',
  )

  const toolNames = new Set(AI_CAPABILITY_GROUPS.flatMap((group) => group.items.map((item) => item.name)))
  const expectedNames = [...READ_TOOL_NAMES, ...PREPARE_TOOL_NAMES, ...SIGNER_TOOL_NAMES, ...PROMPT_NAMES]
  for (const name of expectedNames) {
    assert.ok(toolNames.has(name), `missing capability ${name}`)
  }
  assert.equal(toolNames.size, expectedNames.length, 'the AI page lists a tool the server does not register')

  assert.ok(AI_EXAMPLE_PROMPTS.length >= 10)
  const promptById = Object.fromEntries(AI_EXAMPLE_PROMPTS.map((prompt) => [prompt.id, prompt.text]))
  for (const id of ['period-room', 'spend-check', 'review-queue', 'prepare-deposit', 'audit-fund', 'keeper-round']) {
    assert.ok(promptById[id]?.includes(`fund ${SHOWCASES.live.program}`), `${id} should point at mainnet live fund`)
  }
  assert.ok(promptById['period-room']?.includes('Gno.land mainnet'))
  assert.ok(promptById['prepare-deposit']?.includes('Gno.land mainnet'))
  assert.ok(promptById['open-grant']?.includes(`fund ${SHOWCASES.grants.program}`))
  assert.ok(promptById['stipend-due']?.includes(`fund ${SHOWCASES.stipends.program}`))
  assert.ok(
    AI_EXAMPLE_PROMPTS.some((prompt) =>
      prompt.text.includes('Set up a fund for my hackathon team: three of us, a second teammate approves every expense'),
    ),
  )
  assert.equal(AI_SAFETY_POINTS.length, 4)
})

test('depositRefusal mirrors the treasury/v5 Open and Fund refusals', () => {
  const sponsor = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'
  const other = 'g1aj9p0000000000000000000000000000000000'
  const policy = (lane: string, extra: Record<string, unknown> = {}) => ({
    lane, path: 'gno.land/r/x/maintenance/v5', registered: true, retired: false, pendingCapsETA: '0', ...extra,
  })
  const program = (extra: Partial<Program> = {}) => {
    const policyList = (extra.policyList ?? [policy('ops')]) as Program['policyList']
    return {
      id: '2', release: '5', sponsor, status: 'active', asset: 'ugnot',
      policies: Object.fromEntries(policyList!.map((p) => [p.lane, p])),
      ...extra,
      policyList,
    } as unknown as Program
  }
  const link = (record: Record<string, string>) => {
    const parsed = parseLink({ release: '5', realm: 'treasury', programID: '2', ...record })
    if (!parsed.ok) throw new Error(`${JSON.stringify(record)}: ${parsed.error}`)
    return parsed.request
  }
  const general = link({ func: 'Fund', earmark: '', send: '5ugnot' })
  const earmarked = link({ func: 'Fund', earmark: 'ops', send: '5ugnot' })
  const open = link({ func: 'Open', send: '5ugnot' })

  assert.equal(depositRefusal(general, program()), undefined)
  assert.equal(depositRefusal(earmarked, program()), undefined)
  assert.match(depositRefusal(general, program({ status: 'issuance_closed' }))!, /not taking deposits right now \(issuance closed\)/)
  assert.match(depositRefusal(link({ func: 'Fund', earmark: 'nobody', send: '5ugnot' }), program())!, /no team called “nobody”/)
  assert.match(depositRefusal(earmarked, program({ policyList: [policy('ops', { retired: true })] as Program['policyList'] }))!, /retired/)
  assert.match(
    depositRefusal(earmarked, program({ policyList: [policy('ops', { pendingCapsETA: '1600250' })] as Program['policyList'] }))!,
    /queued limit change \(from block 1,600,250\)/,
  )
  // The general fund still takes deposits while a team has a queued change.
  assert.equal(depositRefusal(general, program({ policyList: [policy('ops', { pendingCapsETA: '1600250' })] as Program['policyList'] })), undefined)
  assert.match(depositRefusal(link({ func: 'Fund', earmark: '', send: '5ufoo' }), program())!, /attaches ufoo, but Fund #2 only accepts ugnot/)
  assert.match(depositRefusal(general, program({ asset: 'grc20:foo' }))!, /GRC20 token/)

  assert.match(depositRefusal(open, program())!, /already open/)
  assert.equal(depositRefusal(open, program({ status: 'draft' }), sponsor), undefined)
  assert.match(depositRefusal(open, program({ status: 'draft' }), other)!, /Only the treasurer/)
  assert.match(depositRefusal(open, program({ status: 'draft', policyList: [policy('ops', { registered: false })] as Program['policyList'] }))!, /all registered/)
})

test('parseSignLink and SignBatchWorkbench handle multi-message create-fund batches', () => {
  const a1 = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
  const a2 = 'g1x4rfqjlk06y3vl0yyr57zzaur905639q39mss6'
  const a3 = 'g1r6h0wttvk86skc70gmm0arnnxzsphxz2w5yh9p'
  const a4 = 'g1act22s2s2vwfq44r9nlg0vrwycrud8yucldsq8'
  const plan: SetupPlan = {
    ...cloneTemplatePlan('oss-project-budget'),
    teams: [
      {
        lane: 'maintenance',
        kind: 'maintenance',
        periodCap: '2',
        itemCap: '1',
        canBreachFloor: false,
        coordinator: a1,
        reviewers: [a2, a3, a4],
        quorum: 2,
      },
      {
        lane: 'reimbursements',
        kind: 'reimbursements',
        periodCap: '1',
        itemCap: '0.5',
        canBreachFloor: false,
        clerk: a1,
        financeOfficer: a2,
      },
    ],
  }
  const built = buildSetupCalls(plan, '7', '6')
  const url = buildBatchSignUrl(built.calls)
  assert.ok(url)
  const record = Object.fromEntries(new URL(url).searchParams.entries())
  const parsed = parseLink(record)
  assert.equal(parsed.ok, true)
  if (!parsed.ok || parsed.kind !== 'batch') return

  assert.equal(parsed.batch.calls.length, 6)
  assert.equal(batchAmountUnit(parsed.batch), 'ugnot')
  const html = renderToStaticMarkup(createElement(SignBatchWorkbench, { batch: parsed.batch }))
  assert.match(html, /Open-source project budget/)
  assert.match(html, /6 messages/)
  assert.match(html, /12\.00 GNOT/)
  assert.match(html, /Sign once with Adena/)
})
