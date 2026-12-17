import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { CURRENT_RELEASE, ITEM_FILTERS, RELEASES } from '../budget'
import { requireProgramId, resolveRequestLocalOrigin, resolveRelease } from './format'
import {
  handleCheckSpend,
  handleDraftGovDaoFunding,
  handleGetActivity,
  handleGetAuthority,
  handleGetDepositAddress,
  handleGetDonorReceipt,
  handleGetFund,
  handleGetNextActions,
  handleGetRequest,
  handleListFunds,
  handleListRequests,
  handleVerifyEvidence,
  handleVerifyPayout,
  loadFundSnapshot,
} from './read-tools'
import {
  handlePrepareApplyOpenGrant,
  handlePrepareStipend,
  handlePrepareCreateFund,
  handlePrepareDeposit,
  handlePrepareEvidence,
  handlePrepareFund,
  handlePrepareKeeper,
  handlePrepareRedeem,
  handlePrepareRegisterToken,
  handlePrepareReview,
  handlePrepareSubmitRequest,
  handlePrepareWithdraw,
  handleSignAndBroadcast,
  KEEPER_DUTIES,
  STIPEND_ACTIONS,
  MAX_EVIDENCE_TEXT_BYTES,
  type SignerConfig,
} from './write-tools'

/** Keeps evidence checks small enough for a serverless request body. */
const MAX_EVIDENCE_BASE64 = 4_000_000

export const MCP_SERVER_NAME = 'earmarked'
export const MCP_SERVER_VERSION = '1.0.0'

export const READ_TOOL_NAMES = [
  'list_funds',
  'get_fund',
  'check_spend',
  'list_requests',
  'get_request',
  'get_activity',
  'verify_payout',
  'verify_evidence',
  'get_donor_receipt',
  'get_deposit_address',
  'draft_govdao_funding',
  'get_authority',
  'get_next_actions',
] as const

export const PREPARE_TOOL_NAMES = [
  'prepare_create_fund',
  'prepare_fund',
  'prepare_submit_request',
  'prepare_apply_open_grant',
  'prepare_stipend',
  'prepare_review',
  'prepare_withdraw',
  'prepare_redeem',
  'prepare_deposit',
  'prepare_register_token',
  'prepare_keeper',
  'prepare_evidence',
] as const

export const SIGNER_TOOL_NAMES = ['sign_and_broadcast'] as const

export const PROMPT_NAMES = [
  'treasurer_report',
  'can_we_afford',
  'audit_fund',
  'agent_spend',
  'keeper_round',
] as const

export type McpTransportMode = 'http' | 'stdio'

export type CreateServerOptions = {
  mode: McpTransportMode
  signer?: SignerConfig
  requestUrl?: string
  siteUrl?: string
}

const releaseSchema = z
  .enum(RELEASES)
  .optional()
  .describe(
    `Where the fund lives: "mainnet" for Gno.land mainnet (chain gnoland-1, real GNOT), or 1-6 for that release on the Onyx testnet (chain onyx-1). Defaults to ${CURRENT_RELEASE}.`,
  )

const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
}

const purePrepareAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}

export function createEarmarkedMcpServer(options: CreateServerOptions): McpServer {
  const siteUrl =
    options.siteUrl?.trim() ||
    (options.mode === 'http' ? resolveRequestLocalOrigin(options.requestUrl) : undefined)
  const prepareOptions = { siteUrl }

  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    {
      instructions:
        'Earmarked is a multi-policy treasury on Gno.land. It runs on Gno.land mainnet (release "mainnet", chain gnoland-1, real GNOT) and on the Onyx testnet (releases 1-6, chain onyx-1, free test GNOT); the release argument picks the chain and defaults to mainnet. ' +
        'Check before preparing: call get_authority and check_spend before prepare_submit_request or prepare_apply_open_grant, and verify_evidence before approving a request. ' +
        'Release 6 adds open_grants lanes (anyone can apply with prepare_apply_open_grant), plain-transfer deposit addresses (get_deposit_address and prepare_deposit), and grc20reg token registration (prepare_register_token). ' +
        'Never ask the user for a seed phrase or private key. ' +
        'All token amounts are raw integer asset units (for GNOT, 1 GNOT = 1,000,000 ugnot), with one exception: prepare_create_fund takes human units, so 0.1 GNOT is "0.1" there, never "100000". ' +
        'Prepare tools never sign or broadcast; give the user the signUrl to review and sign with Adena (local stdio can also run sign_and_broadcast when configured). ' +
        'Refusals from the chain are final: explain the binding rule instead of trying to bypass it.',
    },
  )

  // --- Read tools (available on both HTTP and stdio) ---

  server.registerTool(
    'list_funds',
    {
      title: 'List funds',
      description: 'List treasury funds on Gno.land mainnet (the default) or the Onyx testnet, newest first, with status, sponsor, asset, and balance summary. Showcase funds carry a tag (live, settled, open grants, stipends) and funds created by others are tagged "community fund".',
      inputSchema: {
        release: releaseSchema,
        before: z.string().optional().describe('Optional cursor: list funds with IDs older than this fund ID.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleListFunds(args),
  )

  server.registerTool(
    'get_fund',
    {
      title: 'Get fund',
      description:
        'Read one fund: balances, teams with caps and period usage, policy roles, pending governance, and (on release 5 and 6) general and earmarked buckets, freeze and retire flags.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetFund(args),
  )

  server.registerTool(
    'check_spend',
    {
      title: 'Check spend',
      description:
        'Check whether a team in a fund can spend an amount right now. Call before prepare_submit_request. Returns allowed, largest amount that fits, binding limit, and a plain explanation.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name, e.g. maintenance, reimbursements, emergency.'),
        amount: z.string().describe('Positive integer amount in raw asset units (e.g. ugnot).'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleCheckSpend(args),
  )

  server.registerTool(
    'list_requests',
    {
      title: 'List requests',
      description: 'List spending requests for one team in a fund, with optional status or reviewer filter and offset pagination.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        filter: z
          .enum(ITEM_FILTERS)
          .optional()
          .describe(
            'Filter. all: every request. pending: open and before its deadline. review: pending requests the given address can decide now. ' +
              'expiring: past its deadline and ready to expire. claimable: approved and not yet withdrawn. ' +
              'mine: approved, unwithdrawn claims payable to the given address. paid: withdrawn. ' +
              'closed: rejected, expired, or canceled. Defaults to all.',
          ),
        address: z.string().optional().describe('Gno address (g1...), required when filter is "mine" or "review".'),
        offset: z.number().int().min(0).optional().describe('Zero-based offset for pagination. Defaults to 0.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleListRequests(args),
  )

  server.registerTool(
    'get_request',
    {
      title: 'Get request',
      description:
        'Read one spending request: status, recipient, amount, deadline, memo, evidence commitment, and policy details (votes, challenge window, escalation tier and exposure, partial approval).',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        item: z.string().describe('Positive integer request item ID.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetRequest(args),
  )

  server.registerTool(
    'get_activity',
    {
      title: 'Get activity',
      description: 'Read recent indexed on-chain events for a fund (funding, reservations, votes, payouts, governance, redemptions).',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        release: releaseSchema,
        beforeHeight: z.number().int().min(0).optional().describe('Optional cursor block height from a previous page.'),
        beforeIndex: z.number().int().min(0).optional().describe('Optional cursor tx index from a previous page.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetActivity(args),
  )

  server.registerTool(
    'verify_payout',
    {
      title: 'Verify payout',
      description: 'Decode a Gno.land transaction hash into verified bank or GRC20 transfers, Withdrawn/Redeemed events, status, block height and the chain it is on. Pass the release of the fund the transaction belongs to; without one, Gno.land mainnet is asked first and the Onyx testnet only if mainnet has no such transaction.',
      inputSchema: {
        hash: z.string().describe('64-character hex transaction hash (with or without 0x prefix).'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleVerifyPayout(args),
  )

  server.registerTool(
    'verify_evidence',
    {
      title: 'Verify evidence',
      description:
        'Recompute the proof digest and domain-separated commitment for a request and compare against the on-chain commitment. Pass a public link (usually the memo of a grant application, no nonce), a receipt file as fileBase64, or a text decision record from prepare_evidence as content. Call before approving a request.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        item: z.string().describe('Positive integer request item ID.'),
        fileBase64: z
          .string()
          .max(MAX_EVIDENCE_BASE64)
          .optional()
          .describe('Base64-encoded receipt file bytes (up to about 3 MB). Use this or content, not both.'),
        content: z
          .string()
          .max(MAX_EVIDENCE_TEXT_BYTES)
          .optional()
          .describe('The exact UTF-8 text that was passed to prepare_evidence (no base64). Use this or fileBase64, not both.'),
        link: z
          .string()
          .max(200)
          .optional()
          .describe('A public https evidence link, usually the request memo of a grant application. Needs no nonce. Use instead of fileBase64 or content.'),
        nonce: z.string().optional().describe('64-character lowercase hex 32-byte nonce from the submitter. Required for fileBase64 or content, not for link.'),
        release: releaseSchema,
        expectedCommitment: z
          .string()
          .optional()
          .describe('Optional 64-char hex commitment override; if omitted, the commitment is fetched on-chain.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleVerifyEvidence(args),
  )

  server.registerTool(
    'get_donor_receipt',
    {
      title: 'Get donor receipt',
      description: 'Read a donor’s general and earmarked contributions, pro-rata shares, redemption estimates, and redeemed amounts (release 5 and 6).',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        donor: z.string().describe('Donor Gno address (g1...).'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetDonorReceipt(args),
  )

  server.registerTool(
    'get_deposit_address',
    {
      title: 'Get deposit address',
      description:
        'Derive and inspect a release 6 plain-transfer deposit address for a native-coin fund (general fund or earmarked team, with a refund address). Anyone can send native coins there with a plain bank transfer, then sweep them into the fund.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        earmark: z.string().optional().describe('Team name to earmark for, or omit/empty for the general fund.'),
        refundTo: z.string().describe('Gno address (g1...) that receives refunds and pro-rata returns.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetDepositAddress(args),
  )

  server.registerTool(
    'draft_govdao_funding',
    {
      title: 'Draft GovDAO funding proposal',
      description:
        'Read-only helper that computes the release 6 deposit address whose refund address is Gno.land’s GovDAO treasury (gno.land/r/gov/dao/treasury/v0) and returns the gnokey maketx run proposal script and commands.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        earmark: z.string().optional().describe('Team name to earmark for, or omit/empty for the general pool.'),
        amount: z.string().describe('Positive integer amount in ugnot (1 GNOT = 1,000,000 ugnot).'),
        reason: z.string().optional().describe('Short plain-English reason shown on the GovDAO proposal.'),
        network: z.enum(['onyx', 'mainnet']).optional().describe('Optional chain for the gnokey command (onyx or mainnet). It must match release; with only network given, that chain\'s release 6 is used. Defaults to the release\'s chain, which is mainnet unless release names an Onyx release.'),
        release: releaseSchema,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args) => handleDraftGovDaoFunding(args),
  )

  server.registerTool(
    'get_authority',
    {
      title: 'Check authority',
      description:
        'Check what an address can and cannot do in a fund right now: roles per team, spend allowances, pending reviews, claimable payouts, redeemable donor refunds, and contract-enforced limits.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        address: z.string().describe('Gno address (g1...) to inspect.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetAuthority(args),
  )

  server.registerTool(
    'get_next_actions',
    {
      title: 'Get next actions',
      description:
        'List what needs doing now in a fund, with timing in blocks and prepared unsigned calls (plus signUrl on release 5 and 6). Without address, returns only due permissionless keeper duties and counts waiting on each role.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        address: z.string().optional().describe('Optional Gno address (g1...) to include role-gated reviews, withdrawals, and donor refunds.'),
        release: releaseSchema,
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handleGetNextActions(args, prepareOptions),
  )

  // --- Prepare tools (unsigned calls; available on BOTH HTTP and stdio) ---

  server.registerTool(
    'prepare_create_fund',
    {
      title: 'Prepare fund setup batch',
      description:
        'Prepare one atomic transaction (release 6 contracts) that creates a fund, adds its teams, configures all team roles, and optionally opens it with an initial deposit in a single Adena signature. It targets Gno.land mainnet by default, where the deposit and storage are real GNOT; pass release "6" to rehearse on the Onyx testnet with free faucet GNOT. Takes human units (days and GNOT) and returns a batch signUrl.',
      inputSchema: {
        template: z
          .enum([
            'hackathon-prize-pool',
            'hackathon-team',
            'oss-project-budget',
            'gno-grant-program',
            'open-micro-grants',
            'sub-dao-ai-agent',
          ])
          .describe(
            'Starting template (hackathon-prize-pool, hackathon-team, oss-project-budget, gno-grant-program, open-micro-grants, or sub-dao-ai-agent) whose defaults for timing, teams, and caps are applied unless overridden.',
          ),
        title: z.string().optional().describe('Fund name (max 80 UTF-8 bytes). Defaults to the template name.'),
        asset: z.string().optional().describe('Asset denom (defaults to "ugnot" for GNOT, or a registered grc20:<key> token).'),
        reserveFloor: z.string().optional().describe('Protected reserve floor in GNOT (or raw units for non-GNOT assets), e.g. "0.2".'),
        periodDays: z.number().positive().optional().describe('Budget period length in days, e.g. 30.'),
        issueDays: z.number().positive().optional().describe('How many days the fund takes requests, e.g. 180.'),
        maxHoldDays: z.number().positive().optional().describe('Longest review window for a request in days, e.g. 14.'),
        govDelayDays: z.number().min(0).optional().describe('Safety delay in days before queued changes apply (0 for immediate).'),
        initialDeposit: z
          .string()
          .optional()
          .describe('Opening deposit in GNOT, like "0.1" (not ugnot; whole raw units only for non-GNOT assets). "0" saves a configured draft to open later. On mainnet it defaults to "0", so real GNOT moves only when you pass an amount; on the Onyx testnet it defaults to the template amount.'),
        teams: z
          .array(
            z.object({
              lane: z.string().optional().describe('Team slug (lowercase letters, digits, - or _), matching a template team or naming a new team.'),
              kind: z
                .enum(['maintenance', 'reimbursements', 'escalation', 'optimistic', 'open_grants', 'stipends'])
                .optional()
                .describe('Team rule kind. Optional when matching a template team by lane; required for new teams.'),
              periodCap: z.string().optional().describe('Budget per period in GNOT (or raw units for non-GNOT assets).'),
              itemCap: z.string().optional().describe('Limit per request in GNOT (or raw units for non-GNOT assets).'),
              canBreachFloor: z.boolean().optional().describe('Whether this team may draw from the reserve floor.'),
              coordinator: z.string().optional().describe('Maintenance coordinator g1 address.'),
              clerk: z.string().optional().describe('Reimbursements requester g1 address.'),
              requester: z.string().optional().describe('Escalation requester g1 address.'),
              pettyApprover: z.string().optional().describe('Escalation Tier 1 approver g1 address.'),
              financeOfficer: z.string().optional().describe('Finance approver g1 address (reimbursements or escalation).'),
              proposer: z.string().optional().describe('Optimistic/AI agent proposer g1 address.'),
              guardian1: z.string().optional().describe('First optimistic guardian g1 address.'),
              guardian2: z.string().optional().describe('Second optimistic guardian g1 address.'),
              reviewers: z.array(z.string()).optional().describe('Reviewer g1 addresses (2-7 for maintenance/escalation, 1-7 for open_grants, 1-7 approvers for stipends).'),
              quorum: z.number().int().min(1).max(7).optional().describe('Approvals needed by reviewers.'),
              pettyLimit: z.string().optional().describe('Escalation Tier 1 limit in GNOT (or raw units).'),
              standardLimit: z.string().optional().describe('Escalation Tier 2 limit in GNOT (or raw units).'),
              challengeDays: z.number().positive().optional().describe('Optimistic guardian review window in days.'),
              maxOpen: z.number().int().min(1).max(50).optional().describe('Open grants maximum concurrent open applications (1-50).'),
              maxHoldDays: z.number().positive().optional().describe('Open grants maximum applicant review window in days.'),
            }),
          )
          .min(1)
          .max(8)
          .describe('Teams to add and configure in the same atomic transaction (1 to 8 teams).'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional sponsor g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareCreateFund(args, prepareOptions),
  )

  server.registerTool(
    'prepare_fund',
    {
      title: 'Prepare deposit',
      description:
        'Prepare an unsigned Open/Fund (or OpenToken/FundToken) call with gnokey command, gnoweb txlink, and signUrl (release 5 and 6). Never signs or broadcasts.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        amount: z.string().describe('Positive integer amount in raw asset units.'),
        earmark: z.string().optional().describe('Release 5 and 6: team name to earmark for, or empty for general fund.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareFund(args, prepareOptions),
  )

  server.registerTool(
    'prepare_submit_request',
    {
      title: 'Prepare request',
      description:
        'Prepare an unsigned spending request call for maintenance, reimbursements, optimistic, or escalation, with gnokey command, txlink, and signUrl (release 5 and 6). For open grants, use prepare_apply_open_grant. Call check_spend first.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        recipient: z.string().describe('Payee Gno address (g1...).'),
        amount: z.string().describe('Positive integer amount in raw asset units.'),
        holdBlocks: z
          .string()
          .describe("Blocks until the decision deadline: at most the fund's maxHoldBlocks; on optimistic teams at least challengeBlocks + 2 (challengeBlocks + 1 on release 3)."),
        proofDigest: z
          .string()
          .describe('64-character lowercase hex salted SHA-256 proof digest. Get it from prepare_evidence for a text decision record.'),
        memo: z.string().optional().describe('Short public memo (max 80 UTF-8 bytes, no | [ ] < >).'),
        itemId: z.string().optional().describe('Legacy release 1/2 only: unused positive item ID.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareSubmitRequest(args, prepareOptions),
  )

  server.registerTool(
    'prepare_apply_open_grant',
    {
      title: 'Prepare open grant application',
      description:
        'Prepare an unsigned release 6 open_grants.Apply call with gnokey command, txlink, and signUrl. Anyone may apply; the caller becomes both applicant and payee. Prefer a public link to the application (link); for private evidence call prepare_evidence first. Call check_spend first.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Open grants team (lane) name.'),
        amount: z.string().describe('Positive integer amount in raw asset units.'),
        holdBlocks: z.string().describe("Blocks until the decision deadline (at most both the fund's and lane's maxHoldBlocks)."),
        link: z
          .string()
          .max(200)
          .optional()
          .describe('Recommended: a public https link (at most 80 characters) to the application, such as a GitHub issue, gist or HackMD note. It becomes the memo and the evidence, so reviewers can open and check it with no secret code. Use this or proofDigest.'),
        proofDigest: z
          .string()
          .optional()
          .describe('64-character lowercase hex salted SHA-256 proof digest from prepare_evidence, for private evidence. Use this or link.'),
        memo: z.string().optional().describe('Short public memo (max 80 UTF-8 bytes, no | [ ] < >). Leave empty with link: the link is the memo.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional applicant g1 address or key name (preflights open-application and committee rules).'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareApplyOpenGrant(args, prepareOptions),
  )

  server.registerTool(
    'prepare_stipend',
    {
      title: 'Prepare stipend schedule call',
      description:
        'Prepare an unsigned release 6 stipends call with gnokey command, txlink, and signUrl. propose: an approver proposes a recurring payment ' +
        '(recipient, amountPerPayment, everyBlocks, payments). approve / reject: another approver votes on a pending schedule; quorum activates it. ' +
        'stop: an approver or the treasurer halts a pending or active schedule. To run a payment that is due, use prepare_keeper with duty "pay_due". ' +
        'get_fund lists each stipends team\'s schedules under roles.schedules.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Stipends team (lane) name.'),
        action: z.enum(STIPEND_ACTIONS).describe('propose, approve, reject, or stop.'),
        schedule: z.string().optional().describe('Schedule ID, required for approve, reject, and stop.'),
        recipient: z.string().optional().describe('propose: payee g1 address.'),
        amountPerPayment: z.string().optional().describe("propose: raw asset units per payment, at most the team's limit per request."),
        everyBlocks: z.string().optional().describe('propose: blocks between payments (mainnet averages about 3.9 seconds per block, about 22,000 blocks a day; the Onyx testnet about 3.7 seconds, about 23,400 a day).'),
        payments: z.string().optional().describe('propose: number of payments, 1 to 520.'),
        memo: z.string().optional().describe('propose: short public memo (max 80 UTF-8 bytes, no | [ ] < >).'),
        reason: z.string().optional().describe('stop: public reason (required, max 80 UTF-8 bytes).'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name (preflights approver and vote rules).'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareStipend(args, prepareOptions),
  )

  server.registerTool(
    'prepare_review',
    {
      title: 'Prepare review',
      description:
        'Prepare an unsigned review call (approve, reject, approve_partial on v5/v6, veto, or settle) with gnokey command, txlink, and signUrl (release 5 and 6). Call verify_evidence before approving.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        item: z.string().describe('Positive integer request item ID.'),
        action: z
          .enum(['approve', 'reject', 'approve_partial', 'veto', 'settle'])
          .describe(
            'approve / reject: maintenance, reimbursements, escalation, open_grants. approve_partial: reimbursements, escalation ' +
              '(on escalation Tier 3 only the finance approver, before voting), or open_grants (smallest amount agreed by quorum). veto: optimistic guardians during the review window. ' +
              'settle: anyone, on optimistic proposals after the review window.',
          ),
        evidence: z
          .string()
          .optional()
          .describe('Optional 64-char hex commitment to verify against on-chain state before preparing.'),
        approvedAmount: z
          .string()
          .optional()
          .describe('Required for approve_partial: positive raw asset units, less than the reserved amount.'),
        reason: z.string().optional().describe('Reason text (required for partial approval below reserved amount; optional for veto and open_grants reject).'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareReview(args, prepareOptions),
  )

  server.registerTool(
    'prepare_withdraw',
    {
      title: 'Prepare withdrawal',
      description:
        'Prepare an unsigned Withdraw call for an approved claim (or legacy v1–v4 refund/0) with gnokey command, txlink, and signUrl (release 5 and 6).',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name (or "refund" on releases 1–4).'),
        item: z.string().describe('Approved item ID (or "0" for legacy refund).'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareWithdraw(args, prepareOptions),
  )

  server.registerTool(
    'prepare_redeem',
    {
      title: 'Prepare donor refund',
      description:
        'Prepare an unsigned release 5 or 6 Redeem call for a donor’s pro-rata refund from the general fund or an earmarked team bucket, with signUrl.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        earmark: z.string().optional().describe('Team name for an earmarked bucket, or omit/empty for the general fund.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareRedeem(args, prepareOptions),
  )

  server.registerTool(
    'prepare_deposit',
    {
      title: 'Prepare deposit address action',
      description:
        'Prepare an unsigned release 6 deposit/v6 call: sweep (anyone; credits waiting coins into the fund, sends them back to refundTo if the fund or team no longer takes deposits, and is refused while the fund is a draft or the team has a queued cap change), return (redeems the pro-rata leftover share to refundTo; anyone after close or retirement, only refundTo during an exit window), or rescue (anyone; forwards wrong bank coins to refundTo).',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        action: z.enum(['sweep', 'return', 'rescue']).describe('Deposit action: sweep, return, or rescue.'),
        earmark: z.string().optional().describe('Team name for an earmarked deposit address, or omit/empty for the general fund.'),
        refundTo: z.string().describe('Gno address (g1...) that receives refunds and pro-rata returns.'),
        denom: z.string().optional().describe('Required for rescue: wrong native bank coin denom to forward to refundTo.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name. Anyone may sweep or rescue; during an exit window only refundTo may return.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareDeposit(args, prepareOptions),
  )

  server.registerTool(
    'prepare_register_token',
    {
      title: 'Prepare grc20reg token registration',
      description:
        'Prepare an unsigned release 6 treasury.RegisterFromRegistry(regKey) call to bind a token listed in gno.land/r/nt/grc20reg/v0 (for example, gno.land/r/gnoland/wugnot.wugnot) under its canonical key so funds can use asset grc20:<key>. Anyone may call; idempotent.',
      inputSchema: {
        regKey: z.string().describe('Exact registry key in gno.land/r/nt/grc20reg/v0 (for example, gno.land/r/gnoland/wugnot.wugnot).'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name (anyone may call).'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareRegisterToken(args, prepareOptions),
  )

  server.registerTool(
    'prepare_keeper',
    {
      title: 'Prepare keeper call',
      description:
        'Check on-chain state that a permissionless keeper duty is due now and prepare the unsigned call with signUrl. Refuses with a plain reason if the duty is not yet due.',
      inputSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        duty: z
          .enum(KEEPER_DUTIES)
          .describe(
            'Keeper duty. expire (team, item): a hold past its deadline. settle (team, item): an optimistic proposal after its review window. ' +
              'resolve_deadlock (team, item): a maintenance, escalation Tier 3, or open grants request that can no longer reach quorum. ' +
              'execute_caps / execute_unfreeze / execute_add_policy / execute_limits (team): a queued change whose timelock passed. ' +
              'execute_reserve_floor: a queued reserve change. finalize_close: a fund that stopped taking requests and has no open holds. ' +
              'pay_due (team, schedule): a stipends payment whose block has arrived.',
          ),
        team: z.string().optional().describe('Team (lane) name, required for team- or item-scoped duties.'),
        item: z.string().optional().describe('Request item ID, required for expire, settle, and resolve_deadlock.'),
        schedule: z.string().optional().describe('Stipends schedule ID, required for pay_due.'),
        release: releaseSchema,
        caller: z.string().optional().describe('Optional caller g1 address or key name.'),
      },
      annotations: readOnlyAnnotations,
    },
    (args) => handlePrepareKeeper(args, prepareOptions),
  )

  server.registerTool(
    'prepare_evidence',
    {
      title: 'Prepare evidence digest',
      description:
        'Hash text evidence (such as a decision record or receipt transcript) with a 32-byte nonce into the exact salted SHA-256 proofDigest used by prepare_submit_request and verify_evidence.',
      inputSchema: {
        content: z
          .string()
          .min(1)
          .max(MAX_EVIDENCE_TEXT_BYTES)
          .describe('Plain text evidence or decision record to commit to (up to 256 KB UTF-8).'),
        nonce: z
          .string()
          .optional()
          .describe('Optional 64-character lowercase hex 32-byte nonce. Generated randomly when omitted.'),
      },
      annotations: purePrepareAnnotations,
    },
    (args) => handlePrepareEvidence(args),
  )

  // --- Prompts (both transports) ---

  server.registerPrompt(
    'treasurer_report',
    {
      title: 'Treasurer period report',
      description: 'Generate a concise period summary for an Earmarked fund.',
      argsSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        release: releaseSchema,
      },
    },
    ({ fund, release }) => {
      const rel = release?.trim() || CURRENT_RELEASE
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Prepare a concise treasurer period report for Earmarked Fund #${fund} (release ${rel}).\n` +
                `1. Call get_fund(fund="${fund}", release="${rel}") to inspect balances, reserve floor, teams, caps, period usage, roles, earmarks (release 5 and later), and pending governance.\n` +
                `2. Call list_requests for each active team (filter="pending" and filter="claimable") to flag items awaiting review or payout.\n` +
                `3. Call get_activity(fund="${fund}", release="${rel}") to summarize recent transactions.\n` +
                `Present: executive summary, balance breakdown (free, reserved, claimable, paid, reserve floor, earmarks), per-team cap utilization, items needing action, and any pending timelocked changes.`,
            },
          },
        ],
      }
    },
  )

  server.registerPrompt(
    'can_we_afford',
    {
      title: 'Can we afford this spend?',
      description: 'Check whether a team in a fund can afford a requested spend and explain any binding limit.',
      argsSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        amount: z.string().describe('Amount in raw asset units (e.g. ugnot).'),
        release: releaseSchema,
      },
    },
    ({ fund, team, amount, release }) => {
      const rel = release?.trim() || CURRENT_RELEASE
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Answer whether team "${team}" in Earmarked Fund #${fund} (release ${rel}) can afford ${amount} raw asset units right now.\n` +
                `1. Call check_spend(fund="${fund}", team="${team}", amount="${amount}", release="${rel}").\n` +
                `2. Call get_fund(fund="${fund}", release="${rel}") to report context (asset unit, current period, reserve floor, earmarks, freeze/retire state).\n` +
                `State clearly: allowed or blocked, the largest amount that fits right now, the binding constraint in plain English, and concrete next steps if blocked.`,
            },
          },
        ],
      }
    },
  )

  server.registerPrompt(
    'audit_fund',
    {
      title: 'Audit fund spending',
      description: 'Review paid and claimable requests, verify payouts and evidence, and flag patterns for human review.',
      argsSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        release: releaseSchema,
      },
    },
    ({ fund, release }) => {
      const rel = release?.trim() || CURRENT_RELEASE
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Audit spending in Earmarked Fund #${fund} (release ${rel}).\n` +
                `1. Call get_fund(fund="${fund}", release="${rel}") to inspect teams, caps, tier limits, roles, and period schedule.\n` +
                `2. For each team, call list_requests with filter="paid" and filter="claimable", and inspect notable requests with get_request.\n` +
                `3. Call get_activity(fund="${fund}", release="${rel}") to find payout transaction hashes, then call verify_payout on those hashes. Call verify_evidence whenever receipt text/file and nonce are provided.\n` +
                `4. Flag patterns worth a human check: requests split just under a tier limit or item cap, one recipient receiving many requests, approvals clustered right before a period ends, and any overlap or rotation between people requesting and approving.\n` +
                `Present your report in two clear sections: "Verified on-chain" and "Needs a human check".`,
            },
          },
        ],
      }
    },
  )

  server.registerPrompt(
    'agent_spend',
    {
      title: 'Submit a guarded spend',
      description: 'Run the safe requester flow: check authority and limits, record evidence, and prepare an unsigned request.',
      argsSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        team: z.string().describe('Team (lane) name.'),
        amount: z.string().describe('Positive integer amount in raw asset units.'),
        recipient: z.string().describe('Payee Gno address (g1...).'),
        purpose: z.string().describe('Plain-English reason for this spend.'),
        release: releaseSchema,
      },
    },
    ({ fund, team, amount, recipient, purpose, release }) => {
      const rel = release?.trim() || CURRENT_RELEASE
      return {
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Prepare a spending request on team "${team}" of Earmarked Fund #${fund} (release ${rel}) for ${amount} raw asset units to ${recipient}.\n` +
              `Purpose: ${purpose}\n\n` +
              `Follow these steps in order, passing release="${rel}" to every tool:\n` +
              `1. Call get_fund(fund="${fund}") to confirm the team's requester address and max hold blocks, call get_authority for that requester address, and call check_spend(fund="${fund}", team="${team}", amount="${amount}"). On an optimistic team, holdBlocks must be at least the challenge window plus ${rel === '3' ? '1 block' : '2 blocks'} and at most the fund's max hold blocks.\n` +
              `2. If blocked by authority, status, or spend limits, stop immediately and explain the binding limit and largest amount that fits.\n` +
              `3. Call prepare_evidence with a concise decision record (fund, team, recipient, amount, purpose, and spend-check result) to get a proofDigest and nonce. Keep the exact text and nonce for reviewers. Then call prepare_submit_request using that proofDigest.\n` +
              `4. Give the person the signUrl to review and sign with Adena — or, if running locally with sign_and_broadcast enabled, simulate first with confirm: false and broadcast with confirm: true only after confirmation.`,
          },
        },
      ],
      }
    },
  )

  server.registerPrompt(
    'keeper_round',
    {
      title: 'Run keeper round',
      description: 'Find all due permissionless keeper duties for a fund and prepare each unsigned call.',
      argsSchema: {
        fund: z.string().describe('Positive integer fund ID.'),
        release: releaseSchema,
      },
    },
    ({ fund, release }) => {
      const rel = release?.trim() || CURRENT_RELEASE
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text:
                `Run a keeper round for Earmarked Fund #${fund} (release ${rel}).\n` +
                `1. Call get_next_actions(fund="${fund}", release="${rel}") without an address to list every due permissionless keeper duty and see how many items are waiting on each role.\n` +
                `2. For each due duty, call prepare_keeper(fund="${fund}", duty=..., team=..., item=..., release="${rel}") to verify on-chain readiness and get the unsigned call and signUrl.\n` +
                `3. Present each due duty with its signUrl (or, if local sign_and_broadcast is available, simulate first and ask before broadcasting with confirm: true). Summarize any upcoming timelocked duties that are not yet due.`,
            },
          },
        ],
      }
    },
  )

  // --- Resource template (both transports) ---

  server.registerResource(
    'fund',
    new ResourceTemplate('earmarked://fund/{release}/{id}', { list: undefined }),
    {
      title: 'Earmarked fund state',
      description: 'Live JSON snapshot of an Earmarked fund by release and fund ID.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      const release = resolveRelease(String(variables.release ?? ''))
      const id = requireProgramId(String(variables.id ?? ''))
      const snapshot = await loadFundSnapshot(release, id)
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(snapshot, null, 2),
          },
        ],
      }
    },
  )

  // --- Local bounded signer (stdio ONLY, when EARMARKED_AGENT_KEY is set) ---

  if (options.mode === 'stdio' && options.signer?.agentKey?.trim()) {
    const signerConfig = options.signer
    server.registerTool(
      'sign_and_broadcast',
      {
        title: 'Sign and broadcast',
        description:
          'Simulate a prepared Earmarked realm call with local gnokey key EARMARKED_AGENT_KEY (-simulate only). Broadcasts on the release\'s chain (gnoland-1 for "mainnet", onyx-1 for "1"-"6") only when simulation passes and confirm is true.',
        inputSchema: {
          release: z.string().optional().describe('The fund\'s release: "mainnet" (Gno.land mainnet, the default) or "1"-"6" (Onyx testnet). It names the chain to sign on.'),
          realm: z.string().describe('Target Earmarked realm path (a treasury or policy realm of that release\'s chain).'),
          method: z.string().describe('Exported Gno function name.'),
          args: z.array(z.string()).describe('String arguments in exact function order.'),
          amount: z.string().optional().describe('Optional native bank coin amount to attach (-send).'),
          denom: z.string().optional().describe('Bank coin denom for amount (defaults to ugnot).'),
          confirm: z
            .boolean()
            .optional()
            .describe('Must be explicitly true to broadcast after simulation succeeds. Defaults to false (dry run only).'),
        },
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      (args) => handleSignAndBroadcast(args, signerConfig),
    )
  }

  return server
}
