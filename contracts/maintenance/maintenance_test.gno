package maintenance

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2"
	"gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3"
)

const proof = "29b3d9914b5af7272b4a89af0a9427ff6dc8ee75cf28739414fc2a46372fd38f"

func TestMilestoneQuorumDeadlockAndCancel(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	coordinator := chain.PackageAddress("coordinator")
	r1, r2, r3 := chain.PackageAddress("r1"), chain.PackageAddress("r2"), chain.PackageAddress("r3")
	recipient := chain.PackageAddress("recipient")
	const lane = "capital-repairs"
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	programID := treasury.CreateProgram(cross(cur), "Village upkeep", 0, 100, 200, 60)
	treasury.AddPolicy(cross(cur), programID, lane, packagePath, 500, 500, false)

	testing.SetOriginCaller(coordinator)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, coordinator, r1, r2, r3) }),
		"only the program sponsor can configure maintenance")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, coordinator, r1, r1, r3) }), "reviewers must be distinct")
	Configure(cross(cur), programID, lane, coordinator, r1, r2, r3)
	wantAbort(t, revive(func() { Configure(cross(cur), programID, lane, coordinator, r1, r2, r3) }),
		"maintenance configuration requires an unconfigured draft")
	if roles := GetRoles(programID); roles.Lane != lane || roles.Coordinator != coordinator || roles.Reviewers[2] != r3 {
		t.Fatalf("unexpected roles: %+v", roles)
	}
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	testing.SetOriginCaller(coordinator)
	wantAbort(t, revive(func() { SubmitMilestone(cross(cur), programID, recipient, 100, 40, "bad", "") }),
		"evidence must be a lowercase SHA-256 digest")
	item, available := SubmitMilestone(cross(cur), programID, recipient, 100, 40, proof, "Repair steps")
	m := GetMilestone(programID, item)
	if item != 1 || available != 400 || m.Evidence != budget.EvidenceCommitment(programID, lane, 1, proof) ||
		m.Reservation.Memo != "Repair steps" || m.Reservation.Deadline != 140 {
		t.Fatalf("unexpected milestone: %+v", m)
	}
	path := number(programID)
	renderHas(t, Render(path), "Coordinator", "Reviewer 3", "$help&func=SubmitMilestone")
	renderHas(t, Render(path+"/1"), "Repair steps", "Current address", "$help&func=Vote", "$help&func=CancelMilestone")

	testing.SetOriginCaller(r1)
	wantAbort(t, revive(func() { Vote(cross(cur), programID, item, proof, true) }), "milestone evidence does not match")
	if Vote(cross(cur), programID, item, m.Evidence, true) != treasury.Reserved {
		t.Fatal("one approval must leave the hold pending")
	}
	wantAbort(t, revive(func() { Vote(cross(cur), programID, item, m.Evidence, true) }), "reviewer already voted")
	testing.SetOriginCaller(coordinator)
	wantAbort(t, revive(func() { CancelMilestone(cross(cur), programID, item) }), "milestone can only be canceled before a vote")
	testing.SetOriginCaller(r2)
	if Vote(cross(cur), programID, item, m.Evidence, true) != treasury.Approved {
		t.Fatal("two approvals must create a claim")
	}
	if claim := treasury.GetClaim(programID, lane, item); !claim.Exists || claim.Amount != 100 {
		t.Fatal("milestone approval did not create the recipient's claim")
	}

	testing.SetOriginCaller(coordinator)
	deadlock, _ := SubmitMilestone(cross(cur), programID, r3, 120, 40, proof, "Reviewer's milestone")
	m = GetMilestone(programID, deadlock)
	testing.SetOriginCaller(r3)
	wantAbort(t, revive(func() { Vote(cross(cur), programID, deadlock, m.Evidence, true) }), "recipient cannot review their own milestone")
	renderHas(t, Render(path+"/2"), "Recipient · ineligible")
	testing.SetOriginCaller(r1)
	if Vote(cross(cur), programID, deadlock, m.Evidence, true) != treasury.Reserved {
		t.Fatal("the second eligible reviewer can still approve")
	}
	testing.SetOriginCaller(r2)
	if Vote(cross(cur), programID, deadlock, m.Evidence, false) != treasury.Rejected {
		t.Fatal("a split among the last eligible reviewers must release the hold")
	}
	m = GetMilestone(programID, deadlock)
	if m.Votes != [3]string{treasury.Approved, treasury.Rejected, ""} || m.Reservation.Status != treasury.Rejected ||
		treasury.GetLanePeriodUsage(programID, lane, 0) != 100 {
		t.Fatalf("deadlock must preserve votes and release the original usage: %+v", m)
	}

	testing.SetOriginCaller(coordinator)
	denied, _ := SubmitMilestone(cross(cur), programID, recipient, 150, 40, proof, "Reject this")
	m = GetMilestone(programID, denied)
	testing.SetOriginCaller(r1)
	Vote(cross(cur), programID, denied, m.Evidence, false)
	testing.SetOriginCaller(r2)
	if Vote(cross(cur), programID, denied, m.Evidence, false) != treasury.Rejected {
		t.Fatal("two rejections must release the hold")
	}
	testing.SetOriginCaller(coordinator)
	canceled, _ := SubmitMilestone(cross(cur), programID, recipient, 120, 40, proof, "Canceled work")
	testing.SetOriginCaller(r1)
	wantAbort(t, revive(func() { CancelMilestone(cross(cur), programID, canceled) }), "only the maintenance coordinator can cancel")
	testing.SetOriginCaller(coordinator)
	CancelMilestone(cross(cur), programID, canceled)
	if treasury.GetReservation(programID, lane, canceled).Status != treasury.Canceled ||
		treasury.GetProgram(programID).Balance.Available != 400 {
		t.Fatal("cancel must release the unvoted hold")
	}
}

func TestRotateReviewerKeepsSignedVotes(cur realm, t *testing.T) {
	sponsor := chain.PackageAddress("sponsor")
	coordinator := chain.PackageAddress("coordinator")
	r1, r2, r3 := chain.PackageAddress("r1"), chain.PackageAddress("r2"), chain.PackageAddress("r3")
	replacement := chain.PackageAddress("replacement")
	testing.SetHeight(100)
	testing.SetOriginCaller(sponsor)
	programID := treasury.CreateProgram(cross(cur), "", 0, 100, 200, 60)
	treasury.AddPolicy(cross(cur), programID, "repairs", packagePath, 500, 500, false)
	Configure(cross(cur), programID, "repairs", coordinator, r1, r2, r3)
	testing.SetOriginSend(chain.Coins{{Denom: budget.Denom, Amount: 500}})
	treasury.Open(cross(cur), programID)
	testing.SetOriginSend(nil)
	testing.SetOriginCaller(coordinator)
	item, _ := SubmitMilestone(cross(cur), programID, replacement, 100, 40, proof, "")
	digest := GetMilestone(programID, item).Evidence
	testing.SetOriginCaller(r1)
	Vote(cross(cur), programID, item, digest, true)
	wantAbort(t, revive(func() { RotateReviewer(cross(cur), programID, 0, replacement) }), "only the program sponsor can rotate reviewers")
	testing.SetOriginCaller(sponsor)
	wantAbort(t, revive(func() { RotateReviewer(cross(cur), programID, 3, replacement) }), "reviewer index must be 0 to 2")
	wantAbort(t, revive(func() { RotateReviewer(cross(cur), programID, 0, r2) }), "reviewers must be distinct")
	RotateReviewer(cross(cur), programID, 0, replacement)
	testing.SetOriginCaller(r1)
	wantAbort(t, revive(func() { Vote(cross(cur), programID, item, digest, true) }), "only a registered maintenance reviewer can vote")
	testing.SetOriginCaller(sponsor)
	RotateReviewer(cross(cur), programID, 2, r1)
	testing.SetOriginCaller(r1)
	wantAbort(t, revive(func() { Vote(cross(cur), programID, item, digest, true) }), "reviewer already voted")
	testing.SetOriginCaller(r2)
	if Vote(cross(cur), programID, item, digest, true) != treasury.Approved {
		t.Fatal("a rotation must retain the replaced signer's prior vote")
	}
	if GetMilestone(programID, item).Voters != [3]address{r1, r2, ""} {
		t.Fatal("vote attribution must survive rotation")
	}
	renderHas(t, Render(number(programID)+"/1"), string(replacement), string(r1), "Already voted")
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
