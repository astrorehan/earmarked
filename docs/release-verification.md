# Public release verification

## Release 6 on Gno.land mainnet (current)

Checked on **17 December 2026** (UTC) against commit `4c746ef`, with mainnet at block **2,340,142** and Onyx at block
**1,916,163**.

| Check | Result |
| --- | --- |
| Source files | `node scripts/verify-release-hashes.mjs --onyx --mainnet` read every deployed file back with `vm/qfile`: 14 of 14 mainnet files match the checkout (block 2,339,531), and on Onyx v3 8/8, v4 12/12, v5 13/13 and v6 16/16. Only mainnet's `budget/v4/presentation.gno` differs from Onyx release 6 (renaming `cap` to `limit`, hoisting two named segment types and adding an `svgText` helper); the script pins the Onyx copy to commit `6bc045a`. [Why](MAINNET.md#the-packages) |
| Packages | `vm/qpkgmeta_json` reports all nine mainnet packages as `live`: `budget/v4` (block 2,328,977) and the eight release 6 realms (blocks 2,324,333 to 2,324,363). [Directory](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6) |
| Funds | Fund #1 active (1,350,000 funded, 510,000 available, 800,000 reserved in 6 holds, 40,000 paid), #2 and #3 active, #4 and #5 closed; the directory shows 1.99 GNOT locked. Every assertion in [`evidence/mainnet.json`](evidence/mainnet.json) passed (15, 11, 19, 21 and 16 checks). |
| Live refusals on Fund #1 | `CheckSpend`: Maintenance 300,000 → `earmarked_elsewhere`; Maintenance 150,000 → `reserve_floor`; agent 80,000 → `item_cap`; Reimbursements 300,000 and Emergency 150,000 allowed. [Maintenance 300,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/maintenance/300000) |
| App reads, local build | `node scripts/verify-public-release.mjs --app http://localhost:3200 --ref nimbus` against `next build` and `next start` of `4c746ef`: all 54 probes passed. The landing names mainnet, the mainnet directory lists Funds #1 to #5, each fund reads with its title and status, Fund #1's four checks match the chain, and every Onyx v3, v4 and v6 probe, both receipts and the video still pass. |
| App reads, earmarked.space | Deployed on 17 December 2026 (PR #29, main `8954251`). `node scripts/verify-public-release.mjs --app https://earmarked.space --ref main` then passed 55 of 55 probes: the lobby and landing say mainnet, the mainnet directory lists 5 funds, Funds #1–#5 read back, and the Onyx releases still answer. |

## Release 6 on Onyx

Checked on **7 December 2026** (UTC), with Onyx between blocks **1,693,435** and **1,693,863**, against the current checkout.

| Check | Result |
| --- | --- |
| Source files | `node scripts/verify-release-hashes.mjs --onyx` read every deployed file back with `vm/qfile` at block 1,695,032 and matched it, after LF normalization, to the checkout (15 release 6 files) and to the pinned commits (8 v3, 12 v4 and 13 v5 files). Without `--onyx`, the script checks the same files against the recorded hashes offline, as CI does. [Hashes](ONYX.md#release-6-source-verification-lf-sha-256) |
| Packages | `vm/qpkgmeta_json` reports `treasury/v6`, `deposit/v6` and `open_grants/v6` as `live` (deployed at blocks 1,690,052, 1,690,116 and 1,693,399). [Directory](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6) |
| gnoweb pages | `python3 scripts/onyx_release6.py verify` at block 1,693,435: the donor receipt (and its invalid-address message), two deposit address pages, the open grants team and partial grant pages, and the `# Earmarked` directory all render. [Every link](ONYX.md#release-6-page-checks) |
| Live refusals on Fund #3 | `CheckSpend`: Maintenance 300,000 → `earmarked_elsewhere`; Maintenance 150,000 → `reserve_floor`; agent 80,000 → `item_cap`; Reimbursements 300,000 and Emergency 150,000 allowed. [Maintenance 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/300000) |
| Fund balances | `GetProgram` at block 1,693,463: Fund #1 closed, 950,000 funded and 950,000 paid out. Fund #2 active, 1,350,000 funded, 530,000 available, 780,000 reserved, 40,000 paid. Fund #3 active, 1,350,000 funded, 510,000 available, 800,000 reserved in 6 holds, 40,000 paid. Fund #4 active, 600,000 funded, 450,000 available, 100,000 reserved, 50,000 paid. Stored in [`evidence/release-6.json`](evidence/release-6.json) (`assertions.final_snapshot`) |
| App reads, local build | `node scripts/verify-public-release.mjs --app http://localhost:3200` against `next build` and `next start` of this checkout, at block 1,693,863: all 31 probes passed. The v6 directory lists Funds #1 to #4, Fund #3 is active, and its four spending checks give `earmarked_elsewhere`, `reserve_floor`, `item_cap` and allowed, as on Onyx. Every v3 and v4 probe, both receipts and the video also passed. |
| App reads, earmarked.space | Deployed on 8 December 2026 (PR #7 and #8); `node scripts/verify-public-release.mjs` against production then passed 31 of 31 probes. |

## Releases 3 and 4 (3 December 2026)

> **Historical record.** This check ran against v3 and v4, before releases 5 and 6.

Observed on **3 December 2026, 21:06 WIB**, with Onyx at block **1,597,472**. GitHub main resolved to `02614a01a05f4c13e86c70bff9c4b3a99a777d8b`. The production alias `shared-budget-onyx.vercel.app` then served Vercel deployment `dpl_D2UBZCszPeVqQ96xiFkkZpH2owsi`, built from a clean checkout of that commit (the app now lives at `earmarked.space`, where the links below resolve). [Public main](https://github.com/astrorehan/earmarked/tree/02614a01a05f4c13e86c70bff9c4b3a99a777d8b)

| Check | Signed-out result |
| --- | --- |
| Realm availability | Raw `vm/qpkgmeta_json` reported both Treasury v3 and v4 as `live`. The v4 Program #1 read-only checks rejected 150,000 ugnot in Reimbursements (`reserve_floor`, maximum 100,000 ugnot) and allowed it in Emergency (maximum 200,000 ugnot). [Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) · [Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000) |
| Public app reads | The landing page showed Treasury v3, the current default. The v3 and v4 directories, Program #1 workspace data and the 150,000 ugnot checks returned HTTP 200 with the expected results: v3 and v4 Reimbursements reported `reserve_floor`, and both Emergency checks were allowed. [v3 directory](https://earmarked.space/api/treasury?view=directory&release=3) · [v4 directory](https://earmarked.space/api/treasury?view=directory&release=4) |
| v4 top-up | In block **1,562,779**, hash `67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd` recorded one bank transfer of **100,000 ugnot** from `g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt` to the Treasury. `ProgramFunded` names the same contributor. The public decoder shows one transfer row from the contributor. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) · [Public decoded receipt](https://earmarked.space/api/treasury?view=proof&hash=67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) |
| v4 payout | In block **1,562,785**, both receipts showed one bank transfer of **300,000 ugnot** and a `Withdrawn` event for v4 Program #1, Reimbursements item #1. The treasury sent the funds to `g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj`. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) · [Public decoded receipt](https://earmarked.space/api/treasury?view=proof&hash=3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) |
| Demo video | GitHub main served the asset with HTTP 206 and `audio/webm` for a range request. The app served `/demo/earmarked.webm` with HTTP 200 and `video/webm` (3,689,745 bytes). A fresh signed-out Chromium profile played it: 1440 px wide, 103.95 s long, no media error. [GitHub raw file](https://raw.githubusercontent.com/astrorehan/earmarked/02614a01a05f4c13e86c70bff9c4b3a99a777d8b/public/demo/earmarked.webm) · [Public WebM](https://earmarked.space/demo/earmarked.webm) · [Transcript](demo/transcript.md) |

Onyx v4 Program #2's four `StorageUnlockEvent` receipts freed **40,068 bytes** and refunded **4.0068 GNOT**. The local Program #1 fixture freed **67,531 bytes** and refunded **6.7531 GNOT** across four calls. Program #3 showed `issuance_closed` at the time of the check. Its creation receipt records a **250,000 ugnot** transfer from the DAO realm and `ProgramOpened` with that realm as sponsor. [Pruning receipts](ONYX.md#v4-program-2--settled-audit-and-storage-reclamation) · [Local fixture](../test_local.py) · [DAO creation and funding receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06) · [DAO ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:3)

## Repeat the smoke check

Run with Node.js 20.9 or newer. The script uses anonymous HTTP reads. It prints the app origin, the chains it reads, their heights and the resolved GitHub SHA. A transport failure, HTTP error or mismatch exits nonzero and includes its cause. The v3 and v4 spend checks use the seeded active Program #1 in each release, the Onyx v6 checks use live Fund #3 and the mainnet checks live Fund #1, so a changed balance or issuance status appears as a mismatch.

```sh
node scripts/verify-release-hashes.mjs --onyx --mainnet
node scripts/verify-public-release.mjs
```

Use `--app <origin>` to check a different app build. Use `--ref <published-commit-sha>` to verify the video at a specific GitHub commit. The script checks the video bytes and the hosted media type. Open the video in a signed-out browser as the final playback check.

## Publication status

1. Mainnet: the packages and Funds #1 to #5 are live and verified above, and the app passed every probe locally. Deploy PR #29, run `node scripts/verify-public-release.mjs`, and record the result in the mainnet table.
2. Release 6 on Onyx: deployed to `earmarked.space` on 8 December 2026 and verified there (31/31 probes).
3. 3 December 2026: GitHub main and the production app both ran `02614a0`, with v4 app reads, the one-row contributor receipt and the demo video live. `verify-release-hashes.mjs` and `verify-public-release.mjs` passed against production.
4. Attach the verified video URL to the event submission.
