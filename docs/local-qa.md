# Shared Budget local QA

## Reproduce

Run these commands from the Shared Budget checkout with Python and Go installed. Use Gno v1.8.0 source at `23a4d6f1b2595e319077a11f8f82d2fb66e319a8` and its Go version from `go.mod`. The Gno suite loads dependencies from the pinned source tree and runs against an in-memory application with test accounts and explicit block heights. [CI workflow](../.github/workflows/ci.yml)

```sh
python scripts/test-gno.py /path/to/gno-1.8.0
python scripts/test-gno.py /path/to/gno-1.8.0 --run TestLedgerModel/seed_42
python scripts/test-gno.py /path/to/gno-1.8.0 --run TestTransactionCosts
```

`TestLedgerModel` uses seeds `42`, `1337`, and `20261203`. Each run interleaves signed calls across two `ugnot` programs and one `uother` program. It reconstructs each ledger from funding, reservation records, and payments, then checks all three programs and both asset balances after each operation. A direct transfer leaves a custody surplus while program obligations still add up exactly. Rejected calls include a deposit cap that fails after the reservation logic executes. The test checks the same business records and storage escrow after that failure, and accounts for the gas fee in the signer's balance. It checks expiry at the deadline block, period rollover and release in the originating period, issuance cutoff, finalization, sponsor refund, and pruning. [Seeded workloads](../tests/gnoland/lifecycle_test.go) · [Ledger checks](../tests/gnoland/model_test.go)

CI also runs the local multi-policy integration fixture, which covers all three policy realms and GRC20 custody. The web job installs the locked Node dependencies, checks the release manifest with full Git history, runs type checking and Node tests, builds the app, and exercises mocked treasury workflows in Chromium. [Integration fixture](../test_local.py) · [CI workflow](../.github/workflows/ci.yml)

## Transaction costs

The benchmark follows a 300,000 ugnot expense through the reimbursement and treasury realms, including the 700,000 ugnot sponsor refund and both prune calls. The one-record fixture starts with empty history and a 13-byte memo. The eight-record fixture starts with seven rejected expenses and submits an 80-byte memo. Gas used and signed bytes come from the committed transaction and its Amino encoding. The test sums storage events across both realms and checks the deltas against committed realm storage and deposits. The measurements below used Gno v1.8.0 and Go 1.25.9 on Windows. [Benchmark](../tests/gnoland/costs_test.go)

| Records at prune | Action | Gas used | Signed tx bytes | Storage bytes added | Storage bytes released | Deposit locked (ugnot) | Deposit unlocked (ugnot) | Principal paid (ugnot) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | SubmitExpense | 21,139,131 | 462 | 5,745 | 0 | 574,500 | 0 | 0 |
| 1 | Decide (approve) | 13,685,315 | 395 | 76 | 0 | 7,600 | 0 | 0 |
| 1 | Withdraw expense | 11,459,231 | 319 | 7 | 0 | 700 | 0 | 300,000 |
| 1 | Withdraw sponsor refund | 10,350,907 | 311 | 0 | 993 | 0 | 99,300 | 700,000 |
| 1 | Prune reimbursements | 10,616,488 | 325 | 0 | 2,771 | 0 | 277,100 | 0 |
| 1 | Prune treasury | 10,244,328 | 303 | 0 | 5,239 | 0 | 523,900 | 0 |
| 8 | SubmitExpense | 27,014,638 | 529 | 7,655 | 0 | 765,500 | 0 | 0 |
| 8 | Decide (approve) | 15,005,439 | 395 | 142 | 0 | 14,200 | 0 | 0 |
| 8 | Withdraw expense | 12,110,805 | 319 | 7 | 0 | 700 | 0 | 300,000 |
| 8 | Withdraw sponsor refund | 10,350,907 | 311 | 0 | 993 | 0 | 99,300 | 700,000 |
| 8 | Prune reimbursements | 14,524,376 | 325 | 0 | 23,766 | 0 | 2,376,600 | 0 |
| 8 | Prune treasury | 14,835,730 | 303 | 0 | 31,324 | 0 | 3,132,400 | 0 |

The benchmark pays a fixed gas fee of 150,000 ugnot per transaction. Storage is priced at 100 ugnot per added byte in this fixture. When a write releases stored bytes, the chain can return the associated deposit to the caller making that write. The expense principal comes from the program, and the sponsor refund returns unallocated program principal after closing.

The public expense submission at Onyx block 1,562,783 reserved 300,000 ugnot and locked 575,800 ugnot in storage deposits. The v4 reimbursement dialog shows an approximate 0.6–0.8 GNOT deposit based on the two local fixtures and links to the Onyx sample before signing. Live deposits and gas depend on chain settings and the state touched by each call. These fixtures cover small native-asset reimbursement histories and give sampled costs. [Onyx submission receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148)
