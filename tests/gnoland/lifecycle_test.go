package localqa

import (
	"fmt"
	"math/rand/v2"
	"testing"
)

func TestLedgerModel(t *testing.T) {
	gnoRoot, repoRoot := testRoots(t)
	for _, seed := range []uint64{42, 1337, 20261203} {
		t.Run(fmt.Sprintf("seed_%d", seed), func(t *testing.T) {
			rng := rand.New(rand.NewPCG(seed, 0))
			f := &ledgerTrace{localChain: newLocalChain(t, gnoRoot, repoRoot), surplus: map[string]int64{}}
			a := f.openProgram("sponsor-a", ugnot, 1_000_000)
			b := f.openProgram("sponsor-b", ugnot, 260_000)
			other := f.openProgram("sponsor-a", otherAsset, 1_100_000)

			f.donate(777)
			f.fund(a, otherAsset, 5_000, "attach a positive amount of ugnot only")
			f.fund(other, otherAsset, 25_000, "")
			f.submit(a, "payee-a", 300_000, maxHold, "Period zero", "", nil)
			f.submit(a, "payee-a", 250_000, maxHold, "Period full", "period cap exceeded", nil)
			f.submit(b, "payee-b", 200_000, maxHold, "Same asset, different program", "", nil)
			f.submit(other, "payee-b", 200_000, maxHold, "Different asset", "", nil)
			f.decide(b, 1, a.items[0].evidence, true, "expense evidence does not match")
			f.decide(b, 1, b.items[0].evidence, true, "")
			f.withdraw(b, "payee-a", 1, "claim is payable only to its recipient")
			f.withdraw(b, "payee-b", 1, "")
			f.decide(other, 1, other.items[0].evidence, true, "")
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

			f.submit(a, "payee-a", itemCap+1, maxHold, "Item cap", "item cap exceeded", nil)
			f.submit(a, "payee-b", 40_000, maxHold, "Cancel before finance decides", "", nil)
			f.release(a, 3, false, "")
			f.submit(other, "payee-a", 60_000, maxHold, "Finance rejection", "", nil)
			f.decide(other, 2, other.items[1].evidence, false, "")

			for range 40 {
				p := f.programs[rng.IntN(len(f.programs))]
				f.randomStep(rng, p)
			}

			f.finalize(a, "close issuance before finalization")
			f.close(a, "observer", "only the program sponsor")
			f.close(a, a.sponsor, "")
			f.close(other, other.sponsor, "")
			f.fund(b, ugnot, 75_000, "")
			f.advanceTo(b.cutoff - 2)
			f.submit(b, "payee-b", 3_000, maxHold, "Last issuance block", "", nil)
			f.fund(b, ugnot, 10_000, "program is not accepting funds")
			f.finalize(b, "program still has active reservations")

			for _, p := range f.programs {
				f.settleAndPrune(p)
			}
			f.advanceTo(f.height + periodBlocks)
			f.audit("frozen periods after pruning")
			t.Logf("seed %d: %d accepted and %d rejected transactions checked after program setup", seed, f.accepted, f.rejected)
		})
	}
}

func (f *ledgerTrace) randomStep(rng *rand.Rand, p *modelProgram) {
	next := f.height + 1
	switch rng.IntN(8) {
	case 0, 1, 2:
		amount := int64(1 + rng.IntN(380_000))
		room := min(itemCap, periodCap-p.usage(p.period(next)), p.totals().available-floor)
		rejection := ""
		if amount > room {
			rejection = "exceeded"
		}
		payee := []string{"payee-a", "payee-b"}[rng.IntN(2)]
		f.submit(p, payee, amount, int64(2+rng.IntN(12)), "Seeded expense", rejection, nil)
	case 3:
		f.fund(p, p.asset, int64(1+rng.IntN(100_000)), "")
	default:
		index := rng.IntN(len(p.items)) // The deterministic prefix creates a record in each program.
		item := p.items[index]
		id := index + 1
		switch rng.IntN(4) {
		case 0:
			f.decide(p, id, item.evidence, rng.IntN(2) == 0, item.decisionError(next))
		case 1:
			rejection := ""
			if item.status != "reserved" {
				rejection = "reservation is not pending"
			} else if next < item.deadline {
				rejection = "reservation has not reached its deadline"
			}
			f.release(p, id, true, rejection)
		case 2:
			f.release(p, id, false, item.decisionError(next))
		case 3:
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
	f.prune(p, false, "pruning requires")
	for i, item := range p.items {
		if item.status == "approved" && !item.paid {
			f.withdraw(p, item.actor, i+1, "")
		}
	}
	f.withdraw(p, "observer", 0, "claim is payable only to its recipient")
	f.withdraw(p, p.sponsor, 0, "")
	f.withdraw(p, p.sponsor, 0, "claim already paid")
	f.prune(p, true, "")
	f.prune(p, false, "")
	f.prune(p, false, "pruning requires")
}
