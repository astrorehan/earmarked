# Shared Budget on Onyx

Verified 28 November 2026 WIB on chain `onyx-1`. The release deployer is `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct`. Each package was checked for `live` status with `vm/qpkgmeta_json`. [Onyx RPC](https://rpc.onyx.testnets.gno.land/status) · [GPAS](https://gpas.onyx.testnets.gno.land/)

## Current v2 release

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
