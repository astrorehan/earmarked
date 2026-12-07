package localqa

import (
	"fmt"
	"math/rand/v2"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestLedgerModel(t *testing.T) {
	gnoRoot, repoRoot := testRoots(t)
	for _, seed := range []uint64{42, 1337, 20261203} {
		t.Run(fmt.Sprintf("seed_%d", seed), func(t *testing.T) {
			rng := rand.New(rand.NewPCG(seed, 0))
			f := &ledgerTrace{localChain: newLocalChain(t, gnoRoot, repoRoot), surplus: map[string]int64{}}
			a := f.openProgramWithDelay("sponsor-a", ugnot, 1_000_000, 6)
			b := f.openProgram("sponsor-b", ugnot, 260_000)
			other := f.openProgram("sponsor-a", otherAsset, 1_100_000)

			f.donate(777)
			f.fund(a, "observer", "", otherAsset, 5_000, "attach a positive amount of ugnot only")
			f.fund(other, "observer", "", otherAsset, 25_000, "")
			// Earmarked funding from multiple donors on program a and other.
			f.fund(a, "donor-a", reimbursementLane, ugnot, 120_000, "")
			f.fund(a, "donor-b", reimbursementLane, ugnot, 80_000, "")
			f.fund(other, "donor-a", reimbursementLane, otherAsset, 90_000, "")

			f.submit(a, "payee-a", 300_000, maxHold, "Period zero", "", nil)
			f.submit(a, "payee-a", 250_000, maxHold, "Period full", "period cap exceeded", nil)
			f.submit(b, "payee-b", 200_000, maxHold, "Same asset, different program", "", nil)
			f.submit(other, "payee-b", 200_000, maxHold, "Different asset", "", nil)
			f.decide(b, 1, a.items[0].evidence, true, "expense evidence does not match")
			f.decide(b, 1, b.items[0].evidence, true, "")
			f.withdraw(b, "payee-a", 1, "claim is payable only to its recipient")
			f.withdraw(b, "payee-b", 1, "")
			// Partial approval on other item 1 (200k -> 140k; releases 60k general back).
			f.decidePartial(other, 1, other.items[0].evidence, 140_000, "Receipt subtotal", "")
			f.withdraw(other, "payee-b", 1, "")
			f.submit(b, "payee-b", 11_000, maxHold, "Floor", "reserve floor exceeded", nil)
			f.submit(a, "payee-a", 20_000, maxHold, "Late storage failure", "not enough deposit", coins(ugnot, 1))

			// The next accepted submission must receive item 2 at the first block of period 1.
			f.advanceTo(a.start + periodBlocks - 1)
			f.submit(a, "payee-a", 250_000, 3, "Period one", "", nil)
			f.advanceTo(a.items[1].deadline - 1)
			f.decide(a, 2, a.items[1].evidence, true, "reservation deadline reached")
			f.release(a, 2, true, "")
			f.advanceTo(a.items[0].deadline - 2)
			f.release(a, 1, true, "reservation has not reached its deadline")
			f.release(a, 1, true, "")

			// Exercise exit window on program a (govDelay=6):
			// submit 100k -> QueuePolicyCaps refused while earmark has open hold -> resolve hold ->
			// QueuePolicyCaps succeeds -> new Reserve refused in exit window -> donor-b exits cleanly -> execute caps.
			f.submit(a, "payee-a", 100_000, maxHold, "Pending before exit window", "", nil)
			f.redeem(a, "donor-b", reimbursementLane, "bucket is not redeemable")
			f.queueCaps(a, 600_000, 350_000, "open holds on this team's earmark must finish before a cap change")
			f.decide(a, 3, a.items[2].evidence, true, "")
			f.queueCaps(a, 600_000, 350_000, "")
			f.submit(a, "payee-a", 10_000, maxHold, "Blocked in exit window", "lane is in its exit window", nil)
			f.redeem(a, "donor-b", reimbursementLane, "")
			f.advanceTo(a.pendingCapsETA - 1)
			f.executeCaps(a, "")

			f.submit(a, "payee-a", a.curItemCap+1, maxHold, "Item cap", "item cap exceeded", nil)
			f.submit(a, "payee-b", 40_000, maxHold, "Cancel before finance decides", "", nil)
			f.release(a, 4, false, "")
			f.submit(other, "payee-a", 60_000, maxHold, "Finance rejection", "", nil)
			f.decide(other, 2, other.items[1].evidence, false, "")

			for range 45 {
				p := f.programs[rng.IntN(len(f.programs))]
				f.randomStep(rng, p, p == other)
			}

			f.finalize(a, "close issuance before finalization")
			f.close(a, "observer", "only the program sponsor")
			f.close(a, a.sponsor, "")
			f.close(other, other.sponsor, "")
			f.fund(b, "observer", "", ugnot, 75_000, "")
			f.advanceTo(b.cutoff - 2)
			f.submit(b, "payee-b", 3_000, maxHold, "Last issuance block", "", nil)
			f.fund(b, "observer", "", ugnot, 10_000, "program is not accepting funds")
			f.finalize(b, "program still has active reservations")

			for _, p := range f.programs {
				f.settleAndPrune(p)
			}
			f.advanceTo(f.height + periodBlocks)
			f.audit("frozen periods after pruning and full redemption")

			// Verify end-to-end invariant: sum(redeemed) + sum(paid claims) == total funded.
			for _, p := range f.programs {
				var paidClaims int64
				for _, item := range p.items {
					if item.paid {
						paidClaims += item.amount
					}
				}
				totalRedeemed := p.general.refunded + p.earmark.refunded
				require.Equal(t, p.totalFunded, totalRedeemed+paidClaims, "program %d: redeemed + paid claims == total funded", p.id)
			}
			t.Logf("seed %d: %d accepted and %d rejected transactions checked after program setup", seed, f.accepted, f.rejected)
		})
	}
}

func (f *ledgerTrace) randomStep(rng *rand.Rand, p *modelProgram, allowRetire bool) {
	next := f.height + 1
	switch rng.IntN(14) {
	case 0, 1, 2:
		if len(p.items) >= 18 {
			return
		}
		amount := int64(1 + rng.IntN(380_000))
		rejection := ""
		if p.retired {
			rejection = "lane is retired"
		} else if p.pendingCapsETA > 0 {
			rejection = p.capsPauseError(next)
		} else {
			room := min(p.curItemCap, p.curPeriodCap-p.usage(p.period(next)), p.poolRoom())
			if amount > room {
				rejection = "exceeded"
			}
		}
		payee := []string{"payee-a", "payee-b"}[rng.IntN(2)]
		f.submit(p, payee, amount, int64(2+rng.IntN(12)), "Seeded expense", rejection, nil)
	case 3, 4:
		donor := []string{"observer", "donor-a", "donor-b"}[rng.IntN(3)]
		earmark := ""
		if rng.IntN(2) == 0 {
			earmark = reimbursementLane
		}
		amount := int64(1 + rng.IntN(100_000))
		rejection := ""
		if earmark != "" && p.retired {
			rejection = "lane is retired"
		} else if earmark != "" && p.pendingCapsETA > 0 {
			rejection = "this team has a queued limit change; deposit after it is applied or canceled"
		}
		f.fund(p, donor, earmark, p.asset, amount, rejection)
	case 5:
		// Open exit windows on govDelay > 0 programs, or retire allowRetire lane while reservations are pending.
		switch {
		case p.govDelay > 0 && !p.retired:
			if p.pendingCapsETA > 0 && next >= p.pendingCapsETA {
				f.executeCaps(p, "")
			} else {
				rejection := ""
				if p.earmark.reserved > 0 {
					rejection = "open holds on this team's earmark must finish before a cap change"
				}
				f.queueCaps(p, p.curPeriodCap, p.curItemCap, rejection)
			}
		case allowRetire && !p.retired && p.earmark.reserved > 0:
			f.retire(p, "")
		case p.retired:
			f.queueCaps(p, p.curPeriodCap, p.curItemCap, "lane is retired")
		default:
			if len(p.items) < 18 && p.earmark.available > 0 {
				amt := min(p.earmark.available, max(int64(1), p.earmark.available/2))
				rejection := ""
				if p.pendingCapsETA > 0 {
					rejection = p.capsPauseError(next)
				} else {
					room := min(p.curItemCap, p.curPeriodCap-p.usage(p.period(next)), p.poolRoom())
					if amt > room {
						rejection = "exceeded"
					}
				}
				f.submit(p, "payee-a", amt, int64(6+rng.IntN(10)), "Pending before retire", rejection, nil)
			}
		}
	case 6, 7:
		// Exercise exit-window and retired-lane redemptions (refusing early exit when holds are pending).
		donor := []string{"donor-a", "donor-b", "observer"}[rng.IntN(3)]
		b := p.earmark
		inWindow := p.retired || p.pendingCapsETA > 0
		rejection := ""
		if !inWindow {
			rejection = "bucket is not redeemable"
		} else if st := b.currentStake(donor); st.contributed == 0 {
			rejection = "no contribution to redeem"
		} else if b.reserved > 0 {
			rejection = "open holds must finish before an early exit"
		} else if mulDiv(st.contributed, b.available, b.live) == 0 {
			rejection = "nothing to redeem right now"
		}
		f.redeem(p, donor, reimbursementLane, rejection)
	default:
		index := rng.IntN(len(p.items))
		item := p.items[index]
		id := index + 1
		switch rng.IntN(5) {
		case 0:
			f.decide(p, id, item.evidence, rng.IntN(2) == 0, item.decisionError(next))
		case 1:
			part := max(int64(1), item.amount/2)
			reason := "Partial approval"
			if part == item.amount {
				reason = ""
			}
			f.decidePartial(p, id, item.evidence, part, reason, item.decisionError(next))
		case 2:
			rejection := ""
			if item.status != "reserved" {
				rejection = "reservation is not pending"
			} else if next < item.deadline {
				rejection = "reservation has not reached its deadline"
			}
			f.release(p, id, true, rejection)
		case 3:
			f.release(p, id, false, item.decisionError(next))
		case 4:
			rejection := ""
			if item.status != "approved" {
				rejection = "claim is payable only to its recipient"
			} else if item.paid {
				rejection = "claim already paid"
			}
			f.withdraw(p, item.actor, id, rejection)
		}
	}
}

func (item *modelItem) decisionError(height int64) string {
	switch {
	case item.status == "approved" || item.status == "rejected":
		return "expense already decided"
	case item.status != "reserved":
		return "reservation is not pending"
	case height >= item.deadline:
		return "reservation deadline reached"
	default:
		return ""
	}
}

func (f *ledgerTrace) settleAndPrune(p *modelProgram) {
	for i, item := range p.items {
		if item.status == "reserved" {
			f.advanceTo(max(f.height, item.deadline-1))
			f.release(p, i+1, true, "")
		}
	}
	f.finalize(p, "")
	if p.totals().unpaidClaims > 0 {
		f.prune(p, false, "pruning requires")
	}
	for i, item := range p.items {
		if item.status == "approved" && !item.paid {
			f.withdraw(p, item.actor, i+1, "")
		}
	}
	// Withdraw("refund", 0) is rejected in v5.
	f.withdraw(p, p.sponsor, 0, "use Redeem for refunds")
	// Prune works even before donors redeem refund pools!
	f.prune(p, true, "")
	f.prune(p, false, "")
	f.prune(p, false, "pruning requires")
	// Redeem every live donor across both buckets after pruning.
	for _, earmark := range []string{"", reimbursementLane} {
		b := p.bucket(earmark)
		for _, donor := range b.liveDonorList() {
			rejection := ""
			if b.refundPool == 0 {
				rejection = "no funds left to redeem"
			}
			f.redeem(p, donor, earmark, rejection)
		}
		// Second redemption by sponsor fails.
		secondErr := "no contribution to redeem"
		if b.currentStake(p.sponsor).contributed > 0 && b.refundPool == 0 {
			secondErr = "no funds left to redeem"
		}
		f.redeem(p, p.sponsor, earmark, secondErr)
	}
}
