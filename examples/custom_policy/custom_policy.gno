// Package custom_policy shows a lane where one approver can award a micro-grant.
package custom_policy

import (
	"chain/runtime"
	"chain/runtime/unsafe"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3"
)

const packagePath = "gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/custom_policy/v1"

var approvers = make(map[int64]address)

func Configure(cur realm, programID int64, lane string, approver address) {
	runtime.AssertOriginCall()
	caller := callerAddress(cur)
	if caller != treasury.GetProgram(programID).Sponsor {
		panic("only the sponsor can configure micro-grants")
	}
	budget.RequireAddress(approver)
	// Registration checks the draft, lane, and pinned realm identity.
	treasury.RegisterPolicy(cross(cur), programID, lane)
	approvers[programID] = approver
}

func ApproveGrant(cur realm, programID int64, recipient address, amount int64, memo string) int64 {
	runtime.AssertOriginCall()
	caller := callerAddress(cur)
	if caller != approvers[programID] {
		panic("only the configured micro-grant approver can award grants")
	}
	if caller == recipient {
		panic("approver cannot award their own grant")
	}
	deadline := budget.Add(runtime.ChainHeight(), 1)
	itemID, _ := treasury.Reserve(cross(cur), programID, recipient, amount, deadline, memo)
	treasury.Approve(cross(cur), programID, itemID)
	return itemID
}

func callerAddress(cur realm) address {
	if !cur.IsCurrent() || cur.PkgPath() != packagePath || !cur.Previous().IsUserCall() {
		panic("direct micro-grant policy call required")
	}
	if len(unsafe.OriginSend()) != 0 {
		panic("unexpected attached coins")
	}
	return cur.Previous().Address()
}
