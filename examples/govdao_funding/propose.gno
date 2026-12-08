// MsgRun script for a GovDAO member to propose funding an Earmarked bucket from
// the GovDAO treasury (gno.land/r/gov/dao/treasury/v0).
//
// The payment targets the Earmarked deposit address whose refund address is the
// GovDAO treasury itself (g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t). Once the
// proposal passes and executes:
//  1. Anyone calls deposit.Sweep to move the coins into the Earmarked bucket.
//  2. The team spends under its own on-chain approval rules and caps.
//  3. When the fund closes (or the team retires), anyone calls deposit.Return
//     and the unused pro-rata share returns to the GovDAO treasury.
//
// Run with `gnokey maketx run` (see README.md in this folder).
package main

import (
	"chain"

	ptreasury "gno.land/p/nt/treasury/v0"
	"gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6"
	"gno.land/r/gov/dao"
	"gno.land/r/gov/dao/impl/v0"
	govtreasury "gno.land/r/gov/dao/treasury/v0"
)

const (
	// Edit these parameters before broadcasting with gnokey maketx run.
	fundID      int64  = 3                // target Earmarked fund ID
	earmark     string = "reimbursements" // team name, or "" for the general pool
	amountUGNOT int64  = 200_000          // amount in ugnot (1 GNOT = 1,000,000 ugnot)
	reason      string = "Fund Earmarked fund #3 reimbursements bucket; unused share returns to GovDAO treasury at close."
)

func proposeFunding(_ int, rlm realm, fund int64, lane string, amount int64, memo string) (dao.ProposalID, address, address) {
	refundTo := address(govtreasury.Address(ptreasury.CoinsBanker{}.ID()))
	depositAddr := deposit.DepositAddress(fund, lane, refundTo)

	coins := chain.NewCoins(chain.NewCoin("ugnot", amount))
	payment := ptreasury.NewCoinsPayment(coins, depositAddr)
	req := impl.NewTreasuryPaymentRequest(cross(rlm), payment, memo)
	pid := dao.MustCreateProposal(cross(rlm), req)
	return pid, depositAddr, refundTo
}

func main(cur realm) {
	pid, depositAddr, refundTo := proposeFunding(0, cur, fundID, earmark, amountUGNOT, reason)
	println("Created GovDAO proposal #" + pid.String())
	println("Deposit address: " + string(depositAddr))
	println("Refund address:  " + string(refundTo))
}
