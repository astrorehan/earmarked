# Earmarked

**A composable, DAO-ready multi-policy treasury protocol on Gno.land.** Open-source teams and DAOs fund one treasury once (in native `ugnot`, bank denoms, or GRC20 tokens) and plug in up to 8 independent approval lanes—each with its own governance paradigm, spending caps, and protected emergency reserve floor ("Dana Darurat")—competing atomically over the same pool.

[1:44 captioned demo (WebM)](public/demo/earmarked.webm) · [Timecoded transcript](docs/demo/transcript.md)

[Public treasury workspace (v3)](https://earmarked.space/treasury?program=1&release=3) · [Onyx gnoweb directory (v4)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4) · [Release verification](docs/release-verification.md)

---

## 1-minute judge path (no wallet required)

1. **Check 150,000 ugnot against two lanes in Onyx v4 Program #1.** Reimbursements can reserve up to **100,000 ugnot** after protecting the reserve floor. Emergency can draw from the full **200,000 ugnot** available and passes. [Reimbursements check](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) · [Emergency check](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000)
2. **Verify a payout from the same program.** Expense #1 paid **300,000 ugnot** at block **1,562,785**. Find the single bank transfer and the `Withdrawn` event for the Reimbursements lane. [Decoded receipt](https://earmarked.space/api/treasury?view=proof&hash=3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) · [Raw Onyx receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65)

Try the same 150,000 ugnot decision in the public v3 workspace and use **Copy this check** to share the lane and amount. The recorded spending check uses a separate historical v2 snapshot. The sandbox simulates all three approval workflows. [v3 spending check](https://earmarked.space/treasury?program=1&release=3&amount=150000&checkLane=reimbursements#live-spending-check) · [Recorded v2 check](https://earmarked.space/check?program=1&release=2&block=1468630&amount=200000) · [Sandbox](https://earmarked.space/treasury?mode=sandbox)

---

## Why Earmarked is different

Most grant/bounty contracts either lock funds inside one isolated escrow per task or put every expense behind a single slow multisig. Earmarked enforces **cross-committee solvency, tiered liquidity, DAO composability, and pluggable approval paradigms** at the Gno interrealm boundary:

| Capability | Plain Multisig | Open Collective | Single-Escrow Realms | **Earmarked** |
| --- | --- | --- | --- | --- |
| Multiple committees share one funded pool atomically | No | Off-chain | No (fragmented escrows) | **Yes — up to 8 lanes via `cross(cur)`, reusable across realms (`v4`)** |
| Different governance rules per spending lane | Same signers for all | Admin-only | One fixed workflow | **M-of-N Quorum · Dual-Control · Optimistic Challenge-Veto · Custom** |
| DAO / realm sponsorship & multi-asset support | EOA only | Off-chain | Native coin only | **EOA or DAO realm (`banker.IsCanonical`) + native coins & GRC20 (`v4`)** |
| Protected emergency reserve floor ("Dana Darurat") | No | Spreadsheet | No | **Enforced on-chain; only priority lanes may breach; timelocked updates (`v4`)** |
| On-chain preflight spending check (`CheckSpend`) | No | No | No | **4-guardrail `CheckSpend` + live `gnoweb` `:id/check/<lane>/<amt>`** |
| Anti-griefing & liveness guards | Manual cancel | Manual | Timeout only | **Deadlock auto-release & `ResolveDeadlock`, full role rotation, self-proposal block** |
| Storage-deposit reclamation on Onyx | No | N/A | No | **`PruneClosed` across four realms freed 40,068 bytes and refunded 4.0068 GNOT in v4 Program #2** |
| Native `gnoweb` visual UI | Plain text | N/A | Varies | **Inline SVG allocation & cap meters (`p/nt/svg/v0`), `@username` (`r/sys/users`), paginated directory, `txlink`** |

---

## Architecture (v4 contract suite)

```mermaid
flowchart LR
    DAO["examples/dao_sponsor<br/>DAO Realm Sponsor"] -->|"cross(cur) + canonical banker"| T["treasury/v4<br/>Multi-Asset · Timelock · N-Lane AVL"]
    M["maintenance/v4<br/>M-of-N Quorum · AVL · PruneClosed"] -->|"cross(cur)"| T
    R["reimbursements/v4<br/>Clerk + Finance · AVL · PruneClosed"] -->|"cross(cur)"| T
    O["optimistic/v4<br/>Challenge-Veto · AVL · PruneClosed"] -->|"cross(cur)"| T
    C["examples/custom_policy<br/>3rd-Party Micro-Grants"] -.->|"cross(cur)"| T
    T --> B["budget/v3 (pure package)<br/>Conserved Ledger · EvaluateSpend · SVG Bars"]
    M --> B
    R --> B
    O --> B
```

### Packages and responsibilities

| Package | Type | Responsibility |
| --- | --- | --- |
| [`contracts/budget`](contracts/budget/budget.gno) (`budget/v3`) | Pure `p/` SDK | **100% generic, reusable Gno package**: conserved 5-state `Ledger`, checked `int64` math, 4-guardrail `EvaluateSpend` (reporting `Available` + `PoolRoom`), multi-asset validation & formatting (`FormatAsset`, `FormatUGNOT`), SHA-256 salted `EvidenceCommitment`, and `gnoweb` SVG helpers (`AllocationBarSVG`, `CapMeterSVG`). |
| [`contracts/treasury`](contracts/treasury/treasury.gno) (`treasury/v4`) | Stateful realm | Multi-asset (`ugnot`, bank denoms, registered `p/nt/grc20/v0` tokens) `avl.Tree` vault. Accepts EOA & DAO realm sponsors (`OpenFromBanker`/`FundFromBanker` via `banker.IsCanonical`), open third-party funding, up to 8 lanes with reusable policy realms, timelocked `QueueReserveFloor`/`QueuePolicyCaps`, 2-step `SponsorTransfer`, draft `RemovePolicy`/`CancelDraft`, cutoff-frozen `ClosedPeriod`, `PruneClosed`, paginated `Render("")`, `@username` via `r/sys/users`, and `CheckSpend`. |
| [`contracts/maintenance`](contracts/maintenance/maintenance.gno) (`maintenance/v4`) | Policy realm | Multi-lane `avl.Tree` quorum realm. Configurable **M-of-N quorum (2–7 reviewers)**, self-review blocking, early deadlock auto-release + permissionless `ResolveDeadlock`, `RotateReviewer`, `RotateCoordinator`, unvoted `CancelMilestone`, and `PruneClosed`. |
| [`contracts/reimbursements`](contracts/reimbursements/reimbursements.gno) (`reimbursements/v4`) | Policy realm | Multi-lane `avl.Tree` dual-control realm. Clerk files requests; separate Finance Officer approves/rejects and cannot be recipient (re-checked even after rotation). Supports `CancelExpense`, `RotateRoles`, and `PruneClosed`. |
| [`contracts/optimistic`](contracts/optimistic/optimistic.gno) (`optimistic/v4`) | Policy realm | Multi-lane `avl.Tree` challenge-veto & emergency reserve realm. Blocks proposer self-proposals, enforces ≥2-block challenge window and ≥2-block settlement buffer, Guardian `Veto`, permissionless `Settle`, `CancelProposal`, `RotateGuardian`, `RotateProposer`, and `PruneClosed`. |
| [`examples/custom_policy`](examples/custom_policy/custom_policy.gno) | Example realm | Minimal third-party integration showing how external Gno teams plug a custom policy into `treasury/v4` with zero hardcoded paths. |
| [`examples/dao_sponsor`](examples/dao_sponsor/dao_sponsor.gno) | Example realm | Minimal DAO realm proving real realm-to-realm sponsorship, `OpenFromBanker` funding, role rotation, and claim withdrawal on `treasury/v4`. |

The v3 and v4 realms are deployed on Onyx. In the 3 December 2026 public smoke check, the app served v3 workspaces and v4 was available directly through Onyx. In v4, Program #1 was active with four lanes and a third-party top-up. Program #2 was settled and pruned. The DAO realm opened and funded Program #3 with **250,000 ugnot** through `OpenFromBanker`. Program #3 was `issuance_closed` at the time of the check. [Onyx evidence](docs/ONYX.md) · [Public app and publication status](docs/release-verification.md)

---

## Program lifecycle & security invariants

1. **Create & attach policies (`Draft`).** Sponsor (EOA or DAO realm) calls `CreateProgram(title, asset, reserveFloor, periodBlocks, issueBlocks, maxHold, govDelay)`, attaches 1–8 lanes via `AddPolicy` (reusable across the same policy realm; removable via `RemovePolicy` / `CancelDraft`), and calls `Configure` on each policy realm. Each policy registers itself via `treasury.RegisterPolicy(cross(cur), programID, lane)`.
2. **Fund & reserve (`Active`).** Sponsor opens with native coins (`Open` / `OpenFromBanker`) or a registered GRC20 token (`OpenToken`); any contributor or DAO can top up via `Fund` / `FundFromBanker` / `FundToken`. Sensitive reserve floor or cap changes respect `govDelay` timelock (`Queue*` → `Execute*`). Authorized submitters reserve funds atomically via `budget.EvaluateSpend` with salted SHA-256 `proofDigest` and optional `memo` (≤ 80 bytes).
3. **Decide, cancel, veto, or settle.**
   - **Maintenance:** Configurable M-of-N quorum settles the milestone; impossible splits auto-release via `MilestoneDeadlocked` or permissionless `ResolveDeadlock`; coordinator can cancel unvoted items.
   - **Reimbursements:** Finance officer decides once with matching commitment; clerk can cancel before decision.
   - **Optimistic / Emergency:** Proposer cannot pay themselves; either Guardian can verify evidence and `Veto` during the challenge window; anyone can permissionlessly `Settle` during the settlement window before deadline.
4. **Expire, close, withdraw, & reclaim storage.** Anyone can `Expire` an overdue hold from its deadline block. After `CloseIssuance` (or automatic `issueEnd`) and zero active holds, anyone can `FinalizeClose`—freezing `ClosedPeriod` at the effective issuance cutoff and creating a sponsor refund claim for unspent funds. Approved claims remain withdrawable after closure. Once `Claimable == 0`, the sponsor can call `PruneClosed` on Treasury and each policy realm to delete per-lane AVL history and reclaim Onyx storage deposits while keeping final ledger totals immutable.

At every state transition, `funded = available + reserved + claimable + paid` (`Ledger.AssertConserved()`), and Treasury's bank/GRC20 custody covers all programs' combined obligations per asset.

### Reimbursements v5 on Treasury v4

`reimbursements/v5` is a separate policy realm for new programs on `treasury/v4`. Each expense records its original clerk as `GetExpense(...).SubmittedBy`. The current finance officer can approve or reject only if their address differs from both that clerk and the recipient. This check applies after any sponsor-authorized role rotation. [Policy source](contracts/reimbursements_v5/reimbursements.gno)

Once both realms are available on the same chain, configure the policy in a draft program.

1. As the sponsor, create a draft with `treasury/v4.CreateProgram`. Attach the lane with `AddPolicy(programID, lane, policyPath, periodCap, itemCap, canBreachFloor)` and use `gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v5` as `policyPath`.
2. As the sponsor, call `reimbursements/v5.Configure` with the program ID, lane name, clerk, and distinct finance officer. Then open the program through `treasury/v4`.
3. Use `reimbursements/v5` for submissions, decisions, role rotations, and clerk cancellations. Use `treasury/v4` to expire overdue holds and withdraw approved claims.

Active programs use the policy path pinned during draft setup. For a program already using `reimbursements/v4`, adopt v5 in a new draft. Run `gno -C contracts test -v ./reimbursements_v5` to exercise the policy locally.

### Privacy-preserving evidence commitments

Receipt and milestone files never leave the browser. The client hashes `32-byte random nonce || raw file bytes` with SHA-256 to produce `proofDigest`, and the contract binds it to its context via `SHA-256("shared-budget/v1\n<programID>\n<lane>\n<itemID>\n<proofDigest>\n")`. Reviewers and Guardians verify the file + nonce locally (or try the 1-click sample receipt / tamper-mismatch check in the app) before signing `Vote`, `Decide`, or `Veto`.

---

## Verify locally

### 1. Gno contracts and local chain

Requires the [Gno v1.8.0 toolchain and source](https://github.com/gnolang/gno/releases/tag/v1.8.0) and Python 3.11+.

```sh
gno -C contracts lint ./...
gno -C contracts test -v ./...
python -B test_local.py "$GNOROOT"
```

On Windows PowerShell:

```powershell
gno -C contracts lint ./...
gno -C contracts test -v ./...
python -B test_local.py $env:GNOROOT
```

The pure Gno test suite (`gno -C contracts test -v ./...`) covers `budget/v3`, `treasury/v4`, `maintenance/v4`, `reimbursements/v4`, `reimbursements/v5`, `optimistic/v4`, `examples/custom_policy`, and `examples/dao_sponsor`. The integration script boots an in-memory Gno v1.8.0 node under a clean `sharedbudget` namespace to exercise signed transactions, DAO sponsorship, GRC20 token custody, governance, and settlement. Four `PruneClosed` calls in its local Program #1 fixture reclaimed **67,531 bytes** and refunded **6.7531 GNOT**. [Integration script](test_local.py)

### 2. Web app & automated browser suite

Requires Node.js 20.9+.

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm run typecheck` generates the ignored Next.js route types before running `tsc --noEmit`, so the check is self-contained on a clean checkout.

Start locally with `npm run dev` → [http://localhost:3000](http://localhost:3000) · [http://localhost:3000/treasury](http://localhost:3000/treasury) · [http://localhost:3000/treasury?mode=sandbox](http://localhost:3000/treasury?mode=sandbox) · [http://localhost:3000/docs](http://localhost:3000/docs) (served at [docs.earmarked.space](https://docs.earmarked.space) in production).

---

## Full wallet or CLI walkthrough (optional)

### Browser (Adena on Onyx)

1. Connect [Adena](https://www.adena.app/), switch to Onyx (`onyx-1`), and fund accounts with test GNOT from the [Gno Faucet](https://faucet.gno.land/).
2. Choose **Create a program** (with live GNOT & block-duration previews), then use **Quick-add standard policies (1 tx)** to attach Maintenance, Reimbursements, and Emergency in one batched Adena transaction, configure roles, and open with `1,000,000 ugnot` (1 test GNOT).
3. Every action dialog also includes a live **Copy `gnokey` CLI command** disclosure with method-sized gas and storage deposit budgets.

### Onyx CLI (`gnokey`)

Release deployer namespace: `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct` · Chain ID: `onyx-1` · RPC: `https://rpc.onyx.testnets.gno.land:443`.

```sh
RPC=https://rpc.onyx.testnets.gno.land:443
BASE=gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget
TREASURY="$BASE/treasury/v4"

# Read v4 Program 1, its spending check, DAO program status, and native custody
gnokey query -remote "$RPC" -data "$TREASURY:1" vm/qrender
gnokey query -remote "$RPC" -data "$TREASURY:1/check/reimbursements/150000" vm/qrender
gnokey query -remote "$RPC" -data "$TREASURY.GetProgram(3).Status" vm/qeval
gnokey query -remote "$RPC" -data "$TREASURY.GetTreasuryBalance()" vm/qeval
```

---

## Documentation

- [Docs](https://docs.earmarked.space): follow one request through each policy realm, then the guide, the contract reference, the safety rules and the Onyx evidence, searchable and copyable as Markdown
- [Contract architecture (v4 suite)](docs/architecture.md)
- [Onyx deployments and verified transaction evidence (v1–v4)](docs/ONYX.md)
- [Public release verification and publication status](docs/release-verification.md)
- [Independent treasurer and approver session](docs/treasurer-validation.md)
- [Historical Onyx v3 deployment runbook](docs/ONYX_V3_DEPLOY.md)
- [Custom third-party policy example](examples/custom_policy/README.md)
- [DAO realm sponsor example](examples/dao_sponsor/dao_sponsor.gno)
- [MIT License](LICENSE)
