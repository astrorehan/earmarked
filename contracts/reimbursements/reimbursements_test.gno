package reimbursements

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3"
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
	programID := treasury.CreateProgram(cross(cur), "Town operating costs", 0, 100, 200, 60)
	treasury.AddPolicy(cross(cur), programID, lane, packagePath, 500, 400, false)
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, finance) }),
		"only the program sponsor can configure reimbursements")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, clerk) }), "expense clerk and finance officer must be distinct")
	Configure(cross(cur), programID, lane, clerk, finance)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, clerk, finance) }),
		"reimbursements configuration requires an unconfigured draft")
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, recipient, 100, 40, proof, "") }), "only the expense clerk can submit")
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, finance, 100, 40, proof, "") }), "finance officer cannot be the recipient")
	wantAbort(t, revive(func() { SubmitExpense(cross(cur), programID, recipient, 100, 40, "invalid", "") }),
		"evidence must be a lowercase SHA-256 digest")
	item, available := SubmitExpense(cross(cur), programID, recipient, 100, 40, proof, "Supplies & fees")
	expense := GetExpense(programID, item)
	if item != 1 || available != 400 || expense.Evidence != budget.EvidenceCommitment(programID, lane, 1, proof) ||
		expense.Reservation.Memo != "Supplies & fees" {
		t.Fatalf("unexpected expense: %+v", expense)
	}
	path := number(programID)
	renderHas(t, Render(path), "Expense clerk", "Finance officer", "$help&func=SubmitExpense", "$help&func=RotateRoles")
	renderHas(t, Render(path+"/1"), "$help&func=Decide", "$help&func=CancelExpense")
	wantAbort(t, revive(func() { Decide(cross(cur), programID, item, expense.Evidence, true) }), "only the finance officer can decide")
	wantAbort(t, revive(func() { RotateRoles(cross(cur), programID, newClerk, newFinance) }),
		"only the program sponsor can rotate reimbursement roles")

	testing.SetOriginCaller(sponsor)
	RotateRoles(cross(cur), programID, newClerk, recipient)
	testing.SetOriginCaller(recipient)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, item, expense.Evidence, true) }), "finance officer cannot be the recipient")
	renderHas(t, Render(path+"/1"), "current finance officer is the recipient")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { RotateRoles(cross(cur), programID, newClerk, newClerk) }), "expense clerk and finance officer must be distinct")
	RotateRoles(cross(cur), programID, newClerk, newFinance)
	if GetRoles(programID) != (Roles{Lane: lane, Clerk: newClerk, FinanceOfficer: newFinance}) {
		t.Fatal("both new roles must be returned in the query")
	}
	testing.SetOriginCaller(finance)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, item, expense.Evidence, true) }), "only the finance officer can decide")
	testing.SetOriginCaller(newFinance)
	wantAbort(t, revive(func() { Decide(cross(cur), programID, item, proof, true) }), "expense evidence does not match")
	if Decide(cross(cur), programID, item, expense.Evidence, true) != treasury.Approved {
		t.Fatal("new finance officer must be able to approve the pending expense")
	}
	wantAbort(t, revive(func() { Decide(cross(cur), programID, item, expense.Evidence, false) }), "expense already decided")
	testing.SetOriginCaller(newClerk)
	wantAbort(t, revive(func() { CancelExpense(cross(cur), programID, item) }), "expense already decided")

	rejected, _ := SubmitExpense(cross(cur), programID, recipient, 200, 40, proof, "Duplicated invoice")
	testing.SetOriginCaller(newFinance)
	if Decide(cross(cur), programID, rejected, GetExpense(programID, rejected).Evidence, false) != treasury.Rejected {
		t.Fatal("finance officer's rejection must release the hold")
	}
	testing.SetOriginCaller(newClerk)
	canceled, _ := SubmitExpense(cross(cur), programID, recipient, 200, 40, proof, "")
	testing.SetOriginCaller(clerk)
	wantAbort(t, revive(func() { CancelExpense(cross(cur), programID, canceled) }), "only the expense clerk can cancel")
	testing.SetOriginCaller(newClerk)
	CancelExpense(cross(cur), programID, canceled)
	if expense := GetExpense(programID, canceled); expense.Reservation.Status != treasury.Canceled || expense.Decision != "" {
		t.Fatalf("unexpected canceled expense: %+v", expense)
	}
	if treasury.GetLanePeriodUsage(programID, lane, 0) != 100 || treasury.GetProgram(programID).Balance.Claimable != 100 {
		t.Fatal("only the approved item should retain its period charge and claim")
	}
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
