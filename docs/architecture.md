# Shared Budget architecture (v4 protocol)

Shared Budget is a composable, DAO-ready multi-policy treasury protocol for Gno.land. One Treasury realm holds native coins (such as `ugnot`) or registered **GRC20 tokens** (`gno.land/p/nt/grc20/v0`) across isolated programs. Each program defines a protected **reserve floor** ("Dana Darurat"), optional governance timelock (`govDelay`), block-height periods, and up to **8 pinned policy lanes**—including reusing the same policy realm across multiple lanes in one program—competing atomically over the same available balance via `cross(cur)`.

The v3 and v4 releases are deployed on `onyx-1`. In v4 Program #2, pruning across the Treasury and three policy realms freed **40,068 bytes** and refunded **4.0068 GNOT**. The v4 Program #3 ledger records DAO realm sponsorship and showed `issuance_closed` on 3 December 2026. [Onyx evidence](ONYX.md)

Verify both deployed source snapshots with `node scripts/verify-release-hashes.mjs`. [v3 snapshot](https://github.com/astrorehan/shared-budget/tree/689b283921a6b97e5ecd91707ed7fa0cb568e794) · [v4 snapshot](https://github.com/astrorehan/shared-budget/tree/7e8e96a4e430602140463dcac8311dc4d2efa899)

---

## Package Dependency Graph (`v4`)

```mermaid
flowchart LR
    DAO["examples/dao_sponsor<br/>(DAO Realm Sponsor)"] -->|"cross(cur) + canonical banker"| T["treasury/v4<br/>N-Lane Multi-Asset Vault · Timelock · AVL"]
    M["maintenance/v4<br/>M-of-N Quorum · AVL · PruneClosed"] -->|"cross(cur)"| T
    R["reimbursements/v4<br/>Dual-Control · AVL · PruneClosed"] -->|"cross(cur)"| T
    O["optimistic/v4<br/>Challenge-Veto · AVL · PruneClosed"] -->|"cross(cur)"| T
    X["examples/custom_policy<br/>(3rd-Party Micro-Grants)"] -.->|"cross(cur)"| T
    T --> B["budget/v3 (Pure SDK)"]
    M --> B
    R --> B
    O --> B
    X -.-> B
    T --> GRC["p/nt/grc20/v0"]
    T --> USR["r/sys/users"]
    T --> AVL["p/nt/avl/v0"]
    B --> SVG["p/nt/svg/v0"]
    T --> TXL["p/moul/txlink/v0"]
    T --> MDA["p/nt/mdalert/v0"]
```

All external dependencies (`p/nt/avl/v0`, `p/nt/grc20/v0`, `p/nt/svg/v0`, `p/nt/ufmt/v0`, `p/nt/mdalert/v0`, `p/moul/txlink/v0`, `r/sys/users`) are verified `live` on Onyx (`onyx-1`) and shipped in Gno v1.8.0.

| Module | Path (`g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`) | Responsibility |
| --- | --- | --- |
| [Budget](../contracts/budget/budget.gno) | `gno.land/p/.../shared_budget/budget/v3` | Generic, domain-free pure SDK: 5-state conserved `Ledger`, checked `int64` arithmetic, `EvaluateSpend` 4-guardrail solver (with explicit `Available` + `PoolRoom`), multi-asset validation & formatting (`FormatAsset`, `FormatUGNOT`), lane/memo/address/digest validation, SHA-256 `EvidenceCommitment`, and `gnoweb` SVG renderers (`AllocationBarSVG`, `CapMeterSVG`). |
| [Treasury](../contracts/treasury/treasury.gno) | `gno.land/r/.../shared_budget/treasury/v4` | Multi-asset (`ugnot`, bank denoms, registered GRC20) `avl.Tree`-backed vault. DAO-composable (`OpenFromBanker`/`FundFromBanker` via `banker.IsCanonical`, `OpenToken`/`FundToken`), open third-party funding, up to 8 lanes per program with reusable policy realms, timelocked `QueueReserveFloor`/`QueuePolicyCaps`, 2-step `ProposeSponsorTransfer`/`AcceptSponsorTransfer`, draft `RemovePolicy`/`CancelDraft`, cutoff-frozen `ClosedPeriod`, `PruneClosed`, paginated `Render("")` (`:page/<n>`), dynamic `CheckSpend` links, and `@username` display via `r/sys/users`. |
| [Maintenance](../contracts/maintenance/maintenance.gno) | `gno.land/r/.../shared_budget/maintenance/v4` | Multi-lane `avl.Tree` realm (`PolicyLaneKey(programID, lane)`). Configurable **M-of-N quorum** (2–7 distinct reviewers), recipient self-review blocking, automatic & permissionless **`ResolveDeadlock`** (preventing hidden deadlocks after reviewer rotation), `RotateReviewer`, **`RotateCoordinator`**, unvoted `CancelMilestone`, and `PruneClosed`. |
| [Reimbursements](../contracts/reimbursements/reimbursements.gno) | `gno.land/r/.../shared_budget/reimbursements/v4` | Multi-lane `avl.Tree` dual-control realm. Clerk submits, separate Finance Officer decides (blocked as recipient at submission and decision time even after rotation), `CancelExpense`, `RotateRoles`, and `PruneClosed`. |
| [Optimistic](../contracts/optimistic/optimistic.gno) | `gno.land/r/.../shared_budget/optimistic/v4` | Multi-lane `avl.Tree` challenge-veto & emergency reserve realm. Blocks proposer self-proposals (`recipient != proposer`), enforces minimum 2-block challenge window and 2-block settlement buffer, Guardian `Veto`, permissionless `Settle`, `CancelProposal`, `RotateGuardian`, **`RotateProposer`**, and `PruneClosed`. |
| [Custom Policy](../examples/custom_policy/custom_policy.gno) | `gno.land/r/.../shared_budget/custom_policy/v1` | Minimal AVL-backed reference policy realm with deployment-derived `realmPath` (zero hardcoded path checks). |
| [DAO Sponsor](../examples/dao_sponsor/dao_sponsor.gno) | `gno.land/r/.../shared_budget/dao_sponsor/v1` | Reference DAO realm demonstrating realm-to-realm program creation, policy configuration, `OpenFromBanker`/`FundFromBanker` native coin deposits, coordinator rotation, and claim withdrawal. |

---

## Governance, Permissions & Interrealm Security

1. **Deployment-derived realm identity.** Every realm captures `unsafe.CurrentRealm().PkgPath()` at init rather than hardcoding a namespace string, making every contract directly forkable and deployable under any address or namespace.
2. **EOA + DAO / Realm composability.** Administrative and policy actions bind callers via `cur.IsCurrent()` + `cur.Previous().Address()` rather than rejecting non-user calls. Native coin deposits from DAO realms use `OpenFromBanker` / `FundFromBanker` guarded by `banker.IsCanonical(fromBanker)`.
3. **2-Step Sponsor Transfer & Timelocked Governance.** Sponsors transfer control safely via `ProposeSponsorTransfer` → `AcceptSponsorTransfer` (which clears any queued governance proposals). When `govDelay > 0`, reserve-floor changes and active lane cap adjustments must be queued (`QueueReserveFloor` / `QueuePolicyCaps`) and executed only after `height >= eta` (and may be canceled by the sponsor before execution).
4. **True Multi-Lane Reuse.** `Reserve`, `Approve`, `Reject`, and `Cancel` take an explicit `lane string`, and Treasury authenticates `(cur.Previous().PkgPath(), cur.Previous().Address())` against that lane's pinned policy. A single deployed policy realm (e.g., `maintenance/v4` or `optimistic/v4`) can power multiple distinct lanes with independent caps and committees inside the same program.
5. **Storage reclamation (`PruneClosed`).** The Treasury and three policy realms expose `PruneClosed` to clear settled records from their AVL trees after a program closes and all claims are withdrawn. Final ledger summaries remain readable.

---

## Ledger Conservation & 4-Guardrail Spend Solver (`budget/v3`)

Every program maintains a 5-state `budget.Ledger` checked by `AssertConserved()`:

$$\text{Funded} = \text{Available} + \text{Reserved} + \text{Claimable} + \text{Paid}$$

- Per-asset `outstanding` is tracked in an `avl.Tree` and verified against bank or GRC20 custody via `GetTreasuryAssetBalance(asset)` (and `GetTreasuryBalance()` for `ugnot`).
- `budget.EvaluateSpend` exposes all four guardrails (`ItemRoom`, `PeriodRoom`, `Available`, `PoolRoom`), computing `MaxAllowed = min(ItemRoom, PeriodRoom, PoolRoom)` and deterministic `BindingConstraint` (`item_cap` → `period_cap` → `shared_balance` → `reserve_floor`).
- On `FinalizeClose`, `ClosedPeriod` freezes at the effective issuance cutoff (`min(height, issueClosedHeight/issueEnd)`) so delayed finalization never drifts into future empty periods.

---

## Verification Matrix

| Check | Command | Coverage |
| --- | --- | --- |
| Static lint | `gno -C contracts lint ./...` | All 7 Gno modules (`budget`, `treasury`, `maintenance`, `reimbursements`, `optimistic`, `examples/custom_policy`, `examples/dao_sponsor`). |
| Pure Gno unit tests | `gno -C contracts test -v ./...` | Ledger conservation, spend limits, policy registration and decisions, role rotation, DAO sponsorship and pruning. |
| Full local chain integration | `python -B test_local.py "$GNOROOT"` | Signed transactions on an isolated Gno v1.8.0 node. The local pruning fixture freed **67,531 bytes** and refunded **6.7531 GNOT** across Treasury, Maintenance, Reimbursements and Optimistic. |
| Web typecheck, unit, build and E2E | `npm run typecheck && npm test && npm run build && npm run test:e2e` | Workspace reads, spending checks, receipt decoding, wallet actions, and browser walkthroughs. |
| Public release smoke | `node scripts/verify-public-release.mjs` | Onyx package and spending checks, v3 and v4 app reads, top-up and payout receipts, and anonymous video access. |

On a clean checkout, `npm run typecheck` runs `next typegen` to generate the Next.js route types before running `tsc --noEmit`.
