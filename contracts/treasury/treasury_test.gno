package treasury

import (
	"testing"

	"gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v1"
)

func TestReservationDeadlineAtExactHeight(t *testing.T) {
	const deadline int64 = 120
	item := &reservation{status: Reserved, deadline: deadline}
	rule := &policy{items: map[int64]*reservation{1: item}}
	height := testing.GetContext().Height
	defer testing.SetHeight(height)

	testing.SetHeight(deadline - 1)
	if rule.pendingBeforeDeadline(1) != item || item.view(budget.Maintenance, 1, deadline-1).ExpiredAtHeight {
		t.Fatal("the last block before the deadline must remain open for a decision")
	}

	for _, current := range []int64{deadline, deadline + 1} {
		testing.SetHeight(current)
		if !item.view(budget.Maintenance, 1, current).ExpiredAtHeight {
			t.Fatal("the deadline block and later blocks must be eligible for expiry")
		}
		func() {
			defer func() {
				if recover() == nil {
					t.Error("a decision at or after the deadline must fail")
				}
			}()
			rule.pendingBeforeDeadline(1)
		}()
	}
}
