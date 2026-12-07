package localqa

import (
	"crypto/sha256"
	"fmt"
	"math/bits"
	"sort"
	"strings"

	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	gno "github.com/gnolang/gno/gnovm/pkg/gnolang"
	"github.com/gnolang/gno/tm2/pkg/sdk/bank"
	"github.com/gnolang/gno/tm2/pkg/std"
	"github.com/stretchr/testify/require"
)

const (
	periodBlocks int64 = 32
	issueBlocks  int64 = 180
	maxHold      int64 = 32
	floor        int64 = 50_000
	periodCap    int64 = 500_000
	itemCap      int64 = 350_000
)

type modelStake struct {
	epoch       int64
	contributed int64
}

type modelBucket struct {
	funded, available, reserved, claimable, paid int64
	stakes                                       map[string]modelStake
	live                                         int64
	liveDonors                                   int
	epoch                                        int64
	totalDeposited                               int64
	redeemed                                     map[string]int64
	refunded, lapsed                             int64
	refundPool, refundLive                       int64
}

func newModelBucket() *modelBucket {
	return &modelBucket{
		stakes:   make(map[string]modelStake),
		redeemed: make(map[string]int64),
	}
}

func (b *modelBucket) backing() int64 {
	return b.available + b.reserved
}

func (b *modelBucket) currentStake(actor string) modelStake {
	st, ok := b.stakes[actor]
	if !ok || st.epoch != b.epoch {
		return modelStake{}
	}
	return st
}

func (b *modelBucket) startNewEpoch() {
	b.epoch++
	b.live = 0
	b.liveDonors = 0
}

func (b *modelBucket) addStake(actor string, amount int64) {
	prev := b.currentStake(actor)
	if prev.contributed == 0 {
		b.liveDonors++
	}
	b.stakes[actor] = modelStake{
		epoch:       b.epoch,
		contributed: prev.contributed + amount,
	}
	b.live += amount
}

func (b *modelBucket) liveDonorList() []string {
	out := make([]string, 0, b.liveDonors)
	for actor, st := range b.stakes {
		if st.epoch == b.epoch && st.contributed > 0 {
			out = append(out, actor)
		}
	}
	sort.Strings(out)
	return out
}

func (b *modelBucket) assertConserved(t require.TestingT, label string) {
	require.GreaterOrEqual(t, b.funded, int64(0), label)
	require.GreaterOrEqual(t, b.available, int64(0), label)
	require.GreaterOrEqual(t, b.reserved, int64(0), label)
	require.GreaterOrEqual(t, b.claimable, int64(0), label)
	require.GreaterOrEqual(t, b.paid, int64(0), label)
	require.Equal(t, b.funded, b.available+b.reserved+b.claimable+b.paid, "%s: bucket conservation", label)
	var sumLive int64
	var count int
	for _, st := range b.stakes {
		if st.epoch != b.epoch {
			continue
		}
		require.Positive(t, st.contributed, label)
		sumLive += st.contributed
		count++
	}
	require.Equal(t, sumLive, b.live, "%s: bucket live sum", label)
	require.Equal(t, count, b.liveDonors, "%s: bucket live donor count", label)
	require.LessOrEqual(t, b.backing(), b.live, "%s: B <= live invariant", label)
	require.LessOrEqual(t, b.live, b.totalDeposited, "%s: live <= total deposited invariant", label)
	require.LessOrEqual(t, b.live, b.funded, "%s: live <= funded invariant", label)
	var sumRed int64
	for _, v := range b.redeemed {
		sumRed += v
	}
	require.Equal(t, sumRed, b.refunded, "%s: bucket refunded sum", label)
}

func (b *modelBucket) fund(actor string, amount int64) {
	if b.live > 0 && b.backing() == 0 {
		b.startNewEpoch()
	}
	b.addStake(actor, amount)
	b.funded += amount
	b.available += amount
	b.totalDeposited += amount
}

func (b *modelBucket) absorbLapse(sponsor string, amount int64) {
	if b.live > 0 && b.backing() == 0 {
		b.startNewEpoch()
	}
	b.addStake(sponsor, amount)
	b.funded += amount
	b.available += amount
	b.totalDeposited += amount
}

func mulDiv(a, b, c int64) int64 {
	if a == 0 || b == 0 {
		return 0
	}
	hi, lo := bits.Mul64(uint64(a), uint64(b))
	q, _ := bits.Div64(hi, lo, uint64(c))
	return int64(q)
}

type modelItem struct {
	actor                        string
	requested, amount            int64
	fromEarmark, fromGeneral     int64
	paid                         bool
	period, deadline             int64
	status, memo, note, evidence string
	approvedPartial              int64
}

type modelProgram struct {
	id, start, cutoff, closed    int64
	govDelay                     int64
	curPeriodCap, curItemCap     int64
	pendingPeriodCap, pendingItemCap, pendingCapsETA int64
	retired                      bool
	sponsor, asset               string
	general, earmark             *modelBucket
	items                        []*modelItem
	policyPruned, treasuryPruned bool
	totalFunded                  int64
}

type totals struct {
	funded, available, reserved, claimable, paid, pending, unpaidClaims int64
}

func (p *modelProgram) totals() totals {
	sum := totals{
		funded:    p.general.funded + p.earmark.funded,
		available: p.general.available + p.earmark.available,
		reserved:  p.general.reserved + p.earmark.reserved,
		claimable: p.general.claimable + p.earmark.claimable,
		paid:      p.general.paid + p.earmark.paid,
	}
	for _, item := range p.items {
		switch {
		case item.status == "reserved":
			sum.pending++
		case item.status == "approved" && !item.paid:
			sum.unpaidClaims += item.amount
		}
	}
	return sum
}

func (p *modelProgram) bucket(earmark string) *modelBucket {
	if earmark == "" {
		return p.general
	}
	return p.earmark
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

// capsPauseError is the Reserve refusal while a cap change is queued.
// The lane stays paused until the change is executed or canceled.
func (p *modelProgram) capsPauseError(height int64) string {
	if height < p.pendingCapsETA {
		return "lane is in its exit window"
	}
	return "lane has a ready limit change; execute or cancel it first"
}

func (p *modelProgram) poolRoom() int64 {
	genRoom := max(int64(0), p.general.available-floor)
	return p.earmark.available + genRoom
}

func (p *modelProgram) releaseParts(fromEarmark, fromGeneral int64) {
	if fromEarmark > 0 {
		if p.earmark.live == 0 {
			p.earmark.reserved -= fromEarmark
			p.earmark.funded -= fromEarmark
			p.earmark.lapsed += fromEarmark
			p.general.absorbLapse(p.sponsor, fromEarmark)
		} else {
			p.earmark.reserved -= fromEarmark
			p.earmark.available += fromEarmark
		}
	}
	if fromGeneral > 0 {
		p.general.reserved -= fromGeneral
		p.general.available += fromGeneral
	}
}

type ledgerTrace struct {
	*localChain
	programs           []*modelProgram
	surplus            map[string]int64
	accepted, rejected int
}

func (f *ledgerTrace) openProgram(sponsor, asset string, amount int64) *modelProgram {
	return f.openProgramWithDelay(sponsor, asset, amount, 0)
}

func (f *ledgerTrace) openProgramWithDelay(sponsor, asset string, amount, govDelay int64) *modelProgram {
	f.t.Helper()
	id := int64(len(f.programs) + 1)
	program := number(id)
	for _, call := range []vm.MsgCall{
		f.call(sponsor, f.treasury, "CreateProgram", nil, "QA program "+program, asset, number(floor),
			number(periodBlocks), number(issueBlocks), number(maxHold), number(govDelay)),
		f.call(sponsor, f.treasury, "AddPolicy", nil, program, reimbursementLane, f.reimbursements,
			number(periodCap), number(itemCap), "false"),
		f.call(sponsor, f.reimbursements, "Configure", nil, program, reimbursementLane,
			f.address("clerk").String(), f.address("finance").String()),
	} {
		result := f.deliver(sponsor, call)
		require.True(f.t, result.IsOK(), "%s: %s", call.Func, result.Log)
	}
	p := &modelProgram{
		id: id, sponsor: sponsor, asset: asset, govDelay: govDelay,
		curPeriodCap: periodCap, curItemCap: itemCap,
		start: f.height + 1, cutoff: f.height + 1 + issueBlocks,
		general: newModelBucket(), earmark: newModelBucket(),
	}
	f.programs = append(f.programs, p)
	f.run(sponsor, f.call(sponsor, f.treasury, "Open", coins(asset, amount), program), "", std.Coin{Denom: asset, Amount: -amount}, func() {
		p.general.fund(sponsor, amount)
		p.totalFunded += amount
	})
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

func (f *ledgerTrace) fund(p *modelProgram, actor, earmark, asset string, amount int64, rejection string) {
	principal := std.Coin{}
	if rejection == "" {
		principal = std.Coin{Denom: asset, Amount: -amount}
	}
	f.run(actor, f.call(actor, f.treasury, "Fund", coins(asset, amount), number(p.id), earmark), rejection, principal,
		func() {
			p.bucket(earmark).fund(actor, amount)
			p.totalFunded += amount
		})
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
		fromEarmark := min(amount, p.earmark.available)
		fromGeneral := amount - fromEarmark
		p.earmark.available -= fromEarmark
		p.earmark.reserved += fromEarmark
		p.general.available -= fromGeneral
		p.general.reserved += fromGeneral
		p.items = append(p.items, &modelItem{
			actor: payee, requested: amount, amount: amount,
			fromEarmark: fromEarmark, fromGeneral: fromGeneral,
			period: p.period(height), deadline: height + hold,
			status: "reserved", memo: memo, evidence: evidence,
		})
	})
}

func (f *ledgerTrace) decide(p *modelProgram, itemID int, evidence string, approve bool, rejection string) delivered {
	const actor = "finance"
	call := f.call(actor, f.reimbursements, "Decide", nil, number(p.id), reimbursementLane,
		fmt.Sprint(itemID), evidence, fmt.Sprint(approve))
	return f.run(actor, call, rejection, std.Coin{}, func() {
		item := p.items[itemID-1]
		if approve {
			item.status = "approved"
			p.earmark.reserved -= item.fromEarmark
			p.earmark.claimable += item.fromEarmark
			p.general.reserved -= item.fromGeneral
			p.general.claimable += item.fromGeneral
		} else {
			item.status = "rejected"
			p.releaseParts(item.fromEarmark, item.fromGeneral)
		}
	})
}

func (f *ledgerTrace) decidePartial(p *modelProgram, itemID int, evidence string, amount int64, reason, rejection string) delivered {
	const actor = "finance"
	call := f.call(actor, f.reimbursements, "DecidePartial", nil, number(p.id), reimbursementLane,
		fmt.Sprint(itemID), evidence, number(amount), reason)
	return f.run(actor, call, rejection, std.Coin{}, func() {
		item := p.items[itemID-1]
		appEar := min(amount, item.fromEarmark)
		appGen := amount - appEar
		relEar := item.fromEarmark - appEar
		relGen := item.fromGeneral - appGen
		p.earmark.reserved -= appEar
		p.earmark.claimable += appEar
		p.general.reserved -= appGen
		p.general.claimable += appGen
		p.releaseParts(relEar, relGen)
		item.amount = amount
		item.fromEarmark = appEar
		item.fromGeneral = appGen
		item.note = reason
		item.approvedPartial = amount
		item.status = "approved"
	})
}

func (f *ledgerTrace) release(p *modelProgram, itemID int, expired bool, rejection string) {
	actor, path, method, status := "clerk", f.reimbursements, "CancelExpense", "canceled"
	if expired {
		actor, path, method, status = "observer", f.treasury, "Expire", "expired"
	}
	f.run(actor, f.call(actor, path, method, nil, number(p.id), reimbursementLane, fmt.Sprint(itemID)),
		rejection, std.Coin{}, func() {
			item := p.items[itemID-1]
			item.status = status
			p.releaseParts(item.fromEarmark, item.fromGeneral)
		})
}

func (f *ledgerTrace) withdraw(p *modelProgram, actor string, itemID int, rejection string) delivered {
	lane := reimbursementLane
	var item *modelItem
	if itemID == 0 {
		lane = "refund"
	} else {
		item = p.items[itemID-1]
	}
	principal := std.Coin{}
	if rejection == "" && item != nil {
		principal = std.Coin{Denom: p.asset, Amount: item.amount}
	}
	return f.run(actor, f.call(actor, f.treasury, "Withdraw", nil, number(p.id), lane, fmt.Sprint(itemID)),
		rejection, principal, func() {
			item.paid = true
			p.earmark.claimable -= item.fromEarmark
			p.earmark.paid += item.fromEarmark
			p.general.claimable -= item.fromGeneral
			p.general.paid += item.fromGeneral
		})
}

func (f *ledgerTrace) queueCaps(p *modelProgram, pCap, iCap int64, rejection string) {
	height := f.height + 1
	f.run(p.sponsor, f.call(p.sponsor, f.treasury, "QueuePolicyCaps", nil, number(p.id), reimbursementLane, number(pCap), number(iCap)),
		rejection, std.Coin{}, func() {
			if p.govDelay == 0 {
				p.curPeriodCap, p.curItemCap = pCap, iCap
			} else {
				p.pendingPeriodCap, p.pendingItemCap, p.pendingCapsETA = pCap, iCap, height+p.govDelay
			}
		})
}

func (f *ledgerTrace) executeCaps(p *modelProgram, rejection string) {
	const actor = "observer"
	f.run(actor, f.call(actor, f.treasury, "ExecutePolicyCaps", nil, number(p.id), reimbursementLane),
		rejection, std.Coin{}, func() {
			p.curPeriodCap, p.curItemCap = p.pendingPeriodCap, p.pendingItemCap
			p.pendingPeriodCap, p.pendingItemCap, p.pendingCapsETA = 0, 0, 0
		})
}

func (f *ledgerTrace) retire(p *modelProgram, rejection string) {
	f.run(p.sponsor, f.call(p.sponsor, f.treasury, "RetirePolicy", nil, number(p.id), reimbursementLane),
		rejection, std.Coin{}, func() {
			p.retired = true
			p.pendingPeriodCap, p.pendingItemCap, p.pendingCapsETA = 0, 0, 0
		})
}

func (f *ledgerTrace) redeem(p *modelProgram, actor, earmark, rejection string) delivered {
	b := p.bucket(earmark)
	st := b.currentStake(actor)
	var expected int64
	if rejection == "" {
		c := st.contributed
		if p.closed != 0 {
			expected = mulDiv(c, b.refundPool, b.refundLive)
		} else {
			expected = mulDiv(c, b.available, b.live)
		}
	}
	principal := std.Coin{}
	if rejection == "" && expected > 0 {
		principal = std.Coin{Denom: p.asset, Amount: expected}
	}
	return f.run(actor, f.call(actor, f.treasury, "Redeem", nil, number(p.id), earmark), rejection, principal, func() {
		c := st.contributed
		if p.closed != 0 {
			b.refundPool -= expected
			b.refundLive -= c
			b.claimable -= expected
			b.paid += expected
		} else {
			b.available -= expected
			b.paid += expected
		}
		delete(b.stakes, actor)
		b.liveDonors--
		b.live -= c
		if expected > 0 {
			b.redeemed[actor] += expected
			b.refunded += expected
		}
	})
}

func (f *ledgerTrace) close(p *modelProgram, actor, rejection string) {
	f.run(actor, f.call(actor, f.treasury, "CloseIssuance", nil, number(p.id)), rejection, std.Coin{},
		func() {
			p.cutoff = f.height
			p.pendingPeriodCap, p.pendingItemCap, p.pendingCapsETA = 0, 0, 0
		})
}

func (f *ledgerTrace) finalize(p *modelProgram, rejection string) {
	const actor = "observer"
	f.run(actor, f.call(actor, f.treasury, "FinalizeClose", nil, number(p.id)), rejection, std.Coin{}, func() {
		if avail := p.earmark.available; avail > 0 && p.earmark.live == 0 {
			p.earmark.available -= avail
			p.earmark.funded -= avail
			p.earmark.lapsed += avail
			p.general.absorbLapse(p.sponsor, avail)
		}
		if avail := p.general.available; avail > 0 && p.general.live == 0 {
			p.general.addStake(p.sponsor, avail)
		}
		for _, b := range []*modelBucket{p.general, p.earmark} {
			b.refundPool = b.available
			b.refundLive = b.live
			b.claimable += b.available
			b.available = 0
		}
		p.closed = f.height
		p.pendingPeriodCap, p.pendingItemCap, p.pendingCapsETA = 0, 0, 0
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
		p.general.assertConserved(f.t, label+" general")
		p.earmark.assertConserved(f.t, label+" earmark")
		sum := p.totals()
		require.Equal(f.t, p.totalFunded, sum.funded, "%s: program %d total funded", label, p.id)
		require.GreaterOrEqual(f.t, sum.available, int64(0), label)
		owed[p.asset] += sum.funded - sum.paid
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
	treasury.equal("p.UnpaidClaims", sum.unpaidClaims)
	treasury.equal("p.Balance.Funded", sum.funded)
	treasury.equal("p.Balance.Available", sum.available)
	treasury.equal("p.Balance.Reserved", sum.reserved)
	treasury.equal("p.Balance.Claimable", sum.claimable)
	treasury.equal("p.Balance.Paid", sum.paid)
	// General and earmark buckets match exact model state and sum to aggregate.
	treasury.equal("p.General.Balance.Funded", p.general.funded)
	treasury.equal("p.General.Balance.Available", p.general.available)
	treasury.equal("p.General.Balance.Reserved", p.general.reserved)
	treasury.equal("p.General.Balance.Claimable", p.general.claimable)
	treasury.equal("p.General.Balance.Paid", p.general.paid)
	bucketRedeemable := func(earmark string, b *modelBucket) bool {
		if b.live == 0 {
			return false
		}
		if status == "closed" {
			return b.refundPool > 0
		}
		if earmark == "" {
			return false
		}
		if p.retired || (status == "active" && p.pendingCapsETA > 0) {
			return b.reserved == 0 && b.available > 0
		}
		return false
	}
	treasury.equal("p.General.Contributed", p.general.live)
	treasury.equal("p.General.Donors", p.general.liveDonors)
	treasury.equal("p.General.Refunded", p.general.refunded)
	treasury.equal("p.General.Redeemable", bucketRedeemable("", p.general))

	treasury.equal("len(p.Policies)", 1)
	treasury.equal("p.Policies[0].Lane", reimbursementLane)
	treasury.equal("p.Policies[0].Path", f.reimbursements)
	treasury.equal("p.Policies[0].Registered", true)
	treasury.equal("p.Policies[0].Retired", p.retired)
	treasury.equal("p.Policies[0].Used", p.usage(p.period(f.height)))
	treasury.equal("p.Policies[0].Earmark.Balance.Funded", p.earmark.funded)
	treasury.equal("p.Policies[0].Earmark.Balance.Available", p.earmark.available)
	treasury.equal("p.Policies[0].Earmark.Balance.Reserved", p.earmark.reserved)
	treasury.equal("p.Policies[0].Earmark.Balance.Claimable", p.earmark.claimable)
	treasury.equal("p.Policies[0].Earmark.Balance.Paid", p.earmark.paid)
	treasury.equal("p.Policies[0].Earmark.Contributed", p.earmark.live)
	treasury.equal("p.Policies[0].Earmark.Donors", p.earmark.liveDonors)
	treasury.equal("p.Policies[0].Earmark.Refunded", p.earmark.refunded)
	treasury.equal("p.Policies[0].Earmark.Lapsed", p.earmark.lapsed)
	treasury.equal("p.Policies[0].Earmark.Redeemable", bucketRedeemable(reimbursementLane, p.earmark))

	for idx, actor := range []string{p.sponsor, "donor-a", "donor-b", "observer"} {
		dvVar := fmt.Sprintf("dv%d", idx)
		fmt.Fprintf(&treasury, "%s := GetDonor(%d, address(%q)); ", dvVar, p.id, f.address(actor).String())
		type wantStake struct {
			earmark     string
			contributed int64
			shareBps    int64
			estimate    int64
			redeemed    int64
			redeemable  bool
		}
		var want []wantStake
		for _, spec := range []struct {
			earmark string
			b       *modelBucket
		}{{"", p.general}, {reimbursementLane, p.earmark}} {
			st := spec.b.currentStake(actor)
			c := st.contributed
			r := spec.b.redeemed[actor]
			if c == 0 && r == 0 {
				continue
			}
			var shareBps, estimate int64
			if c > 0 && spec.b.live > 0 {
				shareBps = mulDiv(c, 10000, spec.b.live)
			}
			var reason string
			if status == "closed" {
				reason = "closed"
			} else if spec.earmark != "" {
				if p.retired {
					reason = "retired"
				} else if status == "active" && p.pendingCapsETA > 0 {
					reason = "exit_window"
				}
			}
			var redeemable bool
			if c > 0 && reason != "" {
				if reason == "closed" {
					if spec.b.refundLive > 0 {
						estimate = mulDiv(c, spec.b.refundPool, spec.b.refundLive)
					}
					redeemable = spec.b.refundPool > 0
				} else if spec.b.reserved == 0 && spec.b.live > 0 {
					estimate = mulDiv(c, spec.b.available, spec.b.live)
					redeemable = estimate > 0
				}
			}
			want = append(want, wantStake{
				earmark:     spec.earmark,
				contributed: c,
				shareBps:    shareBps,
				estimate:    estimate,
				redeemed:    r,
				redeemable:  redeemable,
			})
		}
		treasury.equal("len("+dvVar+".Stakes)", len(want))
		for si, ws := range want {
			sv := fmt.Sprintf("%s.Stakes[%d]", dvVar, si)
			treasury.equal(sv+".Earmark", ws.earmark)
			treasury.equal(sv+".Contributed", ws.contributed)
			treasury.equal(sv+".ShareBps", ws.shareBps)
			treasury.equal(sv+".Estimate", ws.estimate)
			treasury.equal(sv+".Redeemed", ws.redeemed)
			treasury.equal(sv+".Redeemable", ws.redeemable)
		}
	}

	if status == "active" && !p.retired && p.pendingCapsETA > 0 {
		fmt.Fprintf(&treasury, "chk := CheckSpend(%d, %s, 1); ", p.id, lane)
		treasury.equal("chk.Allowed", false)
		treasury.equal("chk.MaxAllowed", 0)
		treasury.equal("chk.Shortfall", 1)
		treasury.equal("chk.BindingConstraint", "exit_window")
	}
	if status != "active" {
		treasury.equal("p.IssueClosedHeight", p.cutoff)
	}
	if status == "closed" {
		treasury.equal("p.ClosedPeriod", p.period(p.cutoff))
	}
	for period := int64(0); period <= p.period(f.height); period++ {
		treasury.equal(fmt.Sprintf("GetLanePeriodUsage(%d, %s, %d)", p.id, lane, period), p.usage(period))
	}
	treasury.equal("refund.Exists", false)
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
			treasury.equal(v+".Requested", item.requested)
			treasury.equal(v+".FromEarmark", item.fromEarmark)
			treasury.equal(v+".FromGeneral", item.fromGeneral)
			treasury.equal(v+".Deadline", item.deadline)
			treasury.equal(v+".Period", item.period)
			treasury.equal(v+".Memo", item.memo)
			treasury.equal(v+".Note", item.note)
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
			policy.equal(v+".ApprovedAmount", item.approvedPartial)
		}
	}
	f.check(f.treasury, &treasury, label)
	f.check(f.reimbursements, &policy, label)
}


