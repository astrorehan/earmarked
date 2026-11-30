# Shared Budget

Shared Budget gives open-source maintainers one funded treasury for maintenance milestones and expense reimbursements. Each policy has its own approvers and limits. The treasury reserves funds before approval so two committees can see what is still available to commit.

[Check a 200,000 ugnot expense](https://shared-budget-onyx.vercel.app/?program=1&release=2&block=1468630&amount=200000#live) · [Inspect the settled v2 program](https://shared-budget-onyx.vercel.app/treasury?program=1&release=2)

Try the one-minute spending check without a wallet. At block 1,468,630 the expense policy had 200,000 ugnot left for the period, but both teams shared just 100,000 in available funds. Compare the recorded 200,000 Onyx simulation with the 100,000 what-if, then open the contributor’s 600,000 ugnot payout. **Copy this check** shares the chosen amount and historical block.

[Contract architecture](docs/architecture.md) · [Onyx deployments and transaction evidence](docs/ONYX.md)

## Try the treasury

1. Open the settled program. Compare **Available**, **Reserved**, **Claimable**, and **Paid**. Use **Transactions** to trace the initial deposit, both approval policies, the payouts, and the sponsor refund. Each page can be exported as CSV.
2. Open **Period usage** from the period chip and select period **0**. Maintenance used **600,000 ugnot** of its **800,000** cap. Reimbursements used **300,000 ugnot** of its **500,000** cap. The remaining **100,000 ugnot** was returned to the sponsor after the second milestone expired.
3. To run a new program, connect Adena, switch to Onyx, and choose **Create a program**. **Fill sample caps and block windows** loads the example settings. Use the setup steps to assign a coordinator and three different reviewers, then a clerk and a different finance officer. Open with **1 test GNOT**. Each signing account needs test GNOT for its own fees and storage. The wallet dialog shows its Onyx balance. [Adena](https://www.adena.app/) · [Gno Faucet](https://faucet.gno.land/)
4. As coordinator, reserve **600,000 ugnot** on a milestone. As clerk, reserve **300,000 ugnot** on an expense. A second expense for **200,000 ugnot** fits the Reimbursements caps and exceeds the remaining **100,000 ugnot** shared balance. Switch accounts in Adena to see the relevant actions, and reconnect if prompted. Two eligible reviewers decide the milestone and the finance officer decides the expense.
5. As a recipient, choose **Payable to my wallet** and withdraw each approved payment. Close issuance, resolve any remaining reservations, then finalize and withdraw the sponsor refund. Use **My wallet** in the program directory to reopen an indexed program and **Copy item link** to take another participant to a reservation.

For a solo test, use four separate Adena accounts. One can sponsor and coordinate, and the other three can review Maintenance. You can reuse two of the accounts as the Reimbursements clerk and finance officer. Choose a recipient other than the finance officer and use separate reviewers for the milestone.

## Read the contracts

| Package | Responsibility |
| --- | --- |
| [Treasury](contracts/treasury/treasury.gno) | Program lifecycle, funding, reservations, period caps, payouts, and sponsor refunds. |
| [Maintenance](contracts/maintenance/maintenance.gno) | A coordinator submits a milestone. Two of three eligible reviewers must agree to approve or reject it. |
| [Reimbursements](contracts/reimbursements/reimbursements.gno) | A clerk files an expense. A separate finance officer decides it and cannot be its recipient. |
| [Budget](contracts/budget/budget.gno) | Ledger transitions, checked arithmetic, block-height periods, and evidence commitments. |

The two policy realms call Treasury through `cross(cur)`. Treasury checks the versioned policy identity fixed for the program. Each program has an independent ledger, and the funded realm balance covers the obligations of all programs. Amounts use integer `ugnot`. [Gno interrealm v2](https://docs.gno.land/resources/gno-interrealm-v2/)

## Program lifecycle

1. **Create and configure.** A sponsor calls `CreateProgram` with two versioned policy paths, two per-period caps, two per-item caps, a period length, an issuance length, and a maximum reservation length. The paths and caps are fixed at creation. The sponsor calls `Configure` once per policy while the program is a draft.
2. **Fund and reserve.** The sponsor opens the program with `ugnot` and can top it up while issuance is active. Each authorized submitter sends a positive amount, a hold length in blocks, a signable recipient address, and a proof digest. The treasury checks the item cap, lane usage, and shared balance in the same transaction.
3. **Decide and withdraw.** Maintenance uses two matching votes. Reimbursements uses one finance decision. Approval locks the recipient's withdrawal right. Rejection returns funds to the shared balance and releases the original period's allocation.
4. **Expire and close.** Anyone can expire an unresolved item from its deadline block. Issuance ends at its configured height or when the sponsor closes it. Pending items can still settle before their own deadlines. Once they are resolved, anyone can finalize the program to create the sponsor's refund. Approved recipients can withdraw after closure.

A reservation keeps its original period even when money moves later. At every step, `funded = available + reserved + claimable + paid`. The paid total includes payouts and any sponsor refund. Fund a particular program with `Open` or `Fund`. A direct wallet transfer to the realm has no program attribution.

### Evidence commitments

Choose a synthetic receipt or milestone file in the submission form, generate a digest, and copy the nonce. Share the original file and nonce privately with the reviewers. The reviewer selects that same file, pastes the nonce, and checks the result against the on-chain commitment before signing. File contents and nonces are processed locally in the browser.

The proof digest is lowercase SHA-256 of the 32 bytes decoded from the hexadecimal nonce, followed by the raw file bytes. The contract then hashes the UTF-8 string `shared-budget/v1\n<program-ID>\n<lane>\n<item-ID>\n<proof-digest>\n`, using decimal IDs and LF line breaks. This commitment is required by `Vote` and `Decide`. For older items, verify the digest with the original submitter's encoding and enter the independently verified commitment.

Reviewers decide whether the off-chain proof is genuine and whether an expense was submitted elsewhere. Sponsors should inspect the pinned policy code, confirm role keys and recipient addresses, and publish ledgers with synthetic evidence on Onyx. Vote eligibility and payment rights follow the configured addresses.

## Run the web app

Use Node.js 20.9 or newer. From the project root, run:

```sh
npm ci
npm run dev
```

The treasury opens the live v2 Program 1 ledger. The program selector also opens the v1 archive. [Local landing page](http://localhost:3000) · [Local treasury](http://localhost:3000/treasury)

Run the web tests with the following commands. The browser suite uses a simulated Adena provider to exercise account switches, the full workflow, and pending receipts across a reload.

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

## Run locally

Use the [Gno v1.8.0 toolchain and source](https://github.com/gnolang/gno/releases/tag/v1.8.0), a Go version supported by that release, and Python 3.11 or newer. With `GNOROOT` set to the source directory and `gno` on your path, run these from the project root.

```sh
gno -C contracts lint ./...
gno -C contracts test ./...
python -B test_local.py "$GNOROOT"
```

On Windows PowerShell, use `python -B test_local.py $env:GNOROOT`. If building the Gno tools from Go on Windows, use `$env:CGO_ENABLED = '0'`. The integration script starts an isolated node from the pinned source, deploys the four packages into its local namespace, and signs transactions with temporary accounts. It checks actual bank and contract balances, authorization, duplicate votes and withdrawals, shared balance, period rollover, program isolation, and automatic closure.

## Onyx CLI

The release namespace is `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`, and Onyx chain ID is `onyx-1`. For transactions, use test-GNOT from the public faucet and a signing key with the relevant role. A read-only query needs no signing key. [Onyx network details](https://docs.gno.land/resources/gnoland-networks/) · [Gno Faucet](https://faucet.gno.land/) · [gnokey guide](https://docs.gno.land/users/interact-with-gnokey/)

```sh
RPC=https://rpc.onyx.testnets.gno.land:443
BASE=gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget
TREASURY="$BASE/treasury/v2"
MAINTENANCE="$BASE/maintenance/v2"
EXPENSES="$BASE/reimbursements/v2"

PROGRAM=1
gnokey query -remote "$RPC" -data "$TREASURY:$PROGRAM" vm/qrender
gnokey query -remote "$RPC" -data "$TREASURY.GetTreasuryBalance()" vm/qeval
```

| Read function | Use |
| --- | --- |
| Treasury `GetProgram(program)` | Sponsor, lifecycle, height windows, ledger totals, and current caps for both policies. |
| Treasury `ListReservations(program, lane, offset, limit)` | Up to 20 items in insertion order. Start at offset 0. |
| Treasury `GetReservation(program, lane, item)` and `GetClaim(program, lane, item)` | Money state, original period, deadline, expiry eligibility, and payment status. |
| Treasury `GetPeriodUsage(program, period)` | Maintenance and Reimbursements usage for the specified period, in that order. |
| Policy `GetRoles(program)`, `GetMilestone(program, item)`, and `GetExpense(program, item)` | Role assignments, evidence commitments, and decisions for the corresponding realm. |

Key entry points for your own funded program, with the implicit `cur realm` argument omitted from the list.

| Realm | Call and arguments in order |
| --- | --- |
| Treasury | `CreateProgram(maintenancePath, reimbursementsPath, maintenancePeriodCap, maintenanceItemCap, reimbursementPeriodCap, reimbursementItemCap, periodBlocks, issueBlocks, maxHoldBlocks)` |
| Maintenance | `Configure(program, coordinator, reviewer1, reviewer2, reviewer3)` |
| Reimbursements | `Configure(program, clerk, financeOfficer)` |
| Treasury | `Open(program)` or `Fund(program)` with attached `ugnot` |
| Maintenance | `SubmitMilestone(program, item, recipient, amount, holdBlocks, proofDigest)`, then `Vote(program, item, evidenceCommitment, approve)` |
| Reimbursements | `SubmitExpense(program, item, recipient, amount, holdBlocks, proofDigest)`, then `Decide(program, item, evidenceCommitment, approve)` |
| Treasury | `Expire(program, lane, item)`, `CloseIssuance(program)`, `FinalizeClose(program)`, and `Withdraw(program, lane, item)`. Use lane `refund` and item `0` for a sponsor withdrawal. |

Example call after configuring the two policies for a program you own.

```sh
gnokey maketx call -remote "$RPC" -chainid onyx-1 \
  -pkgpath "$TREASURY" -func Open -args "$PROGRAM" -send 1000000ugnot \
  -gas-wanted 15000000 -gas-fee 20000ugnot -max-deposit 2000000ugnot \
  -simulate only sponsor
```

Check the simulation and set `-simulate test` to sign, simulate, and broadcast with the same arguments. The wallet that sends a transaction also pays that transaction's gas and storage charges, including when it withdraws a claim.
