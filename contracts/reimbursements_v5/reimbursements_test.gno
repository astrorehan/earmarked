package reimbursements

import (
	"chain"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v3"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4"
)

const proof = "29b3d9914b5af7272b4a89af0a9427ff6dc8ee75cf28739414fc2a46372fd38f"

func TestExpenseDecisionBindsOriginalClerk(cur realm, t *testing.T) {
	const lane = "running-costs"
	sponsor := chain.PackageAddress("sponsor")
	clerk := testing.NewCodeRealm("gno.land/r/demo/expense_clerk/v1")
	finance, recipient := chain.PackageAddress("finance"), chain.PackageAddress("recipient")
	nextClerk, nextFinance := chain.PackageAddress("next-clerk"), chain.PackageAddress("next-finance")
	id := configureReimbursementLane(cur, sponsor, lane, clerk.Address(), finance)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), id)
	testing.SetOriginSend(nil)

	testing.SetRealm(clerk)
	itemID, _ := SubmitExpense(cross(cur), id, lane, recipient, 100, 40, proof, "Supplies")
	expense := GetExpense(id, lane, itemID)
	if expense.SubmittedBy != clerk.Address() {
		t.Fatalf("expense should record the submitting realm address: %+v", expense)
	}
	wantAbort(t, revive(func() { RotateRoles(cross(cur), id, lane, nextClerk, nextFinance) }),
		"only the program sponsor can rotate reimbursement roles")

	path := number(id) + "/" + lane + "/" + number(itemID)
	for _, conflict := range []struct {
		officer runtime.Realm
		role    string
	}{
		{testing.NewUserRealm(recipient), "recipient"},
		{clerk, "submitting clerk"},
	} {
		testing.SetOriginCaller(sponsor)
		RotateRoles(cross(cur), id, lane, nextClerk, conflict.officer.Address())
		testing.SetRealm(conflict.officer)
		for _, approve := range []bool{true, false} {
			wantAbort(t, revive(func() { Decide(cross(cur), id, lane, itemID, expense.Evidence, approve) }),
				"finance officer cannot be the "+conflict.role)
		}
		if got := GetExpense(id, lane, itemID); got != expense {
			t.Fatalf("blocked decisions changed the expense: %+v", got)
		}
		if got := treasury.GetProgram(id); got.ActiveReservations != 1 || got.Balance != (budget.Ledger{Funded: 500, Available: 400, Reserved: 100}) {
			t.Fatalf("blocked decisions changed the reservation balance: %+v", got.Balance)
		}
		page := Render(path)
		if !strings.Contains(page, "**Submitted by** "+string(clerk.Address())) ||
			!strings.Contains(page, "current finance officer is the "+conflict.role) ||
			strings.Contains(page, "$help&func=Decide") || !strings.Contains(page, "$help&func=CancelExpense") {
			t.Fatalf("unexpected expense page with a conflicted finance officer:\n%s", page)
		}
	}

	testing.SetOriginCaller(nextClerk)
	otherID, _ := SubmitExpense(cross(cur), id, lane, recipient, 80, 40, proof, "Travel")
	other := GetExpense(id, lane, otherID)
	if other.SubmittedBy != nextClerk {
		t.Fatalf("each expense should record its own clerk: %+v", other)
	}
	testing.SetRealm(clerk)
	if Decide(cross(cur), id, lane, otherID, other.Evidence, false) != treasury.Rejected {
		t.Fatal("the former clerk should be able to reject an expense filed by the current clerk")
	}

	testing.SetOriginCaller(sponsor)
	RotateRoles(cross(cur), id, lane, nextClerk, nextFinance)
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { Decide(cross(cur), id, lane, itemID, expense.Evidence, true) }), "only the finance officer can decide")
	testing.SetOriginCaller(nextFinance)
	if !strings.Contains(Render(path), "$help&func=Decide") {
		t.Fatal("an independent finance officer should restore the decision links")
	}
	if Decide(cross(cur), id, lane, itemID, expense.Evidence, true) != treasury.Approved {
		t.Fatal("an independent replacement finance officer should approve the pending expense")
	}
	if got := treasury.GetProgram(id); got.ActiveReservations != 0 || got.Balance != (budget.Ledger{Funded: 500, Available: 400, Claimable: 100}) {
		t.Fatalf("approval and rejection produced an unexpected balance: %+v", got.Balance)
	}
	if used := treasury.GetLanePeriodUsage(id, lane, 0); used != 100 {
		t.Fatalf("only the approved expense should count against the cap, got %d", used)
	}
}

func TestRotatedReimbursementLaneReleasesCanceledAndExpiredHolds(cur realm, t *testing.T) {
	const lane = "reimbursements"
	sponsor, recipient := chain.PackageAddress("sponsor"), chain.PackageAddress("recipient")
	clerk, finance := chain.PackageAddress("clerk"), chain.PackageAddress("finance")
	nextClerk, nextFinance := chain.PackageAddress("next-clerk"), chain.PackageAddress("next-finance")
	id := configureReimbursementLane(cur, sponsor, lane, clerk, finance)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), id)
	testing.SetOriginSend(nil)

	testing.SetOriginCaller(clerk)
	canceled, _ := SubmitExpense(cross(cur), id, lane, recipient, 60, 20, proof, "Canceled invoice")
	expiring, _ := SubmitExpense(cross(cur), id, lane, recipient, 90, 10, proof, "Overdue invoice")
	testing.SetOriginCaller(sponsor)
	RotateRoles(cross(cur), id, lane, nextClerk, nextFinance)
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { CancelExpense(cross(cur), id, lane, canceled) }), "only the expense clerk can cancel")
	testing.SetOriginCaller(nextClerk)
	CancelExpense(cross(cur), id, lane, canceled)
	if got := GetExpense(id, lane, canceled); got.Reservation.Status != treasury.Canceled || got.SubmittedBy != clerk || got.Decision != "" {
		t.Fatalf("unexpected canceled expense: %+v", got)
	}
	if got := treasury.GetProgram(id); got.ActiveReservations != 1 || got.Balance != (budget.Ledger{Funded: 500, Available: 410, Reserved: 90}) {
		t.Fatalf("cancellation produced an unexpected balance: %+v", got.Balance)
	}

	expense := GetExpense(id, lane, expiring)
	testing.SetHeight(expense.Reservation.Deadline)
	testing.SetOriginCaller(nextFinance)
	for _, approve := range []bool{true, false} {
		wantAbort(t, revive(func() { Decide(cross(cur), id, lane, expiring, expense.Evidence, approve) }),
			"reservation deadline reached")
	}
	testing.SetOriginCaller(chain.PackageAddress("outsider"))
	treasury.Expire(cross(cur), id, lane, expiring)
	if got := GetExpense(id, lane, expiring); got.Reservation.Status != treasury.Expired || got.SubmittedBy != clerk || got.Decision != "" {
		t.Fatalf("unexpected expired expense: %+v", got)
	}
	if got := treasury.GetProgram(id); got.ActiveReservations != 0 || got.Balance != (budget.Ledger{Funded: 500, Available: 500}) {
		t.Fatalf("expiry produced an unexpected balance: %+v", got.Balance)
	}
	if used := treasury.GetLanePeriodUsage(id, lane, 0); used != 0 {
		t.Fatalf("cancellation and expiry should release the cap, got usage %d", used)
	}
}

func configureReimbursementLane(cur realm, sponsor address, lane string, clerk, finance address) int64 {
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	id := treasury.CreateProgram(cross(cur), "Town operating costs", "", 0, 100, 200, 60, 0)
	treasury.AddPolicy(cross(cur), id, lane, realmPath, 500, 400, false)
	Configure(cross(cur), id, lane, clerk, finance)
	return id
}

func wantAbort(t *testing.T, got any, want string) {
	t.Helper()
	if got != want {
		t.Fatalf("abort got %v, want %q", got, want)
	}
}
