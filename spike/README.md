# Shared Budget reservation prototype

Three realms on **Onyx (`onyx-1`)** demonstrated cross-realm reservations from one shared balance. Treasury received **1,000,000 ugnot** in test funds. Maintenance and Reimbursements had separate operators and caps. The prototype covers funding, reservations, and returning the demo deposit to the sponsor. The release architecture covers reviewer quorum, recipient withdrawals, and expiry. [Onyx prototype ledger][demo] · [Release architecture](../docs/architecture.md)

## Onyx results on 27 November 2026 WIB

| Step | Result | Block | Transaction hash (hex) |
| --- | --- | ---: | --- |
| Deploy Treasury | `live` | 1,453,647 | `7a025de9faa783145f97b971cbfe47d2f5eeb464cf8234fc68a1064ae38d2eba` |
| Deploy Maintenance | `live` | 1,453,676 | `f219565118a1852936a2bed521520f52d04c2ef68cf4e380df0b9897e55fb92a` |
| Deploy Reimbursements | `live` | 1,453,678 | `f4dc254e152e22fad73bd1f4db1830f9b108043e571915cfc2d39a54379ccfd6` |
| Sponsor calls `Open` | **1,000,000 ugnot** available | [1,453,729][open] | `ffd5589b326b7df09b950ef013c4c398a5f620b11ad47e4b331660592a25e460` |
| `Maintenance.Reserve` for 600,000 | **400,000 ugnot** available | [1,453,730][maint] | `ef528e6e4ad3e62d502564b0ef027e1f75e14466e8c28e763b1f06a0b55ee8bd` |
| `Reimbursements.Reserve` for 300,000 | **100,000 ugnot** available | [1,453,731][reimb] | `6f2bd05211e3e9ff45e3ee8395f06aed62571192b19116ac3a681a9f59907910` |
| Simulate a second expense reservation for 200,000 | `shared balance exceeded`. Queries before and after both show 100,000 ugnot available. | Simulation | |

The Maintenance cap was **800,000 ugnot**. The Reimbursements cap was **500,000 ugnot**, with a **300,000 ugnot** per-item cap. A second expense of **200,000 ugnot** fit both reimbursement caps and was rejected because only **100,000 ugnot** remained available. The demo funds were left in the testnet treasury so its state could be inspected. [Prototype ledger][demo]

The three packages were published after checking their dependency status. The source on Onyx matched the local source after substituting the deployer's address for the `sharedbudget` namespace. [Treasury][treasury] · [Maintenance][maintenance] · [Reimbursements][reimbursements]

## Reproduce locally

Run from the project root with Python 3.11 or newer, Go, and the **Gno v1.8.0** source. The script starts an in-memory chain, publishes the three realms, and sends transactions with `gnokey` through the Gno integration harness. On Windows, a temporary overlay fixes the account query's path separator in the harness. [Gno v1.8.0 release][release]

```powershell
$env:CGO_ENABLED = '0'
python -B spike/smoke.py '<path to the Gno v1.8.0 source>'
```

The test covers deposits with incorrect amounts, direct calls to Treasury, unauthorized operators, item and lane caps, duplicate IDs, a rejected transaction sent to the local node, and the return of the sponsor's deposit when closing the demo. [Treasury](treasury/treasury.gno) · [Maintenance](maintenance/maintenance.gno) · [Reimbursements](reimbursements/reimbursements.gno) · [Smoke test](smoke.py)

[demo]: https://onyx.testnets.gno.land/r/g15x668kjgd79wml9kgy2phrfv3qpn0yqsg9wsy3/shared_budget_spike/treasury/v1:g15x668kjgd79wml9kgy2phrfv3qpn0yqsg9wsy3
[treasury]: https://onyx.testnets.gno.land/r/g15x668kjgd79wml9kgy2phrfv3qpn0yqsg9wsy3/shared_budget_spike/treasury/v1
[maintenance]: https://onyx.testnets.gno.land/r/g15x668kjgd79wml9kgy2phrfv3qpn0yqsg9wsy3/shared_budget_spike/maintenance/v1
[reimbursements]: https://onyx.testnets.gno.land/r/g15x668kjgd79wml9kgy2phrfv3qpn0yqsg9wsy3/shared_budget_spike/reimbursements/v1
[open]: https://rpc.onyx.testnets.gno.land/block_results?height=1453729
[maint]: https://rpc.onyx.testnets.gno.land/block_results?height=1453730
[reimb]: https://rpc.onyx.testnets.gno.land/block_results?height=1453731
[release]: https://github.com/gnolang/gno/releases/tag/v1.8.0
