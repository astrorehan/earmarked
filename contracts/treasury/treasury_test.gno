package treasury

import (
	"chain"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v3"
)

const (
	grantsPath    = "gno.land/r/demo/grants/v1"
	billsPath     = "gno.land/r/demo/bills/v1"
	emergencyPath = "gno.land/r/demo/emergency/v1"
)

func TestProgramLifecycle(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	recipient := chain.PackageAddress("recipient")
	observer := chain.PackageAddress("observer")
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(100)
	id := CreateProgram(cross(cur), "Village *repairs*", "", 100000, 20, 200, 80, 0)
	AddPolicy(cross(cur), id, "grants", grantsPath, 800000, 650000, false)
	AddPolicy(cross(cur), id, "bills", billsPath, 500000, 350000, false)
	AddPolicy(cross(cur), id, "emergency", emergencyPath, 700000, 400000, true)
	assertAbort(t, revive(func() { Open(cross(cur), id) }), "all policies must be registered before opening")

	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	RegisterPolicy(cross(cur), id, "grants")
	testing.SetRealm(testing.NewCodeRealm(billsPath))
	RegisterPolicy(cross(cur), id, "bills")
	testing.SetRealm(testing.NewCodeRealm(emergencyPath))
	RegisterPolicy(cross(cur), id, "emergency")
	testing.SetOriginCaller(sponsor)
	assertAbort(t, revive(func() { Open(cross(cur), id) }), "attach a positive amount of ugnot only")
	coins := chain.Coins{{Denom: budget.Denom, Amount: 1000000}}
	testing.SetOriginSend(coins)
	testing.IssueCoins(chain.PackageAddress(realmPath), coins)
	Open(cross(cur), id)
	testing.SetOriginSend(nil)
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "extra", "gno.land/r/demo/extra/v1", 1, 1, false) }),
		"policies can only be added to a draft")

	view := GetProgram(id)
	if view.Title != "Village *repairs*" || view.Status != Active || view.IssueEndHeight != 300 ||
		len(view.Policies) != 3 || !view.Policies[1].Registered || !view.Policies[2].CanBreachFloor {
		t.Fatalf("unexpected open view: %+v", view)
	}
	if check := CheckSpend(id, "grants", 1); check.PoolRoom != 900000 || !check.Allowed {
		t.Fatalf("initial floor: %+v", check)
	}
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	g, available := Reserve(cross(cur), id, "grants", recipient, 600000, 150, "Repair bridge")
	if g != 1 || available != 400000 {
		t.Fatal("first grant did not reserve the expected amount")
	}
	testing.SetRealm(testing.NewCodeRealm(billsPath))
	b, available := Reserve(cross(cur), id, "bills", recipient, 300000, 120, "Utility invoice")
	if b != 1 || available != 100000 {
		t.Fatal("bills must allocate their own item IDs against the shared balance")
	}
	if check := CheckSpend(id, "bills", 100000); check.Allowed || check.BindingConstraint != "reserve_floor" || check.MaxAllowed != 0 {
		t.Fatalf("protected balance should block bills: %+v", check)
	}
	if check := CheckSpend(id, "bills", 200000); check.BindingConstraint != "shared_balance" || check.Shortfall != 200000 {
		t.Fatalf("cash shortfall should be distinguished: %+v", check)
	}
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "bills", recipient, 100000, 150, "") }), "reserve floor exceeded")
	testing.SetRealm(testing.NewCodeRealm(emergencyPath))
	e, available := Reserve(cross(cur), id, "emergency", recipient, 100000, 155, "Urgent work")
	if e != 1 || available != 0 {
		t.Fatal("priority lane must be able to spend the protected reserve")
	}
	Approve(cross(cur), id, "emergency", e)
	usage := GetPeriodUsage(id, 0)
	if len(usage) != 3 || usage[1].Lane != "bills" || usage[1].Used != 300000 || usage[2].Used != 100000 {
		t.Fatalf("unexpected period usage: %+v", usage)
	}

	base := number(id)
	requireParts(t, Render(""), "Program Directory", "$help&func=CreateProgram", "Total value locked", programURL(id))
	requireParts(t, Render(base), "Village \\*repairs\\*", "data:image/svg+xml;base64,", "Protected reserve floor",
		"Utility invoice", base+"/check/bills/1", "$help&func=Withdraw")
	requireParts(t, Render(base+"/check/bills/100000"), "Spending Check", "FAIL", "Shared available balance",
		"Item cap", "Period budget", "Reserve floor", "Maximum reservable", "Shortfall")
	requireParts(t, Render(base+"/period/0"), "| bills | 300,000 ugnot", "check/bills/1", "$help&func=Fund")
	requireParts(t, Render(base+"/emergency/1"), "Urgent work", "$help&func=Withdraw")

	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	Cancel(cross(cur), id, "grants", g)
	if GetReservation(id, "grants", g).Status != Canceled || GetLanePeriodUsage(id, "grants", 0) != 0 {
		t.Fatal("cancel did not return the grant's period room")
	}
	testing.SetOriginCaller(observer)
	testing.SetHeight(119)
	assertAbort(t, revive(func() { Expire(cross(cur), id, "bills", b) }), "reservation has not reached its deadline")
	testing.SetHeight(120)
	requireParts(t, Render(base+"/bills/1"), "$help&func=Expire")
	testing.SetRealm(testing.NewCodeRealm(billsPath))
	assertAbort(t, revive(func() { Approve(cross(cur), id, "bills", b) }), "reservation deadline reached")
	testing.SetOriginCaller(observer)
	Expire(cross(cur), id, "bills", b)
	if GetReservation(id, "bills", b).Status != Expired || GetLanePeriodUsage(id, "bills", 0) != 0 ||
		GetProgram(id).CurrentPeriod != 1 {
		t.Fatal("expire must release the origin period at the rollover boundary")
	}

	assertAbort(t, revive(func() { UpdateReserveFloor(cross(cur), id, 0) }), "only the program sponsor can do that")
	testing.SetOriginCaller(sponsor)
	UpdateReserveFloor(cross(cur), id, 200000)
	if check := CheckSpend(id, "grants", 650000); !check.Allowed || check.PoolRoom != 700000 {
		t.Fatalf("floor update did not affect preflight: %+v", check)
	}
	requireParts(t, Render(base+"/check/grants/100000"), "PASS", "700,000 ugnot")
	CloseIssuance(cross(cur), id)
	requireParts(t, Render(base), "$help&func=FinalizeClose")
	testing.SetOriginCaller(observer)
	testing.SetHeight(143)
	FinalizeClose(cross(cur), id)
	testing.SetHeight(999)
	view = GetProgram(id)
	if view.Status != Closed || view.ClosedHeight != 143 || view.ClosedPeriod != 1 || view.CurrentPeriod != 1 || view.IssueClosedHeight != 120 ||
		view.Balance.Claimable != 1000000 || view.Balance.Available != 0 || view.ActiveReservations != 0 {
		t.Fatalf("unexpected closed view: %+v", view)
	}
	requireParts(t, Render(base+"/refund/0"), "900,000 ugnot", "$help&func=Withdraw")
	assertAbort(t, revive(func() { Withdraw(cross(cur), id, "emergency", e) }), "claim is payable only to its recipient")
	testing.SetOriginCaller(sponsor)
	assertAbort(t, revive(func() { PruneClosed(cross(cur), id) }),
		"pruning requires an unpruned closed program with no unpaid claims or pending reservations")
	Withdraw(cross(cur), id, budget.RefundLane, 0)
	testing.SetOriginCaller(recipient)
	Withdraw(cross(cur), id, "emergency", e)
	assertAbort(t, revive(func() { Withdraw(cross(cur), id, "emergency", e) }), "claim already paid")
	cash, owed := GetTreasuryBalance()
	if cash != 0 || owed != 0 {
		t.Fatalf("withdrawals did not drain program balances: %d, %d", cash, owed)
	}
	requireParts(t, Render(base), "$help&func=PruneClosed")

	testing.SetOriginCaller(sponsor)
	if count := PruneClosed(cross(cur), id); count != 3 {
		t.Fatalf("pruned %d items, want 3", count)
	}
	view = GetProgram(id)
	view.Balance.AssertConserved()
	if !view.Pruned || view.Balance.Paid != 1000000 || len(view.Policies) != 3 ||
		len(ListReservations(id, "bills", 0, 20)) != 0 || GetLanePeriodUsage(id, "emergency", 0) != 0 ||
		GetClaim(id, "emergency", e).Exists || !GetClaim(id, budget.RefundLane, 0).Paid {
		t.Fatal("pruning must delete history and preserve the closed summary and refund")
	}
	for _, rule := range mustProgram(id).policies {
		if rule.items != nil || rule.usage != nil {
			t.Fatal("pruning retained an AVL tree")
		}
	}
	requireParts(t, Render(base+"/emergency/1"), "Reservation records were pruned")
	assertAbort(t, revive(func() { PruneClosed(cross(cur), id) }),
		"pruning requires an unpruned closed program with no unpaid claims or pending reservations")
}

func TestPolicyRegistrationAndPagination(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	outsider := chain.PackageAddress("outsider")
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(10)
	id := CreateProgram(cross(cur), "", "", 0, 10, 50, 10, 0)
	assertAbort(t, revive(func() { Open(cross(cur), id) }), "opening requires a draft with at least one policy")
	AddPolicy(cross(cur), id, "lane0", grantsPath, 30, 20, false)
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane0", billsPath, 30, 20, false) }), "policy lane already added")
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "check", billsPath, 30, 20, false) }), "reserved policy lane name")
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane1", realmPath, 30, 20, false) }), "expected a versioned policy realm path")
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane1", "gno.land/r/demo/no-version", 30, 20, false) }), "expected a versioned policy realm path")
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane1", "gno.land/r/demo/v1/v2", 30, 20, false) }), "expected a versioned policy realm path")
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane1", billsPath, 10, 20, false) }), "policy caps require 0 < item cap <= period cap")
	assertAbort(t, revive(func() { RegisterPolicy(cross(cur), id, "lane0") }), "caller is not the pinned policy for this lane")

	testing.SetRealm(runtime.NewRealm(outsider, grantsPath))
	assertAbort(t, revive(func() { RegisterPolicy(cross(cur), id, "lane0") }), "caller is not the pinned policy for this lane")
	testing.SetRealm(runtime.NewRealm(chain.PackageAddress(grantsPath), billsPath))
	assertAbort(t, revive(func() { RegisterPolicy(cross(cur), id, "lane0") }), "caller is not the pinned policy for this lane")
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "lane0", outsider, 1, 11, "") }), "policy is not registered")
	RegisterPolicy(cross(cur), id, "lane0")
	assertAbort(t, revive(func() { RegisterPolicy(cross(cur), id, "lane0") }), "policy registration requires an unconfigured draft")
	testing.SetOriginCaller(outsider)
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane1", billsPath, 30, 20, false) }), "only the program sponsor can do that")
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "lane0", outsider, 1, 11, "") }), "caller is not the pinned policy for this lane")

	testing.SetOriginCaller(sponsor)
	AddPolicy(cross(cur), id, "lane1", grantsPath, 30, 20, false)
	for i := int64(2); i < 8; i++ {
		AddPolicy(cross(cur), id, "lane"+number(i), "gno.land/r/demo/policy/v"+number(i), 30, 20, false)
	}
	assertAbort(t, revive(func() { AddPolicy(cross(cur), id, "lane8", emergencyPath, 30, 20, false) }), "a program can have at most 8 policies")
	view := GetProgram(id)
	if len(view.Policies) != 8 || view.Policies[7].Lane != "lane7" {
		t.Fatal("eight distinct lanes must be stored in insertion order")
	}
	assertPanic(t, "program is not accepting reservations", func() { CheckSpend(id, "lane0", 1) })
	for i := 0; i < 22; i++ {
		CreateProgram(cross(cur), "", "", 0, 10, 50, 10, 0)
	}
	page := ListPrograms(1, 3)
	if len(page) != 3 || page[0].ID != id+21 || page[1].ID != id+20 || page[2].ID != id+19 {
		t.Fatalf("program pagination across digit boundaries: %+v", page)
	}
	if len(ListPrograms(int(id+22), 20)) != 0 {
		t.Fatal("offset beyond the last program must return an empty list")
	}
	requireParts(t, Render(""), "Page 1 of 2", ":page/2")
	assertPanic(t, "offset must be non-negative and limit must be 1 to 20", func() { ListPrograms(-1, 20) })
	assertPanic(t, "offset must be non-negative and limit must be 1 to 20", func() { ListReservations(id, "lane0", 0, 21) })
}

func TestItemIDsAndAutomaticIssuanceCutoff(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	recipient := chain.PackageAddress("recipient")
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(100)
	id := CreateProgram(cross(cur), "", "", 0, 2, 5, 10, 0)
	AddPolicy(cross(cur), id, "grants", grantsPath, 100, 20, false)
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	RegisterPolicy(cross(cur), id, "grants")
	testing.SetOriginCaller(sponsor)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 200}})
	Open(cross(cur), id)
	testing.SetOriginSend(nil)
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "grants", recipient, 21, 105, "") }), "item cap exceeded")
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "grants", chain.PackageAddress(realmPath), 1, 105, "") }),
		"the treasury cannot be an item recipient")
	for expected := int64(1); expected <= 12; expected++ {
		item, _ := Reserve(cross(cur), id, "grants", recipient, 1, 110, "")
		if item != expected {
			t.Fatalf("item ID %d, want %d", item, expected)
		}
		Reject(cross(cur), id, "grants", item)
	}
	page := ListReservations(id, "grants", 8, 3)
	if len(page) != 3 || page[0].ID != 9 || page[1].ID != 10 || page[2].ID != 11 {
		t.Fatalf("reservation pagination across digit boundaries: %+v", page)
	}
	testing.SetHeight(105)
	if GetProgram(id).Status != IssuanceClosed {
		t.Fatal("issuance must close at its scheduled height")
	}
	assertAbort(t, revive(func() { Reserve(cross(cur), id, "grants", recipient, 1, 110, "") }), "program is not accepting reservations")
	testing.SetHeight(180)
	FinalizeClose(cross(cur), id)
	if view := GetProgram(id); view.ClosedPeriod != 2 || view.ClosedHeight != 180 || view.IssueClosedHeight != 105 {
		t.Fatalf("automatic issuance close: %+v", view)
	}
}

func TestTimelockedChangesAndRealmSponsorTransfer(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	observer := chain.PackageAddress("observer")
	next := testing.NewCodeRealm("gno.land/r/demo/dao/v1")
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(100)
	id := CreateProgram(cross(cur), "Two lanes", "", 400, 20, 80, 20, 5)
	AddPolicy(cross(cur), id, "grants", grantsPath, 500, 300, false)
	AddPolicy(cross(cur), id, "repairs", grantsPath, 800, 600, false)
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	RegisterPolicy(cross(cur), id, "grants")
	RegisterPolicy(cross(cur), id, "repairs")
	testing.SetOriginCaller(sponsor)
	coins := chain.Coins{{Denom: budget.Denom, Amount: 1000}}
	testing.SetOriginSend(coins)
	Open(cross(cur), id)
	testing.SetOriginSend(nil)

	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	grant, _ := Reserve(cross(cur), id, "grants", observer, 50, 115, "")
	repair, _ := Reserve(cross(cur), id, "repairs", observer, 100, 115, "")
	Approve(cross(cur), id, "repairs", repair)
	if grant != 1 || repair != 1 || GetReservation(id, "grants", grant).Status != Reserved {
		t.Fatal("one realm must use distinct item sequences for both lanes")
	}

	testing.SetOriginCaller(sponsor)
	assertAbort(t, revive(func() { UpdateReserveFloor(cross(cur), id, 200) }),
		"governance delay requires QueueReserveFloor and ExecuteReserveFloor")
	if QueueReserveFloor(cross(cur), id, 200) != 105 ||
		QueuePolicyCaps(cross(cur), id, "grants", 900, 800) != 105 {
		t.Fatal("changes must become executable at the queued height")
	}
	testing.SetOriginCaller(observer)
	testing.SetHeight(104)
	assertAbort(t, revive(func() { ExecuteReserveFloor(cross(cur), id) }), "governance change is timelocked until block 105")
	assertAbort(t, revive(func() { ExecutePolicyCaps(cross(cur), id, "grants") }), "governance change is timelocked until block 105")
	testing.SetHeight(105)
	ExecuteReserveFloor(cross(cur), id)
	ExecutePolicyCaps(cross(cur), id, "grants")
	view := GetProgram(id)
	if view.ReserveFloor != 200 || view.PendingFloorETA != 0 || view.Policies[0].ItemCap != 800 ||
		view.Policies[0].PendingCapsETA != 0 || view.Policies[1].ItemCap != 600 || GetLanePeriodUsage(id, "grants", 0) != 50 {
		t.Fatalf("incorrect governance execution: %+v", view)
	}
	testing.SetOriginCaller(sponsor)
	QueueReserveFloor(cross(cur), id, 0)
	CancelPendingReserveFloor(cross(cur), id)
	QueuePolicyCaps(cross(cur), id, "grants", 10, 10)
	CancelPendingPolicyCaps(cross(cur), id, "grants")
	QueueReserveFloor(cross(cur), id, 50)
	ProposeSponsorTransfer(cross(cur), id, next.Address())
	view = GetProgram(id)
	if view.Sponsor != sponsor || view.PendingSponsor != next.Address() {
		t.Fatal("nomination must preserve the current sponsor until acceptance")
	}
	testing.SetOriginCaller(observer)
	assertAbort(t, revive(func() { AcceptSponsorTransfer(cross(cur), id) }), "only the pending sponsor can accept")
	testing.SetRealm(next)
	AcceptSponsorTransfer(cross(cur), id)
	if view = GetProgram(id); view.Sponsor != next.Address() || view.PendingSponsor != "" || view.PendingFloorETA != 0 {
		t.Fatalf("unexpected accepted sponsor: %+v", view)
	}
	CloseIssuance(cross(cur), id)
}

func TestDraftHygieneAndNativeAssetCustody(cur realm, t *testing.T) {
	sponsor, donor := chain.PackageAddress("sponsor"), chain.PackageAddress("donor")
	initialCash, initialOwed := GetTreasuryBalance()
	testing.SetOriginCaller(sponsor)
	testing.SetHeight(100)
	assertAbort(t, revive(func() { CreateProgram(cross(cur), "Bad delay", "", 0, 10, 20, 10, -1) }),
		"governance delay must be 0 to 2147483647 blocks")
	assertAbort(t, revive(func() { CreateProgram(cross(cur), "Missing token", "grc20:credit", 0, 10, 20, 10, 0) }),
		"GRC20 token is not registered")
	id := CreateProgram(cross(cur), "Draft", "", 0, 10, 20, 10, 0)
	AddPolicy(cross(cur), id, "grants", grantsPath, 100, 100, false)
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	RegisterPolicy(cross(cur), id, "grants")
	testing.SetOriginCaller(sponsor)
	RemovePolicy(cross(cur), id, "grants")
	AddPolicy(cross(cur), id, "grants", grantsPath, 50, 50, false)
	if GetProgram(id).Policies[0].Registered {
		t.Fatal("re-added lane cannot inherit registration")
	}
	ProposeSponsorTransfer(cross(cur), id, donor)
	CancelDraft(cross(cur), id)
	if view := GetProgram(id); view.Status != Canceled || len(view.Policies) != 0 || view.PendingSponsor != "" {
		t.Fatal("canceled draft must clear lanes and its pending sponsor")
	}

	id = CreateProgram(cross(cur), "Native asset", "uother", 0, 10, 20, 10, 0)
	AddPolicy(cross(cur), id, "grants", grantsPath, 50, 50, false)
	testing.SetRealm(testing.NewCodeRealm(grantsPath))
	RegisterPolicy(cross(cur), id, "grants")
	testing.SetOriginCaller(sponsor)
	assertAbort(t, revive(func() { OpenFromBanker(cross(cur), id, nil, 100) }), "funding requires a canonical banker")
	coins := chain.Coins{{Denom: "uother", Amount: 100}}
	testing.IssueCoins(chain.PackageAddress(realmPath), coins)
	testing.SetOriginSend(coins)
	Open(cross(cur), id)
	testing.SetOriginCaller(donor)
	testing.IssueCoins(chain.PackageAddress(realmPath), coins)
	Fund(cross(cur), id)
	testing.SetOriginSend(nil)
	if cash, owed := GetTreasuryAssetBalance("uother"); cash != 200 || owed != 200 {
		t.Fatalf("third-party funding did not credit native custody: %d, %d", cash, owed)
	}
	if cash, owed := GetTreasuryBalance(); cash != initialCash || owed != initialOwed {
		t.Fatalf("unrelated ugnot changed: %d, %d", cash, owed)
	}
	testing.SetOriginCaller(sponsor)
	QueuePolicyCaps(cross(cur), id, "grants", 100, 100)
	if policy := GetProgram(id).Policies[0]; policy.ItemCap != 100 || policy.PendingCapsETA != 0 {
		t.Fatal("zero-delay changes must apply in the same call")
	}
}

func assertAbort(t *testing.T, got any, want string) {
	t.Helper()
	if got != want {
		t.Errorf("abort got %v, want %q", got, want)
	}
}

func assertPanic(t *testing.T, want string, run func()) {
	defer func() { assertAbort(t, recover(), want) }()
	run()
}

func requireParts(t *testing.T, page string, parts ...string) {
	t.Helper()
	for _, part := range parts {
		if !strings.Contains(page, part) {
			t.Errorf("render missing %q", part)
		}
	}
}
