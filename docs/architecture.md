# Shared Budget architecture

One Treasury realm holds the funds for multiple programs. Each program has its own sponsor, ledger, two pinned approval policies, block-based periods, and spending caps. Maintenance and Reimbursements use the same available balance within a program. Each applies its own approval rules before a reservation becomes a claim. [Contract usage and local setup](../README.md) · [Deployed versions and transactions](ONYX.md)

## Package dependencies

```mermaid
flowchart LR
    M[Maintenance] --> T[Treasury]
    R[Reimbursements] --> T
    M --> B[Budget]
    R --> B
    T --> B
```

Arrows point from a package to its imports. The release uses `gno.land/p/<address>/shared_budget/budget/v1` for Budget and `gno.land/r/<address>/shared_budget/<realm>/v2` for Treasury and both policies. The release namespace and exact paths are recorded with the deployed source. [Gno packages][packages] · [Interrealm v2][interrealm] · [Onyx releases](ONYX.md)

| Module | State and responsibility |
| --- | --- |
| [Budget](../contracts/budget/budget.gno) | Pure functions for checked arithmetic, ledger transitions, block-height periods, input validation, and evidence commitments. |
| [Treasury](../contracts/treasury/treasury.gno) | Stores programs, sponsors, policy paths, caps, block heights, reservations, claims, and ledger totals. Holds and moves each program's coins. |
| [Maintenance](../contracts/maintenance/maintenance.gno) | Stores a coordinator and three reviewers per program. Tracks a milestone's ID, evidence commitment, and reviewer votes. |
| [Reimbursements](../contracts/reimbursements/reimbursements.gno) | Stores a clerk and a finance officer per program. Tracks an expense's ID, evidence commitment, and finance decision. |

## Configuration and permissions

1. The sponsor calls `Treasury.CreateProgram` for a new program ID. This pins two distinct versioned policy paths, each policy's period and item caps, the period length, the issuance window, and the maximum reservation length. v2 caps all three block windows at **2,147,483,647 blocks**.
2. While the program is a draft, the sponsor calls `Configure` once on each policy. The policy reads the sponsor from Treasury, stores its roles, and calls `Treasury.RegisterPolicy` in the same transaction. Treasury checks the caller's package path and the address derived from that path by `chain.PackageAddress`.
3. Once both policies are registered, the sponsor calls `Treasury.Open` with a positive amount of `ugnot`. The opening block starts period 0. `Treasury.Fund` accepts sponsor top-ups while issuance is active.
4. For a different policy version or role configuration, the sponsor creates a new program. The program summary shows the pinned paths, and each policy exposes its role assignments.

| Actor | Permission |
| --- | --- |
| Sponsor | Create, configure, open, fund, and close issuance for the program, then withdraw any sponsor refund. |
| Maintenance coordinator | Submit a milestone with a recipient, amount, hold length, and proof digest. The coordinator has a distinct address from each reviewer. |
| Maintenance reviewers | Each eligible reviewer can vote once on the item's evidence commitment. The three reviewer addresses are unique. A reviewer who is also the item's recipient is ineligible for that item. Two approvals or two rejections settle the item. |
| Reimbursements clerk | Submit an expense with a recipient, amount, hold length, and proof digest. |
| Finance officer | Approve or reject an expense. The officer and clerk have distinct addresses. The policy rejects submissions that name the finance officer as recipient. |
| Claim recipient | Withdraw the full claim once. The claim fixes the amount and destination address. |
| Any account | Read state, expire a reservation at its deadline, and finalize closure when issuance has ended and all reservations are resolved. |

## Transactions and ledger

The program moves through `Draft → Active → IssuanceClosed → Closed`. Issuance closes at its scheduled block or when the sponsor calls `CloseIssuance`. Reviewers can still resolve existing reservations before their individual deadlines. `FinalizeClose` checks the active reservation count, creates a refund claim if funds remain, and leaves approved claims payable after closure.

| Transition | Ledger effect |
| --- | --- |
| Successful reservation | Available funds decrease. Reserved funds and usage in the originating period increase. |
| Approval before the deadline | Reserved funds become claimable by the recipient. Usage remains charged to the originating period. |
| Rejection before the deadline or expiry from the deadline block | Reserved funds return to available funds. Usage decreases in the originating period. |
| Finalization | Remaining available funds become claimable by the sponsor. |
| Recipient or sponsor withdrawal | Claimable funds decrease and paid funds increase. The item's decision remains inspectable. |

- Each program preserves `funded = available + reserved + claimable + paid`. Both claimable and paid include sponsor refunds. Treasury's bank balance covers the sum of available, reserved, and claimable funds across all programs. Successful `Open` and `Fund` calls are the entry points that attribute a deposit to a program.
- The period index is `(current height - opening height) / period length`, using integer division. Treasury uses `runtime.ChainHeight()` and checks `current height < deadline <= current height + maximum hold`. Approval and rejection stop at the deadline block. Expiry starts at that block.
- Period usage is tracked by program, lane, and period. It includes active reservations and approved spending. A new period starts with fresh cap usage while old reservations still hold funds. Treasury checks the item cap, period cap, and available balance in the same reservation transaction.
- An item ID is single-use within its program and lane. Submissions bind a SHA-256 evidence commitment to that program, lane, item ID, and proof digest. `Vote` and `Decide` require the same commitment. The proof digest combines a nonce and the original file, which reviewers verify off-chain. Reviewers also assess authenticity and duplicate receipts across spending lanes. [Evidence format](../README.md#evidence-commitments)
- The policies call Treasury's `Reserve`, `Approve`, and `Reject` with `cross(cur)`. Treasury verifies the current realm and matches the previous realm's path and address to the pinned policy for the lane. Human entry points check direct calls and the role's address. Treasury enforces the monetary and state transitions, and the pinned policies enforce the decisions about evidence.
- Funding requires exactly one positive `ugnot` denomination in `unsafe.OriginSend()`. Other human entry points reject attached coins. Treasury creates a sending banker only for withdrawals. A failed transaction rolls back the state changes across the participating realms. [Gno security guide][security] · [Banker API][banker] · [Runtime API][runtime]

Use `GetProgram`, `GetReservation`, and `GetClaim` for ledger and item state, and `GetPeriodUsage` for both policy caps in a given period. Treasury paginates reservation reads. Policy views report decisions and read the financial state from Treasury. State changes emit events with the program ID and relevant fields such as lane, item, actor, amount, period, or deadline. [Treasury views](../contracts/treasury/views.gno)

## Verification matrix

Run the Gno v1.8.0 lint and unit tests and the in-memory chain fixture from the README. The fixture checks signed transactions and reads state after failed calls. The prototype harness covers the original cross-realm reservation scenario. [Local test commands](../README.md#run-locally) · [Local integration fixture](../test_local.py) · [Prototype](../spike/README.md) · [Gno testing guide][testing]

| Case | Expected result |
| --- | --- |
| Incomplete setup, wrong policy path, or repeated configuration | Opening requires both pinned policies to register. Existing configuration is preserved. |
| Valid funding, invalid amounts, wrong denomination, or direct transfers | Successful funding credits the intended program. Reconcile bank balances and outstanding obligations separately. |
| Role and program authorization | Only pinned policy realms can reserve or settle their lane. Only eligible signers can vote, decide, or withdraw. Other programs can have their own roles and item IDs. |
| Item cap, period cap, or available balance | Test each limit at and above its boundary. When two transactions compete for the same balance, execution order determines which reservation succeeds. |
| Duplicate IDs, different evidence, or repeated votes | Prior item data and votes persist. The first Maintenance vote leaves the reservation pending. A matching second vote settles it once. |
| Rejected cross-realm call | An item or vote written before a failing call rolls back with the transaction. A valid retry follows the usual reservation and voting rules. |
| Period rollover while an item is active | The new period starts at zero usage. Old reservations still hold funds, and their resolution updates the originating period. |
| Exact deadline block | `Approve` and `Reject` fail. `Expire` succeeds once. A second attempt leaves the ledger unchanged. |
| Closure with a pending reservation | New reservations stop. Finalization waits for existing reservations to settle or expire. The refund covers only available funds. |
| Withdrawal after closure, wrong signer, or failed transfer | An approved claim remains payable to its fixed address. A failed transfer preserves the claim. After a successful withdrawal, further attempts are rejected. |
| Program isolation and arithmetic bounds | Item IDs can recur across programs or lanes. Activity in one program leaves other ledgers untouched. Invalid inputs and out-of-range operations fail atomically. |

## Deploy and verify a release on Onyx

1. Use chain ID `onyx-1` and RPC `https://rpc.onyx.testnets.gno.land:443`. Label demo accounts by role, provide test GNOT for fees, storage and treasury funding, and simulate deployments and the largest calls to estimate gas, fees, and deposits. [Onyx CLI](../README.md#onyx-cli) · [Gas][gas] · [Storage][storage]
2. Publish Budget, then Treasury, then Maintenance and Reimbursements. Record the paths and transaction hashes. Check `vm/qpkgmeta_json` and GPAS for `live` before publishing a dependent package. Verify each version's source and render output once active. [Onyx policy][onyx] · [GPAS][gpas]
3. If activation stalls, check the exact path and dependencies. Save the chain ID, transaction hash, and GPAS message for support and continue local verification while the package is pending. Activation has taken several days in some cases. [Reported activation delay][queue] · [Official channels][channels]
4. Publish a new versioned path when changing a deployed module. A new program can reuse a live Treasury with compatible policy interfaces. Verify the pinned paths, rerun affected transactions, and update the release and demo links together.
5. Record the commit, toolchain version, chain ID, package paths, demo program IDs, URLs, and key transaction hashes. Confirm the initial deposit, events, and final balances from an independent read session. [Onyx release record](ONYX.md)

[packages]: https://docs.gno.land/resources/gno-packages/
[interrealm]: https://docs.gno.land/resources/gno-interrealm-v2/
[security]: https://docs.gno.land/resources/gno-security-guide/
[banker]: https://github.com/gnolang/gno/blob/v1.8.0/gnovm/stdlibs/chain/banker/banker.gno
[runtime]: https://github.com/gnolang/gno/blob/v1.8.0/gnovm/stdlibs/chain/runtime/native.gno
[testing]: https://docs.gno.land/resources/gno-testing/
[gas]: https://docs.gno.land/resources/gas-fees/
[storage]: https://docs.gno.land/resources/storage-deposit/
[onyx]: https://gno.land/r/gnoland/blog:p/onyx-1
[gpas]: https://gpas.onyx.testnets.gno.land/
[queue]: https://github.com/gnolang/gno/issues/6519
[channels]: https://gno.land/links
