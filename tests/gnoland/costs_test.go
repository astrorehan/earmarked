package localqa

import (
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestTransactionCosts(t *testing.T) {
	gnoRoot, repoRoot := testRoots(t)
	for _, fixture := range []struct {
		name    string
		records int
		memo    string
	}{
		{"first_record", 1, "Reimbursement"},
		{"eight_records", 8, strings.Repeat("é", 40)},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			f := &ledgerTrace{localChain: newLocalChain(t, gnoRoot, repoRoot)}
			p := f.openProgram("sponsor-a", ugnot, 1_000_000)
			for id := 1; id < fixture.records; id++ {
				f.submit(p, "payee-b", 10_000, maxHold, "Existing expense", "", nil)
				f.decide(p, id, p.items[id-1].evidence, false, "")
			}

			t.Log("operation,gas_used,signed_tx_bytes,gas_fee_ugnot,storage_bytes_added,storage_bytes_released,deposit_locked_ugnot,deposit_unlocked_ugnot,principal_paid_ugnot")
			measure := func(op string, principal int64, transact func() delivered) storageChanges {
				beforeBytes, beforeDeposit := f.storageTotals()
				result := transact()
				afterBytes, afterDeposit := f.storageTotals()
				storage := f.storageChanges(result)
				require.Equal(t, afterBytes-beforeBytes, storage.addedBytes-storage.releasedBytes, op)
				require.Equal(t, afterDeposit-beforeDeposit, storage.locked-storage.unlocked, op)
				require.LessOrEqual(t, result.GasUsed, result.GasWanted, op)
				t.Logf("%s,%d,%d,%d,%d,%d,%d,%d,%d", op, result.GasUsed, result.txBytes, gasFee,
					storage.addedBytes, storage.releasedBytes, storage.locked, storage.unlocked, principal)
				return storage
			}
			const expense = 300_000
			deposit := measure("submit", 0, func() delivered {
				return f.submit(p, "payee-a", expense, maxHold, fixture.memo, "", nil)
			})
			require.Positive(t, deposit.locked)
			measure("decide_approve", 0, func() delivered {
				return f.decide(p, fixture.records, p.items[fixture.records-1].evidence, true, "")
			})
			measure("withdraw_expense", expense, func() delivered {
				return f.withdraw(p, "payee-a", fixture.records, "")
			})

			f.close(p, p.sponsor, "")
			f.finalize(p, "")
			measure("withdraw_sponsor_refund", 700_000, func() delivered { return f.withdraw(p, p.sponsor, 0, "") })
			for _, prune := range []struct {
				op     string
				policy bool
			}{{"prune_reimbursements", true}, {"prune_treasury", false}} {
				release := measure(prune.op, 0, func() delivered { return f.prune(p, prune.policy, "") })
				require.Positive(t, release.unlocked)
			}
		})
	}
}

func (f *ledgerTrace) storageTotals() (bytes, deposit int64) {
	f.t.Helper()
	for _, state := range f.storageState() {
		var realmBytes, realmDeposit int64
		_, err := fmt.Sscanf(state, "storage: %d, deposit: %d", &realmBytes, &realmDeposit)
		require.NoError(f.t, err, state)
		bytes += realmBytes
		deposit += realmDeposit
	}
	return bytes, deposit
}
