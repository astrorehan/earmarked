package localqa

import (
	"crypto/sha256"
	"fmt"
	"strings"

	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	gno "github.com/gnolang/gno/gnovm/pkg/gnolang"
	"github.com/gnolang/gno/tm2/pkg/sdk/bank"
	"github.com/gnolang/gno/tm2/pkg/std"
	"github.com/stretchr/testify/require"
)

const (
	periodBlocks int64 = 24
	issueBlocks  int64 = 128
	maxHold      int64 = 24
	floor        int64 = 50_000
	periodCap    int64 = 500_000
	itemCap      int64 = 350_000
)

type modelPayment struct {
	actor  string
	amount int64
	paid   bool
}

type modelItem struct {
	modelPayment
	period, deadline       int64
	status, memo, evidence string
}

type modelProgram struct {
	id, start, cutoff, closed, funded int64
	sponsor, asset                    string
	items                             []*modelItem
	refund                            modelPayment
	policyPruned, treasuryPruned      bool
}

type totals struct {
	available, reserved, claimable, paid, pending int64
}

// Compute expected balances from funding and records instead of replaying
// the treasury's ledger arithmetic. Keep the records after pruning.
func (p *modelProgram) totals() totals {
	var sum totals
	for _, item := range p.items {
		switch {
		case item.status == "reserved":
			sum.reserved += item.amount
			sum.pending++
		case item.paid:
			sum.paid += item.amount
		case item.status == "approved":
			sum.claimable += item.amount
		}
	}
	if p.refund.paid {
		sum.paid += p.refund.amount
	} else {
		sum.claimable += p.refund.amount
	}
	sum.available = p.funded - sum.reserved - sum.claimable - sum.paid
	return sum
}

func (p *modelProgram) period(height int64) int64 {
	return (min(height, p.cutoff) - p.start) / periodBlocks
}

func (p *modelProgram) usage(period int64) int64 {
	var used int64
	if !p.treasuryPruned {
		for _, item := range p.items {
			if item.period == period && (item.status == "reserved" || item.status == "approved") {
				used += item.amount
			}
		}
	}
	return used
}

type ledgerTrace struct {
	*localChain
	programs           []*modelProgram
	surplus            map[string]int64
	accepted, rejected int
}

func (f *ledgerTrace) openProgram(sponsor, asset string, amount int64) *modelProgram {
	f.t.Helper()
	id := int64(len(f.programs) + 1)
	program := number(id)
	for _, call := range []vm.MsgCall{
		f.call(sponsor, f.treasury, "CreateProgram", nil, "QA program "+program, asset, number(floor),
			number(periodBlocks), number(issueBlocks), number(maxHold), "0"),
		f.call(sponsor, f.treasury, "AddPolicy", nil, program, reimbursementLane, f.reimbursements,
			number(periodCap), number(itemCap), "false"),
		f.call(sponsor, f.reimbursements, "Configure", nil, program, reimbursementLane,
			f.address("clerk").String(), f.address("finance").String()),
	} {
		result := f.deliver(sponsor, call)
		require.True(f.t, result.IsOK(), "%s: %s", call.Func, result.Log)
	}
	p := &modelProgram{id: id, sponsor: sponsor, asset: asset, funded: amount, start: f.height + 1, cutoff: f.height + 1 + issueBlocks}
	f.programs = append(f.programs, p)
	f.run(sponsor, f.call(sponsor, f.treasury, "Open", coins(asset, amount), program), "", std.Coin{Denom: asset, Amount: -amount}, nil)
	return p
}

func (f *ledgerTrace) run(actor string, msg std.Msg, rejection string, principal std.Coin, apply func()) delivered {
	f.t.Helper()
	label := fmt.Sprintf("height %d, %s, %v", f.height+1, actor, msg)
	before := f.balance(f.address(actor))
	storageBefore := [2]string{}
	if rejection != "" {
		storageBefore = f.storageState()
	}
	result := f.deliver(actor, msg)
	require.Positive(f.t, result.GasUsed, label)
	var storage storageChanges
	if rejection != "" {
		f.rejected++
		require.True(f.t, result.IsErr(), "expected %q: %s", rejection, label)
		require.Contains(f.t, result.Log, rejection, label)
		require.Equal(f.t, storageBefore, f.storageState(), label)
	} else {
		f.accepted++
		require.True(f.t, result.IsOK(), "%s\n%s", label, result.Log)
		storage = f.storageChanges(result)
		if apply != nil {
			apply()
		}
	}
	after := f.balance(f.address(actor))
	for _, asset := range []string{ugnot, otherAsset} {
		var wantDelta int64
		if asset == principal.Denom {
			wantDelta += principal.Amount
		}
		if asset == ugnot {
			wantDelta += storage.unlocked - storage.locked - gasFee
		}
		require.Equal(f.t, wantDelta, after.AmountOf(asset)-before.AmountOf(asset), "%s: %s wallet delta", label, asset)
	}
	f.audit(label)
	return result
}

func (f *ledgerTrace) storageState() [2]string {
	return [2]string{string(f.query("vm/qstorage", f.treasury)), string(f.query("vm/qstorage", f.reimbursements))}
}

func (f *ledgerTrace) donate(amount int64) {
	const actor = "observer"
	msg := bank.NewMsgSend(f.address(actor), gno.DerivePkgCryptoAddr(f.treasury), coins(ugnot, amount))
	f.run(actor, msg, "", std.Coin{Denom: ugnot, Amount: -amount}, func() { f.surplus[ugnot] += amount })
}

func (f *ledgerTrace) fund(p *modelProgram, asset string, amount int64, rejection string) {
	const actor = "observer"
	principal := std.Coin{}
	if rejection == "" {
		principal = std.Coin{Denom: asset, Amount: -amount}
	}
	f.run(actor, f.call(actor, f.treasury, "Fund", coins(asset, amount), number(p.id)), rejection, principal,
		func() { p.funded += amount })
}

func (f *ledgerTrace) submit(p *modelProgram, payee string, amount, hold int64, memo, rejection string, deposit std.Coins) delivered {
	const actor = "clerk"
	id := int64(len(p.items) + 1)
	proof := fmt.Sprintf("%x", sha256.Sum256(fmt.Appendf(nil, "synthetic proof/%d/%d", p.id, id)))
	evidence := fmt.Sprintf("%x", sha256.Sum256(fmt.Appendf(nil, "shared-budget/v1\n%d\n%s\n%d\n%s\n", p.id, reimbursementLane, id, proof)))
	height := f.height + 1
	call := f.call(actor, f.reimbursements, "SubmitExpense", nil, number(p.id), reimbursementLane,
		f.address(payee).String(), number(amount), number(hold), proof, memo)
	call.MaxDeposit = deposit
	return f.run(actor, call, rejection, std.Coin{}, func() {
		p.items = append(p.items, &modelItem{
			modelPayment: modelPayment{actor: payee, amount: amount}, period: p.period(height), deadline: height + hold,
			status: "reserved", memo: memo, evidence: evidence,
		})
	})
}

func (f *ledgerTrace) decide(p *modelProgram, itemID int, evidence string, approve bool, rejection string) delivered {
	const actor = "finance"
	call := f.call(actor, f.reimbursements, "Decide", nil, number(p.id), reimbursementLane,
		fmt.Sprint(itemID), evidence, fmt.Sprint(approve))
	return f.run(actor, call, rejection, std.Coin{}, func() {
		status := "rejected"
		if approve {
			status = "approved"
		}
		p.items[itemID-1].status = status
	})
}

func (f *ledgerTrace) release(p *modelProgram, itemID int, expired bool, rejection string) {
	actor, path, method, status := "clerk", f.reimbursements, "CancelExpense", "canceled"
	if expired {
		actor, path, method, status = "observer", f.treasury, "Expire", "expired"
	}
	f.run(actor, f.call(actor, path, method, nil, number(p.id), reimbursementLane, fmt.Sprint(itemID)),
		rejection, std.Coin{}, func() { p.items[itemID-1].status = status })
}

func (f *ledgerTrace) withdraw(p *modelProgram, actor string, itemID int, rejection string) delivered {
	lane := reimbursementLane
	payment := &p.refund
	if itemID == 0 {
		lane = "refund"
	} else {
		payment = &p.items[itemID-1].modelPayment
	}
	principal := std.Coin{}
	if rejection == "" {
		principal = std.Coin{Denom: p.asset, Amount: payment.amount}
	}
	return f.run(actor, f.call(actor, f.treasury, "Withdraw", nil, number(p.id), lane, fmt.Sprint(itemID)),
		rejection, principal, func() { payment.paid = true })
}

func (f *ledgerTrace) close(p *modelProgram, actor, rejection string) {
	f.run(actor, f.call(actor, f.treasury, "CloseIssuance", nil, number(p.id)), rejection, std.Coin{},
		func() { p.cutoff = f.height })
}

func (f *ledgerTrace) finalize(p *modelProgram, rejection string) {
	const actor = "observer"
	f.run(actor, f.call(actor, f.treasury, "FinalizeClose", nil, number(p.id)), rejection, std.Coin{}, func() {
		p.closed = f.height
		p.refund = modelPayment{actor: p.sponsor, amount: p.totals().available}
	})
}

func (f *ledgerTrace) prune(p *modelProgram, policy bool, rejection string) delivered {
	path, args, flag := f.treasury, []string{number(p.id)}, &p.treasuryPruned
	if policy {
		path, args, flag = f.reimbursements, append(args, reimbursementLane), &p.policyPruned
	}
	return f.run(p.sponsor, f.call(p.sponsor, path, "PruneClosed", nil, args...), rejection, std.Coin{}, func() { *flag = true })
}

func (f *ledgerTrace) audit(label string) {
	f.t.Helper()
	owed := map[string]int64{}
	for _, p := range f.programs {
		sum := p.totals()
		require.GreaterOrEqual(f.t, sum.available, int64(0), label)
		owed[p.asset] += p.funded - sum.paid
		f.auditProgram(p, sum, label)
	}
	actualBank := f.balance(gno.DerivePkgCryptoAddr(f.treasury))
	for _, asset := range []string{ugnot, otherAsset} {
		got := f.values(f.treasury, fmt.Sprintf("GetTreasuryAssetBalance(%q)", asset))
		require.Len(f.t, got, 2, label)
		cash, outstanding := got[0].GetInt64(), got[1].GetInt64()
		require.Equal(f.t, owed[asset], outstanding, "%s: %s obligations", label, asset)
		require.GreaterOrEqual(f.t, cash, outstanding, "%s: %s coverage", label, asset)
		require.Equal(f.t, outstanding+f.surplus[asset], cash, "%s: %s custody and surplus", label, asset)
		require.Equal(f.t, actualBank.AmountOf(asset), cash, "%s: %s treasury bank balance", label, asset)
	}
}

// Evaluate groups of assertions in one read-only query and report the first mismatch.
type checks struct{ strings.Builder }

func (q *checks) equal(expr string, want any) {
	literal := fmt.Sprint(want)
	if value, ok := want.(string); ok {
		literal = fmt.Sprintf("%q", value)
	}
	condition := expr + " == " + literal
	fmt.Fprintf(q, "if !(%s) { return %q }; ", condition, condition)
}

func (f *ledgerTrace) check(path string, q *checks, label string) {
	f.t.Helper()
	result := f.values(path, "func() string { "+q.String()+`return "" }()`)
	require.Len(f.t, result, 1, label)
	require.Empty(f.t, result[0].GetString(), label)
}

func (f *ledgerTrace) auditProgram(p *modelProgram, sum totals, label string) {
	f.t.Helper()
	lane := fmt.Sprintf("%q", reimbursementLane)
	status := "active"
	if p.closed != 0 {
		status = "closed"
	} else if f.height >= p.cutoff {
		status = "issuance_closed"
	}
	label = fmt.Sprintf("%s, program %d", label, p.id)
	var treasury, policy checks
	fmt.Fprintf(&treasury, `p := GetProgram(%d); refund := GetClaim(%d, "refund", 0); `, p.id, p.id)
	treasury.equal("p.ID", p.id)
	treasury.equal("p.Title", "QA program "+number(p.id))
	treasury.equal("p.Status", status)
	treasury.equal("p.Asset", p.asset)
	treasury.equal("string(p.Sponsor)", f.address(p.sponsor).String())
	treasury.equal("p.StartHeight", p.start)
	treasury.equal("p.IssueEndHeight", p.start+issueBlocks)
	treasury.equal("p.CurrentPeriod", p.period(f.height))
	treasury.equal("p.ClosedHeight", p.closed)
	treasury.equal("p.Pruned", p.treasuryPruned)
	treasury.equal("p.ActiveReservations", sum.pending)
	treasury.equal("p.Balance.Funded", p.funded)
	treasury.equal("p.Balance.Available", sum.available)
	treasury.equal("p.Balance.Reserved", sum.reserved)
	treasury.equal("p.Balance.Claimable", sum.claimable)
	treasury.equal("p.Balance.Paid", sum.paid)
	treasury.equal("len(p.Policies)", 1)
	treasury.equal("p.Policies[0].Lane", reimbursementLane)
	treasury.equal("p.Policies[0].Path", f.reimbursements)
	treasury.equal("p.Policies[0].Registered", true)
	treasury.equal("p.Policies[0].Used", p.usage(p.period(f.height)))
	if status != "active" {
		treasury.equal("p.IssueClosedHeight", p.cutoff)
	}
	if status == "closed" {
		treasury.equal("p.ClosedPeriod", p.period(p.cutoff))
	}
	for period := int64(0); period <= p.period(f.height); period++ {
		treasury.equal(fmt.Sprintf("GetLanePeriodUsage(%d, %s, %d)", p.id, lane, period), p.usage(period))
	}
	treasury.equal("refund.Exists", p.refund.amount != 0)
	if p.refund.amount != 0 {
		treasury.equal("refund.Amount", p.refund.amount)
		treasury.equal("refund.Paid", p.refund.paid)
		treasury.equal("string(refund.Recipient)", f.address(p.refund.actor).String())
	}
	require.LessOrEqual(f.t, len(p.items), 20, "audit fixture exceeds one reservations page")
	fmt.Fprintf(&treasury, "items := ListReservations(%d, %s, 0, 20); ", p.id, lane)
	itemCount := len(p.items)
	if p.treasuryPruned {
		itemCount = 0
	}
	treasury.equal("len(items)", itemCount)
	fmt.Fprintf(&policy, "roles := GetRoles(%d, %s); ", p.id, lane)
	policy.equal("string(roles.Clerk)", f.address("clerk").String())
	policy.equal("string(roles.FinanceOfficer)", f.address("finance").String())
	for index, item := range p.items {
		id := index + 1
		if !p.treasuryPruned {
			v := fmt.Sprintf("items[%d]", index)
			treasury.equal(v+".ID", id)
			treasury.equal(v+".Status", item.status)
			treasury.equal(v+".Amount", item.amount)
			treasury.equal(v+".Deadline", item.deadline)
			treasury.equal(v+".Period", item.period)
			treasury.equal(v+".Memo", item.memo)
			treasury.equal(v+".Paid", item.paid)
			treasury.equal(v+".ExpiredAtHeight", item.status == "reserved" && f.height >= item.deadline)
			treasury.equal("string("+v+".Recipient)", f.address(item.actor).String())
		}
		claim := fmt.Sprintf("claim%d", id)
		fmt.Fprintf(&treasury, "%s := GetClaim(%d, %s, %d); ", claim, p.id, lane, id)
		claimExists := !p.treasuryPruned && item.status == "approved"
		treasury.equal(claim+".Exists", claimExists)
		if claimExists {
			treasury.equal(claim+".Amount", item.amount)
			treasury.equal(claim+".Paid", item.paid)
			treasury.equal("string("+claim+".Recipient)", f.address(item.actor).String())
		}
		v := fmt.Sprintf("expense%d", id)
		fmt.Fprintf(&policy, "%s := GetExpense(%d, %s, %d); ", v, p.id, lane, id)
		pruned := p.policyPruned || p.treasuryPruned
		policy.equal(v+".Pruned", pruned)
		if !pruned {
			decision := ""
			if item.status == "approved" || item.status == "rejected" {
				decision = item.status
			}
			policy.equal(v+".Evidence", item.evidence)
			policy.equal(v+".Decision", decision)
		}
	}
	f.check(f.treasury, &treasury, label)
	f.check(f.reimbursements, &policy, label)
}
