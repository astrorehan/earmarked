# Shared Budget on Onyx

Verified **2 December 2026 WIB** (`v4`), **1 December 2026 WIB** (`v3`), and 28 November 2026 WIB (`v1`/`v2`) on chain `onyx-1`. The release deployer is `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`. Each package was checked for `live` status with `vm/qpkgmeta_json`. [Onyx RPC](https://rpc.onyx.testnets.gno.land/status) · [GPAS](https://gpas.onyx.testnets.gno.land/)

On 3 December 2026, `vm/qfile` matched 8 v3 files and 12 v4 files to the Git snapshots below after LF normalization. Run `node scripts/verify-release-hashes.mjs` with full Git history to check the pinned manifests. The public app has its own release verification. [v3 snapshot](https://github.com/astrorehan/shared-budget/tree/689b283921a6b97e5ecd91707ed7fa0cb568e794) · [v4 snapshot](https://github.com/astrorehan/shared-budget/tree/7e8e96a4e430602140463dcac8311dc4d2efa899) · [Public smoke results](release-verification.md)

## Current v4 release (DAO-ready · Multi-Asset · 4-Realm AVL & Pruning)

`v4` upgrades the entire protocol stack: deployment-derived realm paths (zero hardcoded namespaces), DAO/realm composability via `OpenFromBanker`/`FundFromBanker` (`banker.IsCanonical`), open third-party funding, multi-denom & `p/nt/grc20/v0` token custody, timelocked governance (`QueueReserveFloor`/`QueuePolicyCaps`), 2-step sponsor transfers, draft hygiene (`RemovePolicy`/`CancelDraft`), true multi-lane reuse across the same policy realm (`PolicyLaneKey`), configurable M-of-N quorum (2–7 reviewers) + `RotateCoordinator` + `ResolveDeadlock`, optimistic self-proposal blocking + 2-block settlement buffer + `RotateProposer`, 100% `p/nt/avl/v0` storage & `PruneClosed` across all four realms, paginated `Render("")`, and `@username` display via `r/sys/users`. [Onyx gnoweb Directory (`treasury/v4`)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4) · [Public Web App](https://shared-budget-onyx.vercel.app)

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v3 (`p/`) | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v3$source) | [1,562,601](https://rpc.onyx.testnets.gno.land/tx?hash=0x63152f1f37525a70be65e3f2d03d8feadc1c161879190f1835bf0997711d3d74) |
| Treasury v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4$source) | [1,562,614](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a99f59f937cb7511e85b86f5caf369d7e560230955ff74cf4cd0ad3e8439b96) |
| Maintenance v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v4$source) | [1,562,625](https://rpc.onyx.testnets.gno.land/tx?hash=0xcaf6f8f2498ef5986f525bc1f41a8dd08ce571b0c7139c0e98e21f39fe3e5b84) |
| Reimbursements v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v4$source) | [1,562,626](https://rpc.onyx.testnets.gno.land/tx?hash=0xbe7998a7443db2411cc40f95f203385109d227dc6d4bae783576f43573268362) |
| Optimistic v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/optimistic/v4$source) | [1,562,627](https://rpc.onyx.testnets.gno.land/tx?hash=0x321903bc55178cac040fe8e92f850b86a358e0f13e58e6ab0f40e50ba000b3cf) |
| Custom Policy v1 (Example) | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/custom_policy/v1$source) | [1,562,628](https://rpc.onyx.testnets.gno.land/tx?hash=0x515828edbd5f374e685a095ae47286999393d1ea58c18c9b1a81c75df24f2b6b) |
| DAO Sponsor v1 (Example) | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/dao_sponsor/v1$source) | [1,562,722](https://rpc.onyx.testnets.gno.land/tx?hash=0x93ce1ddf9103f81fcfa60d089badaa6223e8bc4d3a346631142cfa4f594ca3c7) |

### v4 Program 1 · Four-lane showcase (`Gno Core Q4 Multi-Lane Grant`)

The same `maintenance/v4` realm serves the `maintenance` and `security` lanes. The program has a **100,000 ugnot protected reserve floor** and a **10-block governance timelock**. A sponsor deposited 1,000,000 ugnot and a third-party contributor topped up 100,000 ugnot. At the 3 December smoke check, the program was active with **600,000 ugnot reserved**, **300,000 ugnot paid** and **200,000 ugnot available**, including the reserve floor.

- **Live `gnoweb` SVG ledger:** [treasury/v4:1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1)
- **Live on-chain `CheckSpend` (FAIL · Reserve floor):** [150,000 ugnot on Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000)
- **Live on-chain `CheckSpend` (PASS · Emergency priority override):** [150,000 ugnot on Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000)

| Action | Onyx block and transaction |
| --- | ---: |
| Create program (`ugnot`, 100k floor, 10-block `govDelay`) | [1,562,755](https://rpc.onyx.testnets.gno.land/tx?hash=0x356cb9b6c722586e396b3b224431d6814380423e7a8ad3144a1353dccc9c62a7) |
| Add 4 lanes (`maintenance` + `security` reusing `maintenance/v4`, `reimbursements`, priority `emergency`) | [1,562,756](https://rpc.onyx.testnets.gno.land/tx?hash=0x69952e26d0caeca5378c0b472f13e53f78c95e547ff05f680387998c9436727f) · [1,562,757](https://rpc.onyx.testnets.gno.land/tx?hash=0x9afe7cdc5f29a67167a324a9855cb39924f19f0443cc0837d72a0299da522b86) · [1,562,758](https://rpc.onyx.testnets.gno.land/tx?hash=0x89bf106e8f4ac7b280190728ba4b6cf49cbae0e31e722b902d82915777406aec) · [1,562,759](https://rpc.onyx.testnets.gno.land/tx?hash=0x5d3e422d22429d402869d1e9afda6751d291273d97841f87646ff762948b9190) |
| Configure & register all 4 lanes via `cross(cur)` | [1,562,774](https://rpc.onyx.testnets.gno.land/tx?hash=0x7e244fadad213286cb1ad98ab2efc95cd67c9f042a3c424a8d8fac234a7cb0cb) · [1,562,775](https://rpc.onyx.testnets.gno.land/tx?hash=0xb6e65eb3c21bbdc84453d0bd91251ec7b1f03357644d67d520c5aae669e87359) · [1,562,776](https://rpc.onyx.testnets.gno.land/tx?hash=0x9551e673c58271094fde4db8a6648f15fee505ba0e9fca1d4b60fc9e1a2de41c) · [1,562,777](https://rpc.onyx.testnets.gno.land/tx?hash=0x3fec628ec0e62fae5a80899a112633264d60e99a5767f4df47ce747a92fc337e) |
| Sponsor opens with 1,000,000 ugnot and a contributor adds 100,000 ugnot with `Fund` | [1,562,778](https://rpc.onyx.testnets.gno.land/tx?hash=0x3a167008e5b063e68c36d593f2e87aa214f779493ea84e74ecff29ffa0647248) · [1,562,779](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) |
| Maintenance Milestone #1 (500k + 1st approval vote) & Security Milestone #1 (100k) | [1,562,780](https://rpc.onyx.testnets.gno.land/tx?hash=0x39a7990c19f33d7f9db88887806e9c30be79370de1553c15b2153d2c479a43ac) · [1,562,781](https://rpc.onyx.testnets.gno.land/tx?hash=0x6e7b6735ea1b4299e646e153665f25c34dbfe01ad3097bcd9b681052bb5e11f9) · [1,562,782](https://rpc.onyx.testnets.gno.land/tx?hash=0x860740fe891adc8f6d37b3d790ab57db59b9f16e2b3108085a86d6dcd4e18d20) |
| Expense #1 (300k): submit → finance approve → recipient withdraw | [1,562,783](https://rpc.onyx.testnets.gno.land/tx?hash=0x0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148) · [1,562,784](https://rpc.onyx.testnets.gno.land/tx?hash=0x4e5cdcf0874da81e329cd1b58a4c7b57adb623ecbb9554acb17f0f1274a097eb) · [1,562,785](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) |

### v4 Program 2 · Settled audit and storage reclamation

The program records a 500,000 ugnot quorum payout, a 300,000 ugnot dual-control payout, a 1–1 deadlock release, a Guardian veto, a 150,000 ugnot Emergency payout after permissionless settlement, and a 50,000 ugnot sponsor refund. Its `ClosedPeriod` is 0. The four `PruneClosed` receipts below contain `StorageUnlockEvent` records totaling **40,068 bytes freed** and **4,006,800 ugnot refunded (4.0068 GNOT)**. The local integration fixture reclaimed **67,531 bytes** and refunded **6.7531 GNOT**. [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:2) · [Local fixture](../test_local.py)

| Action | Onyx block and transaction |
| --- | ---: |
| Create & open Program #2 (1,000,000 ugnot, 100k floor) | [1,562,786](https://rpc.onyx.testnets.gno.land/tx?hash=0xd3d4c5e312ddab07be34f5b3dc5cd9907c2c986ad42368746f4e64b4ce73efda) · [1,562,793](https://rpc.onyx.testnets.gno.land/tx?hash=0xcdda39195fa8e46408936537776787cc03df9966e17b856f2b62f99f8e7358ea) |
| Milestone #1 (500k) quorum & withdraw + Expense #1 (300k) approve & withdraw | [1,562,796](https://rpc.onyx.testnets.gno.land/tx?hash=0xbc4c9b4cc71f42049aa408cb7d29586660be8053bcb3e4293a85ae3fc08984ec) · [1,562,797](https://rpc.onyx.testnets.gno.land/tx?hash=0xf096d3bc67a0314da4efb35064e7136a6a0ff9e83fd35cd370a96ced710e102e) · [1,562,799](https://rpc.onyx.testnets.gno.land/tx?hash=0x07c9c19233099e9e71eeb62c44ecd6c45f944587d0b45078ee2ccddb90e1e930) · [1,562,800](https://rpc.onyx.testnets.gno.land/tx?hash=0x84a89be943d792a052e3f69ff7fde6f65e4c064f7bc5a44885e083b5966d7fbe) |
| Milestone #2 (100k to R3): 1–1 split triggers `MilestoneDeadlocked` | [1,562,801](https://rpc.onyx.testnets.gno.land/tx?hash=0x9731d783f1251eadd1aa6547c36c7721137dfafd6ae49162744ad9a4ba22d261) · [1,562,803](https://rpc.onyx.testnets.gno.land/tx?hash=0xef2021100b048788804975ff6899b7ac72d628cfabc0f8e8daf69c1133367f12) |
| Emergency #1 Guardian veto (`-865 B`) + Emergency #2 floor breach, settle & withdraw (`150k`) | [1,562,805](https://rpc.onyx.testnets.gno.land/tx?hash=0xceee8baf5a839369d7f27956582c48c7a2c37f8fb0ff1042c0a9db0b60689c54) · [1,562,811](https://rpc.onyx.testnets.gno.land/tx?hash=0x49781891d21788bd809c2bb834ff879a1b02d6d98fed8f91d6ee2fb34a7b176d) · [1,562,812](https://rpc.onyx.testnets.gno.land/tx?hash=0xe4c4b17b9d5cd63f443a22ac0c5e904739cd36af843d33f7727c4505e0a76e7e) |
| Close, finalize (`ClosedPeriod = 0`), & withdraw 50k sponsor refund | [1,562,813](https://rpc.onyx.testnets.gno.land/tx?hash=0x69cda9c7d444416d4f19ce07c4442cfa961916ee2cb3bcc9bc264bb774b3d64b) · [1,562,814](https://rpc.onyx.testnets.gno.land/tx?hash=0x77937153e533821feb53233a2119f62908688958927c4cf254a0a186fed7c3d8) · [1,562,815](https://rpc.onyx.testnets.gno.land/tx?hash=0x83dc71de791bfc875790ba871db4b0448a1c50ddaad93f1b1c81bb34a5e85a05) |
| **`treasury/v4.PruneClosed(2)` (`-23,214 B` / `2.3214 GNOT` refunded)** | [1,562,816](https://rpc.onyx.testnets.gno.land/tx?hash=0x304d965c98deaa1375d538ece43345152f01309cdbeca9ac3ef13118fdf40a67) |
| **`maintenance/v4.PruneClosed(2, "maintenance")` (`-8,033 B` / `0.8033 GNOT` refunded)** | [1,562,817](https://rpc.onyx.testnets.gno.land/tx?hash=0x382bb118bd4afaf4c7492af07cc87f578ec76963bb49cfc1506d9c2e5fc873cf) |
| **`reimbursements/v4.PruneClosed(2, "reimbursements")` (`-2,771 B` / `0.2771 GNOT` refunded)** | [1,562,818](https://rpc.onyx.testnets.gno.land/tx?hash=0xe70b2f354c25f3fe77c3915756dc8d62c963eb33ea2b7a22612b2bb14cd0d1ec) |
| **`optimistic/v4.PruneClosed(2, "emergency")` (`-6,050 B` / `0.6050 GNOT` refunded)** | [1,562,819](https://rpc.onyx.testnets.gno.land/tx?hash=0x8950de0a17abb25bb9831fae70f141adba35f65081e9325bfb9ead24f09d6be5) |

### v4 Program 3 · DAO realm sponsorship (`DAO Core Engineering Pool`)

The `dao_sponsor/v1` realm (`g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs`) created Program #3, configured `maintenance/v4` and funded it with **250,000 ugnot** through `treasury.OpenFromBanker` in one transaction. The realm then rotated the Maintenance coordinator. The issuance window ended at block **1,563,821**. On 3 December, `GetProgram(3).Status` returned **`issuance_closed`** and the ledger still named the DAO realm as sponsor. [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:3)

| Action | Onyx block and transaction |
| --- | ---: |
| Fund `dao_sponsor/v1` realm address with 250,000 ugnot | [1,562,820](https://rpc.onyx.testnets.gno.land/tx?hash=0x979b47b847eeab5c82667497eb3cc5dff2d9bca9453b0e125af5a407e67fd492) |
| `dao_sponsor/v1.CreateAndOpen` (creates Program #3, pins `maintenance/v4`, calls `OpenFromBanker`) | [1,562,821](https://rpc.onyx.testnets.gno.land/tx?hash=0x955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06) |
| `dao_sponsor/v1.RotateCoordinator` (DAO realm rotates Maintenance coordinator) | [1,562,822](https://rpc.onyx.testnets.gno.land/tx?hash=0x1a115a85ab8c8359fec9b281879ba378b4acec61a5226a7de7d932e1a0ea8ff7) |

At the 3 December check, `treasury/v4.GetTreasuryBalance()` returned **1,050,000 ugnot** in both bank custody and obligations. Program #1 accounted for 800,000 ugnot and Program #3 for 250,000 ugnot.

### v4 Source verification (LF SHA-256)

These digests describe the deployed v4 files pinned to the [v4 source snapshot](https://github.com/astrorehan/shared-budget/tree/7e8e96a4e430602140463dcac8311dc4d2efa899).

| Source | SHA-256 |
| --- | --- |
| [contracts/budget/budget.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/budget/budget.gno) | `b4eff15e1d822d677c524e2112fb08cf93612871fe5d46684d30caf587f742c0` |
| [contracts/budget/presentation.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/budget/presentation.gno) | `6d7c2546117e9c00436bc83d1240febca15d9e94a9f76458b9a9b013fe295eca` |
| [contracts/treasury/treasury.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/treasury.gno) | `8cfd4cc679d0ecd88487387e95fe10fbf95813830d7c5346eda9a7340fa7c75b` |
| [contracts/treasury/funding.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/funding.gno) | `1689f0e1f2d0e8e25d28546e6f0e8236828a99987eb27a8ae98abad1999f4fcb` |
| [contracts/treasury/governance.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/governance.gno) | `86925c148ece1b647a87234d8cebe14871ac5cf5073155fcae842a0bff9a7ffe` |
| [contracts/treasury/views.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/views.gno) | `fa4093ec1032594816a5ac598e6ab4cef797836c4229901280c5b8c6c5867235` |
| [contracts/treasury/render.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/render.gno) | `26403dfe8d55c822ea156df56a5320f6498607a685e2c04e1e99570cf010da77` |
| [contracts/maintenance/maintenance.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/maintenance/maintenance.gno) | `0215ecf229e67d169fefb56475770815d793322b7ba0b5f058b252265fab21a6` |
| [contracts/reimbursements/reimbursements.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/reimbursements/reimbursements.gno) | `ec009c17bf9d4bb6b02dfd60be192051a0f19d31b6f35873624f79dea1c5897c` |
| [contracts/optimistic/optimistic.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/optimistic/optimistic.gno) | `d5d8d8eb609709da09b314bb5dbcc3826f6dc7f95f7e7276ad398c3f0d9831bd` |
| [examples/custom_policy/custom_policy.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/examples/custom_policy/custom_policy.gno) | `914dfe910c1d95c4616d7690041118eea2e17383fd25f9a0085c15c842bb0f72` |
| [examples/dao_sponsor/dao_sponsor.gno](https://github.com/astrorehan/shared-budget/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/examples/dao_sponsor/dao_sponsor.gno) | `14ef9ea8c00c91eb88b1b727ef4a1133b2f704dcd7dd6bd2150bfa92796d1a3c` |

## v3 release (public app workspace at the 3 December check)

`v3` introduces dynamic N-lane composable policy registration (up to 8 policies per program), a generic reusable `budget/v2` SDK, protected emergency reserve floors ("Dana Darurat"), on-chain `CheckSpend`, early 1–1 reviewer deadlock auto-release, `optimistic/v3` challenge-veto & emergency override, frozen `ClosedPeriod`, `PruneClosed` storage-deposit reclamation, and native `gnoweb` SVG allocation/cap meters + `txlink` actions. [Public app](https://shared-budget-onyx.vercel.app) · [Live Active v3 Program 1](https://shared-budget-onyx.vercel.app/treasury?program=1&release=3) · [Onyx gnoweb Directory](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3)

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v2 (`p/`) | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2$source) | [1,552,667](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a99105e9b53d050de294a54ba219636848c9b1328f3f911790ff6785ca677e6) |
| Treasury v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3$source) | [1,552,677](https://rpc.onyx.testnets.gno.land/tx?hash=0x9615e25f2a31677d58bea2dd81d664a1736e977d362392829878b36f5c1074bf) |
| Maintenance v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v3$source) | [1,552,686](https://rpc.onyx.testnets.gno.land/tx?hash=0x11ffee5ef80580e6f37564c4d87b9f6177e31f611310f666af16adcbbcdca992) |
| Reimbursements v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v3$source) | [1,552,688](https://rpc.onyx.testnets.gno.land/tx?hash=0x179ce13f01df8ed74fd5b2d6d4b165442bec4ab22410c0f00212a7018042ae72) |
| Optimistic v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/optimistic/v3$source) | [1,552,689](https://rpc.onyx.testnets.gno.land/tx?hash=0x22a9a4b882929428fa3bf4a77bbc3f158add2a1d9084034c4d51f304580dfc38) |

### v3 Program 1 · Live Active Showcase (`Gno Core Q4 Shared Grant`)

Long-horizon active program (`issueBlocks = 900,000`, `periodBlocks = 300,000`) funded with **1,000,000 ugnot (1.00 GNOT)**, a **100,000 ugnot (0.10 GNOT) Protected Reserve Floor**, and three live policies (`maintenance`, `reimbursements`, and priority `emergency` with `canBreachFloor = true`). Maintenance Milestone #1 (`500,000 ugnot`) holds 1 of 2 reviewer votes; Expense #1 (`300,000 ugnot`) is approved and paid; **200,000 ugnot** remains available (`100,000` free + `100,000` protected reserve floor).

- **Live `gnoweb` SVG ledger:** [treasury/v3:1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1)
- **Live on-chain `CheckSpend` (FAIL · Reserve floor):** [150,000 ugnot on Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/reimbursements/150000)
- **Live on-chain `CheckSpend` (PASS · Priority floor breach):** [150,000 ugnot on Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/emergency/150000)

| Action | Onyx block and transaction |
| --- | ---: |
| Create program with 100,000 reserve floor | [1,552,717](https://rpc.onyx.testnets.gno.land/tx?hash=0x0bd1d0199aac0131031e34e23cfd6707569bd58f8672fc2db06a01c9d19e8d5b) |
| Add `maintenance`, `reimbursements`, & priority `emergency` lanes | [1,552,718](https://rpc.onyx.testnets.gno.land/tx?hash=0x34a7d5a206d2f7410f0deddc81a726e9aa1f1a29bcce938329f676cacfd5611c) · [1,552,719](https://rpc.onyx.testnets.gno.land/tx?hash=0xa8a93ae3416b55c421b9878d89b119585ae4b1857982b90f4fc968f4a70f7314) · [1,552,720](https://rpc.onyx.testnets.gno.land/tx?hash=0x918b0429cd5b4e3847cd65724be278a6605b531339decaa0a72039c6f101a7a3) |
| Configure & register all 3 policies (`cross(cur)`) | [1,552,721](https://rpc.onyx.testnets.gno.land/tx?hash=0x1238fa189a045411496f68a4d9ff5f7179a55a4b4b476608d176668a605d1872) · [1,552,722](https://rpc.onyx.testnets.gno.land/tx?hash=0xb0181b86fd37104e29ba66ba83f4b243ecd23e1a1781b09a26e019cdf7686c39) · [1,552,723](https://rpc.onyx.testnets.gno.land/tx?hash=0xd8e6a128480afe6339459aed1f39f6f7b647f7336700f12d3b62fc7caa8a01bc) |
| Open with 1,000,000 ugnot (1.00 GNOT) | [1,552,724](https://rpc.onyx.testnets.gno.land/tx?hash=0xd9970ad9fec7f1c6a986b032bfcec0aa5256fe585519d87d4c9dbf9ce2e00088) |
| Reserve 500,000 ugnot for Milestone #1 (`Q4 interrealm audit and docs`) | [1,552,725](https://rpc.onyx.testnets.gno.land/tx?hash=0xf18755a2582f1721dd04c555508c8c4283e09fb23fe81b86ea2dbac9aa7208b0) |
| Reviewer 1 casts 1st approval vote (remains `reserved` awaiting quorum) | [1,552,726](https://rpc.onyx.testnets.gno.land/tx?hash=0xfad9383a53f7bb1c34c93170acdae4140a25570acd6c52434462040ebb9b2147) |
| Reserve 300,000 ugnot for Expense #1 (`Onyx RPC and CI runner hosting`) | [1,552,727](https://rpc.onyx.testnets.gno.land/tx?hash=0x9e36ad7b2294533681f2bb5dc3ce1acfdb18210927c376e1451f855af95f67df) |
| Finance officer approves Expense #1 | [1,552,728](https://rpc.onyx.testnets.gno.land/tx?hash=0xa934280a4d1829e4bbc4b70a02035f6034c69405efea638297b4303b75e9e0e0) |
| Expense recipient withdraws 300,000 ugnot | [1,552,729](https://rpc.onyx.testnets.gno.land/tx?hash=0xf7a824d89ccb0297d45355b4b1efee8ba50f97d86e979f485d9d2b506fd6fd1e) |
| Simulated 150,000 expense rejected (`reserve floor exceeded`) | Simulated at block 1,552,729 (no broadcast) |

### v3 Program 2 · Completed Full-Lifecycle Audit, Deadlock, Veto, Emergency Breach & Storage Reclamation

Proves every `v3` invariant live on Onyx: 2-of-3 quorum payout (`500,000`), dual-control payout (`300,000`), **1–1 reviewer deadlock auto-release** (`MilestoneDeadlocked`), **Guardian veto** (`OptimisticVetoed`), **Emergency floor breach + permissionless settlement** (`150,000`), frozen `ClosedPeriod = 0`, sponsor refund (`50,000`), and **`PruneClosed` reclaiming 23,216 bytes (2.32 GNOT storage deposit refund)** on Onyx! [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:2) · [Web workspace](https://shared-budget-onyx.vercel.app/treasury?program=2&release=3)

| Action | Onyx block and transaction |
| --- | ---: |
| Create & open Program #2 with 1,000,000 ugnot (100,000 reserve floor) | [1,552,730](https://rpc.onyx.testnets.gno.land/tx?hash=0x0c431bc96525c77799ec4c36db6aeeeba0696a9bf8f58cfa5d881e8b89ac8505) · [1,552,737](https://rpc.onyx.testnets.gno.land/tx?hash=0x1f12b438a018f6f63de98083449b220507232adbe3cfee953c0aa4b3a1528e90) |
| Milestone #1 (500,000): 2-of-3 quorum approve & withdraw | [1,552,738](https://rpc.onyx.testnets.gno.land/tx?hash=0xf7fa5bfe74f2d7a8daa61552b5b3132303ea790c30bc809f3a730178da150e05) · [1,552,740](https://rpc.onyx.testnets.gno.land/tx?hash=0x6a01cb832c6d2efe919055899ce31f9e7acb0beeb920b978f24e3ff467822c56) · [1,552,741](https://rpc.onyx.testnets.gno.land/tx?hash=0x00d9022da82b0ba1c77688c8bb11613485ca19a60fa1b3dc982fbf6d1e34ea67) |
| Expense #1 (300,000): Finance officer approve & withdraw | [1,552,742](https://rpc.onyx.testnets.gno.land/tx?hash=0xef9bc44ed4a1ce8c851833950cf6c7823b5785c14fc46aa3ab44a7b35a063db9) · [1,552,743](https://rpc.onyx.testnets.gno.land/tx?hash=0x8752f1daca3a05eb4fb540192b1bf8d6b4b667b873003036e8af13ce95692689) · [1,552,744](https://rpc.onyx.testnets.gno.land/tx?hash=0x80228c702b4676d676ab26b6c074d13a83cf29587422cae03ba9df650b602355) |
| Milestone #2 (100,000 to Reviewer 3): 1–1 split auto-releases via `MilestoneDeadlocked` | [1,552,757](https://rpc.onyx.testnets.gno.land/tx?hash=0x888e372059cc3ec8ad1a453e841da2f03e2ff59352bb1791d082bb570b56df00) · [1,552,758](https://rpc.onyx.testnets.gno.land/tx?hash=0x79b0081bd9fca4cfb69b0540199d18864bc764fe18197ca4ba2be6ad67a4031b) · [1,552,759](https://rpc.onyx.testnets.gno.land/tx?hash=0xa4650a5a519b4a9444fe66f03525df7b303895de3fd2dc1c1b16ebf78d1720e4) |
| Emergency Proposal #1 (150,000): Guardian vetoes before challenge window ends (`-855 bytes`) | [1,552,760](https://rpc.onyx.testnets.gno.land/tx?hash=0x04c7b915b25dfb4ae33e596cc44f45659ca92f54660884c33b63681470807ece) · [1,552,761](https://rpc.onyx.testnets.gno.land/tx?hash=0xc78bb482a04bd6247165e167bab32c41ceee060296508a36cebed1c090a3bbcb) |
| Emergency Proposal #2 (150,000): Breaches 100k floor → Observer settles permissionlessly → Withdraw | [1,552,762](https://rpc.onyx.testnets.gno.land/tx?hash=0x007b96b6ca21f41133c65c010bdc4dd4638c1a18c1bfbf3fb4d1e2b3b7539f1b) · [1,552,767](https://rpc.onyx.testnets.gno.land/tx?hash=0x4998242eb292a35cb0f4069ec88538e4b756f77c06280e0f19bb62506c3141d7) · [1,552,768](https://rpc.onyx.testnets.gno.land/tx?hash=0x7405b4eb6ba35aa86778ba01ce17d7a068b0f885a913d61ec4bf6811b4c840d0) |
| Close issuance, finalize (`ClosedPeriod = 0`), & withdraw 50,000 sponsor refund | [1,552,769](https://rpc.onyx.testnets.gno.land/tx?hash=0x5494724c510188abe550d7c036149b05cb983f4a333b990586cdca256e513b83) · [1,552,770](https://rpc.onyx.testnets.gno.land/tx?hash=0x8ae265cb4869878d59dc261ef1595fc03a01c9fe44575fd57d24afd07ff3f9d5) · [1,552,771](https://rpc.onyx.testnets.gno.land/tx?hash=0xc06e83e08a46d19b77e1de4feef18f939b5bc56806e2cefc1f0db52c48d0ee5d) |
| **`PruneClosed(2)` — prunes 5 records, releases `-23,216 bytes` (2.32 GNOT storage refund)** | [1,552,772](https://rpc.onyx.testnets.gno.land/tx?hash=0x0012baadaa51ed465e24c53600bc367e83c608ea98cc57f389fe85469ba2715e) |

After both programs, `treasury/v3.GetTreasuryBalance()` returns `(700000 int64, 700000 int64)`—exact parity between bank cash and Program #1's remaining obligations (`500,000` reserved + `200,000` available).

### v3 Source verification (LF SHA-256)

These hashes are for the deployed v3 source snapshot at commit [`689b283921a6b97e5ecd91707ed7fa0cb568e794`](https://github.com/astrorehan/shared-budget/tree/689b283921a6b97e5ecd91707ed7fa0cb568e794).

| Source | SHA-256 |
| --- | --- |
| [contracts/budget/budget.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/budget/budget.gno) | `5324a9c158b297c86da2bdec61235ffdc4f6ee881ef04554f0506fffa699c054` |
| [contracts/budget/presentation.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/budget/presentation.gno) | `7d155cb77c5ff98870bf789cd024da5ebcc630cae4f4d81cd2f2e457945db202` |
| [contracts/treasury/treasury.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/treasury.gno) | `09e35a48b9555bda73755b60b2df053945066368c358e603d419bf7a765659ef` |
| [contracts/treasury/views.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/views.gno) | `5ffaf16e4b96a047a07fb07fabcc9ad69231b33bdd6cc7c3509c64c934a2affe` |
| [contracts/treasury/render.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/render.gno) | `ff763432c4ff182f545258bbb9fecd3170c5dd74011f0649d475b26c7f9ba897` |
| [contracts/maintenance/maintenance.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/maintenance/maintenance.gno) | `1070109e3cf1c3ca5b6a97d3d5217d9b2a2bd2185c8577936151e4fa389d0a5e` |
| [contracts/reimbursements/reimbursements.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/reimbursements/reimbursements.gno) | `f0f9c0fe5801e8daa51d1ebff03499260f30d28fdd66817c045279cd6e8d926a` |
| [contracts/optimistic/optimistic.gno](https://github.com/astrorehan/shared-budget/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/optimistic/optimistic.gno) | `5ce805d6cc12bfe42df451b185391c45d6341951ed14d30c731180060c1ec4d3` |

## v2 archive

v2 rejects block windows above 2,147,483,647 during program creation, before caps and roles are pinned to a draft that could fail to open. It reuses Budget v1 and has independent program IDs and balances. The web treasury can read both releases. [Public app](https://shared-budget-onyx.vercel.app) · [v2 Program 1](https://shared-budget-onyx.vercel.app/treasury?program=1&release=2)

| Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Treasury v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2$source) | [1,468,424](https://rpc.onyx.testnets.gno.land/tx?hash=0x0364a5d8243b2f87cdca5f7305f750f0969ba65cb2a920e288104eb58d2b3233) |
| Maintenance v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v2$source) | [1,468,455](https://rpc.onyx.testnets.gno.land/tx?hash=0x214e1ab3b5bd69ebb5cf61e6e5065434f7058efdd788c2c0edc1cdbef2a8e0d2) |
| Reimbursements v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v2$source) | [1,468,471](https://rpc.onyx.testnets.gno.land/tx?hash=0xe87c05e733277c9b5253a90fc10dad0cadc337764f1d9da04e243292012c7ba9) |

### v2 Program 1

Separate testnet accounts funded **1,000,000 ugnot**, reserved **600,000** for Maintenance and **300,000** for Reimbursements, and left **100,000** available. An additional **200,000 ugnot** expense fit the lane caps and failed in simulation with `shared balance exceeded`. The settled program paid **600,000** to the milestone recipient, **300,000** to the expense recipient, and **100,000** to the sponsor. [Onyx ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1) · [Period 0](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1/period/0) · [Sponsor refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1/refund/0)

| Action | Onyx block and transaction |
| --- | ---: |
| Create the program | [1,468,586](https://rpc.onyx.testnets.gno.land/tx?hash=0x933e0d4ba7e8705c3bc103ebc667447e38f2b6aeffbfacefadd19e3d5dca3411) |
| Fund after both policies register | [1,468,589](https://rpc.onyx.testnets.gno.land/tx?hash=0xc8820dd5b37a303036d3bfdbb5de58695059d8f991c51177f95200ad39381c39) |
| Reserve 600,000 for a milestone | [1,468,590](https://rpc.onyx.testnets.gno.land/tx?hash=0x7d0105a0ee7ae30fd00bd0f81b2626a0c2c0e337c617ef0c5f6f1653ba26e829) |
| Reserve 300,000 for an expense | [1,468,630](https://rpc.onyx.testnets.gno.land/tx?hash=0x4334e8a7ede6d75dc4bebe05075755fa27a171d95375aac83cd17b35347d6626) |
| Finance officer approves the expense | [1,468,632](https://rpc.onyx.testnets.gno.land/tx?hash=0xc0757c4392c6292ab6370ed0668e50c8cc38e68d497c18a14d2564097200558d) |
| Expense recipient withdraws | [1,468,633](https://rpc.onyx.testnets.gno.land/tx?hash=0x686c6ecc39747b81e07feffe3574432d0ab210250faefb0246cce97ba704b5d5) |
| First reviewer votes | [1,468,634](https://rpc.onyx.testnets.gno.land/tx?hash=0x348a5253b169cdd4f85f72af53b61f806334485d22fa746d0091b61be18aabee) |
| Second vote reaches quorum | [1,468,635](https://rpc.onyx.testnets.gno.land/tx?hash=0x94cacd4b4ba151149f80d8e0e849c69324283e499b097b13e877104a5b8c394d) |
| Sponsor closes issuance | [1,468,637](https://rpc.onyx.testnets.gno.land/tx?hash=0x414c0953f1ccc1248b1a5ec55f4c9090037f91468355cc7337b5f5d14ebf0f66) |
| Observer expires a second milestone | [1,468,693](https://rpc.onyx.testnets.gno.land/tx?hash=0x834234d3ad7e14a078fd775f70cc532d0e512cbdee8756c411d6d01ff6dead1d) |
| Observer finalizes | [1,468,694](https://rpc.onyx.testnets.gno.land/tx?hash=0x538a1f2d3bb149c6f637d12f5f00bef212a3c48baa76af09a317fc9680882c25) |
| Sponsor withdraws the refund | [1,468,695](https://rpc.onyx.testnets.gno.land/tx?hash=0x625265f51906ae01267e0e93c4d24afee25c8b0a0ae61a989743572b7601dd3d) |
| Milestone recipient withdraws after closure | [1,468,696](https://rpc.onyx.testnets.gno.land/tx?hash=0x86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f) |

### v2 Program 3 · Public web app and Adena

The public app was tested with Adena **1.22.5** on Onyx. The extension signed program creation and both role configurations, opened the program with 1 test GNOT, and submitted a milestone from a browser-generated proof digest. The finance officer verified a separate synthetic file and nonce in the browser before rejecting that expense, then approved the original expense. Two distinct reviewers and the expense recipient signed with `gnokey`. The milestone recipient and sponsor used Adena for their withdrawals. The final ledger records **1,000,000 ugnot paid** and zero reserved or claimable. [Public program](https://shared-budget-onyx.vercel.app/treasury?program=3&release=2) · [Onyx ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:3)

| Check | Onyx block and transaction |
| --- | ---: |
| Adena creates a program and the web app opens it from the receipt | [1,469,240](https://rpc.onyx.testnets.gno.land/tx?hash=0x4022366186a31107117fe747d78d4074fd21d8a9fdf48678746ad6e93115d041) |
| Sponsor opens with 1 test GNOT | [1,469,247](https://rpc.onyx.testnets.gno.land/tx?hash=0x92926dec0dda912942064ac22a58522feca30c7c5e084bbe06dfe7835f7de7b6) |
| Coordinator commits a proof produced in the browser | [1,469,250](https://rpc.onyx.testnets.gno.land/tx?hash=0x8d660580c545d84ef02bf467d42ab3683837dd48dfaa8d87276b29868197bc32) |
| Finance officer verifies the synthetic proof and rejects the second expense | [1,469,299](https://rpc.onyx.testnets.gno.land/tx?hash=0xbb508905d00fde4a28a95b73c715eed660525b7c8c315bbb67196c94549b15d0) |
| Finance officer approves the first expense | [1,469,302](https://rpc.onyx.testnets.gno.land/tx?hash=0xa74b538f949a38ddaa2a28d1e48769b8e9ea7d9e933ecd7dcb7ae434401286b3) |
| Expense recipient withdraws 300,000 ugnot | [Receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x76b1c129a43b38bf011e8833f3b2541358c741a5400bc7e9e689a24b483a00f7) |
| Milestone recipient withdraws 600,000 ugnot | [1,469,309](https://rpc.onyx.testnets.gno.land/tx?hash=0xc057d4b9c5fc9bafce6872e010e04689fb409c951918dfff10d5cf8c1783f6f7) |
| Sponsor withdraws the 100,000 ugnot refund | [1,469,315](https://rpc.onyx.testnets.gno.land/tx?hash=0x23cca0508f8f3355a3ae9636cfe7b956eea5c50c00d6564c72db9530cc68b5a3) |

v2 Program 2 is the unfunded draft used to reproduce the wallet receipt parsing issue.

## v1 archive

| Package | Versioned source | Deployment block and transaction |
| --- | --- | ---: |
| Budget | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v1$source) | [1,466,525](https://rpc.onyx.testnets.gno.land/tx?hash=0xce5808da94fcba26564495c4161a0671ae730f7121a921651ca3928fc74894a2) |
| Treasury | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1$source) | [1,466,570](https://rpc.onyx.testnets.gno.land/tx?hash=0x1777c492d426e752bc39d977d1fe3e2b598fc75f17cabe0c316f648545526176) |
| Maintenance | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v1$source) | [1,466,614](https://rpc.onyx.testnets.gno.land/tx?hash=0x41a7a734a61582941b41d3a71c1a45f67ca413b068aee3995b92f0c499504cb6) |
| Reimbursements | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v1$source) | [1,466,615](https://rpc.onyx.testnets.gno.land/tx?hash=0xc83b173d2cd51d0c75b482f0b524b11a88b85eacad7a2528aaab70100f21b4d8) |

## Program 1 · Shared funds, two payouts, and a refund

Maintenance and Reimbursements reserve from the same **1,000,000 ugnot**. Their two reservations leave **100,000 ugnot** available. A second expense of **200,000 ugnot** fits the **300,000** per-item and **500,000** per-period reimbursement caps and is rejected for insufficient shared balance in simulation. A read immediately after simulation confirms the same ledger. [Program 1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1) · [Maintenance votes](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v1:1/1) · [Expense approval](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v1:1/1)

| Action | Onyx block and transaction |
| --- | ---: |
| Open with 1,000,000 ugnot | [1,466,654](https://rpc.onyx.testnets.gno.land/tx?hash=0x5a69fb4ad55c8d270278053535737e813d2b8abcbdecd90349d34b04061e0f78) |
| Reserve 600,000 for Maintenance | [1,466,655](https://rpc.onyx.testnets.gno.land/tx?hash=0x6e4e19351f8039c1387b14f18341e0084bf6a6e99e86aa24bfa6b9b69c00b16c) |
| Reserve 300,000 for Reimbursements | [1,466,657](https://rpc.onyx.testnets.gno.land/tx?hash=0xb8869d77fabb318d7d918ab79a78b6c5916e76b77fc02243a965769748a8caf1) |
| Finance officer approves the expense | [1,466,660](https://rpc.onyx.testnets.gno.land/tx?hash=0xc22cf6922b1430ffc04181f9b6905b79962930e4a6718d6b52cb64f0440d438d) |
| Expense recipient withdraws 300,000 | [1,466,661](https://rpc.onyx.testnets.gno.land/tx?hash=0xaa2cdfd4d8e9cc1020f05837309340769d809605c4d27505089a32f742e8a17a) |
| First Maintenance vote leaves the hold pending | [1,466,662](https://rpc.onyx.testnets.gno.land/tx?hash=0xcb1a1ed03d8db302b8ac54fbe196eef71f1dd718a377f559db5539cc994c12a6) |
| Second vote creates a 600,000 ugnot claim | [1,466,663](https://rpc.onyx.testnets.gno.land/tx?hash=0x8fabb874f5202da00142436dfe63cd98cad0472911387c2218625493a3238f95) |
| Reserve 100,000 for a second milestone | [1,466,679](https://rpc.onyx.testnets.gno.land/tx?hash=0x334a0f52a177833a9d420b902c46942ccaff786a394a50b22acc2412f2741b52) |
| Sponsor closes issuance | [1,466,680](https://rpc.onyx.testnets.gno.land/tx?hash=0x81d57b7b67148fcefe54634c4804d991262499dbe6cf9240a4121816239c0f06) |
| Observer expires the remaining reservation | [1,466,691](https://rpc.onyx.testnets.gno.land/tx?hash=0x33ed1edffad73532d9819f125965dc711103899b06b80f6c0e8e275b402f3236) |
| Finalize with an unpaid milestone and an unpaid refund | [1,466,692](https://rpc.onyx.testnets.gno.land/tx?hash=0x2d1b9790e60541af1121cf89edc9586e7ec8b612c1cc35b35a8490bcbe54270f) |
| Sponsor withdraws a 100,000 ugnot refund | [1,466,697](https://rpc.onyx.testnets.gno.land/tx?hash=0x031aab9466a93a48333900004c23a98412aa03c009c846e5f6682627096de865) |
| Milestone recipient withdraws 600,000 after closure | [1,466,698](https://rpc.onyx.testnets.gno.land/tx?hash=0xeece0627d9c68ef77d55fa4d3c87642c0b8a1cbe4ee0cedab3d88da7549ea7c6) |

Program 1 ends with **1,000,000 ugnot paid**, including **300,000** to the expense recipient, **600,000** to the maintenance recipient, and **100,000** to the sponsor. The three withdrawal receipts contain bank transfer events for those exact amounts. A second expense withdrawal and finalization with a pending reservation were rejected in Onyx simulation. [Refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1/refund/0) · [Expired item](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1/maintenance/2)

## Program 2 · Rollover, rejection, and top-up

A second sponsor opens a **400,000 ugnot** program with a **200,000 ugnot** Maintenance cap per period. Program 2 still holds 400,000 after both remaining Program 1 withdrawals. Its first milestone reserves 200,000 in period 0 and its second reserves 200,000 in period 1. While both are pending, the ledger has zero available. [Program 2](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2) · [First milestone](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/maintenance/1) · [Second milestone](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/maintenance/2)

| Action | Onyx block and transaction |
| --- | ---: |
| Open with 400,000 ugnot while Program 1 still has unpaid claims | [1,466,696](https://rpc.onyx.testnets.gno.land/tx?hash=0x604b83a786b33f2ad1a9719023440e6a52e8156687792615f0bde3c9f2ec8e3a) |
| Reserve 200,000 during period 0 | [1,466,699](https://rpc.onyx.testnets.gno.land/tx?hash=0x4dbce17efd36b749637ac8afac56f5c9826897073c6f6094c4e89675381cf5a8) |
| Reserve the remaining 200,000 during period 1 | [1,466,731](https://rpc.onyx.testnets.gno.land/tx?hash=0x2cbfd6dc630f0ca8e33f44b365302e8f0eb1a9b1490928c40499612eb7f590c6) |
| Expire the first reservation during period 1 | [1,466,745](https://rpc.onyx.testnets.gno.land/tx?hash=0x20ee2ac2f50ef7dc52b5e64a45d26368c488574380c072a7cc8688c05ae10beb) |
| First reviewer votes to reject the second milestone | [1,466,747](https://rpc.onyx.testnets.gno.land/tx?hash=0xd342130f7692ef494324b00fb2f4002d599f5ad6f4ca93b25260c43e5f8b121d) |
| Second rejection releases another 200,000 ugnot | [1,466,748](https://rpc.onyx.testnets.gno.land/tx?hash=0xbcf2c6551b479fdadc48fb4e5e568e06ea097acf3e33fa1320a7fab5d619d9c8) |
| Sponsor tops up 100,000 without changing the cap | [1,466,749](https://rpc.onyx.testnets.gno.land/tx?hash=0x74064169469bec79b71961211d0d441d30e8bbec770e3c67142bb69b9f5f7050) |
| Finalize with 500,000 ugnot owed to the sponsor | [1,466,751](https://rpc.onyx.testnets.gno.land/tx?hash=0x193117d26b819099703541b7fea6e347e46afc0c493cfdefbab69b597a03e52a) |
| Sponsor withdraws the 500,000 ugnot refund | [1,466,752](https://rpc.onyx.testnets.gno.land/tx?hash=0xe03241aabbf4a62b125c1b098eb90b2527028067a5759e5c2e2ed3e6711c2013) |

At block **1,466,745**, expiry gives Program 2 **200,000 ugnot** available, reduces Maintenance usage in period 0 to **zero**, and keeps period 1 usage at **200,000**. An additional reservation for **1 ugnot** is rejected by the period cap in simulation. The reviewers then reject the second item. A top-up takes the available funds to **500,000 ugnot** and the sponsor later withdraws that full amount. [Period 0](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/period/0) · [Period 1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/period/1) · [Refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/refund/0)

After both programs settle, the Treasury's bank balance and outstanding obligations are each **0 ugnot**. Program 1's final ledger is unchanged by Program 2.

## Local verification

The budget and treasury tests cover ledger conservation, checked arithmetic, evidence binding, and the exact deadline block. The in-memory chain exercises signed calls including competing spending lanes, wrong denominations, direct transfers, program isolation, expiry, and rollback when paying storage fails. The browser suite checks both policies, proof verification, receipt recovery across a reload, payouts, and a refund using a simulated Adena provider. [Local transaction fixture](../test_local.py) · [Browser suite](../tests/e2e/treasury.spec.ts) · [README](../README.md)

## Source verification

The Budget v1 and realm v2 files returned by `vm/qfile` match these local files after normalizing line endings to LF.

| Source | SHA-256 |
| --- | --- |
| [contracts/budget/budget.gno](../contracts/budget/budget.gno) | `b63aa8fd1f749acff5c84f4ee4bc7ea4b25eb66083d0df4da14caada1ed9ec4f` |
| [contracts/treasury/treasury.gno](../contracts/treasury/treasury.gno) | `d325b139cd2932ec23ec9dfea03197c03a383caaec70ab0c89b5ed3471bbabad` |
| [contracts/treasury/views.gno](../contracts/treasury/views.gno) | `b72f09d9152a41dea56d98dfaa928f36be827b6ea1d33f7cea105aeaa284c861` |
| [contracts/maintenance/maintenance.gno](../contracts/maintenance/maintenance.gno) | `3f52e4570c2974c2edcea74dbd61c26b559e1a2bda538450d3169b32cd435c97` |
| [contracts/reimbursements/reimbursements.gno](../contracts/reimbursements/reimbursements.gno) | `80b31f0f92cce2bfbea2cacdf5d0ef213db1e8bee1cfda06a8d6fc2278ee9f27` |
