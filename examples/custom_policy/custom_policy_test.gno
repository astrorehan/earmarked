package custom_policy

import (
	"chain"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3"
)

func TestMicroGrantCreatesAClaim(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	approver := chain.PackageAddress("approver")
	recipient := chain.PackageAddress("recipient")
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(100)
	programID := treasury.CreateProgram(cross(cur), "Community grants", 5000, 20, 20, 5)
	treasury.AddPolicy(cross(cur), programID, "micro-grants", packagePath, 100000, 25000, false)
	Configure(cross(cur), programID, "micro-grants", approver)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 50000}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	testing.SetOriginCaller(approver)
	id := ApproveGrant(cross(cur), programID, recipient, 20000, "Seed packets")
	claim := treasury.GetClaim(programID, "micro-grants", id)
	if id != 1 || !claim.Exists || claim.Recipient != recipient || claim.Amount != 20000 || claim.Paid {
		t.Fatalf("unexpected grant claim: %+v", claim)
	}
}
