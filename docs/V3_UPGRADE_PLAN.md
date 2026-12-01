# Shared Budget · v3 Winning Upgrade Plan & Resumable Tracker

> **Purpose:** Persistent, resumable execution blueprint and live status tracker for upgrading Shared Budget into a Top-2 Gnome Tavern Hackathon contender (deadline: **18 December 2026 at 08:00 WIB**, internal target freeze **14 Dec**, file **16 Dec**, Onyx `v3` deploy target **≤ 7–8 Dec** for GPAS activation buffer).
>
> If work is interrupted, read this file first, check the `[x]` / `[ ]` boxes and `git status`, and resume from the next unchecked item.

---

## Local Toolchain & Verified Onyx Dependencies

- **Pinned Gno v1.8.0 binaries:** `D:\Temp\shared-budget-gno-toolchain\bin\` (`gno.exe`, `gnokey.exe`, `gnoland.exe`)
- **Pinned `GNOROOT`:** `D:\Temp\shared-budget-gno-toolchain\gno-1.8.0`
- **PowerShell test command:**
  ```powershell
  $env:GNOROOT="D:\Temp\shared-budget-gno-toolchain\gno-1.8.0"
  $env:PATH="D:\Temp\shared-budget-gno-toolchain\bin;$env:PATH"
  gno -C contracts lint ./...
  gno -C contracts test -v ./...
  python -B test_local.py $env:GNOROOT
  ```
- **Verified LIVE standard packages on `onyx-1` (checked 1 Dec 2026):**
  - `gno.land/p/nt/avl/v0` (live)
  - `gno.land/p/nt/svg/v0` (live — renders `![alt](data:image/svg+xml;base64,...)` natively in `gnoweb`!)
  - `gno.land/p/moul/txlink/v0` (live — clickable `$help&func=...` transaction links in `gnoweb`!)
  - `gno.land/p/moul/md/v0` (live)
  - `gno.land/p/nt/mdalert/v0` (live)
  - `gno.land/p/nt/ufmt/v0` (live)
  - `gno.land/p/nt/mux/v0` (live)
- **Release deployer namespace:** `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`
- **Web verification commands:**
  ```powershell
  npm run typecheck
  npm test
  npm run build
  npm run test:e2e
  ```

---

## Track A · Smart Contracts `v3` + Pure `budget/v2` + Full Gno Test Suite (COMPLETED)

**Owned files:** `contracts/**`, `examples/custom_policy/**`, `test_local.py`

### A1. Pure Reusable Package (`contracts/budget` → `gno.land/p/.../shared_budget/budget/v2`) — DONE
- [x] Strip all app-specific hardcoded lane constants (`Maintenance`, `Reimbursements`) so `budget/v2` is 100% generic and reusable by third-party Gno projects.
- [x] Keep conserved 5-state `Ledger` (`Funded = Available + Reserved + Claimable + Paid`) + checked `int64` arithmetic + `AssertConserved()`.
- [x] Add `SpendCheck` struct and `EvaluateSpend(available, reserveFloor int64, canBreachFloor bool, itemCap, periodCap, periodUsed, amount int64) SpendCheck` returning `Allowed`, `MaxAllowed`, `Shortfall`, `BindingConstraint` (`item_cap` | `period_cap` | `reserve_floor` | `shared_balance`), `ItemRoom`, `PeriodRoom`, `PoolRoom`.
- [x] Add `RequireLaneName(lane string)` and `RequireMemo(memo string)` (≤ 80 UTF-8 bytes, single-line sanitized).
- [x] Keep `EvidenceCommitment(programID, lane, itemID, proofDigest)` using domain prefix `shared-budget/v1\n` for seamless cross-version client compatibility.
- [x] Add reusable `gnoweb` formatting & SVG helpers using `gno.land/p/nt/svg/v0`:
  - `FormatInt(n int64) string` (comma-grouped integers)
  - `FormatUGNOT(amount int64) string` (human-readable GNOT + ugnot)
  - `AllocationBarSVG(ledger Ledger, reserveFloor int64) string`
  - `CapMeterSVG(label string, used, cap int64, colorHex string) string`
- [x] Expand `contracts/budget/budget_test.gno` to cover `EvaluateSpend` across all 4 binding constraints + reserve floor breach, `RequireLaneName`, `RequireMemo`, `AllocationBarSVG`, `FormatUGNOT`, and conservation invariants.

### A2. Composable N-Lane Treasury (`contracts/treasury` → `gno.land/r/.../shared_budget/treasury/v3`) — DONE
- [x] Replace hardcoded 2-slot struct (`maintenance`, `reimbursements`) with dynamic N-policy registry (`avl.Tree` / ordered lane list, max 8 lanes per program) via:
  - `CreateProgram(cur realm, title string, reserveFloor, periodBlocks, issueBlocks, maxHold int64) int64`
  - `AddPolicy(cur realm, programID int64, lane, policyPath string, periodCap, itemCap int64, canBreachFloor bool)`
  - `RegisterPolicy(cur realm, programID int64, lane string)` (via `cross(cur)` from pinned policy path + address)
  - `UpdateReserveFloor(cur realm, programID, newFloor int64)` (sponsor only, while Active)
- [x] Upgrade `Reserve(cur realm, programID int64, recipient address, amount, deadline int64, memo string) (int64, int64)` to:
  - Auto-increment `itemID` per lane (eliminates manual ID guessing & races)
  - Enforce `budget.EvaluateSpend(...)` (including `reserveFloor` protection vs `canBreachFloor` priority override!)
  - Store bounded `memo`
- [x] Add `Cancel(cur realm, programID, itemID int64)` callable by pinned policy realm via `cross(cur)` (status `"canceled"`, releases reserved funds + period usage).
- [x] Freeze `ClosedPeriod` on `FinalizeClose` (and record `ClosedHeight` on close) so closed programs no longer drift to Period 1,800+ with empty usage bars!
- [x] Add `PruneClosed(cur realm, programID int64) int64` for **Onyx storage-deposit reclamation** once `status == Closed && Claimable == 0 && ActiveReservations == 0`, preserving summary ledger totals while freeing reservation & usage trees.
- [x] Add first-class read views (`views.gno`):
  - `ListPrograms(offset, limit int) []ProgramView` (backed by deterministic `avl.Tree` / ordered IDs)
  - `GetProgram(programID int64) ProgramView` (with `Title`, `ReserveFloor`, `ClosedPeriod`, `Pruned`, `Policies []PolicyView`)
  - `CheckSpend(programID int64, lane string, amount int64) budget.SpendCheck`
  - `GetLanePeriodUsage(programID int64, lane string, period int64) int64`
  - `GetPeriodUsage(programID, period int64) []LaneUsageView`
  - `GetReservation`, `ListReservations`, `GetClaim`, `GetTreasuryBalance`
- [x] Build rich `gnoweb` `Render(path string)` using `gno.land/p/nt/svg/v0`, `gno.land/p/moul/txlink/v0`, `gno.land/p/nt/mdalert/v0`:
  - Root `""`: Program Directory table with TVL, status, GNOT amounts, clickable `:id` links, and `CreateProgram` `txlink`.
  - `":id"`: Title, status alert, **SVG stacked allocation bar (with reserve floor)**, summary table, per-policy SVG cap meters, recent items table with memos & `txlink` actions (`Expire`, `Withdraw`, `FinalizeClose`, `PruneClosed`), and quick Spending Check links.
  - `":id/check/<lane>/<amount>"`: Live on-chain **Spending Check** rendered right in `gnoweb` with PASS/FAIL alert, 4-guardrail diagnostic table, shortfall, and `MaxAllowed`.
  - `":id/<lane>/<itemID>"`, `":id/period/<n>"`, `":id/refund/0"`: Rich detail views with `txlink`.

### A3. Three Distinct Policy Realms (All Calling `treasury/v3` via `cross(cur)`) — DONE
- [x] **`contracts/maintenance` (`maintenance/v3`)**:
  - `Configure(cur realm, programID int64, lane string, coordinator, r1, r2, r3 address)`
  - `SubmitMilestone(cur realm, programID int64, recipient address, amount, holdBlocks int64, proofDigest, memo string) (int64, int64)`
  - `Vote(cur realm, programID, itemID int64, evidence string, approve bool) string` — with **Early Deadlock Detection**: if a reviewer is recipient (ineligible) and the remaining 2 split 1-1, quorum is mathematically unreachable → immediately calls `treasury.Reject` and emits `MilestoneDeadlocked`!
  - `CancelMilestone(cur realm, programID, itemID int64)` — Coordinator cancels unvoted (`0` votes) pending milestone.
  - `RotateReviewer(cur realm, programID int64, index int, newReviewer address)` — Sponsor replaces a reviewer key cleanly while preserving uniqueness & `!= coordinator`.
  - Rich `Render()` with role table, vote matrix, and `txlink`.
- [x] **`contracts/reimbursements` (`reimbursements/v3`)**:
  - `Configure(cur realm, programID int64, lane string, clerk, financeOfficer address)`
  - `SubmitExpense(cur realm, programID int64, recipient address, amount, holdBlocks int64, proofDigest, memo string) (int64, int64)`
  - `Decide(cur realm, programID, itemID int64, evidence string, approve bool) string`
  - `CancelExpense(cur realm, programID, itemID int64)` — Clerk cancels undecided pending expense.
  - `RotateRoles(cur realm, programID int64, clerk, financeOfficer address)` — Sponsor rotates clerk / finance officer cleanly.
  - Rich `Render()` with `txlink`.
- [x] **`contracts/optimistic` (`optimistic/v3`) — NEW 3rd Policy Paradigm (Optimistic Challenge-Veto & Emergency Reserve)**:
  - `Configure(cur realm, programID int64, lane string, proposer, guardian1, guardian2 address, challengeBlocks int64)`
  - `Propose(cur realm, programID int64, recipient address, amount, holdBlocks int64, proofDigest, memo string) (int64, int64)` — enforces `challengeBlocks < holdBlocks`; opens hold with `challengeEnd = height + challengeBlocks`.
  - `Veto(cur realm, programID, itemID int64, reason string)` — any Guardian can veto before `challengeEnd`, immediately rejecting & releasing funds.
  - `Settle(cur realm, programID, itemID int64)` — permissionless once `height >= challengeEnd && height < deadline` and unvetoed → calls `treasury.Approve`!
  - `CancelProposal(cur realm, programID, itemID int64)` — Proposer cancels before veto/settlement.
  - `RotateGuardian(cur realm, programID int64, index int, newGuardian address)` — Sponsor replaces guardian key.
  - Rich `Render()` with challenge window status + `txlink` (`Veto`, `Settle`).

### A4. Third-Party Custom Policy Example + Comprehensive Gno Test Suite + Integration Test — DONE
- [x] Add `examples/custom_policy/` (clean < 65-line example showing how ANY external Gno developer plugs a 4th custom policy into `treasury/v3` or imports `budget/v2`).
- [x] Add comprehensive `gno test ./...` unit test suites in ALL 5 contract packages:
  - `contracts/budget/budget_test.gno`
  - `contracts/treasury/treasury_test.gno`
  - `contracts/maintenance/maintenance_test.gno`
  - `contracts/reimbursements/reimbursements_test.gno`
  - `contracts/optimistic/optimistic_test.gno`
- [x] Update `test_local.py` to test the full `v3` multi-policy integration lifecycle (including reserve floor protection, emergency breach, optimistic veto + permissionless settle, early deadlock release, role rotation, cancel, frozen closed period, `CheckSpend`, `PruneClosed` storage reclamation, bank balance conservation, and program isolation) and verify `python -B test_local.py $env:GNOROOT` passes 100%!

---

## Track B · Frontend User Appeal, Judge Experience & UI Polish Overhaul (COMPLETED)

**Owned files:** `app/**`, `components/**`, `lib/**`, `tests/**`

### B1. Interactive Spending Check (Landing + Live in `/treasury`) — DONE
- [x] Upgrade [components/landing/spending-check.tsx](file:///D:/project/lomba/gnome-tavern-hackathon/components/landing/spending-check.tsx) and [app/page.tsx](file:///D:/project/lomba/gnome-tavern-hackathon/app/page.tsx):
  - Support arbitrary custom amount input + range slider + quick scenario presets (`100,000`, `200,000`, `350,000`) while keeping `?program=1&release=2&block=1468630&amount=200000` and `100000` share links + all existing test assertions in `tests/e2e/spending-check.spec.ts` passing!
  - Add lane toggle (`Reimbursements` vs `Maintenance` + toggleable **Protected Reserve Floor** preview) and a visual guardrail collision meter showing which limit binds first (`Item cap`, `Period budget`, `Shared balance`, or `Reserve floor`).
- [x] Add a **Live Spending Check Panel** inside `/treasury` so judges/treasurers can check any proposed amount against the currently loaded Onyx program (with shareable link!).

### B2. Live Decoded On-Chain Proof Drawer (Kills the Raw JSON Dead-End!) — DONE
- [x] Add `view=proof` (decoded tx endpoint) to `app/api/treasury/route.ts` and `lib/onyx.ts` that fetches live from Onyx RPC `/tx?hash=0x...` and extracts: block height, status, Gno events (types + attributes), bank transfer events (`amount`, `sender`, `recipient`), and raw RPC URL.
- [x] Build a clean `ProofDrawer` / `ProofDialog` component so clicking **"Verify the 600,000 payout"** (or transaction links in the guided tour / spending check) shows a crystal-clear, human-readable decoded on-chain receipt (with a direct link to *"Open raw Onyx RPC JSON ↗"* so every claim remains 100% independently verifiable!).
- [x] Keep `href={transactionLink(DEMO.payoutTx)}` on the anchor (or progressive enhancement / dual link) so existing E2E attribute checks stay intact while giving interactive click-to-inspect UX!

### B3. Wallet-Free Judge Experience on `/treasury` — DONE
- [x] **Dismissible 4-Step Guided Tour** on `/treasury` (persisted in `localStorage` inside `try/catch`, skippable, anchored to Balance → Reservations & Shared Limit → Policy Rules & Votes → Settlement & Proof, from `docs/JUDGE_PATH_HANDOFF.md`).
- [x] **Wallet-Free "Preview as Role" Switcher** (`Viewing as: Observer | Sponsor | Coordinator | Reviewer 1–3 | Clerk | Finance Officer | Recipient`) when no wallet is connected:
  - Highlights available vs locked actions with exact one-line on-chain rule explanations (e.g., *"Blocked: Finance officer cannot receive an expense they approve"*, *"Blocked: Reviewer cannot vote on their own milestone"*).
  - Clearly badged `Read-only role preview · Connect Adena or launch Sandbox to sign`.
- [x] **Interactive Wallet-Free Sandbox Mode** (accessible via a prominent toggle/button `"Try interactive sandbox (no wallet)"` on `/treasury` and linked from landing):
  - Mirrors `budget/v2` + `treasury/v3` rules (3 lanes: Maintenance 2-of-3 + Reimbursements Dual-Control + Optimistic Fast-Track/Emergency + Protected Reserve Floor!) in pure TypeScript state — clearly badged **`Simulation · Mirrors treasury.gno rules (no wallet required)`**.
  - Lets any judge in 30 seconds: submit a 600k milestone, submit a 300k expense, attempt a 200k expense and hit `shared balance exceeded`, test `reserve floor protected` vs Emergency override, cast Reviewer 1 & 2 votes (or trigger early deadlock!), test Optimistic Veto vs Settle, run a 1-click SHA-256 receipt proof check (valid vs tampered!), expire overdue holds, finalize, and withdraw!
- [x] **1-Click Sample Receipt Test** inside [components/treasury/evidence.tsx](file:///D:/project/lomba/gnome-tavern-hackathon/components/treasury/evidence.tsx) (*"Load synthetic receipt"* + *"Test tampered file mismatch"* during verification) so judges can experience client-side SHA-256 salted commitment verification without crafting local files.
- [x] **"Copy `gnokey` CLI command"** disclosure inside `ActionDialog` so CLI-first Gno core judges can copy an exact `gnokey maketx call` command for any action!

### B4. Full Execution of `docs/UI_POLISH_HANDOFF.md` on `/treasury` — DONE
- [x] **Gap 1 (Atmospheric Depth):** Subtle emerald radial paper mist on `.workspace-main`, specular top-edge highlights (`inset 0 1px 0`), layered `--shadow-float` on primary cards, refined `<dialog>` spacing & footers.
- [x] **Gap 2 (Contrast & Interactive Anchoring):** Upgraded status/period/block metadata chip hierarchy, high-contrast specular emerald primary CTAs in light & dark mode, candy icon medallions (`candy-green`/`candy-amber`/`candy-red`) on `ReceiptCard`.
- [x] **Gap 3 (Loading, Empty States & Editorial Lists):** Layout-matched shimmer skeletons (respecting `prefers-reduced-motion`) replacing `Reading Onyx…` / `Reading reservations…` / `Reading programs…`, composed empty states, sleek hairline `.activity-row` dividers, vertical timeline spine on `.history-transaction`, and interactive legend/bar hover sync on `LedgerOverview`.
- [x] **Gap 4 (Staged Technical Proof & Human Readability):**
  - Visual **`2 of 3` Quorum Stepper** in `ItemDialog` (showing approved, rejected, pending, and self-review-blocked reviewers).
  - Cryptographic **Evidence Verification Banner** in `EvidenceInput` & `ItemDialog`.
  - **3-Step Draft Setup Progress Spine** in `ProgramDialog`.
  - **Actor Role Badges** (`Sponsor`, `Coordinator`, `Reviewer 1`, `Finance Officer`) in `HistoryPanel` instead of bare truncated addresses.
  - **Human-readable `GNOT` + `ugnot`** formatting (e.g., `0.60 GNOT` with exact `600,000 ugnot` secondary/monospace display) across workspace cards and dialogs while keeping exact `ugnot` numbers intact.
  - Enriched `SelectProgramDialog` rows with balance summary & showcase badges.

---

## Track C · Integration (`v3` Web Client), Docs, Repo Hygiene & Onyx Deployment

**Owned files:** `LICENSE`, `README.md`, `docs/architecture.md`, `docs/ONYX.md`, `hackathon/submission-plan.md`, plus final integration of `v3` contract ABI into `lib/` & `components/treasury/` after Track A & B finish.

- [x] Add `LICENSE` (MIT) to repository root.
- [x] Wire `v3` release support into `lib/budget.ts`, `lib/onyx.ts`, `lib/onyx-indexer.ts`, `lib/actions.ts`, and `components/treasury/` (supporting `v1`, `v2`, and `v3` dynamic N-lanes, `CheckSpend`, `ReserveFloor`, `Optimistic` lane, `Cancel`, `Rotate`, `PruneClosed`, `Memo`/`Title` — keeping `v2` default until `v3` is live on Onyx, then flipping `CURRENT_RELEASE` to `'3'`!).
- [x] Upgrade `README.md` with:
  - Visual product & `gnoweb` SVG preview, Mermaid multi-policy architecture diagram
  - Concise comparison table (**Shared Budget vs Multisig vs Open Collective vs Single-Escrow Realms**)
  - Instant 1-command `gno test ./...` verification section + `examples/custom_policy/` pointer
  - Clear **1-Minute Judge Path (No Wallet)** at top + optional full wallet/CLI run below.
- [x] Update `docs/architecture.md` to document `v3` architecture (`budget/v2`, `treasury/v3`, `maintenance/v3`, `reimbursements/v3`, `optimistic/v3`, reserve floor, early deadlock detection, `PruneClosed`) and add `docs/ONYX_V3_DEPLOY.md` deployment & 2-program showcase seeding runbook.
- [x] Run full verification gate:
  - `gno -C contracts lint ./...` — Exit 0
  - `gno -C contracts test -v ./...` — 16 passed across 6 packages
  - `python -B test_local.py $env:GNOROOT` — PASS in 21.26s
  - `npm run typecheck` — Exit 0
  - `npm test` — 32/32 passed
  - `npm run build` — Passed
  - `npm run test:e2e` — 8/8 passed (35.1s)
- [x] **Onyx `v3` Deployment (COMPLETED 1 Dec 2026!):**
  - Deployed `budget/v2` (block `1,552,667`) → GPAS `live`
  - Deployed `treasury/v3` (block `1,552,677`) → GPAS `live`
  - Deployed `maintenance/v3` (`1,552,686`), `reimbursements/v3` (`1,552,688`), `optimistic/v3` (`1,552,689`) → all GPAS `live`
  - Seeded **Program #1 (`Gno Core Q4 Shared Grant` — Live Active 30+ day showcase with 100k reserve floor, 1/2 vote pending, live `CheckSpend`)** AND **Program #2 (`Release 2026-Q4 Settled Audit` — deadlock, Guardian veto, emergency floor breach + settle, frozen `ClosedPeriod = 0`, sponsor refund, and `PruneClosed` reclaiming `-23,216 bytes` / `2.32 GNOT` storage deposit!)**
  - Recorded all hashes & SHA-256 digests in `docs/ONYX.md`, updated `deploymentBlock['3'] = 1552677`, flipped `CURRENT_RELEASE` default to `'3'`, and verified end-to-end!

---

## Execution Log

- **2026-12-01 22:25 WIB:** Created `docs/V3_UPGRADE_PLAN.md`; verified local Gno v1.8.0 toolchain (`D:\Temp\shared-budget-gno-toolchain`) and live Onyx stdlib packages (`avl/v0`, `svg/v0`, `txlink/v0`, `md/v0`, `mdalert/v0`, `ufmt/v0`). Launched Track A & Track B delegates on GPT 6.2 Sol (`max`, `priority`). Added MIT `LICENSE`.
- **2026-12-01 22:53 WIB:** **Track B completed & verified** (`npm run typecheck` passed, `npm test` 19 passed, `npm run build` passed, `npm run test:e2e` 7 passed across light/dark themes & 390px mobile). Audited `lib/sandbox.ts`, `components/treasury/proof-drawer.tsx`, `components/landing/spending-check.tsx`, and `tests/e2e/judge-experience.spec.ts`.
- **2026-12-01 23:28 WIB:** **ALL LOCAL CODE, TESTS, AND DOCS COMPLETE & VERIFIED 100%!** Track C1 (`v3` client integration + native v3 decoding) passed; independent final verification gate passed (`gno lint` exit 0, `gno test` 16/16 across 6 packages, `test_local.py` 21.26s, `typecheck`, `npm test` 32/32, `next build`, `playwright test` 8/8). Remaining step: deploy `budget/v2` + `v3` realms to Onyx using `docs/ONYX_V3_DEPLOY.md`, seed the 2 showcase programs, record tx hashes in `docs/ONYX.md`, and push/deploy web app!
