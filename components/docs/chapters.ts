// The docs text, as data. The reader renders it, Copy Markdown joins it, search filters it and tests/docs.test.ts
// checks it. Inline text uses the Markdown subset in inline.ts. Function names, limits and error messages were checked
// against contracts/ on 2026-12-07; recorded figures come from docs/ONYX.md through evidence.ts.
import { ADENA_URL, REPO_URL, programURL, spendingCheckURL } from '@/lib/budget'
import { NETWORKS } from '@/lib/network'
import {
  BUDGET_V4, LEDGERS, LIVE_CHECKS, LIVE_CHECKS_V5, LIVE_CHECKS_V6, REALM_NAMESPACE, REALM_NAMESPACE_V5,
  REALM_NAMESPACE_V6, RECORDED, SNAPSHOTS, V3, V5, V6, V4_PACKAGES, V5_PACKAGES, V6_PACKAGES,
  repoFile, snapshotURL, sourceURL, txLink,
} from './evidence'
import { mapLinks, plainText } from './inline'
import {
  MAINNET_CHECKS, MAINNET_DEPLOYER, MAINNET_FUNDS, MAINNET_LEDGERS, MAINNET_PACKAGES, MAINNET_RECORDED, mainnetTxLink,
} from './mainnet'

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'steps'; items: string[] }
  | { kind: 'checks'; items: { ok: boolean; text: string }[] }
  | { kind: 'note'; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'code'; label: string; lang: string; code: string }

export type Section = { id: string; title: string; blocks: Block[] }

export type Chapter = {
  id: string
  num: string
  /** Short name for the contents and the sidebar. */
  title: string
  heading: string
  summary: string
  /** One line for the contents list. */
  blurb: string
  sections: Section[]
}

const NAMESPACE_PREFIX = /^gno\.land\/[pr]\/(?:g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct\/shared_budget|g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6\/earmarked)\//
const code = (path: string) => `[\`${path.replace(NAMESPACE_PREFIX, '')}\`](${sourceURL(path)})`
/** The same, linked to the source on mainnet. */
const mainnetCode = (path: string) =>
  `[\`${path.replace(NAMESPACE_PREFIX, '')}\`](${NETWORKS.mainnet.explorerUrl}${path.slice('gno.land'.length)}$source)`

export const CHAPTERS: Chapter[] = [
  {
    id: 'guide',
    num: '01',
    title: 'Guide',
    heading: 'Using Earmarked, start to finish',
    summary:
      'Read any treasury without a wallet, test a spend before anyone asks for it, then run a program on Gno.land mainnet with Adena, or rehearse it on the Onyx testnet: create it, fund general or earmarked buckets, decide, pay out and redeem.',
    blurb: 'Read a treasury, check a spend, create a program, decide, pay out and redeem.',
    sections: [
      {
        id: 'read-a-treasury',
        title: 'Read a treasury',
        blocks: [
          {
            kind: 'p',
            text: `Open the [app lobby](/treasury). From there you can open the live fund, try the interactive demo, connect Adena or start a new fund. The app reads the chain directly, so looking around needs no wallet and no account. Start with mainnet [Fund #1](${programURL('mainnet', '1')}), which shows per-team earmark buckets, donor receipts and the AI agent team, or mainnet [Fund #2](${programURL('mainnet', '2')}), an open micro-grants pool anyone can apply to. The lobby’s Mainnet/Testnet switch shows the same showcases on the Onyx testnet, such as [testnet Fund #3](${programURL('6', '3')}), where release 5 stays live as a fallback and older funds such as [v4 Program #1](${programURL('4', '1')}) stay readable. The workspace calls each lane a **team**: one group that spends from the shared fund under its own approval rule.`,
          },
          {
            kind: 'list',
            items: [
              '**Overview** splits every ugnot the program holds into Available, Reserved, Claimable and Paid, shows the general bucket alongside each team’s earmark bucket, lists what is waiting for a vote, a decision or a withdrawal, and shows what each team can still commit this period. The reserve floor is the part of general Available that ordinary teams cannot touch.',
              '**Teams** gives each team its own page: its earmark balance, period budget and caps, freeze or retirement status, who submits and who decides, and its requests.',
              '**Requests** lists every reservation across teams with its status, earmark/general split and any partial-approval note. **Transactions** lists every signed call, and each one opens as a decoded receipt next to the raw one on Onyx.',
              '**Members** names every role holder and previews what each role can sign. **For me** collects what a connected wallet can act on, including claims to withdraw and buckets ready to redeem.',
            ],
          },
          {
            kind: 'note',
            text: `The workspace link carries the program and the release, for example [\`program=1&release=mainnet\`](${programURL('mainnet', '1')}) for the live mainnet showcase, [\`program=3&release=6\`](${programURL('6', '3')}) for the live testnet showcase, [\`program=4&release=6\`](${programURL('6', '4')}) for the open micro-grants pool, [\`program=1&release=6\`](${programURL('6', '1')}) for the settled release 6 showcase, or [\`program=3&release=5\`](${programURL('5', '3')}) for the release 5 fallback.`,
          },
        ],
      },
      {
        id: 'check-a-spend',
        title: 'Check a spend first',
        blocks: [
          {
            kind: 'p',
            text: 'Every lane can answer one question before anyone signs: does this amount fit? The treasury’s `CheckSpend` view runs the same limits `Reserve` enforces, reporting the lane’s earmark room, general room, money earmarked for other lanes, the largest amount that fits and the limit that binds.',
          },
          {
            kind: 'steps',
            items: [
              'In a workspace, open **Spending check**, pick a team and type an amount. The answer is read from the fund’s chain at the current block.',
              '**Copy this check** copies a link with the team and the amount. Whoever opens it sees the same question.',
              `Without the app, the realm answers too (on Onyx): [\`treasury/v6:3/check/maintenance/300000\`](${LIVE_CHECKS_V6.earmarkedElsewhere}) renders the verdict in gnoweb (here \`earmarked_elsewhere\`). Releases 5 and 6 also return \`lane_frozen\`, \`lane_retired\` and \`exit_window\`, and the fallback [\`treasury/v5:3\`](${LIVE_CHECKS_V5.earmarkedElsewhere}) and [\`treasury/v4:1\`](${LIVE_CHECKS.reimbursements}) routes still work.`,
            ],
          },
          {
            kind: 'note',
            text: `The [recorded spending check](${spendingCheckURL('200000')}) replays v2 Program #1 at block 1,468,630, so its answer never changes. Learn the limits there, and use a workspace or the [earmarked sandbox](/treasury/playground?story=release5) for earmarked checks.`,
          },
        ],
      },
      {
        id: 'create-a-program',
        title: 'Create a program',
        blocks: [
          {
            kind: 'p',
            text: `Connect [Adena](${ADENA_URL}) and choose where the fund lives. On Gno.land mainnet (\`${NETWORKS.mainnet.chainId}\`) it holds real GNOT, and the wizard switches Adena to mainnet for you. To practise first, pick the Onyx testnet (\`${NETWORKS.testnet.chainId}\`) and get free test GNOT from the [Gno Faucet](${NETWORKS.testnet.faucetUrl}). Then choose **Create a program** in the treasury.`,
          },
          {
            kind: 'steps',
            items: [
              '**Draft.** Name the program and set the reserve floor, the period length, the issuance window, the longest hold and the governance delay (`govDelay`). The form previews GNOT amounts and block durations as you type.',
              '**Lanes.** Attach up to 8 lanes with `AddPolicy`, each naming a policy realm (`maintenance`, `reimbursements`, `escalation`, `open_grants`, `stipends`, `optimistic`, or a custom policy), a period cap, an item cap and whether it may breach the general reserve floor.',
              '**Roles.** Configure each policy realm: reviewers and quorum, submitter and finance approver, escalation approvers and tier limits, an open grants review committee, stipend approvers and their quorum, or a proposer and two guardians. Configuring a lane registers it with the treasury.',
              '**Open & fund.** Fund the general bucket with `Open` (or `OpenFromBanker` / `OpenToken`). For a GRC20 token listed in `gno.land/r/nt/grc20reg/v0` (such as `gno.land/r/gnoland/wugnot.wugnot`), anyone can bind it first with `RegisterFromRegistry(regKey)` so programs can hold `grc20:<key>`. After opening, anyone can add unrestricted money with `Fund(programID, "")`, restrict a contribution to one live lane with `Fund(programID, lane)`, or send a plain native bank transfer to a `deposit/v6` address. The sponsor can also queue new lanes later with `QueueAddPolicy`.',
            ],
          },
          {
            kind: 'note',
            text: 'Every action dialog has a **Copy gnokey CLI command** disclosure, with gas and storage-deposit budgets sized for that call.',
          },
        ],
      },
      {
        id: 'submit-and-decide',
        title: 'Submit and decide',
        blocks: [
          {
            kind: 'p',
            text: 'Each lane has its own submitter and its own deciders. A submission names a recipient, an amount, how many blocks to hold it, an optional memo of up to 80 bytes and the digest of a proof file. Reimbursements, Escalation and Open grants also support approving less than requested with a mandatory note.',
          },
          {
            kind: 'table',
            head: ['Lane', 'Submits', 'Decides', 'Pays out when'],
            rows: [
              ['Maintenance', 'Coordinator, `SubmitMilestone`', 'Reviewers, `Vote`', 'Approvals reach the quorum'],
              ['Reimbursements', 'Submitter, `SubmitExpense`', 'Finance approver, `Decide` or `DecidePartial`', 'The finance approver approves in full or in part'],
              ['Escalation', 'Requester, `Submit`', 'Petty approver, finance approver, or finance + reviewers (`Review` / `ReviewPartial`)', 'The tier for cumulative period exposure approves'],
              ['Open grants', 'Anyone, `Apply`', 'Committee reviewers, `Approve`, `ApprovePartial` or `Reject`', 'Committee quorum approves (smallest agreed amount for partial)'],
              ['Stipends', 'An approver, `ProposeSchedule` (once per schedule)', 'Other approvers, `ApproveSchedule` or `RejectSchedule`', 'Each installment’s block arrives and anyone calls `PayDue`'],
              ['Emergency', 'Proposer, `Propose`', 'Either guardian, `Veto`', 'The challenge window ends without a veto and anyone calls `Settle`'],
            ],
          },
          {
            kind: 'p',
            text: 'Reviewers, the finance approver, the petty approver and guardians check the proof file in their own browser before they sign. See [Evidence commitments](#evidence-commitments).',
          },
        ],
      },
      {
        id: 'withdraw-close-refund',
        title: 'Withdraw, close and redeem',
        blocks: [
          {
            kind: 'steps',
            items: [
              '**Withdraw.** An approved item becomes a claim. Only its recipient can withdraw it with `Withdraw`, in a single transfer. Approved claims stay withdrawable even if the lane is frozen or retired or the program is closed.',
              '**Close.** The sponsor calls `CloseIssuance`, or the issuance window runs out. No new hold can open after that.',
              '**Finalize.** Once no hold is active, anyone calls `FinalizeClose`. Each bucket snapshots its remaining Available balance as a pro-rata refund pool.',
              '**Redeem.** Every donor, sponsor and third-party funder alike, calls `Redeem(programID, earmark)` (`""` for general, or a lane name) to collect their share of what is left. For funds sent through a `deposit/v6` address, anyone calls `deposit.Return` after close (or lane retirement) to redeem and forward that share to the refund address. Donors on an earmarked lane can also redeem early when that lane is retired or while a cap change is queued (from queue until executed or canceled, with no open holds). (Releases 1 to 4 instead created a single sponsor claim at lane `refund`, item 0.)',
              '**Prune.** Once every approved item claim is paid (`UnpaidClaims == 0`), the sponsor can call `PruneClosed` on the treasury and on each policy realm. Settled item and usage records are deleted and their storage deposit comes back, while final ledgers, buckets and donor redemption state remain intact.',
            ],
          },
          {
            kind: 'note',
            text: 'Approved claims never expire, and unredeemed donor refund pools never block `PruneClosed`. Both recipients and donors can still collect after closure.',
          },
        ],
      },
      {
        id: 'sandbox',
        title: 'Practice in the sandbox',
        blocks: [
          {
            kind: 'p',
            text: 'In the [guided demo](/treasury/playground), follow one donation, predict whether a team can spend it and test different amounts. Approve a bill, then close the fund to see what comes back. The [advanced walkthrough](/treasury/playground?story=release5) shows more rules. In [Free play](/treasury/playground?mode=sandbox), switch roles on a separate fund. All three run locally without a wallet.',
          },
          {
            kind: 'list',
            items: [
              '**Earmarked story.** Claire opens general with 0.60 GNOT and Nora earmarks 0.30 GNOT for Reimbursements. Maintenance is blocked by `earmarked_elsewhere`, and Reimbursements approves 0.20 of 0.25 GNOT. On Escalation the first 0.08 GNOT request needs Tier 2 and the second needs Tier 3. Escalation freezes and unfreezes after the timelock. An AI agent team proposes payments under its caps, and a guardian vetoes one. Both funders redeem their exact leftovers.',
              '**200k overspend.** Two lanes reserve 900,000 of 1,000,000 ugnot, and a third request of 200,000 is blocked by the shared balance.',
              '**Reserve floor block.** An ordinary lane stops at the floor while Emergency may go below it.',
              '**1–1 reviewer deadlock.** A split vote releases the milestone before its deadline.',
              '**Optimistic veto vs settle.** One proposal is vetoed inside the window, another settles after it.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'built',
    num: '02',
    title: 'How it’s built',
    heading: 'One treasury, many policy realms',
    summary:
      'A stateful Treasury realm holds the money and per-bucket ledgers. Policy realms decide who may move an item forward. A pure package does the arithmetic. Every call between them crosses a realm boundary that the chain authenticates.',
    blurb: 'The contract suite, earmark buckets, limits, partial approvals, pro-rata redeem and interrealm calls.',
    sections: [
      {
        id: 'contract-suite',
        title: 'The contract suite',
        blocks: [
          {
            kind: 'table',
            head: ['Package (release 6)', 'Kind', 'What it does'],
            rows: [
              [code(BUDGET_V4), 'Pure package', 'Reused unchanged from release 5. The five-part `Ledger` (with `Refund`, `Lapse`, `Absorb`), checked `int64` arithmetic and 128-bit `MulDiv`, earmark-aware `EvaluateSpend`, asset and memo validation, `EvidenceCommitment` (`shared-budget/v1`) and the SVG bars gnoweb draws (`AllocationBarSVG`, `EarmarkBarSVG`, `CapMeterSVG`).'],
              [code(V6.treasury), 'Realm', 'Holds `ugnot`, bank denoms or GRC20 tokens (origin-bound `RegisterToken` or `RegisterFromRegistry` from `grc20reg`); maintains the general bucket and one earmark bucket per lane; enforces the reserve floor, freezes, retirements and timelocks; runs `ApprovePartial`, `Redeem`, `CheckSpend` and renders donor pages in gnoweb.'],
              [code(V6.maintenance), 'Policy realm', 'M-of-N quorum for milestones (2 to 7 reviewers), with deadlock release and seat-preserving rotation.'],
              [code(V6.reimbursements), 'Policy realm', 'Dual control for expenses: records `SubmittedBy` so the finance approver cannot be recipient or submitter, and supports `DecidePartial` with a mandatory reason.'],
              [code(V6.escalation), 'Policy realm', 'Three-tier approval matrix (Petty, Standard, Major) selected by cumulative period exposure per recipient, with anti-splitting, `ReviewPartial` and timelocked limits.'],
              [code(V6.openGrants), 'Policy realm', 'Open micro-grants: anyone applies for themselves, a committee of 1 to 7 reviewers decides by quorum (full, partial with a reason, or reject), nobody reviews their own application, and each applicant has one open application per team.'],
              [code(V6.optimistic), 'Policy realm', 'Challenge-veto for emergencies and bounded AI agent teams: a proposer files, either of two guardians can veto in time, anyone can settle after the window.'],
              [code(V6.deposit), 'Helper realm', 'Deterministic `cur.Sub()` deposit addresses for native coins: plain bank send, permissionless `Sweep` into a bucket, `Return` after close or retirement, and `Rescue` for stray coins.'],
              [`[\`examples/custom_policy/v6\`](${repoFile('examples/custom_policy/custom_policy.gno')})`, 'Example realm', 'A minimal third-party micro-grants policy that plugs into `treasury/v6` without any hardcoded path.'],
              [`[\`examples/dao_sponsor/v6\`](${repoFile('examples/dao_sponsor/dao_sponsor.gno')})`, 'Example realm', 'A DAO realm that creates, configures, funds via `OpenFromBanker`, withdraws claims and collects refunds via `Redeem`.'],
            ],
          },
          {
            kind: 'p',
            text: `Release 6 is live on Gno.land mainnet and on Onyx under \`${REALM_NAMESPACE_V6}\` (deployed on Onyx 7 December 2026, on mainnet 16 December 2026). Release 5 (\`${REALM_NAMESPACE_V5}/.../v5\`) stays live beside it as the fallback, and releases 1–4 remain live under \`${REALM_NAMESPACE}\`, where the v4 suite runs \`budget/v3\` and v3 runs \`budget/v2\`.`,
          },
        ],
      },
      {
        id: 'lanes-and-realms',
        title: 'Lanes and policy realms',
        blocks: [
          {
            kind: 'p',
            text: 'A program has up to **8 lanes**. Each lane names one policy realm, a period cap, an item cap, whether it may spend into the general reserve floor (`canBreachFloor`), and its own earmark bucket. One policy realm can serve several lanes of the same program: v4 Program #1 runs `maintenance` and `security` on the same Maintenance realm.',
          },
          {
            kind: 'code',
            label: 'Setup, in call order (release 6)',
            lang: 'text',
            code: [
              'treasury/v6        CreateProgram(title, asset, reserveFloor, periodBlocks, issueBlocks, maxHold, govDelay)',
              'treasury/v6        AddPolicy(programID, lane, policyPath, periodCap, itemCap, canBreachFloor)   once per lane',
              'maintenance/v6     Configure(programID, lane, coordinator, reviewersCSV, quorum)',
              'reimbursements/v6  Configure(programID, lane, submitter, financeApprover)',
              'escalation/v6      Configure(programID, lane, requester, pettyApprover, financeOfficer, reviewersCSV, quorum, pettyLimit, standardLimit)',
              'open_grants/v6     Configure(programID, lane, reviewersCSV, quorum, maxOpen, maxHoldBlocks)',
              'stipends/v6        Configure(programID, lane, approversCSV, quorum)',
              'optimistic/v6      Configure(programID, lane, proposer, guardian1, guardian2, challengeBlocks)',
              '                     each Configure calls treasury.RegisterPolicy(cross(cur), programID, lane)',
              'treasury/v6        Open(programID)   with the opening deposit attached (funds the general bucket)',
              'treasury/v6        Fund(programID, earmark)   "" for general, or a live lane name for an earmark',
              'deposit/v6         Sweep(programID, earmark, refundTo)   sweeps a plain bank transfer into that bucket',
            ].join('\n'),
          },
          {
            kind: 'list',
            items: [
              'Lane names are lowercase keys of up to 32 characters. `refund`, `period`, `check`, `donor`, `earmark`, `general` and `page` are reserved for the treasury’s own routes.',
              'While the program is a draft, the sponsor can remove a lane with `RemovePolicy` or drop the draft with `CancelDraft`.',
              'While the program is active, the sponsor can queue a new lane with `QueueAddPolicy` (subject to `govDelay` and the 8-lane limit including pending lanes). Anyone executes it at or after the ETA with `ExecuteAddPolicy`, and the pinned policy realm registers it with `RegisterPolicy` (allowed in both `Draft` and `Active`).',
              'Each policy realm keys its records by program and lane (`budget.PolicyLaneKey`), so lanes never see each other’s items.',
            ],
          },
        ],
      },
      {
        id: 'earmarks-and-buckets',
        title: 'Earmarks and buckets',
        blocks: [
          {
            kind: 'p',
            text: 'A program holds one **general bucket** (`earmark == ""`) plus one **earmark bucket per lane**. Each bucket has its own five-state `budget.Ledger`, live donor contributions, cumulative redemptions and refund state. The program’s aggregate ledger is computed on demand as the sum of all buckets and is never stored twice.',
          },
          {
            kind: 'list',
            items: [
              '**Earmark-first routing.** When a lane reserves `amount`, the treasury draws `fromEarmark = min(amount, lane.earmark.Available)` first and takes only `fromGeneral = amount - fromEarmark` from the general bucket. Both split amounts are saved on the reservation.',
              '**Strict lane isolation.** Money earmarked for one lane can never be spent by another lane. If a lane asks for more than its own earmark plus usable general room while other lanes hold free earmarked money that would otherwise cover it, `Reserve` panics with `funds are earmarked for another lane` (`earmarked_elsewhere`).',
              '**Reserve floor applies to general only.** The emergency reserve floor protects the general bucket. Earmarked funds are never counted as emergency reserve and remain fully usable by their lane.',
              '**Early exits wait for holds to finish.** A donor can leave an earmark early only while nothing in it is on hold, and takes their whole share at once. While a lane’s cap change is queued, the lane pauses new requests and earmarked deposits until the change is executed or canceled, so the share every donor gets stays the same.',
            ],
          },
        ],
      },
      {
        id: 'program-lifecycle',
        title: 'Program lifecycle',
        blocks: [
          {
            kind: 'table',
            head: ['State', 'Starts when', 'What can happen'],
            rows: [
              ['Draft', '`CreateProgram`', 'Lanes are added, removed and configured. Nothing can be reserved yet.'],
              ['Active', '`Open`, `OpenFromBanker` or `OpenToken`, once every draft lane is registered', 'Reservations, decisions (full or partial), withdrawals, general and earmarked `Fund` top-ups, lane freezes/retirements, timelocked floor/cap/lane changes, and early `Redeem` on retired lanes or while a cap change is queued.'],
              ['Issuance closed', '`CloseIssuance`, or the issuance window runs out', 'Open holds can still be decided, expired and withdrawn; lanes can still be frozen or retired; pending governance is cleared and `ProgramView` hides queued floor, cap and policy changes because they can no longer run. No new hold can open.'],
              ['Closed', '`FinalizeClose`, with no hold active', 'Approved claims are withdrawn with `Withdraw`; donors redeem unspent shares per bucket with `Redeem`. Once `UnpaidClaims == 0`, the sponsor can call `PruneClosed`.'],
            ],
          },
          {
            kind: 'p',
            text: 'Time is counted in blocks. A program’s periods start when it opens, and each lane’s period cap resets every period. When a hold is released (in full or by a partial approval), its released amount returns to the period it was reserved in, so a late release never inflates the current period. At `FinalizeClose`, `ClosedPeriod` freezes at the issuance cutoff.',
          },
        ],
      },
      {
        id: 'four-limits',
        title: 'The spending limits',
        blocks: [
          {
            kind: 'p',
            text: '`budget.EvaluateSpend` works out the room under every limit, and `Reserve` refuses any amount above the smallest one. The same function answers the read-only `CheckSpend`, so a check and a submission always agree.',
          },
          {
            kind: 'table',
            head: ['Limit', 'Room', '`Reserve` fails with'],
            rows: [
              ['Item cap', 'The lane’s `itemCap`', '`item cap exceeded`'],
              ['Period cap', 'The lane’s `periodCap`, minus what it reserved this period', '`period cap exceeded`'],
              ['Reserve floor', 'General Available minus the floor (unless `canBreachFloor`), added to `EarmarkRoom`', '`reserve floor exceeded`'],
              ['Earmarked elsewhere', 'Pool lacks enough general + own-earmark room, though other lanes hold the difference', '`funds are earmarked for another lane`'],
              ['Shared balance', 'Total available across own earmark + general (plus other lanes’ earmarks) is smaller than `amount`', '`shared balance exceeded`'],
              ['Lane status', 'Lane is frozen, retired, or has a queued cap change (`CheckSpend` reports `lane_frozen` / `lane_retired` / `exit_window`)', '`lane is frozen` / `lane is retired` / `lane is in its exit window` (before ETA) or `lane has a ready limit change; execute or cancel it first` (at or after ETA)'],
            ],
          },
          {
            kind: 'p',
            text: '`PoolRoom` equals `EarmarkRoom + GeneralRoom`, and `MaxAllowed` is the smallest of `ItemRoom`, `PeriodRoom` and `PoolRoom`. When an amount does not fit an active, unfrozen, unretired lane, `EvaluateSpend` reports constraints in order: `item_cap`, `period_cap`, `reserve_floor` (when `amount <= Available`), `earmarked_elsewhere` (when `amount - Available <= ElsewhereEarmarked`), and otherwise `shared_balance`.',
          },
        ],
      },
      {
        id: 'partial-approval',
        title: 'Partial approval',
        blocks: [
          {
            kind: 'p',
            text: 'An approver does not have to reject and refile an entire request when only part of it is eligible. `treasury.ApprovePartial(cur, programID, lane, itemID, amount, note)` approves any `amount` from `1` up to the reserved amount.',
          },
          {
            kind: 'list',
            items: [
              '**Mandatory note.** Whenever `amount < reserved amount`, `note` must be non-empty (up to 80 printable UTF-8 bytes without `|[]<>`). Approving the full amount behaves like `Approve` with an optional note.',
              '**Earmark-first approval.** The approved slice consumes the reservation’s `fromEarmark` portion first (`approvedEarmark = min(amount, fromEarmark)`), then `fromGeneral`.',
              '**Immediate release.** The unapproved remainder of each slice returns to its originating bucket in the same transaction (lapsing to general if an earmark has zero live donors), and the lane’s usage for `item.period` drops by the released amount.',
              '**Audit trail.** `ReservationView` keeps the original `Requested` amount alongside the approved `Amount`, updated `FromEarmark`/`FromGeneral` splits and `Note`, and the `Approved` event emits `requested`, `released` and `note`.',
            ],
          },
          {
            kind: 'p',
            text: '`reimbursements/v6` (`DecidePartial`), `escalation/v6` (`ReviewPartial`) and `open_grants/v6` (`ApprovePartial`) expose partial approvals.',
          },
        ],
      },
      {
        id: 'pro-rata-redeem',
        title: 'Pro-rata redeem and exit windows',
        blocks: [
          {
            kind: 'p',
            text: 'Every deposit adds exactly its amount to the funder’s live contribution in its bucket (general or a lane earmark). Instead of sending all leftover funds back to the sponsor, `treasury.Redeem(cur, programID, earmark)` pays every donor the same percentage of what they put in: a donor’s share is `c / live`. The bucket never holds more unspent money than its live contributions (`Available + Reserved <= live`), so nobody gets back more than they gave. If a bucket is fully spent, the next deposit starts a fresh round and the old stakes count as zero.',
          },
          {
            kind: 'table',
            head: ['When `Redeem` opens', 'Bucket', 'Payout formula'],
            rows: [
              ['Program is `Closed` (`reason = "closed"`)', 'General (`""`) or any lane earmark', '`budget.MulDiv(c, refundPool, refundLive)`, then `refundPool -= amount` and `refundLive -= c`'],
              ['Lane is retired while program is open (`reason = "retired"`), with nothing on hold', 'That lane’s earmark', '`budget.MulDiv(c, earmark.Available, live)` via `Ledger.Refund`; the whole stake is removed'],
              ['Cap-change exit window: `Active` and `pendingCaps.eta > 0` (`reason = "exit_window"`), with nothing on hold', 'That lane’s earmark', '`budget.MulDiv(c, earmark.Available, live)` via `Ledger.Refund`; the whole stake is removed'],
            ],
          },
          {
            kind: 'list',
            items: [
              '**128-bit math and exact remainder.** `budget.MulDiv(a, b, c)` computes `floor(a*b/c)` using `math/bits.Mul64` and `bits.Div64` so large amounts cannot overflow `int64`. On close, decrementing both `refundPool` and `refundLive` after each redemption ensures the last redeemer receives the exact remainder (`MulDiv(c, remainingPool, c) == remainingPool`) with zero dust stranded.',
              '**Exit window until a cap change is executed or canceled.** The sponsor can queue `QueuePolicyCaps` only while the lane’s earmark has nothing on hold (freeze a busy lane first). On a program with `govDelay > 0`, the lane stays paused until anyone calls `ExecutePolicyCaps` from block `eta` or the sponsor calls `CancelPendingPolicyCaps`. Meanwhile `Reserve` and earmarked deposits to that lane are refused, `CheckSpend` reports `exit_window`, and earmarked donors can redeem their share. General deposits stay open. A ready change keeps the lane paused until someone executes it, so keepers matter.',
              '**Pooled leftovers (trade-off).** Stakes are weighted by contribution. While a bucket still holds money (`Available + Reserved > 0`), a new deposit joins the same pool, so refunds are shared across all live donors, counting contributions already spent. Only a fully spent bucket starts a fresh epoch. Topping up a mostly spent bucket dilutes the new donor, and a tiny top-up keeps an old pool alive, so the app shows the backing ratio and a refund preview before every deposit. We chose this over vault-style share pricing for O(1) state, exact integer conservation without share-price overflow, and stakes that read as plain contributions.',
              '**Bucket-level Redeemable flag and dust.** `BucketView.Redeemable` is a bucket-level flag showing the window is open and money is free. A single donor may still compute 0 if their share rounds down; such dust stays in the bucket and is paid out at `FinalizeClose`, where the last redeemer receives the exact remainder.',
              '**Donor receipts.** `GetDonor(programID, addr)` returns each donor’s live contribution, share in basis points, current redeemable estimate and cumulative redeemed total; the app and the MCP tool `get_donor_receipt` read it. `:id/earmark/<lane>` (and `general`) lists every donor in a bucket in gnoweb. In `treasury/v6`, the gnoweb route `:id/donor/<g1addr>` renders donor receipts directly (its address check no longer calls `revive()`, which broke that route on the fallback `treasury/v5`).',
              '**Re-entry and pruning.** A donor who exits early may fund again later, starting a new live stake. Money that lapses from an earmark into general is recorded as a 1:1 sponsor contribution, so nobody can capture it by funding general just before. `PruneClosed` preserves buckets and donor redemption state.',
            ],
          },
        ],
      },
      {
        id: 'deposit-addresses',
        title: 'Plain-transfer deposit addresses',
        blocks: [
          {
            kind: 'p',
            text: 'The `deposit/v6` realm mints deterministic deposit addresses using Gno’s `cur.Sub()`. Every `(programID, earmark, refundTo)` triple has its own address derived from `deposit/v6#<id>/general/<refundTo>` or `deposit/v6#<id>/<lane>.lane/<refundTo>`. Any wallet or DAO realm can fund a native-coin program with a plain bank send, without calling or importing the treasury.',
          },
          {
            kind: 'list',
            items: [
              '**Off-chain and on-chain derivation.** `DepositAddress(programID, earmark, refundTo)` equals `chain.DerivePkgSubAddr(depositRealmPath, Subpath(programID, earmark, refundTo))`. The web app and MCP (`get_deposit_address`) compute the same address locally and confirm live state with `GetDeposit`.',
              '**Permissionless `Sweep`.** Anyone calls `deposit.Sweep(programID, earmark, refundTo)` to forward waiting coins into `treasury.FundFromBanker` with the deposit sub-address as donor of record. If the fund or earmark bucket will never take deposits again (closed or lane retired), `Sweep` sends the waiting coins straight back to `refundTo`. While a fund is a draft or a lane has a queued cap change, `Sweep` leaves the coins in place until deposits reopen.',
              '**`Return` after close or retirement.** Once the fund closes or the lane retires, anyone calls `deposit.Return(programID, earmark, refundTo)` to call `treasury.Redeem` as the deposit sub-address and forward the pro-rata share directly to `refundTo`. During a cap-change exit window, only `refundTo` may call `Return` to leave early.',
              '**Wrong-coin `Rescue`.** If someone sends another native bank denomination by mistake, anyone can call `deposit.Rescue(programID, earmark, refundTo, denom)` to forward it to `refundTo`.',
              '**Native coins only.** Deposit addresses work for native bank coins (`ugnot` and other bank denoms). GRC20 token funds continue to use `treasury.FundToken`.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: in v6 Fund #1, a plain bank send of 50,000 ugnot to the \`emergency\` deposit address was swept (${RECORDED.v6DepositSweep.map(txLink).join(', ')}) and returned after close (${txLink(RECORDED.v6DepositReturn)}); in v6 Fund #4, 200,000 ugnot sent to the \`docs\` deposit address was swept into its earmark (${RECORDED.v6GrantsDeposit.map(txLink).join(', ')}).`,
          },
          {
            kind: 'note',
            text: 'Because `refundTo` is part of the `cur.Sub()` subpath (and must be an address outside Earmarked’s deposit and treasury realms), refunds and pro-rata returns can only ever go to that address.',
          },
        ],
      },
      {
        id: 'crossing-realms',
        title: 'Crossing realms',
        blocks: [
          {
            kind: 'list',
            items: [
              '**Policies authenticate as realms.** `Reserve`, `Approve`, `ApprovePartial`, `Reject` and `Cancel` take the lane by name, and the treasury checks the calling realm’s package path and address against the policy pinned to that lane.',
              '**No hardcoded paths.** Every realm reads its own path with `unsafe.CurrentRealm().PkgPath()` when it is deployed, so the suite can be published under any namespace.',
              '**Sponsors can be realms.** A DAO realm funds a program with `OpenFromBanker` or `FundFromBanker` (accepting an optional `earmark`), or via plain bank transfers to `deposit/v6`; the treasury accepts the banker only if `banker.IsCanonical` confirms it.',
              '**Origin-bound GRC20 registration and `grc20reg`.** `RegisterToken(cur, key, token)` checks the creating realm prefix in `token.ID()` (set by `grc20.NewToken`) against the caller’s package path, and the key must equal `TokenKey(token)`, a hash of the token ID, so nobody can claim a popular key for a look-alike token. `RegisterFromRegistry(cur, regKey)` lets anyone bind a token listed in `gno.land/r/nt/grc20reg/v0` (for example, `gno.land/r/gnoland/wugnot.wugnot`) idempotently under its canonical key for use as `grc20:<key>`.',
              '**Custody is checked per asset.** `GetTreasuryAssetBalance` compares what the treasury holds in each bank denom or GRC20 token with `outstanding`, the combined obligations of all programs in that asset.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'policies',
    num: '03',
    title: 'Policies',
    heading: 'Five ways to approve, one pool',
    summary:
      'Each policy realm turns a different approval habit into code. All five reserve through the same treasury, so they draw on their own earmarks first and compete for the shared general pool under the same limits.',
    blurb: 'M-of-N quorum, dual control, three-tier approval matrix, open micro-grants, optimistic challenge-veto and custom policies.',
    sections: [
      {
        id: 'maintenance-quorum',
        title: 'Maintenance: M-of-N quorum',
        blocks: [
          {
            kind: 'p',
            text: 'For milestone grants reviewed by a committee. `Configure` takes a coordinator, 2 to 7 distinct reviewers and a quorum between 2 and the number of reviewers.',
          },
          {
            kind: 'list',
            items: [
              'The coordinator submits with `SubmitMilestone` and can cancel a milestone with `CancelMilestone` until the first vote.',
              'Each reviewer votes once with `Vote`, passing the evidence commitment. A vote with the wrong commitment is refused.',
              'A reviewer who is the recipient cannot vote on that milestone, and a milestone is refused if that leaves too few reviewers for the quorum.',
              'When neither approval nor rejection can reach the quorum any more, the milestone is released: by the vote that made it impossible, or by anyone with `ResolveDeadlock`.',
              'The sponsor can replace a reviewer with `RotateReviewer` or the coordinator with `RotateCoordinator`. Existing votes stay attached to their signers and seats.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: a 2-of-3 approval and payout in blocks ${txLink(RECORDED.quorum[0])} to ${txLink(RECORDED.quorum[2])}, and a 1–1 split released with \`MilestoneDeadlocked\` at block ${txLink(RECORDED.deadlock[2])}.`,
          },
        ],
      },
      {
        id: 'reimbursements-dual-control',
        title: 'Reimbursements: dual control',
        blocks: [
          {
            kind: 'p',
            text: 'For expenses paid back against a receipt. `Configure` takes a submitter and a separate finance approver.',
          },
          {
            kind: 'list',
            items: [
              'The submitter files an expense with `SubmitExpense` and can take it back with `CancelExpense` until it is decided. Each expense stores its original submitter as `SubmittedBy`.',
              'The finance approver decides once with `Decide` (full approve or reject) or `DecidePartial` (approve a smaller amount with a mandatory reason, returning the difference immediately), passing the evidence commitment.',
              'The finance approver can never be the recipient or the submitter who filed the expense (`SubmittedBy`). Both checks run at decision time, so they still hold after `RotateRoles`.',
              'The sponsor can replace both roles with `RotateRoles`.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: in v6 Fund #1, the finance approver called \`DecidePartial\` for 200,000 of a 250,000 ugnot expense with a reason (${RECORDED.v6DecidePartial.map(txLink).join(', ')}), releasing 50,000 ugnot back to the \`reimbursements\` earmark.`,
          },
        ],
      },
      {
        id: 'escalation-matrix',
        title: 'Escalation: three-tier approval matrix',
        blocks: [
          {
            kind: 'p',
            text: 'For operational spending where small items should move fast and large commitments need broader sign-off on the same lane. `Configure` takes a requester, a petty approver, a finance approver, 2 to 7 distinct reviewers with a quorum, and two thresholds (`0 < pettyLimit < standardLimit`).',
          },
          {
            kind: 'table',
            head: ['Tier', 'Period exposure (`amount + filed`)', 'Who must approve'],
            rows: [
              ['1 · Petty', '`<= PettyLimit`', 'Petty approver (`Review` or `ReviewPartial`)'],
              ['2 · Standard', '`<= StandardLimit`', 'Finance approver (`Review` or `ReviewPartial`)'],
              ['3 · Major', '`> StandardLimit`', 'Finance approver **and** M-of-N reviewers quorum'],
            ],
          },
          {
            kind: 'list',
            items: [
              '**Anti-splitting rule.** Tier selection uses cumulative period exposure for the same recipient in the same lane and period (`amount + filed[period][recipient]`). Rejected and canceled requests are subtracted from `filed`; expired holds stay counted so splitting a payment across smaller requests still escalates.',
              '**Separation of duties.** The requester cannot be the petty approver, finance approver or a reviewer; the petty approver and finance approver must differ; the finance approver cannot be a reviewer. A recipient cannot decide their own request, and Tier 3 submission panics if too few eligible reviewers remain for quorum.',
              '**Partial approvals in Tier 3.** `ReviewPartial` lets the petty approver decide Tier 1 and the finance approver decide Tier 2 immediately. In Tier 3, `ReviewPartial` records the finance approver’s partial amount and mandatory reason; `treasury.ApprovePartial` runs as soon as reviewer approvals reach quorum.',
              '**Rejection, deadlock and timelocked limits.** Tier 3 rejects immediately if the finance approver rejects or reviewer rejections reach quorum, and deadlocks release automatically or via permissionless `ResolveDeadlock`. The requester can `Cancel` before any vote. The sponsor updates thresholds through `QueueLimits` / `ExecuteLimits` / `CancelPendingLimits` using the program’s `GovDelay`; existing requests keep the tier they were filed under.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: in v6 Fund #1, two 80,000 ugnot \`operations\` requests for the same recipient in one period settled at Tier 2 for the first and escalated to Tier 3 (160,000 ugnot cumulative exposure) for the second (${RECORDED.v6EscalationTier3.map(txLink).join(', ')}).`,
          },
        ],
      },
      {
        id: 'open-grants',
        title: 'Open grants: committee-reviewed applications',
        blocks: [
          {
            kind: 'p',
            text: 'For open micro-grants where anyone can apply directly to a review committee without being pre-registered as a submitter. `Configure` takes 1 to 7 distinct reviewers, a quorum (`1..len(reviewers)`), a lane `maxOpen` cap (`1..50`) and a lane `maxHoldBlocks` cap (at most the program’s longest hold).',
          },
          {
            kind: 'list',
            items: [
              '**Open submission with anti-spam bounds.** Anyone calls `Apply(programID, lane, amount, holdBlocks, proofDigest, memo)`. The caller becomes both applicant and payee. Each address may have at most **one** open application per lane (`OpenApplicationOf`), and total open applications are capped at `maxOpen`.',
              '**Committee review and partial quorum.** Reviewers verify the evidence and call `Approve` (full), `ApprovePartial` (smaller amount with a mandatory reason), or `Reject` (with an optional reason). A reviewer cannot vote on their own application, and applying is refused if too few eligible reviewers remain for quorum. When approvals reach quorum with any partial vote, `treasury.ApprovePartial` settles at the **smallest amount agreed** by the approving reviewers and returns the rest immediately.',
              '**Cancellation, deadlock and rotation.** The applicant can withdraw an application with `CancelApplication` before the first vote. Deadlocked applications release via permissionless `ResolveDeadlock`, and expired holds free their slot automatically. The sponsor can rotate a seat with `RotateReviewer` and reclaim storage after close with `PruneClosed`.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: in v6 Fund #4 ([Gnome Tavern Open Micro-Grants Pool](${programURL('6', '4')})), \`applicant1\` applied for 60,000 ugnot on \`docs\`, \`reviewer1\` approved 50,000 with a reason, \`reviewer2\` approved, and \`applicant1\` withdrew 50,000 (${RECORDED.v6GrantsPartial.map(txLink).join(', ')}). Two \`tooling\` applications wait for review (${RECORDED.v6GrantsTooling.map(txLink).join(', ')}), while simulations refused a 150,000 ugnot application (\`item cap exceeded\`), a second open application from the same address, and \`reviewer3\` reviewing their own application.`,
          },
        ],
      },
      {
        id: 'stipends',
        title: 'Stipends: approved once, paid on a schedule',
        blocks: [
          {
            kind: 'p',
            text: 'For contributor stipends and regular bills, where a committee should agree to a commitment once instead of voting on every payment. `stipends/v6` plugs into the already-deployed `treasury/v6`: the treasury did not change. `Configure` takes 1 to 7 distinct approvers and a quorum (`1..len(approvers)`).',
          },
          {
            kind: 'list',
            items: [
              '**One decision per schedule.** An approver calls `ProposeSchedule(programID, lane, recipient, amountPerPayment, everyBlocks, payments, memo)`. Approvers then call `ApproveSchedule` or `RejectSchedule`; the schedule turns active when approvals reach quorum, and the first payment comes due `everyBlocks` after that. The recipient cannot vote on their own schedule, and proposing is refused if the recipient leaves too few other approvers to reach quorum.',
              '**Anyone runs a due payment.** Once an installment’s block arrives, anyone may call `PayDue`. It reserves and approves exactly one installment in `treasury/v6`, so every payment still passes the team’s item cap and period cap, the earmark order and the reserve floor, and the payee collects it with `treasury.Withdraw`. Missed intervals catch up one call at a time, and an early call is refused with `payment is not due yet`.',
              '**Stopping and cleanup.** Any approver or the sponsor can `StopSchedule` with a reason; payments already made stay paid and nothing further runs. After the fund closes, the sponsor can reclaim storage with `PruneClosed`.',
              '**In the app and over MCP.** A stipends team page lists each schedule with its payee, amount, interval, payments made and next due block, with **Run payment**, **Approve**, **Reject** and **Stop** where the connected wallet may use them. `prepare_stipend` prepares the same calls for an AI, and `get_next_actions` and the keeper bot treat a due payment as the `pay_due` keeper duty.',
            ],
          },
          {
            kind: 'p',
            text: `Recorded on Onyx: in v6 Fund #6 ([Contributor Stipends](${programURL('6', '6')})), \`reviewer1\` proposed 20,000 ugnot every 30 blocks for 3 payments and two of three approvers agreed (${RECORDED.v6StipendsSchedule.map(txLink).join(', ')}). An early \`PayDue\` was refused in simulation; once due, a third account ran it and the payee withdrew 20,000 ugnot (${RECORDED.v6StipendsPaid.map(txLink).join(', ')}). [Schedule #1](${LEDGERS.v6Program6Schedule}) stays active with two payments left, and [Schedule #2](${LEDGERS.v6Program6Schedule2}) (500 ugnot every 5,838 blocks, about 6 hours, for 60 payments; ${RECORDED.v6StipendsJudges.map(txLink).join(', ')}) brings a new payment due four times a day for anyone to run.`,
          },
        ],
      },
      {
        id: 'emergency-challenge-veto',
        title: 'Emergency: optimistic challenge-veto',
        blocks: [
          {
            kind: 'p',
            text: 'For urgent spending that should not wait for a meeting. `Configure` takes a proposer, two distinct guardians and a challenge window of at least 2 blocks, which must leave at least 2 more blocks before the program’s longest hold ends.',
          },
          {
            kind: 'list',
            items: [
              'The proposer submits with `Propose`. The recipient can never be the proposer, and the hold must outlast the challenge window by at least 2 blocks.',
              'Either guardian can `Veto` with a short reason until the window ends. A veto releases the funds.',
              'After the window, **anyone** can call `Settle` to approve the payout. Nobody has to approve it actively.',
              'The proposer can cancel with `CancelProposal`. The sponsor can rotate a guardian with `RotateGuardian` or the proposer with `RotateProposer`.',
            ],
          },
          {
            kind: 'p',
            text: 'An Emergency lane is usually added with `canBreachFloor`, so it can draw on the general reserve floor that blocks every other lane. That floor protects general money only and never blocks another lane’s earmarked funds.',
          },
        ],
      },
      {
        id: 'your-own-policy',
        title: 'Bring your own policy',
        blocks: [
          { kind: 'p', text: 'Any realm can be a policy. It needs to do three things:' },
          {
            kind: 'steps',
            items: [
              'Be attached to a lane of a draft program with `AddPolicy`, or to an active program with `QueueAddPolicy` and `ExecuteAddPolicy`.',
              'Call `treasury.RegisterPolicy(cross(cur), programID, lane)` once, usually from its own `Configure`.',
              'Move items through the treasury: `Reserve` first, then `Approve`, `ApprovePartial`, `Reject` or `Cancel`, each with the lane name.',
            ],
          },
          {
            kind: 'p',
            text: `The treasury enforces every limit, bucket split, freeze and conservation check, so a policy only decides **who** may move an item forward and when. [\`examples/custom_policy/v6\`](${repoFile('examples/custom_policy/custom_policy.gno')}) is a small micro-grants policy built this way, and its [README](${repoFile('examples/custom_policy/README.md')}) walks through it.`,
          },
        ],
      },
    ],
  },
  {
    id: 'safety',
    num: '04',
    title: 'Safety & limits',
    heading: 'What the contracts guarantee',
    summary:
      'The rules are checked on-chain at every change of state. Lanes can be paused in one transaction without locking approved payouts, and where a step could stall because someone stays silent, a public call moves it forward.',
    blurb: 'Guarantees, lane freeze and retirement, evidence commitments, public stall recovery and limits.',
    sections: [
      {
        id: 'guarantees',
        title: 'Guarantees',
        blocks: [
          {
            kind: 'checks',
            items: [
              { ok: true, text: '**On-chain conservation per bucket and in aggregate.** Every ledger mutation in `treasury/v6` (`Open*`, `Fund*`, `Reserve`, `Approve`, `ApprovePartial`, `Reject`, `Cancel`, `Expire`, `FinalizeClose`, `Withdraw`, `Redeem`) ends with `Ledger.AssertConserved` on the general bucket, every lane’s earmark bucket, and their computed aggregate (`Funded = Available + Reserved + Claimable + Paid`).' },
              { ok: true, text: '**Per-asset custody tracking.** `outstanding` tracks combined unwithdrawn obligations across all programs per asset, comparable against physical bank or GRC20 custody via `GetTreasuryAssetBalance`.' },
              { ok: true, text: '**Strict earmark isolation & pro-rata refunds.** Only a lane can spend its own earmark bucket, and every donor redeems their exact share with 128-bit `MulDiv` math and zero dust stranded for the last redeemer.' },
              { ok: true, text: '**Approved claims are always withdrawable.** Once an item is approved, its recipient can always call `Withdraw`—even if the lane is frozen or retired or the program is closed.' },
              { ok: true, text: '**A protected general floor.** Only lanes added with `canBreachFloor` may reserve below the general reserve floor; earmarked funds are kept separate from the floor.' },
              { ok: true, text: '**No self-dealing.** Reviewers cannot vote on their own item or grant application, the finance approver cannot be recipient or submitter, the petty approver cannot receive Tier 1 items, and the proposer cannot pay themselves.' },
              { ok: true, text: '**Timelocked governance with exit windows.** With `govDelay > 0`, floor changes, cap changes, unfreezes, late lane additions and escalation limit changes wait until their ETA. Queued cap changes pause new holds and earmarked deposits on that lane and keep its exit window open until executed or canceled.' },
              { ok: true, text: '**Origin-bound GRC20 keys & safe hand-over.** `RegisterToken` accepts a token only from the realm that created it, and anyone can bind a token listed in `grc20reg` with `RegisterFromRegistry`, whose key comes from the token’s unique ID so it cannot be squatted. Sponsor transfers require acceptance (`ProposeSponsorTransfer` → `AcceptSponsorTransfer`), which clears queued governance.' },
              { ok: false, text: '**No files on-chain.** Receipts and milestone files stay with the people involved. Only their salted digest is recorded.' },
              { ok: false, text: '**No judgement of the work.** The contracts check who decides and what fits. Whether the work was done is for the reviewers to say.' },
            ],
          },
        ],
      },
      {
        id: 'freeze-and-retire',
        title: 'Lane freeze and retirement',
        blocks: [
          {
            kind: 'p',
            text: 'If a signer key is compromised or a team wraps up early, the sponsor can stop a single lane without disrupting the rest of the program or blocking approved payouts.',
          },
          {
            kind: 'table',
            head: ['Action', 'Timing', 'Blocks', 'Still allowed'],
            rows: [
              ['`FreezeLane`', 'Immediate (sponsor, `Active` or `IssuanceClosed`); clears any pending unfreeze', '`Reserve`, `Approve`, `ApprovePartial`', '`Reject`, `Cancel`, `Expire`, `Withdraw`, `Redeem`'],
              ['`QueueUnfreezeLane` → `ExecuteUnfreezeLane`', 'Sponsor queues (`eta = height + govDelay`); anyone executes at `height >= eta` (immediate if `govDelay == 0`)', '—', 'Restores `Reserve`, `Approve`, `ApprovePartial`'],
              ['`RetirePolicy`', 'Immediate and irreversible (sponsor, `Active` or `IssuanceClosed`); clears pending caps', 'New `Reserve` and new earmarked `Fund` on that lane', 'Deciding pending items, `Expire`, `Withdraw`, and donor `Redeem` on that lane’s earmark once its open holds finish'],
            ],
          },
          {
            kind: 'note',
            text: 'An approved claim can always be withdrawn by its recipient. Retired lanes still count toward the 8-lane limit per program.',
          },
        ],
      },
      {
        id: 'evidence-commitments',
        title: 'Evidence commitments',
        blocks: [
          {
            kind: 'steps',
            items: [
              'The submitter’s browser draws a random 32-byte nonce and hashes `nonce || file bytes` with SHA-256. The result is the `proofDigest` sent with the submission.',
              'The policy realm binds that digest to its item: `SHA-256("shared-budget/v1\\n<programID>\\n<lane>\\n<itemID>\\n<proofDigest>\\n")`. The domain string remains `shared-budget/v1` in release 6.',
              'The submitter shares the file and the nonce privately. A reviewer, the finance approver, the petty approver, a guardian—or an MCP verification tool—recomputes the commitment locally and acts only if it matches.',
            ],
          },
          {
            kind: 'note',
            text: 'Files from 1 byte to 25 MB can be hashed. Nothing about the file leaves the browser except its digest, and the nonce keeps a short or guessable file from being matched by brute force.',
          },
        ],
      },
      {
        id: 'if-something-stalls',
        title: 'If something stalls',
        blocks: [
          {
            kind: 'p',
            text: 'No step depends on one person staying active. Each stall has a public way forward:',
          },
          {
            kind: 'table',
            head: ['If', 'Who', 'Calls'],
            rows: [
              ['A hold reaches its deadline undecided', 'Anyone', '`treasury.Expire`'],
              ['A milestone, Tier 3 escalation request, or open grant application can no longer reach quorum', 'Anyone', '`maintenance.ResolveDeadlock`, `escalation.ResolveDeadlock`, or `open_grants.ResolveDeadlock`'],
              ['An emergency proposal outlasts its window unvetoed', 'Anyone', '`optimistic.Settle`'],
              ['A stipend installment reaches its due block', 'Anyone', '`stipends.PayDue`'],
              ['Coins are waiting at a deposit address, or leftovers are ready to return', 'Anyone', '`deposit.Sweep` or `deposit.Return`'],
              ['Issuance has ended and no hold is active', 'Anyone', '`treasury.FinalizeClose`'],
              ['A queued floor, cap, unfreeze, lane addition or limit change reaches its ETA (including unpausing a lane paused by a ready cap change)', 'Anyone', '`ExecuteReserveFloor`, `ExecutePolicyCaps`, `ExecuteUnfreezeLane`, `ExecuteAddPolicy`, `escalation.ExecuteLimits`'],
            ],
          },
        ],
      },
      {
        id: 'limits',
        title: 'Limits',
        blocks: [
          {
            kind: 'list',
            items: [
              'Up to **8** lanes per program (including retired and pending lanes).',
              'Reserved lane names: `refund`, `period`, `check`, `donor`, `earmark`, `general`, `page`.',
              'Maintenance and Escalation: 2 to 7 distinct reviewers, with a quorum from 2 up to the number of reviewers. Escalation limits require `0 < pettyLimit < standardLimit`.',
              'Open grants: 1 to 7 distinct reviewers, quorum `1..len(reviewers)`, `maxOpen` between 1 and 50, 1 open application per applicant, and a lane `maxHoldBlocks` at most the program’s longest hold.',
              'Stipends: 1 to 7 distinct approvers, quorum `1..len(approvers)`, a positive amount, interval and payment count per schedule, and each installment within the team’s item cap. The app caps a schedule at 520 payments.',
              'Emergency: a challenge window of at least 2 blocks, plus at least 2 blocks before the hold ends.',
              'Titles, memos and partial-approval notes: at most 80 bytes of printable UTF-8, without `|`, `[`, `]`, `<` or `>`.',
              'Periods, issuance windows, holds and `govDelay`: at most 2,147,483,647 blocks. A hold can never run longer than the program’s longest hold.',
              'Amounts are `int64` with checked arithmetic and 128-bit `MulDiv`. Any overflow or underflow aborts the transaction.',
              'Proof files: 1 byte to 25 MB, hashed locally.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'mcp',
    num: '05',
    title: 'MCP',
    heading: 'Bring your own AI, with on-chain limits',
    summary:
      'Connect the AI assistant you already pay for through the Model Context Protocol. Your AI reads funds, checks spending, verifies receipts and prepares unsigned sign links for Adena, or runs a bounded local key while on-chain realms enforce every cap, veto and freeze.',
    blurb: 'Bring your own AI, remote HTTP and local stdio transports, tools and prompts, sign links, and bounded on-chain agents.',
    sections: [
      {
        id: 'mcp-transports',
        title: 'Bring your own AI and transports',
        blocks: [
          {
            kind: 'p',
            text: `Earmarked does not call an AI API, requires no AI API keys, and bills nothing for AI usage. It runs a Model Context Protocol (MCP) server that works with the AI assistants people already pay for: Claude, ChatGPT, Gemini, Cursor, VS Code and Claude Code. Follow the client setup steps on [Connect your AI](/ai) or read [\`docs/mcp.md\`](${repoFile('docs/mcp.md')}).`,
          },
          {
            kind: 'list',
            items: [
              '**Remote Streamable HTTP:** `https://earmarked.space/api/mcp` (`app/api/mcp/route.ts`). Stateless HTTP with CORS, no local install and no keys. Exposes all 13 read tools, all 12 unsigned `prepare_*` tools, 5 prompts and the fund resource. It never holds keys, never signs and never broadcasts (`sign_and_broadcast` is never registered on HTTP).',
              '**Local stdio:** `npm run mcp` (`tsx mcp/server.ts`). Runs locally with the same read tools, `prepare_*` tools, prompts and resource. It adds `sign_and_broadcast` only when `EARMARKED_AGENT_KEY` is set to a local `gnokey` key name alongside `EARMARKED_AGENT_PASSWORD_FILE` pointing to a file that holds its password. When `EARMARKED_AGENT_KEY` is a scoped `gnokey` session key, set `EARMARKED_AGENT_MASTER` to the master key name or `g1` address so `sign_and_broadcast` passes `-master` to `gnokey` (optional: `EARMARKED_GNOKEY_BIN`, `EARMARKED_GNOKEY_HOME` and `EARMARKED_SITE_URL`).',
            ],
          },
          {
            kind: 'code',
            label: 'Connect Claude Code to the remote HTTP server',
            lang: 'sh',
            code: 'claude mcp add --transport http earmarked https://earmarked.space/api/mcp',
          },
          {
            kind: 'code',
            label: 'Local stdio with a bounded agent session key (npm run mcp)',
            lang: 'json',
            code: [
              '{',
              '  "mcpServers": {',
              '    "earmarked": {',
              '      "command": "npm",',
              '      "args": ["--prefix", "/path/to/earmarked", "run", "--silent", "mcp"],',
              '      "env": {',
              '        "EARMARKED_AGENT_KEY": "earmarked-agent-session",',
              '        "EARMARKED_AGENT_MASTER": "g1qnl5737cl2nzv9x930d9684m0ym0kgdwcr63h9",',
              '        "EARMARKED_AGENT_PASSWORD_FILE": "/path/to/earmarked-agent.pass"',
              '      }',
              '    }',
              '  }',
              '}',
            ].join('\n'),
          },
        ],
      },
      {
        id: 'mcp-tools',
        title: 'Tools, prompts and resources',
        blocks: [
          {
            kind: 'p',
            text: 'One shared registry (`lib/mcp/server.ts`) powers both transports. Every fund tool accepts an optional `release` (`"1"` to `"6"`, defaulting to `CURRENT_RELEASE`) and returns a plain-English summary plus structured JSON in raw asset units (`1 GNOT = 1,000,000 ugnot`).',
          },
          {
            kind: 'table',
            head: ['Group', 'Names', 'What they do'],
            rows: [
              ['Read (remote + local)', '`list_funds`, `get_fund`, `get_activity`', 'List funds, read balances, earmarks, caps, roles and pending governance, and load indexed on-chain events.'],
              ['Read (remote + local)', '`check_spend`, `list_requests`, `get_request`', 'Preflight an amount against every treasury limit (`item_cap`, `period_cap`, `reserve_floor`, `shared_balance`, `earmarked_elsewhere`, `lane_frozen`, `lane_retired`, `exit_window`) and inspect requests, votes, tiers and challenge windows.'],
              ['Read (remote + local)', '`verify_payout`, `verify_evidence`, `get_donor_receipt`, `get_deposit_address`', 'Decode a transaction hash into bank/GRC20 transfers and events, check a file and nonce against an on-chain commitment, read a release 5 or 6 donor receipt, or derive and inspect a release 6 deposit address.'],
              ['Read (remote + local)', '`draft_govdao_funding`', 'Compute the release 6 deposit address whose refund address is the GovDAO treasury and return the `gnokey maketx run` proposal script a GovDAO member submits, so one standard GovDAO payment funds an earmark whose leftover goes back.'],
              ['Read (remote + local)', '`get_authority`, `get_next_actions`', 'Explain what an address can and cannot do right now, or list pending actions and due permissionless keeper duties with prepared calls.'],
              ['Prepare (remote + local, unsigned)', '`prepare_fund`, `prepare_submit_request`, `prepare_apply_open_grant`, `prepare_review`, `prepare_withdraw`, `prepare_redeem`', 'Build unsigned calls for deposits, requests, release 6 open grant applications, reviews (including partial approvals, vetoes and settles), claim withdrawals and donor redemptions, with `signUrl`, `gnokey` CLI and gnoweb txlink.'],
              ['Prepare (remote + local, unsigned)', '`prepare_create_fund`, `prepare_stipend`', '`prepare_create_fund` builds one atomic batch that creates a fund, adds and configures every team, and opens it with a first deposit, for a single Adena signature; `prepare_stipend` proposes, votes on or stops a `stipends/v6` recurring payment schedule.'],
              ['Prepare (remote + local, unsigned)', '`prepare_deposit`, `prepare_register_token`, `prepare_keeper`, `prepare_evidence`', '`prepare_deposit` prepares release 6 `Sweep`, `Return` and `Rescue` calls; `prepare_register_token` prepares `RegisterFromRegistry` for `grc20reg` tokens; `prepare_keeper` checks on-chain readiness for due keeper duties; `prepare_evidence` hashes text with a 32-byte nonce into a `proofDigest`.'],
              ['Local only (stdio with key)', '`sign_and_broadcast`', 'Simulates a prepared Earmarked realm call with local `gnokey` (`-simulate only`, passing `-master` when `EARMARKED_AGENT_MASTER` is set) and broadcasts only if simulation exits 0 and `confirm: true`.'],
              ['Prompts (remote + local)', '`treasurer_report`, `can_we_afford`, `audit_fund`, `agent_spend`, `keeper_round`', 'Reusable workflows for period summaries, affordability checks, payout and splitting audits, guarded agent spend requests, and permissionless keeper rounds.'],
              ['Resource (remote + local)', '`earmarked://fund/{release}/{id}`', 'Live JSON snapshot of a fund by release and ID.'],
            ],
          },
        ],
      },
      {
        id: 'mcp-sign-links',
        title: 'Sign links and Adena review',
        blocks: [
          {
            kind: 'p',
            text: 'Every `prepare_*` tool that builds a transaction on release 5 or 6 returns a `signUrl` pointing to `https://earmarked.space/sign?...`, alongside the realm, method, arguments, `gnokey` command and gnoweb `$help` link (GRC20 `OpenToken` / `FundToken` deposits get the command and link only, and `prepare_evidence` just hashes text). The user opens the link on the [sign page](/sign) to inspect the call and sign it in Adena. The AI never holds the user’s key.',
          },
          {
            kind: 'list',
            items: [
              '**Mainnet, release 5 and release 6 only.** `lib/sign-link.ts` accepts only mainnet and releases 5 and 6, the Earmarked realms (`treasury`, `maintenance`, `reimbursements`, `optimistic`, `escalation`, plus `deposit`, `openGrants` and `stipends` on mainnet and release 6), and listed methods (`SIGNABLE_METHODS`). Links targeting any other realm, an unlisted method, or a release 6 method on release 5 are rejected, and the page asks Adena to switch to the link’s chain before it signs.',
              '**Every argument validated.** The sign page rejects repeated parameters, unexpected keys, invalid `g1` addresses, non-positive integers, malformed 64-character hex digests, text over 80 bytes or containing `|[]<>`, and unexpected coin attachments.',
              '**Summary rebuilt from the call.** The sign page ignores any chat explanation and builds its plain-English headline and argument table directly from the validated call.',
              '**Live on-chain spending check.** For spending requests, `/sign` runs `CheckSpend` against the fund’s chain before enabling the sign button and disables signing if the chain would refuse the request.',
            ],
          },
        ],
      },
      {
        id: 'mcp-agent-actor',
        title: 'AI as a bounded on-chain actor',
        blocks: [
          {
            kind: 'p',
            text: `With the local stdio server, an AI agent can hold its own \`gnokey\` key (or a scoped session key) as a bounded proposer on an optimistic team. In the Onyx release 6 showcase ([\`scripts/onyx_release6.py\`](${repoFile('scripts/onyx_release6.py')})), [Fund #3](${programURL('6', '3')}) includes an [\`agent\`](${LEDGERS.v6Program3Agent}) team running \`optimistic/v6\` with a **150,000 ugnot** period cap, a **50,000 ugnot** item cap, a **150,000 ugnot** earmark (backed at 73%, 110,000 of 150,000), a **30-block** challenge window and two human guardians (\`guardian1\` and \`guardian2\`).`,
          },
          {
            kind: 'p',
            text: `Before each proposal, the agent writes a JSON decision record stating what it checked with \`CheckSpend\` and why, then commits its digest as evidence: \`proofDigest = SHA-256(32 nonce bytes || file bytes)\`. The policy realm binds it on-chain as \`SHA-256("shared-budget/v1\\n<programID>\\n<lane>\\n<itemID>\\n<proofDigest>\\n")\`. Each record text and nonce is saved in [\`docs/evidence/release-6.json\`](${repoFile('docs/evidence/release-6.json')}) (\`agent_records\`), so anyone can recompute and verify it with \`verify_evidence\`.`,
          },
          {
            kind: 'steps',
            items: [
              `**40,000 ugnot settled and withdrawn.** Proposal #1 ("Onyx RPC credits for the treasury monitor") fits every limit. After the 30-block challenge window passes without a veto, a separate keeper calls \`Settle\` and \`payee2\` calls \`Withdraw\` (${RECORDED.v6AgentSettled.map(txLink).join(', ')}).`,
              '**80,000 ugnot refused by item cap in simulation.** A simulated proposal at block 1,693,178 exceeds the 50,000 ugnot item cap and fails on-chain with `item cap exceeded`. An agent that ignores its own check is still stopped by the chain.',
              `**45,000 ugnot vetoed by a guardian.** Proposal #2 ("Vendor prepayment, invoice to follow") fits the caps, but \`guardian1\` calls \`Veto\` inside the window with \`"No invoice yet. Resubmit with the invoice."\` (${RECORDED.v6AgentVetoed.map(txLink).join(', ')}), releasing the 45,000 ugnot hold back to the \`agent\` earmark.`,
              `**30,000 ugnot left open for keepers.** Proposal #3 ("Testnet faucet refill for the builder workshop", block ${txLink(RECORDED.v6AgentOpen)}) stays open on-chain so any keeper, or any person through an AI assistant, can settle it after its 30-block challenge window.`,
              `**20,000 ugnot proposed with a session key.** Proposal #4 ("Indexer credits for the grants dashboard", block ${txLink(RECORDED.v6AgentSession[1])}) is signed with a scoped \`gnokey\` session key limited to \`optimistic/v6\`.`,
            ],
          },
          {
            kind: 'p',
            text: 'Run permissionless upkeep on a schedule with `npm run keeper -- --fund <id> [--release mainnet|6] [--broadcast] [--watch <seconds>]` (`mcp/keeper.ts`). It reads mainnet unless `--release` names an Onyx release, and `--broadcast` needs an explicit `--release`. It uses the same reads as `get_next_actions` and keeps only calls anyone can run: expire overdue holds, settle optimistic proposals, resolve deadlocks, run stipend payments whose block has arrived, execute queued changes, and finalize funds whose issuance has closed. Without a key it prints sign links (mainnet and releases 5 and 6) or gnoweb help links (older releases). With `EARMARKED_AGENT_KEY` and `EARMARKED_AGENT_PASSWORD_FILE` set (plus optional `EARMARKED_AGENT_MASTER`), it simulates each call with `gnokey`, broadcasts with `--broadcast`, and repeats with `--watch` (at least 10 seconds), skipping calls it sent the round before. This matters most where a ready limit change keeps its team paused until someone executes it.',
          },
        ],
      },
      {
        id: 'mcp-session-key',
        title: 'Agent session keys',
        blocks: [
          {
            kind: 'p',
            text: 'Instead of giving the local MCP server the agent’s full master key, the master account can grant a `gnokey` session key that may only call one realm, up to a fixed spend limit and expiry.',
          },
          {
            kind: 'code',
            label: 'Grant a session key restricted to optimistic/v6',
            lang: 'sh',
            code: [
              'gnokey maketx session create \\',
              '  -remote https://rpc.onyx.testnets.gno.land:443 -chainid onyx-1 \\',
              '  -session-key earmarked-agent-session \\',
              `  -allow-paths vm/exec:${V6.optimistic} \\`,
              '  -expires-at 30d -spend-limit 2000000ugnot \\',
              '  -broadcast earmarked-agent',
            ].join('\n'),
          },
          {
            kind: 'list',
            items: [
              `**Recorded on Onyx (v6 Fund #3).** The agent’s master account created session key \`earmarked-agent-session\` at block ${txLink(RECORDED.v6AgentSession[0])} limited to \`vm/exec:${V6.optimistic}\`, 30 days and \`2000000ugnot\`.`,
              '**Out-of-scope calls refused by the chain.** A simulated 1 ugnot `bank/send` signed with that session key at block 1,693,242 failed with `session not allowed error`.',
              `**In-scope proposal acts as the master.** Proposal #4 (20,000 ugnot) was signed with the session key at block ${txLink(RECORDED.v6AgentSession[1])}. \`optimistic/v6\` saw the agent’s master address as the proposer, so the team’s caps and guardian window stayed unchanged.`,
              '**MCP and keeper configuration.** Set `EARMARKED_AGENT_KEY` to the session key name and `EARMARKED_AGENT_MASTER` to the master key name or `g1` address; `sign_and_broadcast` and the keeper CLI pass `-master` to `gnokey`.',
            ],
          },
        ],
      },
      {
        id: 'mcp-safety',
        title: 'Safety model',
        blocks: [
          {
            kind: 'list',
            items: [
              '**Remote HTTP never signs or broadcasts.** `app/api/mcp/route.ts` exposes read tools and unsigned `prepare_*` tools only. `sign_and_broadcast` is never registered over HTTP.',
              '**People sign in Adena on the sign page.** Prepared release 5 and 6 calls return a validated `/sign` link that rebuilds the summary from the call, checks deposits against the fund, and runs `CheckSpend` on spending requests before Adena signs.',
              '**Two-step simulate-first local signing.** When `EARMARKED_AGENT_KEY` and `EARMARKED_AGENT_PASSWORD_FILE` are set locally (plus optional `EARMARKED_AGENT_MASTER` for a session key), `sign_and_broadcast` refuses any path outside Earmarked realms, invokes `gnokey` with an argument array (`shell: false`), passes the password over stdin and redacts it from all output, always runs `-simulate only` first, and broadcasts only when simulation exits 0 and `confirm: true`.',
              '**On-chain enforcement is final.** Even if an assistant is wrong or a local agent key is compromised, the Gno.land realms independently enforce item caps, period caps, reserve floors, earmark boundaries, freezes, exit windows, conflict checks, quorums and guardian vetoes.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'evidence',
    num: '06',
    title: 'Evidence',
    heading: 'Deployed, recorded, reproducible',
    summary:
      'Release 6 is live on Gno.land mainnet with five showcase funds holding real GNOT, and on the Onyx testnet under the same namespace alongside the release 5 fallback and the historical v3 and v4 suites.',
    blurb: 'Mainnet packages and funds, deployed release 6 packages on Onyx, release 5 fallback, historical packages, recorded funds and local checks.',
    sections: [
      {
        id: 'mainnet',
        title: 'Gno.land mainnet',
        blocks: [
          {
            kind: 'p',
            text: `**Release 6 on mainnet** (chain \`gnoland-1\`): the nine core packages under the same namespace as on Onyx, deployed by \`${MAINNET_DEPLOYER}\` and live since 16 December 2026. The treasury, policy, stipends and deposit code is byte-identical to Onyx release 6; only \`budget/v4/presentation.gno\` changed to pass mainnet’s type check (renaming \`cap\` to \`limit\`, hoisting two named segment types and adding an \`svgText\` helper, commit \`7de98b7\`), affecting only how the budget bar is drawn, and went live on its third upload. Every step is recorded in [\`docs/evidence/mainnet.json\`](${repoFile('docs/evidence/mainnet.json')}). [Mainnet directory](${MAINNET_LEDGERS.directory})`,
          },
          {
            kind: 'table',
            head: ['Mainnet package', 'Kind', 'Deployed in block'],
            rows: MAINNET_PACKAGES.map((pkg) => [mainnetCode(pkg.path), pkg.kind, mainnetTxLink(pkg.deploy)]),
          },
          {
            kind: 'table',
            head: ['Mainnet fund (real GNOT)', 'What it shows'],
            rows: [
              [
                `[Fund #1 · Live showcase](${MAINNET_LEDGERS.fund1}) ([workspace](${MAINNET_FUNDS.live}))`,
                `Active (15 assertions passed). Five teams with 900,000-block holds, donor earmarks and the [\`agent\`](${MAINNET_LEDGERS.fund1Agent}) team: proposal #1 settled by a keeper and collected (${MAINNET_RECORDED.liveAgentSettled.map(mainnetTxLink).join(', ')}), #2 vetoed by a guardian (${MAINNET_RECORDED.liveAgentVetoed.map(mainnetTxLink).join(', ')}), #3 open (${MAINNET_RECORDED.liveAgentOpen.map(mainnetTxLink).join(', ')}), and #4 proposed with a gnokey session key that may only call \`optimistic/v6\` (${MAINNET_RECORDED.liveAgentSession.map(mainnetTxLink).join(', ')}; a bank send with it was refused). 1,350,000 ugnot funded, 510,000 available, 800,000 reserved across 6 holds, 40,000 paid.`,
              ],
              [
                `[Fund #2 · Open micro-grants](${MAINNET_LEDGERS.fund2}) ([workspace](${MAINNET_FUNDS.grants}))`,
                `Active (11 assertions passed). 200,000 sent to the \`docs\` [deposit address](${MAINNET_LEDGERS.fund2Deposit}) with a plain \`bank/send\` and swept (${MAINNET_RECORDED.grantsDeposit.map(mainnetTxLink).join(', ')}), grant #1 approved for 50,000 of 60,000 and collected (${MAINNET_RECORDED.grantsPartial.map(mainnetTxLink).join(', ')}), two \`tooling\` applications waiting (${MAINNET_RECORDED.grantsTooling.map(mainnetTxLink).join(', ')}).`,
              ],
              [
                `[Fund #3 · Contributor stipends](${MAINNET_LEDGERS.fund3}) ([workspace](${MAINNET_FUNDS.stipends}))`,
                `Active (19 assertions passed). [Schedule #1](${MAINNET_LEDGERS.fund3Stipends}/1) pays 20,000 every 30 blocks for 3 payments, approved once (${MAINNET_RECORDED.stipendsSchedule.map(mainnetTxLink).join(', ')}); payment 1 run by a third account and collected (${MAINNET_RECORDED.stipendsPaid.map(mainnetTxLink).join(', ')}). Schedule #2 brings a 500 ugnot payment due every ~6 hours for 60 payments (${MAINNET_RECORDED.stipendsJudges.map(mainnetTxLink).join(', ')}), for anyone to run.`,
              ],
              [
                `[Fund #4 · Settled showcase](${MAINNET_LEDGERS.fund4}) ([workspace](${MAINNET_FUNDS.settled}))`,
                `Closed (21 assertions passed). 950,000 funded, including 50,000 by plain transfer to a deposit address (${MAINNET_RECORDED.settledDeposit.map(mainnetTxLink).join(', ')}); a 200,000 of 250,000 partial approval (${MAINNET_RECORDED.settledPartial.map(mainnetTxLink).join(', ')}); a Tier 3 escalation (${MAINNET_RECORDED.settledTier3.map(mainnetTxLink).join(', ')}); a freeze and a timelocked unfreeze (${MAINNET_RECORDED.settledFreeze.map(mainnetTxLink).join(', ')}); then \`Return\` of 50,000 (${MAINNET_RECORDED.settledReturn.map(mainnetTxLink).join(', ')}) and pro-rata \`Redeem\` of 100,000 and 440,000 (${MAINNET_RECORDED.settledRedeem.map(mainnetTxLink).join(', ')}).`,
              ],
              [
                `[Fund #5 · GovDAO return](${MAINNET_LEDGERS.fund5}) ([workspace](${MAINNET_FUNDS.govdao}))`,
                `Closed (16 assertions passed). The \`ops\` [deposit address](${MAINNET_LEDGERS.fund5Deposit}) names the mainnet [GovDAO treasury](${MAINNET_LEDGERS.govdaoTreasury}) as its refund address: 200,000 sent and swept (${MAINNET_RECORDED.govdaoDeposit.map(mainnetTxLink).join(', ')}), 50,000 spent under dual control, and the unspent 150,000 returned straight into the GovDAO treasury (${MAINNET_RECORDED.govdaoReturn.map(mainnetTxLink).join(', ')}), whose balance rose from 0 to 150,000 ugnot.`,
              ],
            ],
          },
          {
            kind: 'p',
            text: `Live \`CheckSpend\` routes on mainnet Fund #1: [Maintenance 300k](${MAINNET_CHECKS.earmarkedElsewhere}) (\`earmarked_elsewhere\`), [Maintenance 150k](${MAINNET_CHECKS.reserveFloor}) (\`reserve_floor\`) and [Agent 80k](${MAINNET_CHECKS.agentItemCap}) (\`item_cap\`). The tables below are the Onyx testnet records.`,
          },
        ],
      },
      {
        id: 'deployed-packages',
        title: 'Deployed packages',
        blocks: [
          {
            kind: 'p',
            text: `**Release 6** (\`${REALM_NAMESPACE_V6}\`, current release live on Onyx): deployed on 7 December 2026 between blocks 1,690,052 and 1,693,399 via [\`scripts/onyx_release6.py\`](${repoFile('scripts/onyx_release6.py')}), reusing \`budget/v4\` from release 5. On 7 December 2026, \`vm/qfile\` matched all 15 release 6 source files in the current checkout after LF normalization (\`node scripts/verify-release-hashes.mjs --onyx\` re-reads them from the chain). [Onyx directory](${LEDGERS.v6Directory})`,
          },
          {
            kind: 'table',
            head: ['Release 6 package', 'Kind', 'Deployed in block'],
            rows: V6_PACKAGES.map((pkg) => [
              code(pkg.path),
              pkg.kind,
              txLink(pkg.deploy),
            ]),
          },
          {
            kind: 'p',
            text: `**Release 5** (\`${REALM_NAMESPACE_V5}\`, live on Onyx as the fallback): deployed on 7 December 2026 between blocks 1,670,512 and 1,670,597 via [\`scripts/onyx_release5.py\`](${repoFile('scripts/onyx_release5.py')}), pinned to the [v5 snapshot](${snapshotURL(SNAPSHOTS.v5)}). [Onyx directory](${LEDGERS.v5Directory})`,
          },
          {
            kind: 'table',
            head: ['Release 5 package (fallback)', 'Kind', 'Deployed in block'],
            rows: V5_PACKAGES.map((pkg) => [
              code(pkg.path),
              pkg.kind,
              txLink(pkg.deploy),
            ]),
          },
          {
            kind: 'p',
            text: `**Historical v4 suite (\`${REALM_NAMESPACE}\`, live on Onyx):**`,
          },
          {
            kind: 'table',
            head: ['Package', 'Kind', 'Deployed in block'],
            rows: V4_PACKAGES.map((pkg) => [code(pkg.path), pkg.kind, txLink(pkg.deploy)]),
          },
          {
            kind: 'p',
            text: `The v3 suite runs alongside under \`${REALM_NAMESPACE}\`: ${code(V3.treasury)}, ${code(V3.maintenance)}, ${code(V3.reimbursements)} and ${code(V3.optimistic)}. On 3 December 2026, \`vm/qfile\` matched 8 v3 files and 12 v4 files to the [v3 snapshot](${snapshotURL(SNAPSHOTS.v3)}) and the [v4 snapshot](${snapshotURL(SNAPSHOTS.v4)}). \`node scripts/verify-release-hashes.mjs\` checks the pinned manifests again.`,
          },
        ],
      },
      {
        id: 'recorded-programs',
        title: 'Recorded programs',
        blocks: [
          {
            kind: 'table',
            head: ['Release 6 fund (live on Onyx)', 'What it shows'],
            rows: [
              [
                `[v6 Fund #1 · Settled showcase](${LEDGERS.v6Program1}) ([workspace](${programURL('6', '1')}))`,
                `Settled (21 assertions passed). Funded with 950,000 ugnot (600,000 general + 300,000 reimbursements earmark + 50,000 via a plain \`bank/send\` to the [\`emergency\` deposit address](${LEDGERS.v6Program1Deposit}) and keeper \`Sweep\`, ${RECORDED.v6DepositSweep.map(txLink).join(', ')}), blocked a 700,000 maintenance hold with \`earmarked_elsewhere\`, settled a 200,000 of 250,000 partial approval (${txLink(RECORDED.v6DecidePartial[1])}), escalated a second 80,000 operations hold to Tier 3 (${RECORDED.v6EscalationTier3.map(txLink).join(', ')}), froze and timelock-unfroze maintenance (${RECORDED.v6FreezeUnfreeze.map(txLink).join(', ')}), and closed with keeper \`Return\` of 50,000 (${txLink(RECORDED.v6DepositReturn)}), donor \`Redeem\` of 100,000 (${txLink(RECORDED.v6Redeem[3])}) and sponsor \`Redeem\` of 440,000 (${txLink(RECORDED.v6Redeem[4])}). Final balance: 950,000 funded, 950,000 paid, 0 remaining.`,
              ],
              [
                `[v6 Fund #2 · Short-hold run](${LEDGERS.v6Program2}) ([workspace](${programURL('6', '2')}))`,
                'Active (15 assertions passed). Fund #3’s story with shorter schedules (150,000-block holds) so pending requests lapse after about a week.',
              ],
              [
                `[v6 Fund #3 · Live showcase](${LEDGERS.v6Program3}) ([workspace](${programURL('6', '3')}))`,
                `Live active, the fund to try (15 assertions passed before session-key proposal #4). Runs 900,000-block holds across four human lanes (\`maintenance\`, \`reimbursements\`, \`operations\`, priority \`emergency\`) plus the [\`agent\`](${LEDGERS.v6Program3Agent}) team (150,000 earmark, 50,000 item cap, 30-block guardian window): #1 settled by a keeper and withdrawn (${RECORDED.v6AgentSettled.map(txLink).join(', ')}), 80,000 refused in simulation (\`item cap exceeded\`), #2 vetoed by guardian1 (${txLink(RECORDED.v6AgentVetoed[1])}), #3 open for keepers (${txLink(RECORDED.v6AgentOpen)}), session key created (${txLink(RECORDED.v6AgentSession[0])}; bank send refused with \`session not allowed error\`), and #4 (20,000) proposed with the session key (${txLink(RECORDED.v6AgentSession[1])}). At block 1,693,463: 1,350,000 funded, 510,000 available, 800,000 reserved across 6 holds, 40,000 paid. [Donor receipt](${LEDGERS.v6Program3Donor})`,
              ],
              [
                `[v6 Fund #4 · Open micro-grants pool](${LEDGERS.v6Program4}) ([workspace](${programURL('6', '4')}))`,
                `Live active (11 assertions passed). Two \`open_grants/v6\` teams ([\`docs\`](${LEDGERS.v6Program4Docs}) and [\`tooling\`](${LEDGERS.v6Program4Tooling})): 300,000 general, 200,000 sent to the [\`docs\` deposit address](${LEDGERS.v6Program4Deposit}) and swept (${RECORDED.v6GrantsDeposit.map(txLink).join(', ')}), 100,000 earmarked to \`tooling\`, partial grant #1 approved for 50,000 of 60,000 and collected (${RECORDED.v6GrantsPartial.map(txLink).join(', ')}), two \`tooling\` applications waiting (${RECORDED.v6GrantsTooling.map(txLink).join(', ')}), and simulated refusals for 150,000 item cap, a second open application, and self-review by \`reviewer3\`.`,
              ],
              [
                `[v6 Fund #5 · GovDAO return proof](${LEDGERS.v6Program5}) ([workspace](${programURL('6', '5')}))`,
                `Settled (16 assertions passed). The \`ops\` [deposit address](${LEDGERS.v6Program5Deposit}) names Gno.land’s [GovDAO treasury](${LEDGERS.govdaoTreasury}) as its refund address: 200,000 ugnot sent there with a plain \`bank/send\` and swept (${RECORDED.v6GovdaoDeposit.map(txLink).join(', ')}), 50,000 spent under dual control, and after close \`deposit.Return\` sent the unspent 150,000 straight into the GovDAO treasury (${txLink(RECORDED.v6GovdaoReturn)}), whose balance rose from 0 to 150,000 ugnot. A passed GovDAO vote needs GovDAO members, so that leg is tested locally in \`examples/govdao_funding\`.`,
              ],
              [
                `[v6 Fund #6 · Contributor stipends](${LEDGERS.v6Program6}) ([workspace](${programURL('6', '6')}))`,
                `Live active (19 assertions passed). One [\`stipends/v6\`](${LEDGERS.v6Program6Stipends}) team with 2-of-3 approvers and 150,000 ugnot: [Schedule #1](${LEDGERS.v6Program6Schedule}) pays 20,000 every 30 blocks for 3 payments, approved once (${RECORDED.v6StipendsSchedule.map(txLink).join(', ')}); payment 1 run by a third account and withdrawn (${RECORDED.v6StipendsPaid.map(txLink).join(', ')}). [Schedule #2](${LEDGERS.v6Program6Schedule2}) brings a 500 ugnot payment due every ~6 hours for 60 payments (${RECORDED.v6StipendsJudges.map(txLink).join(', ')}), so there is always one for anyone to run.`,
              ],
              [
                `[v6 Fund #7 · Set up in one signature](${LEDGERS.v6Program7}) ([workspace](${programURL('6', '7')}))`,
                `Live active. The setup wizard’s Hackathon prize pool template as one six-message transaction (${txLink(RECORDED.v6WizardBatch)}): \`CreateProgram\`, two \`AddPolicy\`, two \`Configure\` and \`Open\` with 500,000 ugnot, leaving an [\`applications\`](${LEDGERS.v6Program7Applications}) open grants committee and a \`milestones\` maintenance team ready. Gno runs all of a transaction’s messages or none.`,
              ],
            ],
          },
          {
            kind: 'p',
            text: `Live release 6 \`CheckSpend\` routes on Onyx Fund #3: [Maintenance 300k](${LIVE_CHECKS_V6.earmarkedElsewhere}) (\`earmarked_elsewhere\`), [Maintenance 150k](${LIVE_CHECKS_V6.reserveFloor}) (\`reserve_floor\`), [Reimbursements 300k](${LIVE_CHECKS_V6.reimbursementsPass}) (pass), [Emergency 150k](${LIVE_CHECKS_V6.emergencyPass}) (pass), and [Agent 80k](${LIVE_CHECKS_V6.agentItemCap}) (\`item_cap\`, max 50,000).`,
          },
          {
            kind: 'table',
            head: ['Release 5 fallback program (live on Onyx)', 'What it shows'],
            rows: [
              [
                `[v5 Program #1 · Program A](${LEDGERS.v5Program1}) ([workspace](${programURL('5', '1')}))`,
                `Settled (21 assertions passed). Funded with 900,000 ugnot (600,000 general + 300,000 reimbursements earmark), blocked a 700,000 maintenance hold with \`earmarked_elsewhere\`, settled a 200,000 of 250,000 partial approval (${txLink(RECORDED.v5DecidePartial[1])}), escalated a second 80,000 operations hold to Tier 3 (${RECORDED.v5EscalationTier3.map(txLink).join(', ')}), froze and timelock-unfroze maintenance (${RECORDED.v5FreezeUnfreeze.map(txLink).join(', ')}), and paid pro-rata \`Redeem\` of 100,000 to the donor (${txLink(RECORDED.v5Redeem[2])}) and 440,000 to the sponsor (${txLink(RECORDED.v5Redeem[3])}).`,
              ],
              [
                `[v5 Program #2 · Program B](${LEDGERS.v5Program2}) ([workspace](${programURL('5', '2')}))`,
                `Recorded first (15 assertions passed), with 150,000-block holds. Four human policy lanes plus the [\`agent\`](${LEDGERS.v5Program2Agent}) team: item 1 settled and withdrawn (${RECORDED.v5AgentSettled.map(txLink).join(', ')}), item 2 vetoed by guardian1 (${txLink(RECORDED.v5AgentVetoed[1])}), item 3 open for keepers (${txLink(RECORDED.v5AgentOpen)}), and an 80,000 simulation refused with \`item cap exceeded\`.`,
              ],
              [
                `[v5 Program #3 · Program C](${LEDGERS.v5Program3}) ([workspace](${programURL('5', '3')}))`,
                `Fallback live showcase (15 assertions passed), with 900,000-block holds and the [\`agent\`](${LEDGERS.v5Program3Agent}) team: item 1 settled and withdrawn (${RECORDED.v5LiveAgentSettled.map(txLink).join(', ')}), item 2 vetoed by guardian1 (${txLink(RECORDED.v5LiveAgentVetoed[1])}), item 3 open for keepers (${txLink(RECORDED.v5LiveAgentOpen)}), and an 80,000 simulation refused with \`item cap exceeded\`.`,
              ],
            ],
          },
          {
            kind: 'table',
            head: ['Historical program (live on Onyx)', 'What it shows'],
            rows: [
              [`[v3 Program #1](${LEDGERS.v3Program1})`, 'Live. 1,000,000 ugnot funded, a 500,000 milestone waiting for its second vote, a 300,000 expense paid, and 200,000 available, half of it the reserve floor.'],
              [`[v3 Program #2](${LEDGERS.v3Program2})`, 'Settled. A 2-of-3 payout, a dual-control payout, a 1–1 deadlock release, a guardian veto, an emergency settled below the floor, a sponsor refund and pruning.'],
              [`[v4 Program #1](${LEDGERS.v4Program1})`, 'Live. Four lanes, two of them on one Maintenance realm, a 10-block governance timelock and a top-up from a third party.'],
              [`[v4 Program #2](${LEDGERS.v4Program2})`, 'Settled and pruned across four realms.'],
              [`[v4 Program #3](${LEDGERS.v4Program3})`, `Created and funded with 250,000 ugnot by a DAO realm through \`OpenFromBanker\`, in block ${txLink(RECORDED.v4DaoOpen)}.`],
            ],
          },
          {
            kind: 'p',
            text: `Two v4 receipts to start with: the third-party top-up in block ${txLink(RECORDED.v4TopUp)} and the 300,000 ugnot payout in block ${txLink(RECORDED.v4Payout)}. Each holds one bank transfer and the matching treasury event.`,
          },
        ],
      },
      {
        id: 'storage-reclaimed',
        title: 'Storage reclaimed',
        blocks: [
          {
            kind: 'p',
            text: 'On Gno.land, stored bytes lock a deposit. `PruneClosed` deletes a closed program’s settled item and usage records, and the chain returns the deposit for every byte it frees. In releases 5 and 6, pruning requires `UnpaidClaims == 0` (unredeemed donor refund pools do not block it) and keeps bucket and donor redemption state intact.',
          },
          {
            kind: 'table',
            head: ['Where', 'Freed', 'Refunded', 'Receipts'],
            rows: [
              ['v3 Program #2, treasury', '23,216 bytes', '2.32 GNOT', txLink(RECORDED.prune)],
              ['v4 Program #2, four realms', '40,068 bytes', '4.0068 GNOT', RECORDED.v4Prune.map(txLink).join(', ')],
              ['Local fixture, four realms', '67,531 bytes', '6.7531 GNOT', `[\`test_local.py\`](${repoFile('test_local.py')})`],
            ],
          },
        ],
      },
      {
        id: 'run-locally',
        title: 'Run it locally',
        blocks: [
          {
            kind: 'p',
            text: 'You need the [Gno v1.8.0](https://github.com/gnolang/gno/releases/tag/v1.8.0) toolchain and source, Python 3.11 or newer and Node.js 20.9 or newer.',
          },
          {
            kind: 'code',
            label: 'Contracts',
            lang: 'sh',
            code: [
              'gno -C contracts lint ./...',
              'gno -C contracts test -v ./...',
              'python3 scripts/test-gno.py "$GNOROOT"',
              'python3 -B test_local.py "$GNOROOT"',
            ].join('\n'),
          },
          {
            kind: 'code',
            label: 'Web app & MCP',
            lang: 'sh',
            code: ['npm ci', 'npm run typecheck', 'npm test', 'npm run build', 'npm run mcp'].join('\n'),
          },
          {
            kind: 'p',
            text: 'The pure Gno tests cover the nine core release 6 modules in `contracts/` (`budget/v4`, `treasury/v6`, `maintenance/v6`, `reimbursements/v6`, `optimistic/v6`, `escalation/v6`, `deposit/v6`, `open_grants/v6`, `stipends/v6`); `test_local.py` also deploys and exercises `examples/custom_policy/v6` and `examples/dao_sponsor/v6`. `scripts/test-gno.py` runs unit, lifecycle, chain, cost and seeded property tests; `test_local.py` signs real release 6 transactions on an in-memory Gno v1.8.0 node.',
          },
        ],
      },
      {
        id: 'query-onyx',
        title: 'Query the chain with gnokey',
        blocks: [
          {
            kind: 'code',
            label: 'Read-only queries on Gno.land mainnet',
            lang: 'sh',
            code: [
              'RPC=https://rpc.gno.land:443',
              `TREASURY=${V6.treasury}`,
              '',
              '# Fund #1 is live; #2 is open grants; #3 is stipends; #4 is settled; #5 returned to GovDAO',
              'gnokey query -remote "$RPC" -data "$TREASURY:1" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY:1/check/agent/80000" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY.CheckSpend(1, \\"maintenance\\", 150000)" vm/qeval',
              'gnokey query -remote "$RPC" -data "$TREASURY.GetProgram(4).Status" vm/qeval',
            ].join('\n'),
          },
          {
            kind: 'code',
            label: 'Read-only queries on the Onyx testnet (live v6 and fallback v5)',
            lang: 'sh',
            code: [
              'RPC=https://rpc.onyx.testnets.gno.land:443',
              `TREASURY_V6=${V6.treasury}`,
              `DEPOSIT_V6=${V6.deposit}`,
              `OPEN_GRANTS_V6=${V6.openGrants}`,
              `TREASURY_V5=${V5.treasury}`,
              '',
              '# Live release 6 queries (Fund #3 is live; Fund #4 is open grants; Fund #1 is settled)',
              'gnokey query -remote "$RPC" -data "$TREASURY_V6:3" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY_V6:3/check/agent/80000" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY_V6:3/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq" vm/qrender',
              'gnokey query -remote "$RPC" -data "$DEPOSIT_V6:4/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq" vm/qrender',
              'gnokey query -remote "$RPC" -data "$OPEN_GRANTS_V6:4/docs" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY_V6.CheckSpend(3, \\"agent\\", 80000)" vm/qeval',
              'gnokey query -remote "$RPC" -data "$TREASURY_V6.GetProgram(1).Status" vm/qeval',
              '',
              '# Fallback release 5 queries',
              'gnokey query -remote "$RPC" -data "$TREASURY_V5:3" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY_V5.GetBucket(3, \\"agent\\")" vm/qeval',
            ].join('\n'),
          },
          {
            kind: 'p',
            text: `The source lives at [astrorehan/earmarked](${REPO_URL}). [\`docs/ONYX.md\`](${repoFile('docs/ONYX.md')}) lists every deployment and recorded transaction.`,
          },
        ],
      },
    ],
  },
]

export const SECTIONS: Section[] = CHAPTERS.flatMap((chapter) => chapter.sections)

/** The section a location hash points at, if it points at one. */
export function sectionFromHash(hash: string) {
  let id = ''
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''))
  } catch {
    return null
  }
  return SECTIONS.some((section) => section.id === id) ? id : null
}

// ---------------------------------------------------------------- Markdown

function blockMarkdown(block: Block, resolve: (href: string) => string): string {
  switch (block.kind) {
    case 'p':
      return mapLinks(block.text, resolve)
    case 'note':
      return `> ${mapLinks(block.text, resolve)}`
    case 'list':
      return block.items.map((item) => `- ${mapLinks(item, resolve)}`).join('\n')
    case 'steps':
      return block.items.map((item, index) => `${index + 1}. ${mapLinks(item, resolve)}`).join('\n')
    case 'checks':
      return block.items.map(({ ok, text }) => `- ${ok ? '✓' : '✗'} ${mapLinks(text, resolve)}`).join('\n')
    case 'table': {
      const row = (cells: string[]) => `| ${cells.map((cell) => mapLinks(cell, resolve).replaceAll('|', '\\|')).join(' | ')} |`
      return [row(block.head), row(block.head.map(() => '---')), ...block.rows.map(row)].join('\n')
    }
    case 'code':
      return `\`\`\`${block.lang}\n${block.code}\n\`\`\``
  }
}

/** One part of the docs as Markdown. `resolve` rewrites link targets, for example to absolute URLs. */
export function chapterMarkdown(chapter: Chapter, resolve: (href: string) => string = (href) => href) {
  const parts = [`# ${chapter.num} · ${chapter.title}: ${chapter.heading}`, mapLinks(chapter.summary, resolve)]
  for (const section of chapter.sections) {
    parts.push(`## ${section.title}`, ...section.blocks.map((block) => blockMarkdown(block, resolve)))
  }
  return parts.join('\n\n') + '\n'
}

// ---------------------------------------------------------------- search

function blockText(block: Block): string {
  switch (block.kind) {
    case 'p':
    case 'note':
      return plainText(block.text)
    case 'list':
    case 'steps':
      return block.items.map(plainText).join(' ')
    case 'checks':
      return block.items.map((item) => plainText(item.text)).join(' ')
    case 'table':
      return [...block.head, ...block.rows.flat()].map(plainText).join(' ')
    case 'code':
      return `${block.label} ${block.code}`
  }
}

const normalize = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ')

const sectionText = new Map(
  SECTIONS.map((section) => [section.id, normalize(`${section.title} ${section.blocks.map(blockText).join(' ')}`)]),
)
const chapterText = new Map(
  CHAPTERS.map((chapter) => [chapter.id, normalize(`${chapter.title} ${chapter.heading} ${chapter.summary}`)]),
)

/**
 * The ids of the sections that contain every word of the query, or null for an empty query. A part whose own title or
 * summary matches, while none of its sections do, shows all of its sections.
 */
export function matchSections(query: string): Set<string> | null {
  const words = normalize(query).trim().split(' ').filter(Boolean)
  if (words.length === 0) return null
  const hit = (text: string) => words.every((word) => text.includes(word))
  const found = new Set<string>()
  for (const chapter of CHAPTERS) {
    const own = chapter.sections.filter((section) => hit(sectionText.get(section.id) ?? ''))
    const sections = own.length === 0 && hit(chapterText.get(chapter.id) ?? '') ? chapter.sections : own
    for (const section of sections) found.add(section.id)
  }
  return found
}
