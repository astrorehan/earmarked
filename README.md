# Shared Budget

**A composable multi-policy treasury protocol on Gno.land.** Open-source teams and DAOs fund one treasury once and plug in up to 8 independent approval realms—each with its own governance rules, spending caps, and protected emergency reserve floor—competing atomically over the same `ugnot` pool.

[Try the 1-minute spending check (no wallet)](https://shared-budget-onyx.vercel.app/?program=1&release=2&block=1468630&amount=200000#live) · [Inspect live active v3 program](https://shared-budget-onyx.vercel.app/treasury?program=1&release=3) · [Launch interactive v3 sandbox](https://shared-budget-onyx.vercel.app/treasury?mode=sandbox) · [Onyx gnoweb (`treasury/v3`)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3)

---

## 1-minute judge path (no wallet required)

1. **Inspect the live active `v3` program on Onyx (web + `gnoweb`).** Open [v3 Program #1 (`Gno Core Q4 Shared Grant`)](https://shared-budget-onyx.vercel.app/treasury?program=1&release=3) or directly on [Onyx `gnoweb`](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1) with inline SVG allocation & cap bars. Try the live on-chain `CheckSpend` routes right in `gnoweb`: [150,000 ugnot on Reimbursements (FAIL · Reserve floor)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/reimbursements/150000) vs [150,000 ugnot on Emergency (PASS · Priority lane)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/emergency/150000).
2. **Test the interactive spending check & decoded payout proof.** Open the [landing spending check](https://shared-budget-onyx.vercel.app/?program=1&release=2&block=1468630&amount=200000#live), adjust the amount slider (`100,000` → `200,000` → `350,000`), toggle the **protected reserve floor**, and click **Verify the 600,000 payout** to inspect the live decoded Onyx receipt (with a direct link to raw Onyx RPC JSON).
3. **Try all three `v3` governance rules in 30 seconds.** Open the [interactive sandbox](https://shared-budget-onyx.vercel.app/treasury?mode=sandbox) (local simulation mirroring `treasury/v3` rules, zero wallet needed) or inspect [v3 Program #2 (`Release 2026-Q4 Settled Audit`)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:2) to verify real Onyx transactions for 2-of-3 quorum, early 1–1 deadlock auto-release, Guardian veto, emergency reserve breach, permissionless settlement, frozen `ClosedPeriod = 0`, and `PruneClosed` (`-23,216 bytes` / `2.32 GNOT` storage-deposit refund).

---

## Why Shared Budget is different

Most grant/bounty contracts either lock funds inside one isolated escrow per task or put every expense behind a single slow multisig. Shared Budget enforces **cross-committee solvency, tiered liquidity, and pluggable approval paradigms** at the Gno interrealm boundary:

| Capability | Plain Multisig | Open Collective | Single-Escrow / Bounty Realms | **Shared Budget (v3)** |
| --- | --- | --- | --- | --- |
| Multiple committees share one funded pool atomically | No | Off-chain | No (fragmented escrows) | **Yes — up to 8 pluggable policy realms via `cross(cur)`** |
| Different governance rules per spending lane | Same signers for all | Admin-only | One fixed workflow | **2-of-3 Quorum · Dual-Control · Optimistic Challenge-Veto · Custom** |
| Protected emergency reserve floor ("Dana Darurat") | No | Spreadsheet | No | **Enforced on-chain; only priority lanes may breach** |
| On-chain preflight spending check (`CheckSpend`) | No | No | No | **On-chain `CheckSpend` + live `gnoweb` `:id/check/<lane>/<amt>`** |
| Early deadlock release & role rotation | Manual cancel | Manual | Timeout only | **Auto-releases 1–1 deadlocks; sponsor key rotation** |
| Storage-deposit reclamation on Onyx (`100 ugnot/byte`) | No | N/A | No | **`PruneClosed` reclaims storage (`-23,216 B` / `2.32 GNOT` live on Onyx)** |
| Native `gnoweb` visual UI | Plain text | N/A | Varies | **Inline SVG allocation & cap meters (`p/nt/svg/v0`) + `txlink`** |

---

## Architecture (`v3` composable protocol)

```mermaid
flowchart LR
    M["maintenance/v3<br/>2-of-3 Quorum + Deadlock Release"] -->|"cross(cur)"| T["treasury/v3<br/>N-Lane Registry · Reserve Floor · AVL Storage"]
    R["reimbursements/v3<br/>Clerk + Finance Dual-Control"] -->|"cross(cur)"| T
    O["optimistic/v3<br/>Challenge-Veto + Emergency Floor"] -->|"cross(cur)"| T
    C["Your Custom Policy Realm<br/>(examples/custom_policy · 51 LOC)"] -.->|"cross(cur)"| T
    T --> B["budget/v2 (pure package)<br/>Conserved Ledger · EvaluateSpend · SVG Bars"]
    M --> B
    R --> B
    O --> B
```

### Packages and responsibilities

| Package | Type | Responsibility |
| --- | --- | --- |
| [`contracts/budget`](contracts/budget/budget.gno) (`budget/v2`) | Pure `p/` SDK | **100% generic, reusable Gno package** (zero hardcoded lane names): conserved 5-state `Ledger`, checked `int64` math, `EvaluateSpend` 4-guardrail engine, period/deadline math, SHA-256 salted `EvidenceCommitment`, and `gnoweb` SVG helpers (`AllocationBarSVG`, `CapMeterSVG`, `FormatUGNOT`). |
| [`contracts/treasury`](contracts/treasury/treasury.gno) (`treasury/v3`) | Stateful realm | Multi-program vault backed by `p/nt/avl/v0`. Up to 8 pluggable policies per program, `ReserveFloor` protection, auto-assigned sequential item IDs, bounded memos, `Cancel`, frozen `ClosedPeriod`, `PruneClosed` storage reclamation, `CheckSpend`, and SVG/`txlink` `Render()`. |
| [`contracts/maintenance`](contracts/maintenance/maintenance.gno) (`maintenance/v3`) | Policy realm | Coordinator submits milestones; 2-of-3 distinct reviewers vote with evidence commitment. Blocks self-review, **auto-releases 1–1 mathematical deadlocks** when a reviewer is recipient, supports unvoted `CancelMilestone` and sponsor `RotateReviewer`. |
| [`contracts/reimbursements`](contracts/reimbursements/reimbursements.gno) (`reimbursements/v3`) | Policy realm | Expense clerk files requests; separate finance officer approves/rejects and cannot be recipient (re-checked even after role rotation). Supports `CancelExpense` and sponsor `RotateRoles`. |
| [`contracts/optimistic`](contracts/optimistic/optimistic.gno) (`optimistic/v3`) | Policy realm | **Optimistic Challenge-Veto & Emergency Reserve**: proposer opens a hold with a challenge window; either Guardian can instantly `Veto` before `challengeEnd`; anyone can permissionlessly `Settle` after `challengeEnd` before deadline. Can be registered with `canBreachFloor = true` to draw from the protected emergency reserve. |
| [`examples/custom_policy`](examples/custom_policy/custom_policy.gno) | Example realm | **51-line third-party integration example** showing how any external Gno.land team plugs a 4th custom policy (micro-grants) into `treasury/v3` and imports `budget/v2`. |

> **Live on Onyx (`onyx-1`):** All five `v3` packages (`budget/v2`, `treasury/v3`, `maintenance/v3`, `reimbursements/v3`, `optimistic/v3`) are deployed, GPAS-activated (`live`), and seeded with **Program #1** (live active 30+ day showcase) and **Program #2** (completed audit trail + `PruneClosed` storage refund). Full deployment blocks, transaction hashes, and LF SHA-256 source digests are recorded in [docs/ONYX.md](docs/ONYX.md).

---

## Program lifecycle & security invariants

1. **Create & attach policies (`Draft`).** Sponsor calls `CreateProgram(title, reserveFloor, periodBlocks, issueBlocks, maxHold)`, calls `AddPolicy(programID, lane, policyPath, periodCap, itemCap, canBreachFloor)` for each lane (1–8 distinct versioned paths), and calls `Configure` on each policy realm. Each policy verifies the sponsor and registers itself via `treasury.RegisterPolicy(cross(cur), programID, lane)`.
2. **Fund & reserve (`Active`).** Sponsor calls `Open(programID)` with `ugnot` (and can top up via `Fund` or adjust `UpdateReserveFloor`). Authorized submitters call `SubmitMilestone`, `SubmitExpense`, or `Propose` with a salted SHA-256 `proofDigest` and optional `memo` (≤ 80 bytes). Treasury checks `item_cap`, `period_cap`, `reserve_floor`, and `shared_balance` atomically via `budget.EvaluateSpend` and auto-assigns the sequential `itemID`.
3. **Decide, cancel, veto, or settle.**
   - **Maintenance:** 2 matching reviewer votes settle the milestone; impossible 1–1 splits auto-reject (`MilestoneDeadlocked`); coordinator can cancel before any vote.
   - **Reimbursements:** Finance officer decides once with matching commitment; clerk can cancel before decision.
   - **Optimistic / Emergency:** Either guardian can veto during the challenge window; anyone can permissionlessly `Settle` after `challengeEnd` before `deadline`.
4. **Expire, close, withdraw, & reclaim storage.** Anyone can `Expire` an overdue hold from its deadline block. After `CloseIssuance` (or automatic `issueEnd`) and zero active holds, anyone can `FinalizeClose`—freezing `ClosedPeriod` and creating a sponsor refund claim for unspent funds. Approved claims remain withdrawable after closure. Once `Claimable == 0`, the sponsor can call `PruneClosed` to delete per-lane reservation and usage AVL trees and reclaim Onyx storage deposit while keeping the final ledger immutable.

At every state transition, `funded = available + reserved + claimable + paid` (`Ledger.AssertConserved()`), and Treasury's bank balance covers all programs' combined obligations (`available + reserved + claimable`).

### Privacy-preserving evidence commitments

Receipt and milestone files never leave the browser. The client hashes `32-byte random nonce || raw file bytes` with SHA-256 to produce `proofDigest`, and the contract binds it to its context via `SHA-256("shared-budget/v1\n<programID>\n<lane>\n<itemID>\n<proofDigest>\n")`. Reviewers verify the file + nonce locally (or try the 1-click synthetic receipt / tamper-mismatch check in the app) before signing `Vote` or `Decide`.

---

## Verify locally in under 30 seconds

### 1. Gno smart contracts (lint, 16 unit tests across 6 packages, & full local chain)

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

The pure Gno test suite (`gno -C contracts test -v ./...`) runs in ~2 seconds per package with zero external setup and covers `budget/v2`, `treasury/v3`, `maintenance/v3`, `reimbursements/v3`, `optimistic/v3`, and `examples/custom_policy`. The integration script (`test_local.py`) boots an in-memory Gno node, deploys all 5 `v3` packages, and proves reserve-floor protection vs emergency breach, early deadlock release, optimistic veto & permissionless settlement, frozen close period, post-closure withdrawals, direct-transfer isolation, and `PruneClosed` storage deposit reclamation (37,238 bytes / 3,723,800 ugnot refunded).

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

Start locally with `npm run dev` → [http://localhost:3000](http://localhost:3000) · [http://localhost:3000/treasury](http://localhost:3000/treasury) · [http://localhost:3000/treasury?mode=sandbox](http://localhost:3000/treasury?mode=sandbox).

---

## Full wallet or CLI walkthrough (optional)

### Browser (Adena on Onyx)

1. Connect [Adena](https://www.adena.app/), switch to Onyx (`onyx-1`), and fund accounts with test GNOT from the [Gno Faucet](https://faucet.gno.land/).
2. Choose **Create a program** (use **Fill sample caps and block windows** for quick setup), configure Maintenance and Reimbursements roles, and open with `1,000,000 ugnot` (1 test GNOT).
3. Every action dialog also includes a live **Copy `gnokey` CLI command** drawer for signing from the terminal without Adena.

### Onyx CLI (`gnokey`)

Release deployer namespace: `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct` · Chain ID: `onyx-1` · RPC: `https://rpc.onyx.testnets.gno.land:443`.

```sh
RPC=https://rpc.onyx.testnets.gno.land:443
BASE=gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget
TREASURY="$BASE/treasury/v3"

# Read live active v3 Program 1, on-chain CheckSpend, and TVL on Onyx (no key required)
gnokey query -remote "$RPC" -data "$TREASURY:1" vm/qrender
gnokey query -remote "$RPC" -data "$TREASURY:1/check/reimbursements/150000" vm/qrender
gnokey query -remote "$RPC" -data "$TREASURY.GetTreasuryBalance()" vm/qeval
```

For full `v3` deployment, GPAS activation checks, and showcase seeding commands, see [docs/ONYX_V3_DEPLOY.md](docs/ONYX_V3_DEPLOY.md).

---

## Documentation

- [Contract architecture (`v3`)](docs/architecture.md)
- [Onyx deployments & verified transaction evidence (`v1`/`v2`)](docs/ONYX.md)
- [Onyx `v3` deployment & showcase runbook](docs/ONYX_V3_DEPLOY.md)
- [Custom third-party policy example (51 LOC)](examples/custom_policy/README.md)
- [MIT License](LICENSE)
