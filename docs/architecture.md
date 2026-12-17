# Earmarked architecture (release 6)

Earmarked is a multi-policy treasury protocol for Gno.land, built for the treasury rules in the draft Gno.land Constitution. One Treasury realm (`treasury/v6`) holds native coins (`ugnot` or bank denoms) or origin-verified **GRC20 tokens** (`gno.land/p/nt/grc20/v0`, including tokens listed in `gno.land/r/nt/grc20reg/v0`) across isolated programs. Each program has a **general bucket**, up to **8 pinned policy lanes** (each with its own **earmark bucket**, spending caps, and policy realm), a **reserve floor** protecting the general bucket, timelocked governance, instant lane freezes, partial approvals, and share-based pro-rata donor redemptions. Release 6 adds plain-transfer deposit addresses (`deposit/v6`), an open micro-grants policy (`open_grants/v6`), `RegisterFromRegistry`, and the gnoweb donor page fix.

Release 6 is live on Gno.land mainnet (`gnoland-1`, packages since 16 December 2026, five showcase funds since 17 December; [mainnet record](MAINNET.md)) and on Onyx (`onyx-1`, deployed 7 December 2026 between blocks 1,690,052 and 1,693,399, reusing `budget/v4` from block 1,670,512) under deployer and namespace `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/...`. Release 5 (`.../v5`, blocks 1,670,512 to 1,670,597, pinned to commit [`10b6968`](https://github.com/astrorehan/earmarked/tree/10b6968f163b8ab71c4b3b2bb07610c9202da6fe)) stays live beside it as a fallback. Earlier releases (v1–v4) remain live on Onyx under `gno.land/{p,r}/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/...`. [Onyx deployments and evidence](ONYX.md)

- **Source verification:** `node scripts/verify-release-hashes.mjs` checks all 15 release 6 `.gno` source files in the current checkout (plus the pinned v3, v4, and v5 git snapshots) against their recorded LF-normalized SHA-256 hashes; with `--onyx` and `--mainnet` it also reads every file back from the live Onyx and mainnet deployments (`vm/qfile`) and compares them. The treasury, policy, stipends and deposit code on mainnet is byte-identical to Onyx release 6; only `budget/v4/presentation.gno` changed to pass mainnet's type check (renaming `cap` to `limit`, hoisting two named segment types and adding an `svgText` helper for the budget bar); the script pins the Onyx copy to commit `6bc045a`. `gnomod.toml` is left out because the chain rewrites it. See [Release 6 source verification](ONYX.md#release-6-source-verification-lf-sha-256).

---

## Package dependency graph (release 6)

```mermaid
flowchart LR
    DAO["examples/dao_sponsor/v6<br/>DAO Realm Sponsor"] -->|"cross(cur) + canonical banker"| T["treasury/v6<br/>Buckets · Freeze · Timelock · Redeem · AVL"]
    D["deposit/v6<br/>Deposit Addresses (cur.Sub)"] -->|"cross(sub) + canonical banker"| T
    M["maintenance/v6<br/>M-of-N Quorum"] -->|"cross(cur)"| T
    R["reimbursements/v6<br/>Dual-Control + DecidePartial"] -->|"cross(cur)"| T
    E["escalation/v6<br/>3-Tier Approval Matrix"] -->|"cross(cur)"| T
    O["optimistic/v6<br/>Challenge-Veto"] -->|"cross(cur)"| T
    OG["open_grants/v6<br/>Open Micro-Grants"] -->|"cross(cur)"| T
    X["examples/custom_policy/v6<br/>Custom Micro-Grants"] -.->|"cross(cur)"| T
    T --> B["budget/v4 (Pure SDK)"]
    D --> B
    M --> B
    R --> B
    E --> B
    O --> B
    OG --> B
    X -.-> B
    T --> GRC["p/nt/grc20/v0"]
    T --> REG["r/nt/grc20reg/v0"]
    T --> USR["r/sys/users"]
    T --> AVL["p/nt/avl/v0"]
    B --> SVG["p/nt/svg/v0"]
    T --> TXL["p/moul/txlink/v0"]
    T --> MDA["p/nt/mdalert/v0"]
```

All external dependencies (`p/nt/avl/v0`, `p/nt/grc20/v0`, `r/nt/grc20reg/v0`, `p/nt/svg/v0`, `p/nt/ufmt/v0`, `p/nt/mdalert/v0`, `p/moul/txlink/v0`, `r/sys/users`) ship in Gno v1.8.0 and are live on Onyx (`onyx-1`) and on mainnet (`gnoland-1`).

| Module | Release 6 path (`g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6`) | Responsibility |
| --- | --- | --- |
| [Budget](../contracts/budget/budget.gno) | `gno.land/p/.../earmarked/budget/v4` | Pure, stateless SDK (reused unchanged from release 5): 5-state `Ledger` (with `Fund`, `Reserve`, `Approve`, `Release`, `RefundAvailable`, `Pay`, `Refund`, `Lapse`, `Absorb`, `AssertConserved`), checked `int64` arithmetic + 128-bit `MulDiv`, earmark-aware `EvaluateSpend`, asset/lane/memo/address validation, `shared-budget/v1` SHA-256 `EvidenceCommitment`, and `gnoweb` SVG renderers (`AllocationBarSVG`, `EarmarkBarSVG`, `CapMeterSVG`). |
| [Treasury](../contracts/treasury/treasury.gno) | `gno.land/r/.../earmarked/treasury/v6` | Multi-asset `avl.Tree` vault. General + per-lane earmark buckets, earmark-first `Reserve`, `ApprovePartial`, origin-bound `RegisterToken` and registry-backed `RegisterFromRegistry`, DAO banker funding (`OpenFromBanker`/`FundFromBanker`), instant `FreezeLane` / timelocked unfreeze, irreversible `RetirePolicy`, timelocked `QueueAddPolicy` / `QueuePolicyCaps` / `QueueReserveFloor`, 2-step sponsor transfer, pro-rata `Redeem` + exit windows, `PruneClosed`, and working donor/earmark/check gnoweb views. |
| [Deposit](../contracts/deposit/deposit.gno) | `gno.land/r/.../earmarked/deposit/v6` | Plain-transfer deposit addresses via `cur.Sub()`. One deterministic address per `(fund, earmark, refundTo)` for native-coin funds: permissionless `Sweep` into `treasury/v6` (or back to `refundTo` when closed/retired), `Return` for pro-rata refunds, and `Rescue` for stray bank denoms. |
| [Maintenance](../contracts/maintenance/maintenance.gno) | `gno.land/r/.../earmarked/maintenance/v6` | Multi-lane M-of-N quorum (2–7 distinct reviewers), self-review blocking, deadlock auto-release + permissionless `ResolveDeadlock`, seat-preserving `RotateReviewer`, `RotateCoordinator`, unvoted `CancelMilestone`, and `PruneClosed`. |
| [Reimbursements](../contracts/reimbursements/reimbursements.gno) | `gno.land/r/.../earmarked/reimbursements/v6` | Multi-lane dual-control expenses. Records `SubmittedBy` on each expense so the finance approver can be neither the recipient nor the submitter (re-checked at decision time even after `RotateRoles`). Adds `DecidePartial` with a mandatory reason; v6 gnoweb pages name the roles "submitter" and "finance approver". |
| [Escalation](../contracts/escalation/escalation.gno) | `gno.land/r/.../earmarked/escalation/v6` | Multi-lane three-tier approval matrix (Petty / Standard / Major) selected by cumulative period exposure per recipient (anti-splitting), with `Review`, `ReviewPartial`, `Cancel`, `ResolveDeadlock`, `RotateRoles` (replaces people but keeps the reviewer count and quorum, so open votes keep their meaning), timelocked `QueueLimits` (void after a sponsor transfer), `GetExposure`, and `PruneClosed`. Each request records who submitted it and who cast the finance vote, so nobody approves their own request or votes twice, even after a rotation. |
| [Optimistic](../contracts/optimistic/optimistic.gno) | `gno.land/r/.../earmarked/optimistic/v6` | Multi-lane challenge-veto & fast lane. Blocks proposer self-proposals, enforces ≥2-block challenge window + ≥2-block settlement buffer, Guardian `Veto`, permissionless `Settle`, `CancelProposal`, `RotateGuardian`, `RotateProposer`, and `PruneClosed`. |
| [Open Grants](../contracts/open_grants/open_grants.gno) | `gno.land/r/.../earmarked/open_grants/v6` | Multi-lane open micro-grants policy. Anyone applies (`Apply`) for a grant paid to their own address; a 1–7 reviewer committee decides by quorum (`Approve`, `ApprovePartial` taking the smallest agreed amount, `Reject`), with no self-review, one open application per applicant per lane, bounded concurrent open applications, and auto-expiry of overdue holds on new applications. |
| [Custom Policy](../examples/custom_policy/custom_policy.gno) | `gno.land/r/.../earmarked/custom_policy/v6` | Minimal single-approver micro-grants policy with deployment-derived `realmPath` plugging into `treasury/v6`. |
| [DAO Sponsor](../examples/dao_sponsor/dao_sponsor.gno) | `gno.land/r/.../earmarked/dao_sponsor/v6` | Reference DAO realm demonstrating realm-to-realm program creation, `OpenFromBanker`/`FundFromBanker`, coordinator rotation, claim `Withdraw`, and pro-rata `Redeem`. |

---

## Buckets & per-bucket ledgers

Every program owns one **general bucket** (`earmark == ""`) plus one **earmark bucket per lane** (created when the lane is appended in `AddPolicy` or `ExecuteAddPolicy`).

```go
type bucket struct {
	ledger     budget.Ledger
	stakes     *avl.Tree // donor address -> donorStake{epoch, contributed}; older epochs count as zero
	live       int64     // sum of live contributions in the current epoch
	liveDonors int       // donors with a live stake in the current epoch
	epoch      int64     // bumped when a deposit arrives after all of the bucket's money was spent
	redeemed   *avl.Tree // donor address -> cumulative redeemed (int64)
	donors     *avl.Tree // donor address -> struct{}{}; all addresses that ever contributed or redeemed
	refunded   int64     // cumulative amount paid back through Redeem
	lapsed     int64     // earmark only: amount lapsed into the general bucket
	refundPool int64     // set at FinalizeClose: free balance left for closed redemption
	refundLive int64     // set at FinalizeClose: live contributions entitled to refundPool
}
```

**Contribution-weighted shares.** A bucket's money still at stake is `B = Available + Reserved`; approved and paid money is already committed and does not count. Every deposit adds exactly its amount to the donor's live contribution `c` and to the bucket's `live` total, so a donor's share is `c / live` (`ShareBps = MulDiv(c, 10000, live)`) and every donor in a bucket gets the same percentage of their money back. `B <= live` and `live <= Funded` hold after every operation (`bucket.assertConserved`), so nobody is ever paid more than they put in and `live` cannot overflow.

**Epochs.** If every unit of a bucket has been spent (`B == 0`) while contributions are still live, nothing is left behind those stakes. The next deposit starts a new epoch: the old stakes count as zero and the new money starts a fresh round.

**Pooled leftovers (deliberate trade-off).** Stakes are contribution-weighted. While a bucket still holds money (`Available + Reserved > 0`), any new deposit joins the same pool, so leftovers on refund are shared by contribution across all live donors, including contributions already spent. Only a fully spent bucket (`backing == 0`) starts a fresh epoch. As a consequence, topping up a mostly-spent bucket dilutes the new donor, and a tiny top-up before an `Approve` keeps the old pool alive. The web app shows the bucket's backing ratio and a refund preview before every deposit so donors see this upfront. We chose contribution-weighted pooling over vault-style share-price accounting because it keeps per-bucket state O(1), enforces exact integer conservation with no share-price overflow, and lets stakes read as plain contributions. It is a real trade-off: clarity and overflow-free conservation in exchange for pooled dilution on partial top-ups.

**`BucketView.Redeemable` and rounding dust.** `BucketView.Redeemable` is a bucket-level flag meaning the redemption window is open and the bucket has free money (`refundPool > 0` when closed, or `Reserved == 0 && Available > 0` during a retired or exit-window early exit). An individual donor may still compute `0` if their share rounds down (which early `Redeem` refuses with `nothing to redeem right now`). Any rounding dust stays in the bucket and is paid out cleanly at `FinalizeClose`, where decrementing `refundPool` and `refundLive` gives the last redeemer the exact remainder.

**Lapses.** Money that lapses from an earmark into the general bucket is recorded as a 1:1 sponsor contribution to general (with the same epoch rule as a deposit), so nobody who funds general just before a lapse can capture it. Because `B <= live`, an earmark with no live contributions holds no money, so lapses are a defensive path.

### Ledger transitions and on-chain conservation

Each bucket maintains its own 5-state `budget.Ledger`:

$$\text{Funded} = \text{Available} + \text{Reserved} + \text{Claimable} + \text{Paid}$$

- `Fund(x)`: `Funded += x; Available += x` (and updates donor's `contributed`, `donors`, `live`).
- `Reserve(x)`: `Available -= x; Reserved += x`.
- `Approve(x)`: `Reserved -= x; Claimable += x`.
- `Release(x)`: `Reserved -= x; Available += x`.
- `RefundAvailable()`: `Claimable += Available; Available = 0` (at `FinalizeClose`).
- `Pay(x)`: `Claimable -= x; Paid += x` (item `Withdraw` and closed-program `Redeem`).
- `Refund(x)`: `Available -= x; Paid += x` (early `Redeem` on a retired lane or during an exit window).
- `Lapse(x)` + `Absorb(x)`: moves `x` from an earmark bucket with no live contributions left (`Reserved -= x; Funded -= x`) into the general bucket (`Funded += x; Available += x`), keeping every bucket and the aggregate conserved.

The program's aggregate ledger (`ProgramView.Balance`) is **never stored separately**—it is computed on demand as the field-wise sum of `general` plus all lane earmark buckets (`aggregateLedger()`).

**Where conservation is asserted:** Every ledger-mutating entry point in `contracts/treasury` (`Open`, `OpenFromBanker`, `OpenToken`, `Fund`, `FundFromBanker`, `FundToken`, `Reserve`, `Approve`, `ApprovePartial`, `Reject`, `Cancel`, `Expire`, `FinalizeClose`, `Withdraw`, `Redeem`) ends by calling `p.assertConserved()`, which invokes `AssertConserved()` on the general bucket, on every lane's earmark bucket, and on the computed aggregate ledger. Separately, Treasury maintains an `outstanding` `avl.Tree` keyed by asset (+funding, −withdrawals and redemptions), comparable against physical bank or GRC20 custody via `GetTreasuryAssetBalance(asset)` (`GetTreasuryBalance()` for `ugnot`).

### Funding

- `Open`, `OpenFromBanker`, and `OpenToken` deposit into the **general bucket** as the sponsor's contribution and transition the program from `Draft` to `Active` (requiring at least one lane and all draft lanes registered).
- `Fund(cur, programID, earmark)`, `FundFromBanker(..., earmark, ...)`, and `FundToken(..., earmark, ...)` require an `Active` program. Passing `earmark == ""` funds the general bucket; passing a lane name funds that lane's earmark bucket, provided the lane exists, is not retired, and has no queued cap change (`this team has a queued limit change; deposit after it is applied or canceled`). General-fund deposits are unaffected by queued cap changes, and a lane added late does not need to be registered yet to accept earmarked funds. On release 6, plain bank transfers to `deposit/v6` addresses enter through `FundFromBanker` once swept.

---

## Spend routing & `EvaluateSpend`

When a policy calls `Reserve(cur, programID, lane, recipient, amount, deadline, memo)`, Treasury checks:
1. Caller authentication (`cur.Previous().PkgPath()` and `Address()` match the lane's pinned, registered policy).
2. Program status is `Active`, lane is not retired (`lane is retired`), lane is not frozen (`lane is frozen`), and lane has no queued cap change (`lane is in its exit window` before ETA; `lane has a ready limit change; execute or cancel it first` at or after ETA).
3. Valid recipient (cannot be the treasury address), positive amount, valid deadline (`height < deadline <= height + maxHold`), valid memo (≤ 80 printable UTF-8 bytes without `|[]<>`).
4. `budget.EvaluateSpend`:

```
Available   = earmarkAvailable + generalAvailable
EarmarkRoom = earmarkAvailable
GeneralRoom = generalAvailable                          if canBreachFloor
            = max(0, generalAvailable - reserveFloor)   otherwise
PoolRoom    = EarmarkRoom + GeneralRoom
ItemRoom    = itemCap
PeriodRoom  = max(0, periodCap - periodUsed)
MaxAllowed  = min(ItemRoom, PeriodRoom, PoolRoom)
```

- **Reserve floor scope:** The reserve floor protects the **general bucket only**. Earmarked funds are never counted as part of the reserve floor and are always spendable by their own lane.
- **Binding constraint precedence** (when `amount > MaxAllowed`):
  1. `item_cap` (`item cap exceeded`)
  2. `period_cap` (`period cap exceeded`)
  3. `reserve_floor` (`reserve floor exceeded`), when `amount <= Available`
  4. `earmarked_elsewhere` (`funds are earmarked for another lane`), when `amount - Available <= ElsewhereEarmarked`
  5. `shared_balance` (`shared balance exceeded`), otherwise.
- **`CheckSpend` preflight:** Runs the same `EvaluateSpend` logic and additionally returns `Allowed = false, MaxAllowed = 0, Shortfall = amount` with `BindingConstraint` set to `lane_retired`, `lane_frozen` or `exit_window` (checked in that order) when the lane is retired, frozen, or has a queued cap change (`pendingCaps.eta > 0`, both before ETA and once ready, until executed or canceled).
- **Earmark-first split:** On a passing reservation, Treasury takes `fromEarmark = min(amount, lane.earmark.Available)` from the lane's earmark bucket and `fromGeneral = amount - fromEarmark` from the general bucket. Both split amounts are recorded on the reservation. `Reserve` returns `(itemID, laneSpendable)`.

### Partial approvals, release, and lapse

- **`ApprovePartial(cur, programID, lane, itemID, amount, note)`:** Requires `0 < amount <= reserved amount`, lane not frozen, and a non-empty `note` (passing `RequireMemo`) whenever `amount < reserved amount`. The approved amount consumes the earmark slice first (`approvedEarmark = min(amount, fromEarmark)`, `approvedGeneral = amount - approvedEarmark`). The unapproved remainder of each slice is released immediately, period usage for `item.period` is reduced by the released amount, `Requested` preserves the original ask, and `Amount` / `FromEarmark` / `FromGeneral` / `Note` record the approved decision.
- **Release & lapse:** Releasing reserved funds (`Reject`, `Cancel`, `Expire`, or the unused part of `ApprovePartial`) returns each slice to its originating bucket. Early exits need the earmark to have nothing on hold, and no new hold can start during an exit window, so an earmark always has live contributions while it has money reserved, and a released slice simply returns to its donors. The **lapse** path (`Lapse` + `Absorb` into general, recording a 1:1 sponsor contribution, incrementing `bucket.lapsed` and emitting `EarmarkLapsed`) only runs if an earmark has no live contributions, and is kept as a defensive path.

---

## Policy interface & interrealm security

1. **Deployment-derived realm identity.** Every realm captures its own path with `unsafe.CurrentRealm().PkgPath()` at init. The two release 6 helper realms, `deposit/v6` and `open_grants/v6`, name the one treasury they serve as a constant (`treasury/v6`), because each release pairs with exactly one treasury.
2. **Multi-lane reuse.** Every policy-to-treasury call (`RegisterPolicy`, `Reserve`, `Approve`, `ApprovePartial`, `Reject`, `Cancel`) takes an explicit `lane string`, authenticated against `(cur.Previous().PkgPath(), cur.Previous().Address())`. Policy realms key per-lane state by `budget.PolicyLaneKey(programID, lane)`, so one deployed policy realm can serve multiple lanes in the same program.
3. **EOA + DAO realm composability.** Callers are authenticated via `cur.IsCurrent()` + `cur.Previous().Address()`. Native deposits from DAO realms use `OpenFromBanker` / `FundFromBanker`, guarded by `banker.IsCanonical(fromBanker)`.
4. **Origin-bound and registry-backed GRC20 registration.** `RegisterToken(cur, key, token)` requires the calling realm's origin package path to match the unforgeable origin realm prefix in `token.ID()` (`<pkgPath>.<symbol>.<seqid>` set by `grc20.NewToken`), and requires `key == TokenKey(token)` (`"t"` + the first 24 hex characters of `sha256(token.ID())`). In `treasury/v6`, `RegisterFromRegistry(cur, regKey)` lets anyone bind a token listed in `gno.land/r/nt/grc20reg/v0` (for example, `gno.land/r/gnoland/wugnot.wugnot`) under its canonical `TokenKey(token)` and returns that key (idempotent). Because `grc20reg` only accepts a token from its creating realm and keys derive from `token.ID()`, nobody can squat a popular name for a look-alike token.
5. **Reserved lane names.** `budget.RequireLaneName` reserves `refund`, `period`, `check`, `donor`, `earmark`, `general`, and `page` so lane slugs cannot collide with gnoweb routes.
6. **Evidence commitments.** Salted SHA-256 `proofDigest` (`32-byte nonce || file bytes`, computed client-side) is bound on-chain to `SHA-256("shared-budget/v1\n<programID>\n<lane>\n<itemID>\n<proofDigest>\n")`.

---

## Governance, timelocks, freeze, and lane lifecycle

### Timelocked governance (`govDelay`)

When `govDelay == 0`, queued actions apply immediately; when `govDelay > 0`, they schedule at `eta = height + govDelay` and can be executed by **anyone** once `height >= eta` or canceled by the sponsor beforehand:

- **Reserve floor:** `QueueReserveFloor` → `ExecuteReserveFloor` / `CancelPendingReserveFloor` (`UpdateReserveFloor` is also kept for `govDelay == 0`).
- **Policy caps (with exit window):** `QueuePolicyCaps` → `ExecutePolicyCaps` / `CancelPendingPolicyCaps`.
  - Queuing needs nothing on hold in the lane's earmark (`open holds on this team's earmark must finish before a cap change`). On a busy lane, the sponsor can `FreezeLane` first and let the holds finish.
  - While `status == Active && pendingCaps.eta > 0`, the lane is paused until `ExecutePolicyCaps` (anyone, once `height >= eta`) or `CancelPendingPolicyCaps` runs.
  - During the pause, `Reserve` panics (`lane is in its exit window` before ETA, `lane has a ready limit change; execute or cancel it first` after), earmarked deposits panic (`this team has a queued limit change; deposit after it is applied or canceled`), `CheckSpend` reports `exit_window`, and donors with a live stake can `Redeem` while `Reserved == 0`. General deposits stay open.
  - The pause outlasts ETA so an unexecuted change cannot stay armed under old caps and catch new donors without an exit window. Keepers matter here: the lane stays paused until someone executes the change or the sponsor cancels it.
- **Late lane addition:** `QueueAddPolicy` → `ExecuteAddPolicy` / `CancelPendingPolicy` (while `Active`; `len(policies) + len(pendingPolicies) <= 8`). Once added, the pinned policy realm calls `RegisterPolicy` (allowed in both `Draft` and `Active`). The lane cannot reserve until registered.
- **Unfreezing a lane:** `QueueUnfreezeLane` → `ExecuteUnfreezeLane` (valid while `Active` or `IssuanceClosed`).
- **Two-step sponsor transfer:** `ProposeSponsorTransfer` → `AcceptSponsorTransfer`. Both `AcceptSponsorTransfer` and `CloseIssuance` clear all pending floor changes, cap changes, pending policy additions, and pending unfreezes.

### Instant freeze & irreversible retirement

| Action | Caller & state | Effect |
| --- | --- | --- |
| `FreezeLane` | Sponsor; `Active` or `IssuanceClosed` | Immediate; clears any pending unfreeze. Blocks `Reserve`, `Approve`, `ApprovePartial`. Allows `Reject`, `Cancel`, `Expire`, `Withdraw`, and `Redeem`. |
| `QueueUnfreezeLane` / `ExecuteUnfreezeLane` | Sponsor queues; anyone executes at `height >= eta` | Restores `Reserve`, `Approve`, and `ApprovePartial` after `govDelay`. |
| `RetirePolicy` | Sponsor; `Active` or `IssuanceClosed` | Immediate and irreversible; clears pending cap changes. Blocks new `Reserve` and earmarked funding. Pending items can still be decided (`Approve`, `ApprovePartial`, `Reject`, `Cancel`, `Expire`), claims withdrawn, and earmark donors may `Redeem` once the earmark has nothing on hold. Still counts toward the 8-lane limit. |

**Invariant:** An approved claim can **always** be withdrawn by its recipient (`Withdraw`), regardless of whether the lane is frozen or retired or whether the program is closed.

---

## Close, pro-rata `Redeem`, and pruning

### `FinalizeClose`

Preconditions: `status == IssuanceClosed` (via `CloseIssuance` or `height >= issueEnd`) and `activeCount == 0`. Anyone can call it:

1. Any earmark bucket with `Available > 0 && live == 0` lapses its free balance into the general bucket (`Reserve` → `Lapse` + `Absorb`, recording `lapsed` and emitting `EarmarkLapsed`). This is defensive: `B <= live` means such a bucket holds no money.
2. If the general bucket ends up with `Available > 0 && live == 0`, Treasury records a 1:1 contribution for `p.sponsor` so `Redeem` handles it uniformly (also defensive).
3. For every bucket (general and each lane earmark), Treasury snapshots `refundPool = ledger.Available` and `refundLive = live`, moves `Available → Claimable` (`RefundAvailable()`), freezes `ClosedPeriod` at the issuance cutoff, sets `status = Closed`, clears pending governance, and asserts conservation.

There is **no `refund/0` claim** in `treasury/v5` or `treasury/v6`. `Withdraw(..., "refund", 0)` panics with `use Redeem for refunds`, and `GetClaim(programID, "refund", 0)` returns an empty `ClaimView{}`.

### `Redeem(cur, programID, earmark) int64`

A donor (EOA or DAO realm) calls `Redeem` with `earmark == ""` for the general bucket or a lane name for that lane's earmark bucket.

| Situation (`reason`) | Eligible bucket | Payout formula | Ledger & state update |
| --- | --- | --- | --- |
| Program `Closed` (`"closed"`) | General or any lane earmark | `amount = budget.MulDiv(c, refundPool, refundLive)` | `refundPool -= amount`; `refundLive -= c`; `ledger.Pay(amount)` |
| Lane retired, program not closed (`"retired"`) | That lane's earmark, only while `Reserved == 0` | `amount = MulDiv(c, Available, live)` | `ledger.Refund(amount)`; the whole stake is removed |
| Queued cap change while `Active`: `pendingCaps.eta > 0` (`"exit_window"`) | That lane's earmark, only while `Reserved == 0` | same as retired | same as retired |

Where `c` is the caller's live contribution (`> 0`). Before closing, a donor can only exit when the bucket has nothing on hold (`open holds must finish before an early exit`). With nothing reserved, `B == Available`, so an early exit pays the same percentage every other donor would get; rounding down leaves any dust with the donors who stay, and `B <= live` still holds afterwards. An early exit is all-or-nothing: the donor's whole stake is removed. An early exit that would pay 0 is refused (`nothing to redeem right now`) so a donor never gives up a stake for nothing. After closing, an empty refund pool is refused (`no funds left to redeem`); otherwise the stake is settled at its pro-rata share, which can round down to 0 for a dust-sized stake. `budget.MulDiv` computes `floor(a * b / c)` with a 128-bit intermediate (`math/bits.Mul64` / `bits.Div64`), preventing `int64` multiplication overflow. In the `"closed"` case, decrementing both `refundPool` and `refundLive` after each redemption guarantees that the last redeemer computes `MulDiv(c, remainingPool, c) == remainingPool`—receiving the exact remainder with zero dust left behind.

After computing `amount`, Treasury removes the donor's stake, adds `amount` to `redeemed[caller]` and `refunded`, decrements `outstanding[asset]`, asserts conservation, pays out via bank or GRC20, and emits `Redeemed`. A donor who exits early may fund again later, starting a fresh live stake.

### Storage reclamation (`PruneClosed`)

`canPrune()` requires `status == Closed && unpaidClaims == 0 && activeCount == 0 && !pruned`. Unredeemed donor refund pools do **not** block pruning (`unpaidClaims` tracks only unwithdrawn approved item claims). `PruneClosed` deletes per-lane `items` and `usage` AVL trees (and each policy realm's own item/filed AVL trees) to refund storage deposits, while preserving every bucket's ledger, live contributions, and refund pools so donors can still `Redeem` after pruning.

---

## Deposit addresses (`deposit/v6`)

`deposit/v6` gives every `(fund, bucket, refund address)` its own native-coin deposit address using Gno's `cur.Sub()`. It holds no funds of its own and has no admin: coins can only move into the named fund and bucket, or to `refundTo`.

- **Deterministic derivation:** `Subpath(programID, earmark, refundTo)` formats `<programID>/general/<refundTo>` (when `earmark == ""`) or `<programID>/<lane>.lane/<refundTo>` (lane names cannot contain `.`, so the two forms never collide). The address is `chain.DerivePkgSubAddr(realmPath, subpath)`, computable off-chain (`lib/deposit.ts`) and verified on-chain by `DepositAddress`. `refundTo` must be a valid `g1` address outside `deposit/v6` and `treasury/v6`. Native bank coins only; GRC20 funds use `FundToken`.
- **`Sweep(cur, programID, earmark, refundTo)` (permissionless):** inspects the bucket's state and never accepts attached coins on the call itself:
  - **`fund`** (active fund, valid non-retired lane with no queued cap change): calls `treasury.FundFromBanker(cross(sub), ...)` so the deposit address is recorded as that bucket's donor and emits `DepositSwept`.
  - **`wait`** (draft fund, or lane with a queued cap change): panics and leaves the coins in place until the fund opens or the change finishes.
  - **`refund`** (issuance closed, closed fund, missing earmark, or retired lane): forwards the waiting coins straight to `refundTo` and emits `DepositRefunded`, so nothing can be stranded.
- **`Return(cur, programID, earmark, refundTo)`:** calls `treasury.Redeem(cross(sub), programID, earmark)` and sends the address's balance to `refundTo`, emitting `DepositReturned`. Anyone may call it once the fund is closed or the team is retired; during an active team's cap-change exit window, only `refundTo` may trigger an early exit.
- **`Rescue(cur, programID, earmark, refundTo, denom)` (permissionless):** forwards any wrong native bank coin sent by mistake to `refundTo` (refuses the fund's own asset and GRC20 keys) and emits `DepositRescued`.

---

## Open grants policy (`open_grants/v6`)

`open_grants/v6` is a policy realm where any Gno.land address can apply for a micro-grant paid to its own address, reviewed by a committee of 1 to 7 distinct reviewers (`1 <= quorum <= len(reviewers)`).

- **Bounded intake (`Configure` & `Apply`):** the sponsor sets `reviewersCSV`, `quorum`, `maxOpen` (1–50 concurrent open applications), and `maxHoldBlocks` (1 to the fund's `MaxHoldBlocks`). Each applicant may hold at most **one open application per lane** (`openBy`). Before checking the open-application cap, `Apply` runs `refreshOpen` and expires any overdue holds via `treasury.Expire`, so stale applications never block new ones. Treasury still enforces the lane's item cap, period cap, other teams' earmarks, and the reserve floor.
- **No self-review:** `caller == item.applicant` panics on vote, and `Apply` panics if an applicant on the committee leaves fewer than `quorum` eligible reviewers.
- **Quorum & partial approval:** reviewers call `Approve` (full request), `ApprovePartial(cur, programID, lane, itemID, evidence, amount, reason)` (mandatory reason when below the requested amount), or `Reject` (optional reason). Votes stay bound to their signer and seat across `RotateReviewer`. Once approvals reach `quorum`, the granted amount is the **smallest** amount an approving reviewer agreed to (with that reviewer's reason), calling `treasury.Approve` or `treasury.ApprovePartial` and releasing any unused hold. Rejections reaching quorum reject immediately; impossible splits auto-release on vote or via permissionless `ResolveDeadlock`.
- **Lifecycle:** applicants may call `CancelApplication` before any vote; anyone may expire overdue holds (`treasury.Expire`) or resolve deadlocks; the sponsor manages `RotateReviewer` and `PruneClosed`.

---

## Approval matrix policy (`escalation/v6`)

`escalation/v6` puts three approval tiers on a single lane and selects the tier by **cumulative period exposure** for the same recipient:

$$\text{exposure} = \text{amount} + \text{filed}[\text{period}][\text{recipient}]$$

`filed` sums earlier requests for the same recipient in the current program period, subtracting requests rejected or canceled by the policy. Expired holds stay counted (conservative anti-splitting).

| Tier | Exposure | Required approval | Partial approval (`ReviewPartial`) |
| --- | --- | --- | --- |
| **1 · Petty** | `<= PettyLimit` | `PettyApprover` | `PettyApprover` calls `ApprovePartial` immediately |
| **2 · Standard** | `<= StandardLimit` | `FinanceOfficer` | `FinanceOfficer` calls `ApprovePartial` immediately |
| **3 · Major** | `> StandardLimit` | `FinanceOfficer` **and** M-of-N `Reviewers` quorum (2–7 distinct seats) | `FinanceOfficer` records partial amount + reason; `ApprovePartial` executes when reviewer quorum completes |

Key rules:
- **Separation of duties:** `Requester` cannot be `PettyApprover`, `FinanceOfficer`, or any reviewer; `PettyApprover != FinanceOfficer`; `FinanceOfficer` cannot be a reviewer. At submission and review time, the recipient cannot be the `PettyApprover` (Tier 1) or `FinanceOfficer` (Tiers 2–3), and in Tier 3 a reviewer equal to the recipient is ineligible and submission panics if too few eligible reviewers remain for quorum.
- **Rejection & deadlock:** Tier 3 rejects immediately if `FinanceOfficer` rejects or reviewer rejections reach quorum; impossible splits auto-release or can be cleared permissionlessly via `ResolveDeadlock`.
- **Timelocked limits:** `QueueLimits` / `ExecuteLimits` / `CancelPendingLimits` follow the program's `GovDelay`. Existing requests keep the tier assigned at submission.

---

## View structs & gnoweb routes

The web app decodes `vm/qeval` struct responses positionally. Releases 5 and 6 preserve every v4 field in its exact v4 position and append new fields at the end:

- `budget.SpendCheck`: appends `EarmarkRoom`, `GeneralRoom`, `ElsewhereEarmarked` after `PoolRoom`.
- `treasury.ProgramView`: appends `General BucketView`, `PendingPolicies []PendingPolicyView`, `UnpaidClaims int64` after `Policies`. Once `status != Active`, `ProgramView` hides queued reserve-floor, policy-cap, and policy-addition changes (returning zero values and an empty `PendingPolicies` slice) because they can no longer run.
- `treasury.PolicyView`: appends `Frozen`, `PendingUnfreezeETA`, `Retired`, `Earmark BucketView` after `PendingCapsETA`.
- `treasury.ReservationView`: appends `Requested`, `FromEarmark`, `FromGeneral`, `Note` after `Paid`.
- Views & getters added in v5 and kept in v6: `BucketView` (`GetBucket`), `PendingPolicyView`, `StakeView` & `DonorView` (`GetDonor`), `DonorEntryView` (`ListDonors`, ascending address order, max 20 per page).
- New v6 getters: `deposit.GetDeposit` (`DepositView`) and `deposit.DepositAddress`; `open_grants.GetCommittee` (`Committee`), `GetApplication` (`ApplicationView`), `OpenApplications`, and `OpenApplicationOf`.

`treasury/v6` gnoweb `Render` routes (all v4/v5 routes remain supported; directory and error pages use `# Earmarked`):
- Program page (`:id`): renders `AllocationBarSVG`, `EarmarkBarSVG`, per-bucket table (Free, Reserved, Paid, Live contributions, Donors, status tags including open or ready exit window state, and `Fund` / `Redeem` txlinks, hiding `Fund` on lanes with a queued cap change), pending policy lanes, and lane `FreezeLane` / `QueueUnfreezeLane` / `RetirePolicy` actions.
- `:id/donor/<g1addr>`: donor receipt showing per-bucket contribution, share (bps), bucket spend, redeemable estimate, already redeemed, and `Redeem` txlink. Fixed in `treasury/v6`: `isValidAddress` validates a 40-byte lowercase `g1` address with `addr.IsValid()` instead of calling `revive()`. (On the deployed release 5 `treasury/v5`, this route failed on Onyx because `revive()` is test-only; see [ONYX.md](ONYX.md#known-issue-in-release-5-gnoweb-donor-page-fixed-in-release-6).)
- `:id/earmark/<lane>` and `:id/earmark/general` (paged with `/<page>`): bucket metrics and paged donor directory.
- `:id/check/<lane>/<amount>`: adds Lane earmark, General room, and Earmarked elsewhere rows, explaining `earmarked_elsewhere`, `lane_frozen`, `lane_retired`, and `exit_window`.

New release 6 realm routes:
- `deposit/v6`: directory of open native-coin funds, `:<id>` fund bucket overview, and `:<id>/<lane or general>/<refundTo>` address page with waiting balance, donor receipt link, and `Sweep` / `Return` txlinks.
- `open_grants/v6`: open grants directory, `:<id>/<lane>` committee and open/recent applications table, and `:<id>/<lane>/<itemID>` per-seat vote breakdown and `Approve` / `ApprovePartial` / `Reject` / `CancelApplication` txlinks.
- `reimbursements/v6`: renders roles as "submitter" and "finance approver".

---

## MCP server (AI spending firewall)

One shared tool registry (`lib/mcp/`) exposes Earmarked to AI clients and agents over two transports ([docs/mcp.md](mcp.md)):

1. **Remote Streamable HTTP (`https://earmarked.space/api/mcp`, `app/api/mcp/route.ts`):** Stateless HTTP with CORS, no local install, and no keys. Registers 13 read tools (`list_funds`, `get_fund`, `check_spend`, `list_requests`, `get_request`, `get_activity`, `verify_payout`, `verify_evidence`, `get_donor_receipt`, `get_deposit_address`, `draft_govdao_funding`, `get_authority`, `get_next_actions`), 12 unsigned `prepare_*` tools (`prepare_create_fund`, `prepare_fund`, `prepare_submit_request`, `prepare_apply_open_grant`, `prepare_stipend`, `prepare_review`, `prepare_withdraw`, `prepare_redeem`, `prepare_deposit`, `prepare_register_token`, `prepare_keeper`, `prepare_evidence`), 5 prompts (`treasurer_report`, `can_we_afford`, `audit_fund`, `agent_spend`, `keeper_round`), and 1 resource (`earmarked://fund/{release}/{id}`). Prepare tools return unsigned calls plus an `https://earmarked.space/sign?...` link for Adena signing on releases 5 and 6; `sign_and_broadcast` is never registered on HTTP.
2. **Local stdio (`npm run mcp`, `mcp/server.ts`):** Exposes the same read tools, `prepare_*` tools, prompts, and resource. When `EARMARKED_AGENT_KEY` is set locally, it also registers `sign_and_broadcast` (it reads the key's password from `EARMARKED_AGENT_PASSWORD_FILE` when called, and takes an optional `EARMARKED_AGENT_MASTER` for gnokey session keys, passed as `-master`), which restricts calls to Earmarked realm paths, invokes `gnokey` with an argument array (`shell: false`), reads the password over stdin and redacts it, always simulates first (`-simulate only`), and broadcasts only when simulation exits 0 and `confirm: true`.

Because every spending cap, earmark boundary, freeze, conflict check, approval tier, and session-key scope is enforced on-chain, an agent can never bypass policy rules even when given a bounded proposer or session key.

---

## Verification matrix

| Check | Command | Coverage |
| --- | --- | --- |
| Static lint | `gno -C contracts lint ./...` | The 8 core release 6 modules in `contracts/` (`budget`, `treasury`, `maintenance`, `reimbursements`, `optimistic`, `escalation`, `deposit`, `open_grants`). The two example realms are deployed and exercised by `test_local.py`. |
| Pure Gno unit tests | `gno -C contracts test -v ./...` | `MulDiv` edges, `EvaluateSpend` (`earmarked_elsewhere`, general-only floor), `Refund`/`Lapse`/`Absorb`, earmark-first routing, `ApprovePartial` / `DecidePartial` / `ReviewPartial`, pro-rata `Redeem` + exact remainder, exit windows, freeze/unfreeze, retire, late lane add, token origin binding & `RegisterFromRegistry`, escalation anti-splitting & deadlocks, `deposit/v6` (`Sweep`/`Return`/`Rescue` + exit-window caller rule), `open_grants/v6` (quorum, smallest partial grant, self-review ban, auto-expiring holds), pruning with unredeemed pools. |
| Go harness & seeded model | `python3 scripts/test-gno.py "$GNOROOT"` | Unit, lifecycle, chain, gas/storage cost, and seeded property-based model tests asserting per-bucket conservation, aggregate parity, `outstanding` custody, and final `sum(redeemed) + sum(paid claims) == total funded`. |
| Full local chain integration | `python3 -B test_local.py "$GNOROOT"` | Signed transactions on an isolated Gno v1.8.0 node covering earmarks, `earmarked_elsewhere`, partial approval, pro-rata `Redeem`, escalation, DAO sponsorship, GRC20 custody + `RegisterFromRegistry`, donor page rendering without `revive()`, `deposit/v6`, `open_grants/v6`, and `PruneClosed`. |
| Web & MCP typecheck, unit tests, build | `npm run typecheck && npm test && npm run build` | Budget & earmark pure models, v5/v6 struct decoding, `contracts-lint.test.ts` (no test-only `revive()`/`testing` in shipped contracts), docs invariants, MCP tools, keeper, and production build. |
| Onyx release 6 deployment & showcases | `python3 scripts/onyx_release6.py deploy && python3 scripts/onyx_release6.py showcase && python3 scripts/onyx_release6.py live-showcase && python3 scripts/onyx_release6.py grants && python3 scripts/onyx_release6.py verify` | Dependency-ordered `addpkg` with GPAS polling, Funds #1–#4 (deposit address, session-key agent proposal, open micro-grants pool), page/refusal checks, and `docs/evidence/release-6.json` capture. (`scripts/onyx_release5.py` and `docs/evidence/release-5.json` remain for release 5.) |
