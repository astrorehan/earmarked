package main

import (
	"chain"
	"chain/banker"
	"testing"

	"gno.land/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4"
	ptreasury "gno.land/p/nt/treasury/v0"
	"gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6"
	"gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6"
	"gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6"
	"gno.land/r/gov/dao"
	govdaoinit "gno.land/r/gov/dao/init/v0"
	govtreasury "gno.land/r/gov/dao/treasury/v0"
)

const (
	expectedGovDAOTreasuryAddr = address("g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t")
	reimbursementsPath         = "gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6"
)

func TestGovDAOTreasuryFundsEarmarkedAndReceivesUnusedShareBack(cur realm, t *testing.T) {
	proposer := chain.PackageAddress("govdao-member")
	sponsor := chain.PackageAddress("fund-sponsor")
	clerk := chain.PackageAddress("team-clerk")
	finance := chain.PackageAddress("team-finance")
	payee := chain.PackageAddress("team-payee")
	keeper := chain.PackageAddress("anyone-keeper")

	testing.SetHeight(100)

	// 1. Initialize GovDAO with one T1 member and fund the real GovDAO treasury realm.
	govdaoinit.InitWithUsers(cross(cur), proposer)
	govTreasuryAddr := address(govtreasury.Address(ptreasury.CoinsBanker{}.ID()))
	if govTreasuryAddr != expectedGovDAOTreasuryAddr {
		t.Fatalf("unexpected GovDAO treasury address: got %s, want %s", govTreasuryAddr, expectedGovDAOTreasuryAddr)
	}
	const initialGovBalance int64 = 500_000
	testing.IssueCoins(govTreasuryAddr, chain.NewCoins(chain.NewCoin(budget.Denom, initialGovBalance)))

	// 2. Create and open an Earmarked fund with one reimbursements team.
	testing.SetOriginCaller(sponsor)
	testing.SetRealm(testing.NewUserRealm(sponsor))
	pid := treasury.CreateProgram(cross(cur), "GovDAO Return Proof", "", 0, 100, 200, 50, 0)
	treasury.AddPolicy(cross(cur), pid, "ops", reimbursementsPath, 500_000, 500_000, false)
	reimbursements.Configure(cross(cur), pid, "ops", clerk, finance)
	testing.SetOriginSend(chain.NewCoins(chain.NewCoin(budget.Denom, 100_000)))
	treasury.Open(cross(cur), pid)
	testing.SetOriginSend(nil)

	// 3. GovDAO member creates a Treasury Payment proposal paying the Earmarked deposit address.
	const allocation int64 = 200_000
	testing.SetOriginCaller(proposer)
	testing.SetRealm(testing.NewUserRealm(proposer))
	propID, depositAddr, refundTo := proposeFunding(
		0, cur, pid, "ops", allocation,
		"Allocate 200,000 ugnot to ops earmark with return to GovDAO treasury",
	)
	if refundTo != govTreasuryAddr {
		t.Fatalf("refund address got %s, want %s", refundTo, govTreasuryAddr)
	}

	// 4. GovDAO votes YES and executes the proposal; coins move from GovDAO treasury to depositAddr.
	dao.MustVoteOnProposalSimple(cross(cur), int64(propID), "YES")
	if accepted := dao.ExecuteProposal(cross(cur), propID); !accepted {
		t.Fatalf("expected GovDAO proposal #%d to execute", propID)
	}
	if got := ugnotOf(govTreasuryAddr); got != initialGovBalance-allocation {
		t.Fatalf("GovDAO treasury balance after payment = %d, want %d", got, initialGovBalance-allocation)
	}
	if got := ugnotOf(depositAddr); got != allocation {
		t.Fatalf("deposit address balance after payment = %d, want %d", got, allocation)
	}

	// 5. Anyone sweeps the waiting coins into the ops earmark bucket.
	testing.SetOriginCaller(keeper)
	testing.SetRealm(testing.NewUserRealm(keeper))
	if swept := deposit.Sweep(cross(cur), pid, "ops", govTreasuryAddr); swept != allocation {
		t.Fatalf("sweep returned %d, want %d", swept, allocation)
	}
	if got := ugnotOf(depositAddr); got != 0 {
		t.Fatalf("deposit address balance after sweep = %d, want 0", got)
	}
	if bucket := treasury.GetBucket(pid, "ops"); bucket.Contributed != allocation || bucket.Balance.Available != allocation {
		t.Fatalf("unexpected ops earmark bucket after sweep: %+v", bucket)
	}

	// 6. The team spends 50,000 ugnot under its dual-control rule; payee collects it.
	const spent int64 = 50_000
	proof := "29b3d9914b5af7272b4a89af0a9427ff6dc8ee75cf28739414fc2a46372fd38f"
	testing.SetOriginCaller(clerk)
	testing.SetRealm(testing.NewUserRealm(clerk))
	itemID, _ := reimbursements.SubmitExpense(cross(cur), pid, "ops", payee, spent, 10, proof, "RPC node hosting")
	ev := reimbursements.GetExpense(pid, "ops", itemID).Evidence

	testing.SetOriginCaller(finance)
	testing.SetRealm(testing.NewUserRealm(finance))
	reimbursements.Decide(cross(cur), pid, "ops", itemID, ev, true)

	testing.SetOriginCaller(payee)
	testing.SetRealm(testing.NewUserRealm(payee))
	treasury.Withdraw(cross(cur), pid, "ops", itemID)
	if got := ugnotOf(payee); got != spent {
		t.Fatalf("payee balance = %d, want %d", got, spent)
	}

	// 7. Sponsor closes and finalizes the fund.
	testing.SetOriginCaller(sponsor)
	testing.SetRealm(testing.NewUserRealm(sponsor))
	treasury.CloseIssuance(cross(cur), pid)
	treasury.FinalizeClose(cross(cur), pid)

	// 8. Anyone calls deposit.Return; the unused 150,000 ugnot returns to the GovDAO treasury.
	const expectedReturn = allocation - spent
	testing.SetOriginCaller(keeper)
	testing.SetRealm(testing.NewUserRealm(keeper))
	if returned := deposit.Return(cross(cur), pid, "ops", govTreasuryAddr); returned != expectedReturn {
		t.Fatalf("deposit.Return = %d, want %d", returned, expectedReturn)
	}

	wantFinalGov := initialGovBalance - spent
	if got := ugnotOf(govTreasuryAddr); got != wantFinalGov {
		t.Fatalf("GovDAO treasury bank balance = %d, want %d", got, wantFinalGov)
	}
	if got := ugnotOf(depositAddr); got != 0 {
		t.Fatalf("deposit address balance after return = %d, want 0", got)
	}
	balances := govtreasury.Balances(ptreasury.CoinsBanker{}.ID())
	if len(balances) != 1 || balances[0].Denom != budget.Denom || balances[0].Amount != wantFinalGov {
		t.Fatalf("GovDAO treasury Balances(Coins) = %+v, want %d ugnot", balances, wantFinalGov)
	}
}

func ugnotOf(addr address) int64 {
	return banker.NewReadonlyBanker().GetCoin(addr, budget.Denom)
}
