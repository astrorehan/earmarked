# Earmarked local QA

## Reproduce

Run these commands from the Earmarked checkout with Python and Go installed. Use Gno v1.8.0 source at `23a4d6f1b2595e319077a11f8f82d2fb66e319a8` and its Go version from `go.mod`. The Gno suite loads dependencies from the pinned source tree and runs against an in-memory application with test accounts and explicit block heights. [CI workflow](../.github/workflows/ci.yml)

```sh
python scripts/test-gno.py /path/to/gno-1.8.0
python scripts/test-gno.py /path/to/gno-1.8.0 --run TestLedgerModel/seed_42
python scripts/test-gno.py /path/to/gno-1.8.0 --run TestTransactionCosts
```

`TestLedgerModel` uses seeds `42`, `1337`, and `20261203`. Each run interleaves signed calls across two `ugnot` programs and one `uother` program. It reconstructs each ledger from funding, reservation records, and payments, then checks all three programs and both asset balances after each operation. A direct transfer leaves a custody surplus while program obligations still add up exactly. Rejected calls include a deposit cap that fails after the reservation logic executes. The test checks the same business records and storage escrow after that failure, and accounts for the gas fee in the signer's balance. It checks expiry at the deadline block, period rollover and release in the originating period, issuance cutoff, finalization, sponsor refund, and pruning. [Seeded workloads](../tests/gnoland/lifecycle_test.go) · [Ledger checks](../tests/gnoland/model_test.go)

CI also runs the local multi-policy integration fixture, which deploys the release 6 realms (Treasury, Maintenance, Reimbursements, Optimistic, Escalation, Open Grants and Deposit) and both example realms, and covers GRC20 custody, registry token registration, deposit addresses and the gnoweb donor page. The web job installs the locked Node dependencies, checks the release manifest with full Git history, runs type checking and Node tests, builds the app, and exercises mocked treasury workflows in Chromium. [Integration fixture](../test_local.py) · [CI workflow](../.github/workflows/ci.yml)

## Transaction costs

The benchmark follows a 300,000 ugnot expense through the reimbursement and treasury realms, including the 700,000 ugnot sponsor refund and both prune calls. The one-record fixture starts with empty history and a 13-byte memo. The eight-record fixture starts with seven rejected expenses and submits an 80-byte memo. Gas used and signed bytes come from the committed transaction and its Amino encoding. The test sums storage events across both realms and checks the deltas against committed realm storage and deposits. The measurements below ran against the release 6 contracts with Gno v1.8.0 and Go 1.25.9 on Linux. [Benchmark](../tests/gnoland/costs_test.go)

| Records at prune | Action | Gas used | Signed tx bytes | Storage bytes added | Storage bytes released | Deposit locked (ugnot) | Deposit unlocked (ugnot) | Principal paid (ugnot) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | SubmitExpense | 23,540,102 | 458 | 6,062 | 0 | 606,200 | 0 | 0 |
| 1 | Decide (approve) | 16,059,096 | 391 | 102 | 0 | 10,200 | 0 | 0 |
| 1 | Withdraw expense | 13,285,284 | 315 | 0 | 0 | 0 | 0 | 300,000 |
| 1 | Redeem sponsor refund | 13,606,141 | 296 | 0 | 1,430 | 0 | 143,000 | 700,000 |
| 1 | Prune reimbursements | 12,601,276 | 321 | 0 | 2,950 | 0 | 295,000 | 0 |
| 1 | Prune treasury | 11,732,930 | 299 | 0 | 5,401 | 0 | 540,100 | 0 |
| 8 | SubmitExpense | 29,415,099 | 525 | 7,986 | 0 | 798,600 | 0 | 0 |
| 8 | Decide (approve) | 17,379,590 | 391 | 168 | 0 | 16,800 | 0 | 0 |
| 8 | Withdraw expense | 13,936,595 | 315 | 0 | 0 | 0 | 0 | 300,000 |
| 8 | Redeem sponsor refund | 13,606,141 | 296 | 0 | 1,430 | 0 | 143,000 | 700,000 |
| 8 | Prune reimbursements | 16,534,634 | 321 | 0 | 25,208 | 0 | 2,520,800 | 0 |
| 8 | Prune treasury | 16,344,422 | 299 | 0 | 32,480 | 0 | 3,248,000 | 0 |

The benchmark pays a fixed gas fee of 150,000 ugnot per transaction. Storage is priced at 100 ugnot per added byte in this fixture. When a write releases stored bytes, the chain can return the associated deposit to the caller making that write. The expense principal comes from the program, and the sponsor's redeem returns unallocated program principal after closing.

The public expense submission at Onyx block 1,562,783 reserved 300,000 ugnot and locked 575,800 ugnot in storage deposits. That sample came from v4. The v4 reimbursement dialog shows an approximate 0.6–0.8 GNOT deposit based on the two local fixtures and links to the Onyx sample before signing. Live deposits and gas depend on chain settings and the state touched by each call. These fixtures cover small native-asset reimbursement histories and give sampled costs. [Onyx submission receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148)
