# Earmarked

**A multi-policy treasury protocol with donor-restricted earmarks, pro-rata refunds, an approval matrix, and an AI spending firewall on Gno.land.** Teams and DAOs fund one treasury in native `ugnot`, bank denoms, or GRC20 tokens, attach up to 8 independent approval lanes, accept lane-restricted contributions, and let AI agents inspect or submit bounded requests through MCP while on-chain realms enforce every limit.

[Release 5 interactive playground](https://earmarked.space/treasury/playground?story=release5) · [MCP server guide](docs/mcp.md) · [Architecture (v5)](docs/architecture.md) · [Onyx deployments & evidence](docs/ONYX.md) · [1:44 demo (WebM)](public/demo/earmarked.webm) ([transcript](docs/demo/transcript.md))

> **Deployment status:** Release 5 (`gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/...`) is **live on Onyx (`onyx-1`)**, deployed on 7 December 2026 between blocks 1,670,512 and 1,670,597. All 13 source files match the deployed `vm/qfile` bytes via `node scripts/verify-release-hashes.mjs`. Releases 1–4 remain live under `gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/...`.
>
> - [Onyx gnoweb directory (`treasury/v5`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5) · [Program A · Fund #1 (settled)](https://earmarked.space/treasury?program=1&release=5) · [Program B · Fund #2 (live)](https://earmarked.space/treasury?program=2&release=5)

---

## Why release 5 matters

Most on-chain treasuries either fragment funds into isolated per-grant escrows or funnel every payment through a single slow multisig. Even in Earmarked v1–v4, every coin sat in one shared pot and unspent balances returned only to the sponsor at close. Release 5 makes the name true:

1. **Donor-restricted earmarks + earmark-first routing.** Any funder can restrict a contribution to one lane (`Fund(programID, lane)`). Only that lane can spend it, and it draws its earmarked bucket before touching the general pool. The emergency reserve floor ("Dana Darurat") protects the general fund only. Asking another lane for money that only exists in someone else's earmark fails deterministically with `earmarked_elsewhere` (`funds are earmarked for another lane`).
2. **Pro-rata `Redeem`: the same percentage back for every donor.** Unspent money no longer goes only to the sponsor. Each bucket (general and each lane's earmark) weighs donors by what they put in, so everyone in a bucket gets the same percentage back. Donors redeem at close, after **lane retirement**, or during a cap-change **exit window** (`budget.MulDiv` with 128-bit math; the last redeemer gets the exact remainder). An early exit takes the whole share and needs nothing on hold in that earmark. A fully spent bucket starts a fresh round with the next deposit.
3. **Three-tier approval matrix (`escalation/v5`) with anti-splitting.** One lane scales oversight by cumulative period exposure per recipient (`amount + filed[period][recipient]`): Petty (`<= PettyLimit`, petty approver), Standard (`<= StandardLimit`, finance officer), and Major (`> StandardLimit`, finance officer plus M-of-N reviewers). Splitting a large payment into smaller requests in the same period still triggers the higher tier.
4. **Partial approval, circuit breakers, and living programs.** Approvers can approve less than requested (`ApprovePartial`, `reimbursements.DecidePartial`, `escalation.ReviewPartial`) with a mandatory note, returning the difference to its originating bucket and period cap immediately. Sponsors can freeze a lane instantly (`FreezeLane`), unfreeze via timelock (`QueueUnfreezeLane`), retire lanes irreversibly (`RetirePolicy`), and add new lanes after opening (`QueueAddPolicy`). **An approved claim can always be withdrawn by its recipient**, even if a lane is frozen or retired or the program is closed.
5. **Works with the AI you already use.** Earmarked does not call an AI API. It serves an [MCP server](docs/mcp.md) that people plug into the assistant they already pay for: Claude (custom connector), ChatGPT (developer mode), Gemini, Cursor, VS Code or Claude Code ([setup page](https://earmarked.space/ai)). The remote endpoint (`https://earmarked.space/api/mcp`) reads funds, checks spending, verifies receipts and payouts, lists what needs doing (`get_next_actions`) and what an address may do (`get_authority`), and prepares unsigned transactions. It never signs: each prepared call comes with a **sign link** to `/sign`, which rebuilds the summary from the transaction itself, accepts only Earmarked actions, and hands it to Adena for the person to sign.
6. **AI as a bounded on-chain actor.** With the local server (`npm run mcp`), an agent can hold its own key (`sign_and_broadcast`, simulate first, broadcast only with `confirm: true`, Earmarked realms only). Program B's `agent` lane shows the model: the agent proposes from a small earmark with an item cap, people can veto inside a guardian window, a keeper settles what is due, and every proposal commits a decision record that anyone can verify. If the agent is wrong or compromised, the chain still enforces caps, earmarks, vetoes and freezes.

| Capability | Plain Multisig | Single-Escrow Realms | **Earmarked (v5)** |
| --- | --- | --- | --- |
| Multiple committees share one funded pool | No | No (fragmented) | **Up to 8 lanes via `cross(cur)`, reusable across realms, late-addable** |
| Donor-restricted lane earmarks & pro-rata refunds | No | Separate contracts | **Per-lane earmark + general buckets, earmark-first spend, pro-rata `Redeem` & exit windows** |
| Governance models per lane | One signer set | One fixed flow | **M-of-N Quorum · Dual-Control · 3-Tier Approval Matrix · Optimistic Challenge-Veto · Custom** |
| Partial approval & circuit breakers | Resubmit | Resubmit | **`ApprovePartial` with mandatory note · instant `FreezeLane` / timelocked unfreeze · `RetirePolicy`** |
| Protected emergency reserve floor ("Dana Darurat") | No | No | **Protects general bucket; priority lanes may breach; timelocked updates** |
| AI agent integration | Ad-hoc scripts | None | **Bring your own AI over MCP (Claude, ChatGPT, Gemini, IDEs); unsigned calls with sign links; bounded agent keys with guardian veto and keepers; chain enforces every limit** |
| Native `gnoweb` UI & storage reclamation | Plain text / No | Varies | **SVG allocation, earmark & cap bars (`p/nt/svg/v0`), `:2/earmark` and `:2/check` pages, donor receipts via `GetDonor` in the app, `@username`, `PruneClosed`** |

---

## Try it now (no wallet required)

- **Release 5 interactive playground:** Walk through earmarks, `earmarked_elsewhere` refusal, partial approval, anti-splitting Tier 3 escalation, instant freeze/timelocked unfreeze, an AI agent capped on-chain with a guardian veto, and pro-rata donor receipts in the browser at [`/treasury/playground?story=release5`](https://earmarked.space/treasury/playground?story=release5).
- **Connect your AI:** Add `https://earmarked.space/api/mcp` as a custom connector in Claude or ChatGPT (steps for every client at [`/ai`](https://earmarked.space/ai)), or from Claude Code:
  ```sh
  claude mcp add --transport http earmarked https://earmarked.space/api/mcp
  ```
  Then ask, for example, “What needs my review in Earmarked fund 2? My address is g1…” or “Prepare a 0.5 GNOT deposit into fund 2 for maintenance and give me the sign link.”
- **Live Onyx v5 showcase (deployed 7 December 2026):**
  - **Program B · Fund #2 (live active):** [gnoweb ledger (`treasury/v5:2`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2) · [Web workspace](https://earmarked.space/treasury?program=2&release=5) · [Donor receipts](https://earmarked.space/treasury/members?program=2&release=5&by=donors) · [Agent earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/earmark/agent) · `CheckSpend`: [Maintenance 300k (`earmarked_elsewhere`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/maintenance/300000), [Maintenance 150k (`reserve_floor`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/maintenance/150000), [Reimbursements 300k (pass)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/reimbursements/300000), [Emergency 150k (pass)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/emergency/150000), [Agent 80k (`item_cap`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/agent/80000).
  - **Program A · Fund #1 (settled):** [gnoweb ledger (`treasury/v5:1`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:1) · [Web workspace](https://earmarked.space/treasury?program=1&release=5) · [Donor receipts](https://earmarked.space/treasury/members?program=1&release=5&by=donors) (21 assertions passed, 900,000 ugnot funded and settled).
- **Live Onyx v4 showcase (already on-chain):** Compare `CheckSpend` for 150,000 ugnot on [Reimbursements (blocked by floor)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) vs [Emergency (passes)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000), or inspect a [decoded v4 payout receipt](https://earmarked.space/api/treasury?view=proof&hash=3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65).

---

## Architecture (release 5 suite)

Release 5 namespace: `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/...`

```mermaid
flowchart LR
    DAO["examples/dao_sponsor/v5<br/>DAO Realm Sponsor"] -->|"cross(cur) + canonical banker"| T["treasury/v5<br/>General + Earmark Buckets · Freeze · Pro-Rata Redeem"]
    M["maintenance/v5<br/>M-of-N Quorum"] -->|"cross(cur)"| T
    R["reimbursements/v5<br/>Dual-Control + DecidePartial"] -->|"cross(cur)"| T
    E["escalation/v5<br/>3-Tier Matrix + Anti-Splitting"] -->|"cross(cur)"| T
    O["optimistic/v5<br/>Challenge-Veto"] -->|"cross(cur)"| T
    C["examples/custom_policy/v5<br/>Custom Micro-Grants"] -.->|"cross(cur)"| T
    T --> B["budget/v4 (pure package)<br/>Ledger · MulDiv · EvaluateSpend · SVG Bars"]
    M --> B
    R --> B
    E --> B
    O --> B
```

### Packages and responsibilities

| Package | Release 5 path (`g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6`) | Responsibility |
| --- | --- | --- |
| [`contracts/budget`](contracts/budget/budget.gno) | `p/.../earmarked/budget/v4` | Pure SDK: 5-state `Ledger` (with `Refund`, `Lapse`, `Absorb`), checked `int64` math + 128-bit `MulDiv`, earmark-aware `EvaluateSpend`, asset/lane/memo validation, SHA-256 `EvidenceCommitment` (`shared-budget/v1`), and `gnoweb` SVGs (`AllocationBarSVG`, `EarmarkBarSVG`, `CapMeterSVG`). |
| [`contracts/treasury`](contracts/treasury/treasury.gno) | `r/.../earmarked/treasury/v5` | Multi-asset (`ugnot`, bank denoms, origin-bound GRC20) `avl.Tree` vault. General + per-lane earmark buckets, earmark-first `Reserve`, `ApprovePartial`, instant `FreezeLane` / timelocked unfreeze, `RetirePolicy`, timelocked `QueueAddPolicy` / `QueuePolicyCaps` / `QueueReserveFloor`, 2-step sponsor transfer, pro-rata `Redeem` (closed, retired, exit window), `PruneClosed`, and donor/earmark/check gnoweb views. |
| [`contracts/maintenance`](contracts/maintenance/maintenance.gno) | `r/.../earmarked/maintenance/v5` | M-of-N quorum (2–7 reviewers), self-review block, deadlock auto-release + permissionless `ResolveDeadlock`, `RotateReviewer`, `RotateCoordinator`, `CancelMilestone`, `PruneClosed`. |
| [`contracts/reimbursements`](contracts/reimbursements/reimbursements.gno) | `r/.../earmarked/reimbursements/v5` | Dual-control expenses: records `SubmittedBy` so the finance officer cannot be either the recipient or the submitting clerk (even after rotation). Supports `Decide`, `DecidePartial` (with mandatory reason), `CancelExpense`, `RotateRoles`, `PruneClosed`. |
| [`contracts/escalation`](contracts/escalation/escalation.gno) | `r/.../earmarked/escalation/v5` | Three-tier approval matrix (Petty / Standard / Major) selected by cumulative period exposure per recipient. Nobody approves their own request or votes twice, even after `RotateRoles`. Supports `Review`, `ReviewPartial`, `Cancel`, `ResolveDeadlock`, `RotateRoles`, timelocked `QueueLimits`, `GetExposure`, `PruneClosed`. |
| [`contracts/optimistic`](contracts/optimistic/optimistic.gno) | `r/.../earmarked/optimistic/v5` | Challenge-veto & priority floor lane: blocks proposer self-proposals, enforces ≥2-block challenge window + ≥2-block settlement buffer, Guardian `Veto`, permissionless `Settle`, `CancelProposal`, `RotateGuardian`, `RotateProposer`, `PruneClosed`. |
| [`examples/custom_policy`](examples/custom_policy/custom_policy.gno) | `r/.../earmarked/custom_policy/v5` | Minimal third-party policy realm with deployment-derived `realmPath` plugging into `treasury/v5`. |
| [`examples/dao_sponsor`](examples/dao_sponsor/dao_sponsor.gno) | `r/.../earmarked/dao_sponsor/v5` | Reference DAO realm demonstrating realm sponsorship, `OpenFromBanker`/`FundFromBanker`, role rotation, claim `Withdraw`, and pro-rata `Redeem`. |

See [docs/architecture.md](docs/architecture.md) for bucket state machines, routing math, view struct layouts, and MCP integration.

---

## Program lifecycle & security invariants

1. **Create, attach, & register (`Draft`).** Sponsor (EOA or DAO realm) calls `CreateProgram(title, asset, reserveFloor, periodBlocks, issueBlocks, maxHold, govDelay)`, attaches 1–8 lanes via `AddPolicy` (removable via `RemovePolicy`; draft cancelable via `CancelDraft`), and configures each policy realm, which registers itself via `treasury.RegisterPolicy(cross(cur), programID, lane)`.
2. **Open, fund, & evolve (`Active`).** The sponsor opens the general bucket with `Open`, `OpenFromBanker` (`banker.IsCanonical`), or `OpenToken` (origin-verified GRC20). Anyone can top up general (`earmark == ""`) or a live lane's earmark (`Fund`, `FundFromBanker`, `FundToken`). Reserve-floor changes, cap changes, unfreezes, and late lane additions (`QueueAddPolicy`) wait `govDelay`. A cap change can be queued only while its earmark has nothing on hold. It opens an **exit window** that pauses new requests and earmarked deposits on that lane until anyone runs `ExecutePolicyCaps` after the ETA or the sponsor runs `CancelPendingPolicyCaps`. General deposits stay open.
3. **Reserve & decide.** Authorized submitters reserve funds atomically via `budget.EvaluateSpend`, drawing from the lane's earmark bucket first and then general funds. Decisions move funds to `Claimable` (full `Approve` or `ApprovePartial` with mandatory note) or release them back to their originating buckets (`Reject`, `Cancel`, or permissionless `Expire`).
4. **Close, redeem, & prune.** After `CloseIssuance` (or `issueEnd`) and zero active holds, anyone calls `FinalizeClose`, which snapshots per-bucket refund pools, and freezes `ClosedPeriod`. Approved item claims remain withdrawable (`Withdraw`) forever—even if a lane is frozen or retired or the program is closed. Donors claim their share of each bucket's unspent money via `Redeem`. Once `UnpaidClaims == 0`, the sponsor can call `PruneClosed` on Treasury and each policy realm to reclaim storage deposits while keeping final ledgers, buckets, and donor redemption state intact.

**On-chain conservation & custody:** Every ledger mutation in `contracts/treasury` (`Open*`, `Fund*`, `Reserve`, `Approve`, `ApprovePartial`, `Reject`, `Cancel`, `Expire`, `FinalizeClose`, `Withdraw`, and `Redeem`) ends with `program.assertConserved()`, which calls `Ledger.AssertConserved()` (`Funded = Available + Reserved + Claimable + Paid` with checked non-negative `int64` arithmetic) on the general bucket, on every lane's earmark bucket, and on their computed aggregate. Per-asset obligations are tracked in `outstanding` (+funding, −withdrawals and redemptions) and exposed alongside physical bank or GRC20 balances via `GetTreasuryAssetBalance(asset)` (`GetTreasuryBalance()` for `ugnot`).

**Privacy-preserving evidence commitments:** Receipt and milestone files never leave the browser. The client hashes `32-byte random nonce || raw file bytes` with SHA-256 to produce `proofDigest`, and the policy realm binds it via `SHA-256("shared-budget/v1\n<programID>\n<lane>\n<itemID>\n<proofDigest>\n")`. The evidence domain string remains `shared-budget/v1`.

---

## Earlier releases (history)

Releases 1–4 remain live on Onyx under deployer `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct` (`gno.land/{p,r}/.../shared_budget/...`) and are verified file-for-file against pinned Git commits via `node scripts/verify-release-hashes.mjs`:

- **v4** (`budget/v3`, `treasury/v4`, `maintenance/v4`, `reimbursements/v4`, `optimistic/v4`, `custom_policy/v1`, `dao_sponsor/v1`): multi-asset native/GRC20 custody, DAO realm sponsorship (`OpenFromBanker`), reusable multi-lane policies, timelocked floor/cap governance, 2-step sponsor transfer, and 4-realm `PruneClosed` (reclaimed 40,068 bytes / 4.0068 GNOT in v4 Program #2).
- **v3** (`budget/v2`, `.../v3`): dynamic N-lane policies (up to 8), protected emergency reserve floor ("Dana Darurat"), `optimistic/v3`, `CheckSpend`, deadlock auto-release, `PruneClosed`, and gnoweb SVGs.
- **v1 & v2** (`budget/v1`, `.../v1`–`v2`): initial shared-pool treasury with Maintenance quorum and Reimbursements dual-control lanes.

Full transaction logs and source hashes live in [docs/ONYX.md](docs/ONYX.md).

---

## Verify locally

### 1. Gno contracts and local chain

Requires [Gno v1.8.0](https://github.com/gnolang/gno/releases/tag/v1.8.0) and Python 3.11+.

```sh
gno -C contracts lint ./...
gno -C contracts test -v ./...
python3 scripts/test-gno.py "$GNOROOT"
python3 -B test_local.py "$GNOROOT"
```

`gno -C contracts` lints and tests the six core modules (`budget/v4`, `treasury/v5`, `maintenance/v5`, `reimbursements/v5`, `optimistic/v5`, and `escalation/v5`). `test_local.py` also deploys `examples/custom_policy/v5` and `examples/dao_sponsor/v5`, and boots an in-memory Gno v1.8.0 node to exercise signed release 5 transactions including earmarked funding, `earmarked_elsewhere` refusals, partial approvals, pro-rata redemptions, DAO sponsorship, GRC20 custody, and storage reclamation.

### 2. Web app & MCP server

Requires Node.js 20.9+.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

Run `npm run mcp` to start the local stdio MCP server (see [docs/mcp.md](docs/mcp.md)), or `npm run dev` to browse locally at `http://localhost:3000/treasury`, `http://localhost:3000/treasury/playground?story=release5`, and `http://localhost:3000/docs`.
Run `npm run keeper -- --fund <id> [--release 5] [--broadcast] [--watch 60]` to print sign links, simulate, or broadcast due permissionless duties (expire, settle, queued changes, finalize close); keepers matter more in release 5 because a ready limit change keeps its team paused until someone executes it.

---

## Deploy release 5 to Onyx

`scripts/onyx_release5.py` handles showcase account provisioning, dependency-ordered `addpkg` deployment with GPAS activation polling, and executing the two release 5 showcase programs (Program A settled, Program B live for judges). See [scripts/README-onyx-release5.md](scripts/README-onyx-release5.md) and [docs/ONYX.md](docs/ONYX.md).

```sh
python3 scripts/onyx_release5.py status
python3 scripts/onyx_release5.py plan
python3 scripts/onyx_release5.py accounts
python3 scripts/onyx_release5.py deploy
python3 scripts/onyx_release5.py showcase
```

---

## Documentation

- [In-app Docs](https://docs.earmarked.space) (`/docs`): interactive request explorer, contract guide, policies, safety guarantees, MCP, and Onyx evidence
- [Contract architecture (release 5)](docs/architecture.md)
- [MCP server (AI agent spending firewall)](docs/mcp.md)
- [Onyx deployments and verified transaction evidence (v1–v5)](docs/ONYX.md)
- [Onyx release 5 deploy & showcase script](scripts/README-onyx-release5.md)
- [Public release verification (v4 record, 3 December 2026)](docs/release-verification.md)
- [Independent treasurer and approver session](docs/treasurer-validation.md)
- [Custom third-party policy example](examples/custom_policy/README.md)
- [DAO realm sponsor example](examples/dao_sponsor/dao_sponsor.gno)
- [MIT License](LICENSE)
