# Deploying Shared Budget `v3` to Onyx (`onyx-1`)

> **Target window:** Deploy `v3` by **7–8 December 2026** to leave ample buffer for Onyx GPAS activation before the **16 December** filing target (**18 December 08:00 WIB** deadline).

## Prerequisites

- Pinned Gno v1.8.0 toolchain (`gno`, `gnokey`) and funded deployer key for namespace `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct` on `onyx-1`.
- Four test accounts funded with test GNOT from [faucet.gno.land](https://faucet.gno.land/) for showcase transactions (sponsor/coordinator/proposer, reviewer1/clerk/guardian1, reviewer2/finance/guardian2, reviewer3/recipient).
- Always deploy in **strict dependency order** and wait until `vm/qpkgmeta_json` reports `"status": "live"` before broadcasting dependent packages.

```powershell
$env:GNOROOT = "D:\Temp\shared-budget-gno-toolchain\gno-1.8.0"
$env:PATH    = "D:\Temp\shared-budget-gno-toolchain\bin;$env:PATH"

$RPC       = "https://rpc.onyx.testnets.gno.land:443"
$CHAIN     = "onyx-1"
$NS        = "g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct"
$KEY       = "deployer" # replace with your gnokey key name

$BUDGET         = "gno.land/p/$NS/shared_budget/budget/v2"
$TREASURY       = "gno.land/r/$NS/shared_budget/treasury/v3"
$MAINTENANCE    = "gno.land/r/$NS/shared_budget/maintenance/v3"
$REIMBURSEMENTS = "gno.land/r/$NS/shared_budget/reimbursements/v3"
$OPTIMISTIC     = "gno.land/r/$NS/shared_budget/optimistic/v3"
```

---

## Step 1 · Deploy in Dependency Order & Verify GPAS Activation

Helper check for activation status:

```powershell
function Wait-PkgLive($pkgPath) {
  gnokey query vm/qpkgmeta_json -data $pkgPath -remote $RPC
}
```

### 1.1 Deploy `budget/v2`

```powershell
gnokey maketx addpkg -remote $RPC -chainid $CHAIN `
  -pkgdir contracts/budget -pkgpath $BUDGET `
  -gas-wanted 40000000 -gas-fee 50000ugnot -max-deposit 10000000ugnot `
  -simulate test $KEY

# Wait until status == "live" before proceeding to Step 1.2
Wait-PkgLive $BUDGET
```

### 1.2 Deploy `treasury/v3`

```powershell
gnokey maketx addpkg -remote $RPC -chainid $CHAIN `
  -pkgdir contracts/treasury -pkgpath $TREASURY `
  -gas-wanted 60000000 -gas-fee 80000ugnot -max-deposit 20000000ugnot `
  -simulate test $KEY

# Wait until status == "live" before proceeding to Step 1.3
Wait-PkgLive $TREASURY
```

### 1.3 Deploy the three `v3` policy realms (can be submitted together once `treasury/v3` is `live`)

```powershell
gnokey maketx addpkg -remote $RPC -chainid $CHAIN `
  -pkgdir contracts/maintenance -pkgpath $MAINTENANCE `
  -gas-wanted 50000000 -gas-fee 60000ugnot -max-deposit 15000000ugnot `
  -simulate test $KEY

gnokey maketx addpkg -remote $RPC -chainid $CHAIN `
  -pkgdir contracts/reimbursements -pkgpath $REIMBURSEMENTS `
  -gas-wanted 50000000 -gas-fee 60000ugnot -max-deposit 15000000ugnot `
  -simulate test $KEY

gnokey maketx addpkg -remote $RPC -chainid $CHAIN `
  -pkgdir contracts/optimistic -pkgpath $OPTIMISTIC `
  -gas-wanted 50000000 -gas-fee 60000ugnot -max-deposit 15000000ugnot `
  -simulate test $KEY

Wait-PkgLive $MAINTENANCE
Wait-PkgLive $REIMBURSEMENTS
Wait-PkgLive $OPTIMISTIC
```

---

## Step 2 · Seed Two Showcase Programs on `treasury/v3`

To eliminate the "dead all-zero closed program" problem during judging, seed **two complementary programs** on `treasury/v3`:

### Program #1 · **Live Active Showcase** (stays open past 25 Dec 2026!)
- **Title:** `"Gno Core Q4 Shared Grant"`
- **Reserve Floor ("Dana Darurat"):** `100000` ugnot (0.10 GNOT)
- **Schedule:** `periodBlocks = 200000`, `issueBlocks = 800000` (~3+ weeks active!), `maxHold = 200000`
- **3 Policies:**
  1. `maintenance` (`maintenance/v3`) — periodCap `800000`, itemCap `600000`, `canBreachFloor = false`
  2. `reimbursements` (`reimbursements/v3`) — periodCap `500000`, itemCap `300000`, `canBreachFloor = false`
  3. `emergency` (`optimistic/v3`) — periodCap `400000`, itemCap `250000`, `canBreachFloor = true`, `challengeBlocks = 20`
- **Seeded Live State (funded `1,000,000 ugnot`):**
  - Milestone #1: `500,000 ugnot` (`"Q4 interrealm audit"`), **1 of 2 reviewer votes cast** (shows live quorum stepper `1/2`!)
  - Expense #1: `300,000 ugnot` (`"Onyx RPC & CI runners"`), **Approved & Paid**
  - Remaining: `200,000 ugnot` Available (`100,000` spendable by regular lanes + `100,000` protected Reserve Floor!).
  - **Live `CheckSpend` works on `gnoweb` AND web app right now:**
    - `reimbursements` `150,000` → **FAIL (`reserve_floor`)**!
    - `emergency` `150,000` → **PASS (breaches protected floor)**!
    - `reimbursements` `100,000` → **PASS**!

### Program #2 · **Completed Audit Trail & Storage Reclamation Showcase**
- **Title:** `"Release 2026-Q4 Settled Audit"`
- **Lifecycle:** Funded `1,000,000` → Milestone #1 approved & withdrawn (`600,000`) → Expense #1 approved & withdrawn (`300,000`) → Emergency proposal #1 vetoed by Guardian (`100,000` released!) → Emergency proposal #2 settled after challenge window & withdrawn (`100,000` breaching reserve floor!) → `CloseIssuance` → `FinalizeClose` (frozen `ClosedPeriod = 0`!) → `PruneClosed` (on-chain storage-deposit refund receipt!).

---

## Step 3 · Cut Over Web App & Record Evidence

1. Record every deployment block, transaction hash, and SHA-256 file digest in [docs/ONYX.md](ONYX.md).
2. Update `deploymentBlock['3']` in [lib/onyx-indexer.ts](../lib/onyx-indexer.ts) to the exact `treasury/v3` deployment block height.
3. Set `NEXT_PUBLIC_SHARED_BUDGET_RELEASE=3` in Vercel environment variables (or flip `CURRENT_RELEASE` default in [lib/budget.ts](../lib/budget.ts)) and redeploy.
4. Verify signed out on both:
   - `https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3` (SVG bars, Program Directory, `:1/check/reimbursements/150000`, and `txlink`s render cleanly!)
   - `https://shared-budget-onyx.vercel.app/treasury?program=1&release=3` (live active program, live on-chain `CheckSpend`, decoded receipts, 390px mobile!).
