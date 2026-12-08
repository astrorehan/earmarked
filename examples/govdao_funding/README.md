# Funding Earmarked from the GovDAO treasury

`propose.gno` is a `gnokey maketx run` script for a GovDAO member. It creates a standard GovDAO **Treasury Payment** proposal that sends `ugnot` from `gno.land/r/gov/dao/treasury/v0` to an Earmarked `deposit/v6` address whose refund address is the GovDAO treasury itself (`g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t` on both mainnet and Onyx).

The GovDAO treasury realm only sends flat payments. Earmarked's `deposit/v6` realm turns that plain send into a purpose-bound earmark whose unused share comes back to the GovDAO treasury at close.

## Run the proposal script

1. Edit the constants at the top of [`propose.gno`](propose.gno):
   - `fundID`: target Earmarked fund ID.
   - `earmark`: team name (for example `"reimbursements"`), or `""` for the general pool.
   - `amountUGNOT`: allocation in `ugnot` (`1 GNOT = 1,000,000 ugnot`).
   - `reason`: plain-English reason shown on the GovDAO proposal page.
2. Simulate first, then broadcast as a GovDAO member key:

```sh
# Dry run (simulate only)
gnokey maketx run \
  -remote "<RPC_URL>" \
  -chainid "<CHAIN_ID>" \
  -gas-wanted 20000000 \
  -gas-fee 20000ugnot \
  -max-deposit 10000000ugnot \
  -simulate only \
  <GOVDAO_MEMBER_KEY> ./examples/govdao_funding/propose.gno

# Broadcast
gnokey maketx run \
  -remote "<RPC_URL>" \
  -chainid "<CHAIN_ID>" \
  -gas-wanted 20000000 \
  -gas-fee 20000ugnot \
  -max-deposit 10000000ugnot \
  -broadcast \
  <GOVDAO_MEMBER_KEY> ./examples/govdao_funding/propose.gno
```

Network values:
- **Onyx testnet:** `-remote https://rpc.onyx.testnets.gno.land:443 -chainid onyx-1`
- **Mainnet:** `-remote https://rpc.gno.land:443 -chainid gnoland-1` (once Earmarked is deployed there; update the `deposit` import path to the mainnet deployment).

## What happens at each step

1. **Vote and execute.** GovDAO members vote on the proposal in `gno.land/r/gov/dao`. Once it passes, anyone executes it and `gno.land/r/gov/dao/treasury/v0` sends the coins to the Earmarked deposit address.
2. **Sweep into the bucket.** Anyone calls `deposit/v6.Sweep(fundID, earmark, "g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t")`. The waiting coins enter the named bucket and the deposit address is recorded as the donor. If the fund closed or the team retired before the sweep, `Sweep` sends the coins straight back to the GovDAO treasury instead.
3. **Spend under team rules.** The team spends from its earmark under its own on-chain approval rule and caps. Other teams cannot spend another team's earmark.
4. **Close and return.** After the fund closes (`CloseIssuance` then `FinalizeClose`), or if the team is retired, anyone calls `deposit/v6.Return(fundID, earmark, "g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t")`. `Return` redeems the deposit address's pro-rata share and forwards it back to the GovDAO treasury address.

## Run the end-to-end test

[`propose_test.gno`](propose_test.gno) runs the full path locally against the Gno v1.8.0 GovDAO realms (`r/gov/dao`, `r/gov/dao/impl/v0`, `r/gov/dao/treasury/v0`) and the release 6 Earmarked realms (`treasury/v6`, `deposit/v6`, `reimbursements/v6`):

- Funds `gno.land/r/gov/dao/treasury/v0` with `500,000 ugnot`.
- Creates a `200,000 ugnot` GovDAO treasury payment proposal using `proposeFunding` from `propose.gno`.
- Votes YES and executes the proposal, asserting `200,000 ugnot` leaves the GovDAO treasury and arrives at the deposit address.
- Sweeps the coins into the `ops` earmark, spends `50,000 ugnot` under dual control, closes and finalizes the fund.
- Calls `deposit.Return` and asserts `150,000 ugnot` lands back on `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, bringing both the bank balance and `govtreasury.Balances("Coins")` to `450,000 ugnot`.

```sh
gno -C examples/govdao_funding mod download -remote-overrides "gno.land=https://rpc.onyx.testnets.gno.land:443"
gno -C examples/govdao_funding test -v .
```
