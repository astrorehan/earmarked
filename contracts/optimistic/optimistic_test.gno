package optimistic

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3"
)

const proof = "29b3d9914b5af7272b4a89af0a9427ff6dc8ee75cf28739414fc2a46372fd38f"

func TestChallengeVetoSettlementAndRotation(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	proposer, g1, g2 := chain.PackageAddress("proposer"), chain.PackageAddress("guardian1"), chain.PackageAddress("guardian2")
	recipient, observer := chain.PackageAddress("recipient"), chain.PackageAddress("observer")
	const lane = "emergency"
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	programID := treasury.CreateProgram(cross(cur), "Emergency response", 150000, 100, 200, 25)
	treasury.AddPolicy(cross(cur), programID, lane, packagePath, 200000, 150000, true)
	testing.SetOriginCaller(observer)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, proposer, g1, g2, 6) }),
		"only the program sponsor can configure optimistic policy")
	testing.SetOriginCaller(sponsor)
	for _, challenge := range []int64{0, 25} {
		wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, proposer, g1, g2, challenge) }),
			"challenge blocks must be positive and shorter than the maximum hold")
	}
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, proposer, g1, g1, 6) }), "guardians must be distinct")
	Configure(cross(cur), programID, lane, proposer, g1, g2, 6)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 200000}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	path := number(programID)
	renderHas(t, Render(path), "Challenge window", "Guardian 2", "$help&func=RotateGuardian", "$help&func=Propose")
	testing.SetOriginCaller(proposer)
	wantAbort(t, revive(func() { Propose(cross(cur), programID, recipient, 100000, 6, proof, "") }),
		"hold must be longer than the challenge window")
	wantAbort(t, revive(func() { Propose(cross(cur), programID, recipient, 100000, 10, "bad-proof", "") }),
		"evidence must be a lowercase SHA-256 digest")
	item, available := Propose(cross(cur), programID, g1, 100000, 10, proof, "Restore water")
	view := GetProposal(programID, item)
	if item != 1 || available != 100000 || view.ChallengeEnd != 106 || view.Reservation.Deadline != 110 ||
		view.Evidence != budget.EvidenceCommitment(programID, lane, item, proof) {
		t.Fatalf("unexpected proposal: %+v", view)
	}
	renderHas(t, Render(path+"/1"), "Challenge ends at block", "Restore water", "$help&func=Veto")
	testing.SetHeight(105)
	testing.SetOriginCaller(observer)
	wantAbort(t, revive(func() { Veto(cross(cur), programID, item, "") }), "only an optimistic guardian can veto")
	testing.SetOriginCaller(g1)
	wantAbort(t, revive(func() { Veto(cross(cur), programID, item, "invalid | reason") }),
		"memo contains a control or unsupported Markdown character")
	Veto(cross(cur), programID, item, "Alternate route available")
	view = GetProposal(programID, item)
	if view.VetoedBy != g1 || view.VetoReason != "Alternate route available" || view.Reservation.Status != treasury.Rejected ||
		treasury.GetLanePeriodUsage(programID, lane, 0) != 0 || treasury.GetProgram(programID).Balance.Available != 200000 {
		t.Fatalf("a veto must release the hold and preserve the reason: %+v", view)
	}
	renderHas(t, Render(path+"/1"), "Alternate route available", "Vetoed by")
	wantAbort(t, revive(func() { Settle(cross(cur), programID, item) }), "proposal was vetoed")

	testing.SetOriginCaller(proposer)
	pending, _ := Propose(cross(cur), programID, recipient, 100000, 10, proof, "Generator hire")
	testing.SetOriginCaller(observer)
	testing.SetHeight(110)
	wantAbort(t, revive(func() { Settle(cross(cur), programID, pending) }), "challenge window is still open")
	testing.SetHeight(111)
	testing.SetOriginCaller(g2)
	wantAbort(t, revive(func() { Veto(cross(cur), programID, pending, "Too late") }), "challenge window has ended")
	renderHas(t, Render(path+"/2"), "Anyone can", "$help&func=Settle")
	testing.SetOriginCaller(observer)
	Settle(cross(cur), programID, pending)
	if view := GetProposal(programID, pending); !view.Settled || view.Reservation.Status != treasury.Approved {
		t.Fatalf("a permissionless settlement must approve the hold: %+v", view)
	}
	wantAbort(t, revive(func() { Settle(cross(cur), programID, pending) }), "proposal already settled")

	wantAbort(t, revive(func() { RotateGuardian(cross(cur), programID, 1, observer) }), "only the program sponsor can rotate guardians")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { RotateGuardian(cross(cur), programID, 2, observer) }), "guardian index must be 0 or 1")
	wantAbort(t, revive(func() { RotateGuardian(cross(cur), programID, 1, proposer) }), "proposer cannot be a guardian")
	RotateGuardian(cross(cur), programID, 1, observer)
	if config := GetConfig(programID); config.Guardians != [2]address{g1, observer} || config.ChallengeBlocks != 6 || config.Lane != lane {
		t.Fatalf("unexpected rotated config: %+v", config)
	}
	testing.SetOriginCaller(proposer)
	canceled, _ := Propose(cross(cur), programID, recipient, 20000, 10, proof, "Extra rental")
	testing.SetOriginCaller(g2)
	wantAbort(t, revive(func() { Veto(cross(cur), programID, canceled, "") }), "only an optimistic guardian can veto")
	wantAbort(t, revive(func() { CancelProposal(cross(cur), programID, canceled) }), "only the optimistic proposer can cancel")
	testing.SetOriginCaller(proposer)
	CancelProposal(cross(cur), programID, canceled)
	if GetProposal(programID, canceled).Reservation.Status != treasury.Canceled {
		t.Fatal("the proposer must be able to cancel a pending hold")
	}
	expiring, _ := Propose(cross(cur), programID, recipient, 20000, 7, proof, "Short hold")
	testing.SetHeight(118)
	testing.SetOriginCaller(observer)
	wantAbort(t, revive(func() { Settle(cross(cur), programID, expiring) }), "reservation deadline reached")
	if GetProposal(programID, expiring).Settled {
		t.Fatal("a deadline abort must not mark the proposal settled")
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
