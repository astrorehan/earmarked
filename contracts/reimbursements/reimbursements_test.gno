package reimbursements

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v3"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4"
)

const proof = "29b3d9914b5af7272b4a89af0a9427ff6dc8ee75cf28739414fc2a46372fd38f"

func TestExpenseDualControlAndRoleRotation(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	clerk, finance := chain.PackageAddress("clerk"), chain.PackageAddress("finance")
	recipient := chain.PackageAddress("recipient")
	newClerk, newFinance := chain.PackageAddress("new-clerk"), chain.PackageAddress("new-finance")
	const lane = "running-costs"
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	programID := treasury.CreateProgram(cross(cur), "Town operating costs", "", 0, 100, 200, 60, 0)
	treasury.AddPolicy(cross(cur), programID, lane, realmPath, 500, 400, false)
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, finance) }),
		"only the program sponsor can configure reimbursements")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, clerk) }), "expense clerk and finance officer must be distinct")
	Configure(cross(cur), programID, lane, clerk, finance)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, finance) }),
		"policy registration requires an unconfigured draft")
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, lane, recipient, 100, 40, proof, "") }), "only the expense clerk can submit")
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, lane, finance, 100, 40, proof, "") }), "finance officer cannot be the recipient")
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, lane, recipient, 100, 40, "invalid", "") }),
		"evidence must be a lowercase SHA-256 digest")
	item, available := SubmitExpense(cross(cur), programID, lane, recipient, 100, 40, proof, "Supplies & fees")
	expense := GetExpense(programID, lane, item)
	if item != 1 || available != 400 || expense.Evidence != budget.EvidenceCommitment(programID, lane, 1, proof) ||
		expense.Reservation.Memo != "Supplies & fees" {
		t.Fatalf("unexpected expense: %+v", expense)
	}
	path := number(programID) + "/" + lane
	renderHas(t, Render(path), "Expense clerk", "Finance officer", "$help&func=SubmitExpense", "$help&func=RotateRoles")
	renderHas(t, Render(path+"/1"), "$help&func=Decide", "$help&func=CancelExpense")
	wantAbort(t, revive(func() { Decide(cross(cur), programID, lane, item, expense.Evidence, true) }), "only the finance officer can decide")
	wantAbort(t, revive(func() { RotateRoles(cross(cur), programID, lane, newClerk, newFinance) }),
		"only the program sponsor can rotate reimbursement roles")

	testing.SetOriginCaller(sponsor)
	RotateRoles(cross(cur), programID, lane, newClerk, recipient)
	testing.SetOriginCaller(recipient)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, lane, item, expense.Evidence, true) }), "finance officer cannot be the recipient")
	renderHas(t, Render(path+"/1"), "current finance officer is the recipient")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { RotateRoles(cross(cur), programID, lane, newClerk, newClerk) }), "expense clerk and finance officer must be distinct")
	RotateRoles(cross(cur), programID, lane, newClerk, newFinance)
	if GetRoles(programID, lane) != (Roles{Lane: lane, Clerk: newClerk, FinanceOfficer: newFinance}) {
		t.Fatal("both new roles must be returned in the query")
	}
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, lane, item, expense.Evidence, true) }), "only the finance officer can decide")
	testing.SetOriginCaller(newFinance)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, lane, item, proof, true) }), "expense evidence does not match")
	if Decide(cross(cur), programID, lane, item, expense.Evidence, true) != treasury.Approved {
		t.Fatal("new finance officer must be able to approve the pending expense")
	}
	wantAbort(t, revive(func() { Decide(cross(cur), programID, lane, item, expense.Evidence, false) }), "expense already decided")
	testing.SetOriginCaller(newClerk)
	wantAbort(t, revive(func() { CancelExpense(cross(cur), programID, lane, item) }), "expense already decided")

	rejected, _ := SubmitExpense(cross(cur), programID, lane, recipient, 200, 40, proof, "Duplicated invoice")
	testing.SetOriginCaller(newFinance)
	if Decide(cross(cur), programID, lane, rejected, GetExpense(programID, lane, rejected).Evidence, false) != treasury.Rejected {
		t.Fatal("finance officer's rejection must release the hold")
	}
	testing.SetOriginCaller(newClerk)
	canceled, _ := SubmitExpense(cross(cur), programID, lane, recipient, 200, 40, proof, "")
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { CancelExpense(cross(cur), programID, lane, canceled) }), "only the expense clerk can cancel")
	testing.SetOriginCaller(newClerk)
	CancelExpense(cross(cur), programID, lane, canceled)
	if expense := GetExpense(programID, lane, canceled); expense.Reservation.Status != treasury.Canceled || expense.Decision != "" {
		t.Fatalf("unexpected canceled expense: %+v", expense)
	}
	if treasury.GetLanePeriodUsage(programID, lane, 0) != 100 || treasury.GetProgram(programID).Balance.Claimable != 100 {
		t.Fatal("only the approved item should retain its period charge and claim")
	}
}

func TestExpenseLanesAndRealmClerk(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	clerk := testing.NewCodeRealm("gno.land/r/demo/expense_clerk/v1")
	finance, anotherFinance := chain.PackageAddress("finance"), chain.PackageAddress("finance-two")
	recipient, outsider := chain.PackageAddress("recipient"), chain.PackageAddress("outsider")
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	id := treasury.CreateProgram(cross(cur), "Operating costs", "", 0, 20, 100, 20, 0)
	for _, lane := range []string{"supplies", "utilities"} {
		treasury.AddPolicy(cross(cur), id, lane, realmPath, 100, 100, false)
	}
	Configure(cross(cur), id, "supplies", clerk.Address(), finance)
	Configure(cross(cur), id, "utilities", clerk.Address(), anotherFinance)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 200}})
	treasury.Open(cross(cur), id)
	testing.SetRealm(clerk)
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), id, "supplies", recipient, 50, 10, proof, "") }), "unexpected attached coins")
	testing.SetOriginSend(nil)
	supplies, _ := SubmitExpense(cross(cur), id, "supplies", recipient, 50, 10, proof, "")
	utilities, _ := SubmitExpense(cross(cur), id, "utilities", recipient, 30, 10, proof, "")
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { Decide(cross(cur), id, "utilities", utilities, proof, true) }), "only the finance officer can decide")
	if supplies != 1 || utilities != 1 || Decide(cross(cur), id, "supplies", supplies, GetExpense(id, "supplies", supplies).Evidence, false) != treasury.Rejected {
		t.Fatal("each expense lane must have its own IDs and roles")
	}
	testing.SetOriginCaller(outsider)
	wantAbort(t, revive(func() { PruneClosed(cross(cur), id, "supplies") }), "only the program sponsor can prune reimbursements")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { PruneClosed(cross(cur), id, "supplies") }), "pruning requires an unpruned closed lane with no unpaid claims or pending reservations")
}

func wantAbort(t *testing.T, got any, want string) {
	t.Helper()
	if got != want {
		t.Errorf("abort got %v, want %q", got, want)
	}
}

func renderHas(t *testing.T, page string, parts ...string) {
	t.Helper()
	for _, part := range parts {
		if !strings.Contains(page, part) {
			t.Errorf("render missing %q", part)
		}
	}
}
