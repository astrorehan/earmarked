# Shared Budget Architecture (`v3`)

Shared Budget is a composable multi-policy treasury protocol for Gno.land. One `treasury/v3` realm holds funds for multiple isolated programs. Each program defines a protected **reserve floor** ("Dana Darurat"), block-height periods, and up to **8 pinned policy realms** that call into Treasury via `cross(cur)` under completely distinct approval rules while competing atomically over the same available `ugnot` balance.

> For deployed `v1`/`v2` Onyx transactions see [ONYX.md](ONYX.md). For deploying `v3` to Onyx see [ONYX_V3_DEPLOY.md](ONYX_V3_DEPLOY.md). For a 51-line third-party policy integration see [examples/custom_policy](../examples/custom_policy/custom_policy.gno).

---

## Package Dependency Graph

```mermaid
flowchart LR
    M["maintenance/v3<br/>(2-of-3 Quorum)"] --> T["treasury/v3<br/>(N-Lane Vault)"]
    R["reimbursements/v3<br/>(Dual-Control)"] --> T
    O["optimistic/v3<br/>(Challenge-Veto)"] --> T
    X["examples/custom_policy<br/>(3rd-Party Example)"] -.-> T
    T --> B["budget/v2<br/>(Pure SDK)"]
    M --> B
    R --> B
    O --> B
    X -.-> B
    T --> AVL["p/nt/avl/v0"]
    B --> SVG["p/nt/svg/v0"]
    T --> TXL["p/moul/txlink/v0"]
    T --> MDA["p/nt/mdalert/v0"]
```

All external dependencies (`p/nt/avl/v0`, `p/nt/svg/v0`, `p/nt/ufmt/v0`, `p/nt/mdalert/v0`, `p/moul/txlink/v0`) are verified `live` on Onyx (`onyx-1`) and shipped in Gno v1.8.0.

| Module | Path (`g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`) | Responsibility |
| --- | --- | --- |
| [Budget](../contracts/budget/budget.gno) | `gno.land/p/.../shared_budget/budget/v2` | Generic, domain-free pure SDK: 5-state conserved `Ledger`, checked `int64` arithmetic, `EvaluateSpend` 4-guardrail solver, period/deadline checks, lane/memo/address/digest validation, SHA-256 `EvidenceCommitment`, and `gnoweb` SVG renderers (`AllocationBarSVG`, `CapMeterSVG`, `FormatUGNOT`). |
| [Treasury](../contracts/treasury/treasury.gno) | `gno.land/r/.../shared_budget/treasury/v3` | `avl.Tree`-backed multi-program vault. Holds coins, pins up to 8 versioned policy realms per program, enforces item/period/reserve-floor/shared-balance caps atomically, auto-assigns sequential item IDs, tracks memos, freezes `ClosedPeriod`, pays claims, reclaims storage via `PruneClosed`, and exposes on-chain `CheckSpend` + rich SVG/`txlink` `Render()`. |
| [Maintenance](../contracts/maintenance/maintenance.gno) | `gno.land/r/.../shared_budget/maintenance/v3` | Coordinator submits milestones; 2 of 3 distinct reviewers settle them. Blocks recipient self-review, auto-rejects mathematically impossible 1–1 deadlocks (`MilestoneDeadlocked`), preserves vote attribution across reviewer rotation, and allows unvoted cancellation. |
| [Reimbursements](../contracts/reimbursements/reimbursements.gno) | `gno.land/r/.../shared_budget/reimbursements/v3` | Expense clerk submits; separate finance officer approves or rejects. Blocks finance officer as recipient at both submission and decision time (even after role rotation), allows undecided cancellation, and supports sponsor role rotation. |
| [Optimistic](../contracts/optimistic/optimistic.gno) | `gno.land/r/.../shared_budget/optimistic/v3` | Proposer opens a reservation with a `challengeBlocks` window (`0 < challengeBlocks < holdBlocks`). Either of 2 Guardians can immediately `Veto` (with reason) before `challengeEnd`; once `challengeEnd <= height < deadline`, anyone can permissionlessly `Settle` into a withdrawable claim. Designed for fast-track ops or emergency reserve access (`canBreachFloor = true`). |
| [Custom Policy](../examples/custom_policy/custom_policy.gno) | `gno.land/r/.../shared_budget/custom_policy/v1` | Minimal 51-line reference realm showing how external teams plug new approval policies into `treasury/v3`. |

---

## Setup, Permissions & Interrealm Security

1. **Create draft (`Treasury.CreateProgram`).** Sponsor supplies `title` (≤ 80 bytes), `reserveFloor` (≥ 0), `periodBlocks`, `issueBlocks`, and `maxHold` (each `1..2,147,483,647`).
2. **Pin policies (`Treasury.AddPolicy`).** While `Draft`, sponsor registers 1–8 distinct `(lane, policyPath, periodCap, itemCap, canBreachFloor)` rules. Treasury validates versioned Gno realm path syntax and derives each realm's package address with `chain.PackageAddress(policyPath)`.
3. **Configure & bind (`<Policy>.Configure`).** Sponsor configures roles on each policy realm. Each policy checks `treasury.GetProgram(programID).Sponsor == caller`, validates role distinctiveness, and calls `treasury.RegisterPolicy(cross(cur), programID, lane)` atomically. Treasury verifies both `cur.Previous().PkgPath()` and `cur.Previous().Address()`.
4. **Open & top up (`Treasury.Open` / `Treasury.Fund`).** Once every added policy is registered, sponsor attaches positive `ugnot` to `Open(programID)`. Opening block starts period `0` and fixes `issueEnd = start + issueBlocks`. Sponsor can also update `reserveFloor` while `Active` via `UpdateReserveFloor`.

### Role Matrix

| Actor | Capabilities & Enforced Guardrails |
| --- | --- |
| **Sponsor** | `CreateProgram`, `AddPolicy` (draft), `Configure` policies (draft), `Open`, `Fund`, `UpdateReserveFloor`, `CloseIssuance`, `RotateReviewer` / `RotateRoles` / `RotateGuardian`, `Withdraw("refund", 0)`, and `PruneClosed` once all claims are paid. |
| **Maintenance Coordinator** | `SubmitMilestone` (must be distinct from all 3 reviewers); `CancelMilestone` while zero votes have been cast. |
| **Maintenance Reviewers (3)** | `Vote` once per milestone with matching SHA-256 commitment. Cannot vote if named recipient. Cast votes preserve seat & signer address even if the sponsor rotates a reviewer later (preventing double-votes after rotation). |
| **Reimbursements Clerk** | `SubmitExpense` (cannot name Finance Officer as recipient); `CancelExpense` while undecided. |
| **Finance Officer** | `Decide` once with matching commitment; re-checked `caller != recipient` at decision time so role rotation cannot bypass separation of duties. |
| **Optimistic Proposer** | `Propose` with `challengeBlocks < holdBlocks`; `CancelProposal` while pending. |
| **Optimistic Guardians (2)** | Either Guardian can `Veto(programID, itemID, reason)` before `challengeEnd` (including if named recipient, since veto is strictly defensive). |
| **Recipient (User or Realm)** | `Withdraw(programID, lane, itemID)` once approved—uses `cur.Previous().Address()` so both EOAs and DAO/realm recipients can withdraw directly while preventing confused-deputy calls. |
| **Anyone (Permissionless)** | Read all views & `CheckSpend`, `Settle` unvetoed optimistic proposals after `challengeEnd`, `Expire` overdue holds from `deadline`, and `FinalizeClose` once issuance ends and `activeCount == 0`. |

---

## Ledger Conservation, Tiered Liquidity & Storage Reclamation

### Conservation invariant

Every program maintains a 5-state `budget.Ledger` checked by `AssertConserved()`:

$$\text{Funded} = \text{Available} + \text{Reserved} + \text{Claimable} + \text{Paid}$$

- Treasury tracks global `outstanding` across all programs and compares it with `banker.NewReadonlyBanker().GetCoin(treasuryAddr, "ugnot")` in `GetTreasuryBalance()`.
- Direct wallet coin transfers to Treasury are never attributed to any program ledger.
- Every state-changing user entry point rejects unexpected attached coins (`len(unsafe.OriginSend()) == 0`), except `Open` and `Fund` which require a single positive `ugnot` coin.

### Tiered Spend Guardrail Engine (`budget.EvaluateSpend`)

Both `Treasury.Reserve` and `Treasury.CheckSpend` call the exact same pure solver `budget.EvaluateSpend`:

1. `ItemRoom = itemCap`
2. `PeriodRoom = max(0, periodCap - periodUsed)`
3. `PoolRoom = available` if `canBreachFloor == true`, otherwise `max(0, available - reserveFloor)`
4. `MaxAllowed = min(ItemRoom, PeriodRoom, PoolRoom)`

If `amount > MaxAllowed`, `BindingConstraint` reports the exact limiting rule in deterministic tie-break order: `item_cap` → `period_cap` → `shared_balance` (when `amount > available`) → `reserve_floor` (when `amount <= available` but breaches `available - reserveFloor`).

### Early deadlock release (Maintenance)

When a Maintenance reviewer is named as the milestone recipient, only 2 reviewers remain eligible. After each vote, `maintenance/v3` computes `(approvals, rejections, remainingEligible)`. If `approvals + remainingEligible < 2 && rejections + remainingEligible < 2` (a 1–1 split with no eligible third voter), the contract immediately calls `treasury.Reject` and emits `MilestoneDeadlocked`, returning funds to the shared pool instead of trapping them until `deadline`.

### Frozen close period & Onyx storage reclamation (`PruneClosed`)

- **Frozen `ClosedPeriod`:** `FinalizeClose` records `closedHeight` and `closedPeriod = periodAt(height)`. Subsequent reads return `closedPeriod` instead of drifting forward forever as chain height grows.
- **`PruneClosed`:** Once `status == Closed && ledger.Claimable == 0 && activeCount == 0 && !pruned`, the sponsor can call `PruneClosed(programID)` to nil out per-lane `items` and `usage` `avl.Tree`s while keeping `ProgramView`, final `Ledger`, and `Policies` summary intact. In the local Gno v1.8.0 integration run (`test_local.py`), pruning 9 settled records released **37,238 bytes** and yielded a **3,723,800 ugnot (3.72 GNOT)** storage-deposit refund.

---

## Native `gnoweb` Presentation

`treasury/v3` and all three policy realms ship first-class `gnoweb` UIs using `p/nt/svg/v0`, `p/nt/mdalert/v0`, and `p/moul/txlink/v0`:

- `:` (root) — TVL, active program count, Markdown **Program Directory** table, and `CreateProgram` `txlink`.
- `:programID` — Status alert, inline **SVG stacked allocation bar** (Available, Protected Reserve Floor, Reserved, Claimable, Paid), ledger table in `ugnot` & `GNOT`, per-policy **SVG cap meters**, recent items table with memos and contextual `txlink`s (`Expire`, `Withdraw`, `FinalizeClose`, `PruneClosed`), and quick Spending Check links.
- `:programID/check/<lane>/<amount>` — Live on-chain **Spending Check** diagnostic page with PASS/FAIL alert, 4-guardrail table, shortfall, and `MaxAllowed`.
- `:programID/<lane>/<itemID>`, `:programID/period/<n>`, `:programID/refund/0` — Full audit views with clickable `txlink` actions.

---

## Verification Matrix

| Check | Command | Coverage |
| --- | --- | --- |
| Static lint | `gno -C contracts lint ./...` | All 6 Gno modules (`budget`, `treasury`, `maintenance`, `reimbursements`, `optimistic`, `examples/custom_policy`). |
| Pure Gno unit tests | `gno -C contracts test -v ./...` | 16 unit tests across all 6 packages: conservation, 4-guardrail `EvaluateSpend`, SVG/formatting, N-lane registration, `ListPrograms`, `CheckSpend`, early deadlock release, role rotation vote preservation, optimistic veto vs settle, `Cancel`, `PruneClosed`, custom micro-grant policy. |
| Full local chain integration | `python -B test_local.py "$GNOROOT"` | End-to-end signed transactions on an isolated Gno v1.8.0 node: 3-policy shared pool + reserve floor breach, deadlock release, optimistic veto & permissionless settlement, period rollover, frozen `ClosedPeriod`, post-closure withdrawal, `PruneClosed` storage refund (37,238 B / 3.72 GNOT), bank/obligation parity, and direct-transfer isolation. |
| Web typecheck, unit, build & E2E | `npm run typecheck && npm test && npm run build && npm run test:e2e` | `v1`/`v2`/`v3` Amino RPC decoding, decoded proof drawer, custom spending checks, wallet-free sandbox state machine, role preview, guided tour, `gnokey` CLI builder, simulated Adena workflow, and 390px mobile / light & dark themes. |
