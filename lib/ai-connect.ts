import { REPO_URL, SHOWCASES, SITE_URL } from './budget'

export const MCP_SERVER_URL = `${SITE_URL}/api/mcp`

export type AiClientSetup = {
  id: string
  name: string
  badge: string
  steps: readonly string[]
  snippetLabel?: string
  snippet?: string
  helpLabel: string
  helpUrl: string
}

export const AI_CLIENTS: readonly AiClientSetup[] = [
  {
    id: 'claude',
    name: 'Claude',
    badge: 'Web, desktop, mobile',
    steps: [
      'Open your connector settings in Claude.',
      'Add a custom connector and paste the Earmarked server URL.',
      'Save it with no API key or authentication header.',
    ],
    snippetLabel: 'Remote MCP URL',
    snippet: MCP_SERVER_URL,
    helpLabel: 'Claude custom connectors help',
    helpUrl: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    badge: 'Web · Plus, Pro, Business, Enterprise, Edu',
    steps: [
      'Turn on developer mode in your ChatGPT settings.',
      'Add a new app or connector and enter the Earmarked MCP server URL.',
      'Enable the connector in a chat to read funds and prepare sign links.',
    ],
    snippetLabel: 'Remote MCP URL',
    snippet: MCP_SERVER_URL,
    helpLabel: 'ChatGPT developer mode and MCP help',
    helpUrl: 'https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    badge: 'Web & CLI',
    steps: [
      'In Gemini web, add Earmarked under custom connected apps where available (limited regions and accounts).',
      'For Gemini CLI or Antigravity CLI, add Earmarked to your settings JSON using httpUrl.',
    ],
    snippetLabel: '~/.gemini/settings.json',
    snippet: JSON.stringify(
      {
        mcpServers: {
          earmarked: {
            httpUrl: MCP_SERVER_URL,
          },
        },
      },
      null,
      2,
    ),
    helpLabel: 'Gemini connected apps help',
    helpUrl: 'https://support.google.com/gemini/answer/17209137',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    badge: 'CLI',
    steps: [
      'Run the command below in your terminal to register Earmarked over HTTP.',
      'Start a Claude Code session and ask about any Earmarked fund.',
    ],
    snippetLabel: 'Terminal command',
    snippet: `claude mcp add --transport http earmarked ${MCP_SERVER_URL}`,
    helpLabel: 'Claude Code MCP docs',
    helpUrl: 'https://code.claude.com/docs/en/mcp',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    badge: 'IDE',
    steps: [
      'Create or open .cursor/mcp.json in your project (or ~/.cursor/mcp.json globally).',
      'Add the Earmarked entry below and reload MCP tools in Cursor.',
    ],
    snippetLabel: '.cursor/mcp.json',
    snippet: JSON.stringify(
      {
        mcpServers: {
          earmarked: {
            url: MCP_SERVER_URL,
          },
        },
      },
      null,
      2,
    ),
    helpLabel: 'Cursor MCP docs',
    helpUrl: 'https://cursor.com/docs/context/mcp',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    badge: 'IDE',
    steps: [
      'Create or open .vscode/mcp.json in your workspace.',
      'Add the HTTP server entry below using type "http", then start the server from the editor.',
    ],
    snippetLabel: '.vscode/mcp.json',
    snippet: JSON.stringify(
      {
        servers: {
          earmarked: {
            type: 'http',
            url: MCP_SERVER_URL,
          },
        },
      },
      null,
      2,
    ),
    helpLabel: 'VS Code MCP docs',
    helpUrl: 'https://code.visualstudio.com/docs/copilot/customization/mcp-servers',
  },
  {
    id: 'local',
    name: 'Local server',
    badge: 'Bounded agent key · stdio',
    steps: [
      'Run npm run mcp locally for agents that sign with their own bounded gnokey account.',
      'Set EARMARKED_AGENT_KEY and EARMARKED_AGENT_PASSWORD_FILE to enable simulated sign_and_broadcast.',
      'Safer: make that key a gnokey session key and set EARMARKED_AGENT_MASTER. The chain then limits which realm it may call, how much it may spend and until when.',
      'Optional: set EARMARKED_GNOKEY_BIN or EARMARKED_GNOKEY_HOME if gnokey is in a custom location.',
    ],
    snippetLabel: 'Local stdio config (npm run mcp)',
    snippet: JSON.stringify(
      {
        mcpServers: {
          earmarked: {
            command: 'npm',
            args: ['--prefix', '/path/to/earmarked', 'run', '--silent', 'mcp'],
            env: {
              EARMARKED_AGENT_KEY: 'earmarked-agent',
              EARMARKED_AGENT_PASSWORD_FILE: '/path/to/earmarked-agent.pass',
            },
          },
        },
      },
      null,
      2,
    ),
    helpLabel: 'Local MCP server guide',
    helpUrl: `${REPO_URL}/blob/main/docs/mcp.md`,
  },
] as const

export type AiExamplePrompt = {
  id: string
  category: string
  text: string
}

const liveFund = SHOWCASES.live.program
const grantsFund = SHOWCASES.grants.program
const stipendsFund = SHOWCASES.stipends.program

export const AI_EXAMPLE_PROMPTS: readonly AiExamplePrompt[] = [
  {
    id: 'period-room',
    category: 'Budget left',
    text: `What can team maintenance in Earmarked fund ${liveFund} on Gno.land mainnet still spend this period?`,
  },
  {
    id: 'spend-check',
    category: 'Spending check',
    text: `Can reimbursements in fund ${liveFund} pay 0.15 GNOT? Explain any limit.`,
  },
  {
    id: 'review-queue',
    category: 'Review queue',
    text: `What needs my review in fund ${liveFund}? My address is g1…`,
  },
  {
    id: 'verify-payout',
    category: 'Payout check',
    text: 'Verify payout transaction <hash>.',
  },
  {
    id: 'prepare-deposit',
    category: 'Prepare deposit',
    text: `Prepare a 0.1 GNOT deposit into fund ${liveFund} on Gno.land mainnet for reimbursements and give me the sign link.`,
  },
  {
    id: 'open-grant',
    category: 'Open grants',
    text: `Which grant applications in fund ${grantsFund} are waiting for review, and could I apply for 0.05 GNOT on tooling?`,
  },
  {
    id: 'stipend-due',
    category: 'Stipends',
    text: `Is a stipend payment due in fund ${stipendsFund}? Prepare it for me.`,
  },
  {
    id: 'audit-fund',
    category: 'Audit',
    text: `Audit fund ${liveFund}.`,
  },
  {
    id: 'keeper-round',
    category: 'Keeper duty',
    text: `Run a keeper round on fund ${liveFund}.`,
  },
  {
    id: 'hackathon-team-fund',
    category: 'Set up a fund',
    text: 'Set up a fund for my hackathon team: three of us, a second teammate approves every expense, and the prize is split once two teammates agree.',
  },
] as const

export type AiCapability = {
  name: string
  description: string
}

export type AiCapabilityGroup = {
  id: 'read' | 'prepare' | 'local' | 'prompts'
  title: string
  summary: string
  items: readonly AiCapability[]
}

export const AI_CAPABILITY_GROUPS: readonly AiCapabilityGroup[] = [
  {
    id: 'read',
    title: 'Read',
    summary: 'Inspect funds, spending limits, requests, receipts, and roles on Gno.land mainnet or the Onyx testnet.',
    items: [
      { name: 'list_funds', description: 'List funds with status, asset, and current balances.' },
      { name: 'get_fund', description: 'Read a fund’s balances, teams, caps, roles, earmarks, and pending changes.' },
      { name: 'check_spend', description: 'Check whether a team can spend an amount and explain the binding limit.' },
      { name: 'list_requests', description: 'List a team’s requests by status or reviewer filter.' },
      { name: 'get_request', description: 'Inspect one request’s status, votes, deadline, and evidence commitment.' },
      { name: 'get_activity', description: 'Read recent on-chain activity for a fund.' },
      { name: 'verify_payout', description: 'Decode a transaction hash into transfers, events, and block height.' },
      { name: 'verify_evidence', description: 'Check a receipt file, or a text decision record, and its nonce against the on-chain SHA-256 commitment.' },
      { name: 'get_donor_receipt', description: 'Read a donor’s general and earmarked stakes and refund estimates.' },
      { name: 'get_deposit_address', description: 'Derive and inspect a release 6 plain-transfer deposit address for a native-coin fund.' },
      { name: 'draft_govdao_funding', description: 'Draft a GovDAO proposal that funds an Earmarked fund through a deposit address refunding to the GovDAO treasury.' },
      { name: 'get_authority', description: 'Check what roles and permissions an address holds in a fund.' },
      { name: 'get_next_actions', description: 'Find pending actions for an address or due keeper duties in a fund.' },
    ],
  },
  {
    id: 'prepare',
    title: 'Prepare',
    summary: 'Build unsigned Earmarked calls and return a sign link for Adena. prepare_evidence only hashes text.',
    items: [
      { name: 'prepare_create_fund', description: 'Prepare one batch that creates a fund, adds its teams and roles, and opens it with a first deposit: one Adena signature.' },
      { name: 'prepare_fund', description: 'Prepare a general or earmarked deposit link.' },
      { name: 'prepare_submit_request', description: 'Prepare a request link for a maintenance, reimbursements, optimistic or escalation team.' },
      { name: 'prepare_apply_open_grant', description: 'Prepare a release 6 open grants application link (anyone can apply for themselves).' },
      { name: 'prepare_stipend', description: 'Prepare a release 6 stipends link: propose a recurring payment, vote on it, or stop it.' },
      { name: 'prepare_review', description: 'Prepare an approval, rejection, partial approval, veto, or settle link.' },
      { name: 'prepare_withdraw', description: 'Prepare a payout withdrawal link for an approved request.' },
      { name: 'prepare_redeem', description: 'Prepare a pro-rata donor refund link.' },
      { name: 'prepare_deposit', description: 'Prepare a release 6 deposit address sweep, pro-rata return, or wrong-coin rescue link.' },
      { name: 'prepare_register_token', description: 'Prepare a release 6 grc20reg token registration link so a fund can hold grc20:<key>.' },
      { name: 'prepare_keeper', description: 'Prepare a due keeper link: settle, expire, resolve a deadlock, run a due stipend payment, apply a ready change, or finalize close.' },
      { name: 'prepare_evidence', description: 'Hash receipt text with a random nonce into the proof digest a request carries.' },
    ],
  },
  {
    id: 'local',
    title: 'Local only',
    summary: 'Available only on the local stdio server when a bounded agent key is configured.',
    items: [
      { name: 'sign_and_broadcast', description: 'Simulate and broadcast a prepared Earmarked call using a local gnokey account.' },
    ],
  },
  {
    id: 'prompts',
    title: 'Prompts',
    summary: 'Reusable workflows your AI client can invoke directly.',
    items: [
      { name: 'treasurer_report', description: 'Summarize period balances, team caps, open items, and pending changes.' },
      { name: 'can_we_afford', description: 'Check if a team can cover a proposed spend and explain any limit.' },
      { name: 'audit_fund', description: 'Walk paid and claimable requests, verify payouts and evidence, and flag splitting or conflict patterns.' },
      { name: 'agent_spend', description: 'Check spending limits and prepare a compliant request with evidence.' },
      { name: 'keeper_round', description: 'Find every due keeper duty (settle, expire, deadlock, stipend payment, ready change, close) and prepare its link.' },
    ],
  },
] as const

export const AI_SAFETY_POINTS: readonly string[] = [
  'Your AI never gets your keys.',
  'Never paste a seed phrase into a chat.',
  'The sign page rebuilds the summary from the transaction and only signs Earmarked actions.',
  'The chain enforces caps, holds, vetoes and freezes even if an AI is wrong.',
] as const
