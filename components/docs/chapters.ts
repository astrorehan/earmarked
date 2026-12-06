// The docs text, as data. The reader renders it, Copy Markdown joins it, search filters it and tests/docs.test.ts
// checks it. Inline text uses the Markdown subset in inline.ts. Function names, limits and error messages were checked
// against contracts/ on 2026-12-06; recorded figures come from docs/ONYX.md through evidence.ts.
import { ADENA_URL, CHAIN_ID, FAUCET_URL, REPO_URL, programURL, spendingCheckURL } from '@/lib/budget'
import {
  BUDGET_V3, LEDGERS, LIVE_CHECKS, RECORDED, REALM_NAMESPACE, SNAPSHOTS, V3, V4, V4_PACKAGES, V4_REIMBURSEMENTS_V5,
  repoFile, snapshotURL, sourceURL, txLink,
} from './evidence'
import { mapLinks, plainText } from './inline'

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

const code = (path: string) => `[\`${path.replace(/^gno\.land\/[pr]\/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct\/shared_budget\//, '')}\`](${sourceURL(path)})`

export const CHAPTERS: Chapter[] = [
  {
    id: 'guide',
    num: '01',
    title: 'Guide',
    heading: 'Using Earmarked, start to finish',
    summary:
      'Read any treasury without a wallet, test a spend before anyone asks for it, then run a program on Onyx with Adena: create it, fund it, decide, pay out and close.',
    blurb: 'Read a treasury, check a spend, create a program, decide, pay out and close.',
    sections: [
      {
        id: 'read-a-treasury',
        title: 'Read a treasury',
        blocks: [
          {
            kind: 'p',
            text: `Open the [treasury workspace](/treasury). It reads Onyx directly, so it needs no wallet and no account. The default is [v3 Program #1](${programURL('3', '1')}), the live showcase: one fund, three lanes and a protected reserve floor. The workspace calls each lane a **team**: one group that spends from the shared fund under its own approval rule.`,
          },
          {
            kind: 'list',
            items: [
              '**Overview** splits every ugnot the program holds into Available, Reserved, Claimable and Paid, lists what is waiting for a vote, a decision or a withdrawal, and shows a card per team with what it can still commit this period. The reserve floor is the part of Available that ordinary teams cannot touch.',
              '**Teams** gives each team its own page: its period budget and caps, who submits and who decides, and its requests.',
              '**Requests** lists every reservation across teams with its status. **Transactions** lists every signed call, and each one opens as a decoded receipt next to the raw one on Onyx.',
              '**Members** names every role holder and previews what each role can sign. **For me** collects what a connected wallet can act on.',
            ],
          },
          {
            kind: 'note',
            text: `The workspace link carries the program and the release, for example [\`program=1&release=4\`](${programURL('4', '1')}) for the v4 suite. Share it as it is.`,
          },
        ],
      },
      {
        id: 'check-a-spend',
        title: 'Check a spend first',
        blocks: [
          {
            kind: 'p',
            text: 'Every lane can answer one question before anyone signs: does this amount fit? The treasury’s `CheckSpend` view runs the same four limits `Reserve` enforces, and reports the largest amount that would fit and the limit that binds.',
          },
          {
            kind: 'steps',
            items: [
              'In a workspace, open **Spending check**, pick a team and type an amount. The answer is read from Onyx at the current block.',
              '**Copy this check** copies a link with the team and the amount. Whoever opens it sees the same question.',
              `Without the app, the realm answers too: [\`treasury/v4:1/check/reimbursements/150000\`](${LIVE_CHECKS.reimbursements}) renders the verdict in gnoweb.`,
            ],
          },
          {
            kind: 'note',
            text: `The [recorded spending check](${spendingCheckURL('200000')}) replays v2 Program #1 at block 1,468,630, so its answer never changes. Learn the limits there, and use a workspace for today’s numbers.`,
          },
        ],
      },
      {
        id: 'create-a-program',
        title: 'Create a program',
        blocks: [
          {
            kind: 'p',
            text: `Connect [Adena](${ADENA_URL}), switch it to Onyx (\`${CHAIN_ID}\`) and get test GNOT from the [Gno Faucet](${FAUCET_URL}). Then choose **Create a program** in the treasury.`,
          },
          {
            kind: 'steps',
            items: [
              '**Draft.** Name the program and set the reserve floor, the period length, the issuance window and the longest hold. The form previews GNOT amounts and block durations as you type.',
              '**Lanes.** **Quick-add standard policies (1 tx)** attaches Maintenance, Reimbursements and Emergency in one Adena transaction, each with its own period cap and item cap.',
              '**Roles.** Configure each policy realm: reviewers and quorum, clerk and finance officer, proposer and two guardians. Configuring a lane registers it with the treasury.',
              '**Open.** Fund the program, for example with 1,000,000 ugnot (1 test GNOT). The treasury opens it only once every lane is registered. After that anyone can top it up with `Fund`.',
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
            text: 'Each lane has its own submitter and its own deciders. A submission names a recipient, an amount, how many blocks to hold it, an optional memo of up to 80 bytes and the digest of a proof file.',
          },
          {
            kind: 'table',
            head: ['Lane', 'Submits', 'Decides', 'Pays out when'],
            rows: [
              ['Maintenance', 'Coordinator, `SubmitMilestone`', 'Reviewers, `Vote`', 'Approvals reach the quorum'],
              ['Reimbursements', 'Clerk, `SubmitExpense`', 'Finance officer, `Decide`', 'The officer approves'],
              ['Emergency', 'Proposer, `Propose`', 'Either guardian, `Veto`', 'The challenge window ends without a veto and anyone calls `Settle`'],
            ],
          },
          {
            kind: 'p',
            text: 'Reviewers, the finance officer and guardians check the proof file in their own browser before they sign. See [Evidence commitments](#evidence-commitments).',
          },
        ],
      },
      {
        id: 'withdraw-close-refund',
        title: 'Withdraw, close and refund',
        blocks: [
          {
            kind: 'steps',
            items: [
              '**Withdraw.** An approved item becomes a claim. Only its recipient can withdraw it, in a single transfer.',
              '**Close.** The sponsor calls `CloseIssuance`, or the issuance window runs out. No new hold can open after that.',
              '**Finalize.** Once no hold is active, anyone calls `FinalizeClose`. What is still Available becomes a refund claim for the sponsor, withdrawn with lane `refund` and item 0.',
              '**Prune.** When every claim is paid, the sponsor can call `PruneClosed` on the treasury and on each policy realm. Settled records are deleted, their storage deposit comes back, and the final ledger totals stay readable.',
            ],
          },
          {
            kind: 'note',
            text: 'Approved claims never expire. A recipient can still withdraw after the program has closed.',
          },
        ],
      },
      {
        id: 'sandbox',
        title: 'Practice in the sandbox',
        blocks: [
          {
            kind: 'p',
            text: 'The [sandbox](/treasury/playground) runs all three approval workflows in your browser, with no wallet and nothing sent to Onyx. Switch between the sponsor, coordinator, three reviewers, clerk, finance officer, proposer, two guardians, a recipient and an observer, or play a scripted scenario:',
          },
          {
            kind: 'list',
            items: [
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
      'A stateful Treasury realm holds the money and the ledger. Policy realms decide who may move an item forward. A pure package does the arithmetic. Every call between them crosses a realm boundary that the chain authenticates.',
    blurb: 'The contract suite, lanes, the program lifecycle, the four limits and interrealm calls.',
    sections: [
      {
        id: 'contract-suite',
        title: 'The contract suite',
        blocks: [
          {
            kind: 'table',
            head: ['Package', 'Kind', 'What it does'],
            rows: [
              [code(BUDGET_V3), 'Pure package', 'The five-part `Ledger`, checked `int64` arithmetic, `EvaluateSpend`, asset and memo validation, `EvidenceCommitment` and the SVG bars gnoweb draws.'],
              [code(V4.treasury), 'Realm', 'Holds `ugnot`, bank denoms or registered GRC20 tokens; runs every program, lane, hold and claim; enforces the floor and the timelocks; renders `CheckSpend`.'],
              [code(V4.maintenance), 'Policy realm', 'M-of-N quorum for milestones, with deadlock release and reviewer rotation.'],
              [code(V4.reimbursements), 'Policy realm', 'Dual control for expenses: a clerk files, a separate finance officer decides.'],
              [code(V4.optimistic), 'Policy realm', 'Challenge-veto for emergencies: a proposer files, either of two guardians can veto in time.'],
              [`[\`examples/custom_policy\`](${repoFile('examples/custom_policy/custom_policy.gno')})`, 'Example realm', 'A minimal third-party policy that plugs into `treasury/v4` without any hardcoded path.'],
              [`[\`examples/dao_sponsor\`](${repoFile('examples/dao_sponsor/dao_sponsor.gno')})`, 'Example realm', 'A DAO realm that creates, configures, funds and withdraws as a sponsor.'],
            ],
          },
          {
            kind: 'p',
            text: `Everything is deployed under \`${REALM_NAMESPACE}\`. The v3 suite, which the app opens by default, runs \`budget/v2\` with the v3 realms.`,
          },
        ],
      },
      {
        id: 'lanes-and-realms',
        title: 'Lanes and policy realms',
        blocks: [
          {
            kind: 'p',
            text: 'A program has up to **8 lanes**. Each lane names one policy realm, a period cap, an item cap and whether it may spend into the reserve floor (`canBreachFloor`). One policy realm can serve several lanes of the same program: v4 Program #1 runs `maintenance` and `security` on the same `maintenance/v4` realm.',
          },
          {
            kind: 'code',
            label: 'Setup, in call order',
            lang: 'text',
            code: [
              'treasury/v4        CreateProgram(title, asset, reserveFloor, periodBlocks, issueBlocks, maxHold, govDelay)',
              'treasury/v4        AddPolicy(programID, lane, policyPath, periodCap, itemCap, canBreachFloor)   once per lane',
              'maintenance/v4     Configure(programID, lane, coordinator, reviewersCSV, quorum)',
              'reimbursements/v4  Configure(programID, lane, clerk, financeOfficer)',
              'optimistic/v4      Configure(programID, lane, proposer, guardian1, guardian2, challengeBlocks)',
              '                     each Configure calls treasury.RegisterPolicy(cross(cur), programID, lane)',
              'treasury/v4        Open(programID)   with the opening deposit attached',
            ].join('\n'),
          },
          {
            kind: 'list',
            items: [
              'Lane names are lowercase keys of up to 32 characters. `refund`, `period` and `check` are reserved for the treasury’s own routes.',
              'While the program is a draft, the sponsor can remove a lane with `RemovePolicy` or drop the draft with `CancelDraft`.',
              'Each policy realm keys its records by program and lane (`budget.PolicyLaneKey`), so lanes never see each other’s items.',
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
              ['Active', '`Open`, `OpenFromBanker` or `OpenToken`, once every lane is registered', 'Reservations, decisions, withdrawals and top-ups with `Fund`. Floor and cap changes go through the timelock.'],
              ['Issuance closed', '`CloseIssuance`, or the issuance window runs out', 'Open holds can still be decided, expired and withdrawn. No new hold can open.'],
              ['Closed', '`FinalizeClose`, with no hold active', 'Approved claims and the sponsor refund are withdrawn. Then `PruneClosed`.'],
            ],
          },
          {
            kind: 'p',
            text: 'Time is counted in blocks. A program’s periods start when it opens, and each lane’s period cap resets every period. When a hold is released, its amount goes back to the period it was reserved in, so a late release never inflates the current period. At `FinalizeClose`, `ClosedPeriod` freezes at the issuance cutoff, so a late finalization never drifts into empty periods.',
          },
        ],
      },
      {
        id: 'four-limits',
        title: 'The four limits',
        blocks: [
          {
            kind: 'p',
            text: '`budget.EvaluateSpend` works out the room under each limit, and `Reserve` refuses any amount above the smallest one. The same function answers the read-only `CheckSpend`, so a check and a submission always agree.',
          },
          {
            kind: 'table',
            head: ['Limit', 'Room', '`Reserve` fails with'],
            rows: [
              ['Item cap', 'The lane’s `itemCap`', '`item cap exceeded`'],
              ['Period cap', 'The lane’s `periodCap`, minus what it reserved this period', '`period cap exceeded`'],
              ['Shared balance', 'The program’s Available balance', '`shared balance exceeded`'],
              ['Reserve floor', 'Available minus the floor, unless the lane may breach it', '`reserve floor exceeded`'],
            ],
          },
          {
            kind: 'p',
            text: '`MaxAllowed` is the smallest room. When an amount does not fit, the reported limit is the item cap if it is the smallest, then the period cap, then the shared balance if the amount exceeds what is available at all, and otherwise the floor.',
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
              '**Policies authenticate as realms.** `Reserve`, `Approve`, `Reject` and `Cancel` take the lane by name, and the treasury checks the calling realm’s package path and address against the policy pinned to that lane.',
              '**No hardcoded paths.** Every realm reads its own path with `unsafe.CurrentRealm().PkgPath()` when it is deployed, so the suite can be published under any namespace.',
              '**Sponsors can be realms.** A DAO realm funds a program with `OpenFromBanker` or `FundFromBanker`; the treasury accepts the banker only if `banker.IsCanonical` confirms it.',
              '**Custody is checked per asset.** `GetTreasuryAssetBalance` compares what the treasury holds in each bank denom or GRC20 token with what every program owes in it.',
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
    heading: 'Three ways to approve, one pool',
    summary:
      'Each policy realm turns a different approval habit into code. All three reserve through the same treasury, so they compete for the same funds under the same limits.',
    blurb: 'M-of-N quorum, dual control, optimistic challenge-veto, and your own policy.',
    sections: [
      {
        id: 'maintenance-quorum',
        title: 'Maintenance: M-of-N quorum',
        blocks: [
          {
            kind: 'p',
            text: 'For milestone grants reviewed by a committee. `Configure` takes a coordinator, 2 to 7 reviewers and a quorum between 2 and the number of reviewers.',
          },
          {
            kind: 'list',
            items: [
              'The coordinator submits with `SubmitMilestone` and can cancel a milestone with `CancelMilestone` until the first vote.',
              'Each reviewer votes once with `Vote`, passing the evidence commitment. A vote with the wrong commitment is refused.',
              'A reviewer who is the recipient cannot vote on that milestone, and a milestone is refused if that leaves too few reviewers for the quorum.',
              'When neither approval nor rejection can reach the quorum any more, the milestone is released: by the vote that made it impossible, or by anyone with `ResolveDeadlock`.',
              'The sponsor can replace a reviewer with `RotateReviewer` or the coordinator with `RotateCoordinator`.',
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
            text: 'For expenses paid back against a receipt. `Configure` takes a clerk and a separate finance officer.',
          },
          {
            kind: 'list',
            items: [
              'The clerk submits with `SubmitExpense` and can take it back with `CancelExpense` until it is decided.',
              'The finance officer decides once with `Decide`, passing the evidence commitment.',
              'The officer can never be the recipient. This is checked at submission and again at the decision, so it still holds after a rotation.',
              'The sponsor can replace both roles with `RotateRoles`.',
            ],
          },
          {
            kind: 'note',
            text: `[\`reimbursements/v5\`](${sourceURL(V4_REIMBURSEMENTS_V5)}) adds one rule for new programs on \`treasury/v4\`: the officer must also differ from the clerk who filed the expense, recorded as \`SubmittedBy\`.`,
          },
        ],
      },
      {
        id: 'emergency-challenge-veto',
        title: 'Emergency: optimistic challenge-veto',
        blocks: [
          {
            kind: 'p',
            text: 'For urgent spending that should not wait for a meeting. `Configure` takes a proposer, two guardians and a challenge window of at least 2 blocks, which must leave at least 2 more blocks before the program’s longest hold ends.',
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
            text: 'An Emergency lane is usually added with `canBreachFloor`, so it can draw on the reserve floor that blocks every other lane. In the live programs that floor is 100,000 ugnot, the protected emergency fund called **Dana Darurat**.',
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
              'Be attached to a lane of a draft program, by its realm path, with the sponsor’s `AddPolicy`.',
              'Call `treasury.RegisterPolicy(cross(cur), programID, lane)` once, usually from its own `Configure`.',
              'Move items through the treasury: `Reserve` first, then `Approve`, `Reject` or `Cancel`, each with the lane name.',
            ],
          },
          {
            kind: 'p',
            text: `The treasury enforces every limit and keeps the ledger, so a policy only decides **who** may move an item forward and when. [\`examples/custom_policy\`](${repoFile('examples/custom_policy/custom_policy.gno')}) is a small micro-grants policy built this way, and its [README](${repoFile('examples/custom_policy/README.md')}) walks through it.`,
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
      'The rules are checked on-chain at every change of state. Where a step could stall because someone stays silent, a public call moves it forward.',
    blurb: 'Guarantees, evidence commitments, the public way past every stall, and the limits.',
    sections: [
      {
        id: 'guarantees',
        title: 'Guarantees',
        blocks: [
          {
            kind: 'checks',
            items: [
              { ok: true, text: '**Conservation.** After every change, `Funded = Available + Reserved + Claimable + Paid` (`Ledger.AssertConserved`).' },
              { ok: true, text: '**Full custody.** The treasury’s bank and GRC20 balances cover what all programs owe, asset by asset.' },
              { ok: true, text: '**A protected floor.** Only lanes added with `canBreachFloor` may reserve below the reserve floor.' },
              { ok: true, text: '**No self-dealing.** A reviewer cannot vote on their own milestone, the finance officer cannot receive an expense, and the proposer cannot pay themselves.' },
              { ok: true, text: '**Timelocked governance.** With a governance delay, floor and cap changes wait in a queue (`QueueReserveFloor`, `QueuePolicyCaps`) until their block, and the sponsor can cancel them.' },
              { ok: true, text: '**A safe hand-over.** A new sponsor must accept the role (`ProposeSponsorTransfer`, then `AcceptSponsorTransfer`), which also clears queued changes.' },
              { ok: false, text: '**No files on-chain.** Receipts and milestone files stay with the people involved. Only their salted digest is recorded.' },
              { ok: false, text: '**No judgement of the work.** The contracts check who decides and what fits. Whether the work was done is for the reviewers to say.' },
            ],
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
              'The policy realm binds that digest to its item: `SHA-256("shared-budget/v1\\n<programID>\\n<lane>\\n<itemID>\\n<proofDigest>\\n")`.',
              'The submitter shares the file and the nonce privately. A reviewer, the finance officer or a guardian recomputes the digest in their own browser and signs only if it matches.',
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
              ['A milestone can no longer reach its quorum', 'Anyone', '`maintenance.ResolveDeadlock`'],
              ['An emergency proposal outlasts its window unvetoed', 'Anyone', '`optimistic.Settle`'],
              ['Issuance has ended and no hold is active', 'Anyone', '`treasury.FinalizeClose`'],
              ['A queued floor or cap change has reached its block', 'Anyone', '`ExecuteReserveFloor`, `ExecutePolicyCaps`'],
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
              'Up to **8** lanes per program.',
              'Maintenance: 2 to 7 reviewers, with a quorum from 2 up to the number of reviewers.',
              'Emergency: a challenge window of at least 2 blocks, plus 2 blocks before the hold ends.',
              'Titles and memos: at most 80 bytes of printable UTF-8, without `|`, `[`, `]`, `<` or `>`.',
              'Periods, issuance windows and holds: at most 2,147,483,647 blocks. A hold can never run longer than the program’s longest hold.',
              'Amounts are `int64` with checked arithmetic. An overflow or underflow aborts the transaction.',
              'Proof files: 1 byte to 25 MB, hashed in the browser.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'evidence',
    num: '05',
    title: 'Evidence',
    heading: 'Deployed, recorded, reproducible',
    summary:
      'The v3 and v4 suites are live on Onyx, with their deployed source matched to Git. Every result on this site links to a transaction you can open.',
    blurb: 'Deployed packages, recorded programs, storage reclaimed, and how to run it all yourself.',
    sections: [
      {
        id: 'deployed-packages',
        title: 'Deployed packages',
        blocks: [
          {
            kind: 'table',
            head: ['Package', 'Kind', 'Deployed in block'],
            rows: V4_PACKAGES.map((pkg) => [code(pkg.path), pkg.kind, txLink(pkg.deploy)]),
          },
          {
            kind: 'p',
            text: `The v3 suite runs alongside: ${code(V3.treasury)}, ${code(V3.maintenance)}, ${code(V3.reimbursements)} and ${code(V3.optimistic)}. On 3 December 2026, \`vm/qfile\` matched 8 v3 files and 12 v4 files to the [v3 snapshot](${snapshotURL(SNAPSHOTS.v3)}) and the [v4 snapshot](${snapshotURL(SNAPSHOTS.v4)}). \`node scripts/verify-release-hashes.mjs\` checks the pinned manifests again.`,
          },
        ],
      },
      {
        id: 'recorded-programs',
        title: 'Recorded programs',
        blocks: [
          {
            kind: 'table',
            head: ['Program', 'What it shows'],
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
            text: 'On Gno.land, stored bytes lock a deposit. `PruneClosed` deletes a closed program’s settled records, and the chain returns the deposit for every byte it frees.',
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
            code: ['gno -C contracts lint ./...', 'gno -C contracts test -v ./...', 'python -B test_local.py "$GNOROOT"'].join('\n'),
          },
          {
            kind: 'code',
            label: 'Web app',
            lang: 'sh',
            code: ['npm ci', 'npm run typecheck', 'npm test', 'npm run build', 'npx playwright install chromium', 'npm run test:e2e'].join('\n'),
          },
          {
            kind: 'p',
            text: 'The pure Gno tests cover every package and both examples. `test_local.py` boots an in-memory Gno v1.8.0 node and signs real transactions: DAO sponsorship, GRC20 custody, governance, settlement and pruning.',
          },
        ],
      },
      {
        id: 'query-onyx',
        title: 'Query Onyx with gnokey',
        blocks: [
          {
            kind: 'code',
            label: 'Read-only queries',
            lang: 'sh',
            code: [
              'RPC=https://rpc.onyx.testnets.gno.land:443',
              `TREASURY=${V4.treasury}`,
              '',
              '# Program 1, its spending check, Program 3’s status and the native custody',
              'gnokey query -remote "$RPC" -data "$TREASURY:1" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY:1/check/reimbursements/150000" vm/qrender',
              'gnokey query -remote "$RPC" -data "$TREASURY.GetProgram(3).Status" vm/qeval',
              'gnokey query -remote "$RPC" -data "$TREASURY.GetTreasuryBalance()" vm/qeval',
            ].join('\n'),
          },
          {
            kind: 'p',
            text: `The source lives at [astrorehan/shared-budget](${REPO_URL}). [\`docs/ONYX.md\`](${repoFile('docs/ONYX.md')}) lists every deployment and recorded transaction.`,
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

function blockMarkdown(block: Block): string {
  switch (block.kind) {
    case 'p':
      return block.text
    case 'note':
      return `> ${block.text}`
    case 'list':
      return block.items.map((item) => `- ${item}`).join('\n')
    case 'steps':
      return block.items.map((item, index) => `${index + 1}. ${item}`).join('\n')
    case 'checks':
      return block.items.map(({ ok, text }) => `- ${ok ? '✓' : '✗'} ${text}`).join('\n')
    case 'table': {
      const row = (cells: string[]) => `| ${cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`
      return [row(block.head), row(block.head.map(() => '---')), ...block.rows.map(row)].join('\n')
    }
    case 'code':
      return `\`\`\`${block.lang}\n${block.code}\n\`\`\``
  }
}

/** One part of the docs as Markdown. `resolve` rewrites link targets, for example to absolute URLs. */
export function chapterMarkdown(chapter: Chapter, resolve: (href: string) => string = (href) => href) {
  const parts = [`# ${chapter.num} · ${chapter.title}: ${chapter.heading}`, chapter.summary]
  for (const section of chapter.sections) parts.push(`## ${section.title}`, ...section.blocks.map(blockMarkdown))
  return mapLinks(parts.join('\n\n'), resolve) + '\n'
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
