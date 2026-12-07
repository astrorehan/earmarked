# Public release verification

> **Historical record.** This check ran on 3 December 2026 against v3 and v4, before release 5. Release 5 sources are verified by `node scripts/verify-release-hashes.mjs` (see [Release 5 source verification](ONYX.md#release-5-source-verification-lf-sha-256)). Re-run the public smoke check after this branch is deployed to `earmarked.space`, then replace this record.

Observed on **3 December 2026, 21:06 WIB**, with Onyx at block **1,597,472**. GitHub main resolved to `02614a01a05f4c13e86c70bff9c4b3a99a777d8b`. The production alias `shared-budget-onyx.vercel.app` serves Vercel deployment `dpl_D2UBZCszPeVqQ96xiFkkZpH2owsi`, built from a clean checkout of that commit. [Public main](https://github.com/astrorehan/shared-budget/tree/02614a01a05f4c13e86c70bff9c4b3a99a777d8b)

| Check | Signed-out result |
| --- | --- |
| Realm availability | Raw `vm/qpkgmeta_json` reported both Treasury v3 and v4 as `live`. The v4 Program #1 read-only checks rejected 150,000 ugnot in Reimbursements (`reserve_floor`, maximum 100,000 ugnot) and allowed it in Emergency (maximum 200,000 ugnot). [Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) · [Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000) |
| Public app reads | The landing page showed Treasury v3, the current default. The v3 and v4 directories, Program #1 workspace data and the 150,000 ugnot checks returned HTTP 200 with the expected results: v3 and v4 Reimbursements reported `reserve_floor`, and both Emergency checks were allowed. [v3 directory](https://shared-budget-onyx.vercel.app/api/treasury?view=directory&release=3) · [v4 directory](https://shared-budget-onyx.vercel.app/api/treasury?view=directory&release=4) |
| v4 top-up | In block **1,562,779**, hash `67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd` recorded one bank transfer of **100,000 ugnot** from `g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt` to the Treasury. `ProgramFunded` names the same contributor. The public decoder shows one transfer row from the contributor. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) · [Public decoded receipt](https://shared-budget-onyx.vercel.app/api/treasury?view=proof&hash=67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) |
| v4 payout | In block **1,562,785**, both receipts showed one bank transfer of **300,000 ugnot** and a `Withdrawn` event for v4 Program #1, Reimbursements item #1. The treasury sent the funds to `g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj`. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) · [Public decoded receipt](https://shared-budget-onyx.vercel.app/api/treasury?view=proof&hash=3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) |
| Demo video | GitHub main served the asset with HTTP 206 and `audio/webm` for a range request. The app served `/demo/earmarked.webm` with HTTP 200 and `video/webm` (3,689,745 bytes). A fresh signed-out Chromium profile played it: 1440 px wide, 103.95 s long, no media error. [GitHub raw file](https://raw.githubusercontent.com/astrorehan/shared-budget/02614a01a05f4c13e86c70bff9c4b3a99a777d8b/public/demo/earmarked.webm) · [Public WebM](https://shared-budget-onyx.vercel.app/demo/earmarked.webm) · [Transcript](demo/transcript.md) |

Onyx v4 Program #2's four `StorageUnlockEvent` receipts freed **40,068 bytes** and refunded **4.0068 GNOT**. The local Program #1 fixture freed **67,531 bytes** and refunded **6.7531 GNOT** across four calls. Program #3 showed `issuance_closed` at the time of the check. Its creation receipt records a **250,000 ugnot** transfer from the DAO realm and `ProgramOpened` with that realm as sponsor. [Pruning receipts](ONYX.md#v4-program-2--settled-audit-and-storage-reclamation) · [Local fixture](../test_local.py) · [DAO creation and funding receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06) · [DAO ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:3)

## Repeat the smoke check

Run with Node.js 20.9 or newer. The script uses anonymous HTTP reads. It prints the app origin, treasury versions, Onyx height and resolved GitHub SHA. A transport failure, HTTP error or mismatch exits nonzero and includes its cause. The spend checks use the seeded active Program #1 in each release, so a changed balance or issuance status appears as a mismatch.

```sh
node scripts/verify-release-hashes.mjs
node scripts/verify-public-release.mjs
```

Use `--app <origin>` to check a different app build. Use `--ref <published-commit-sha>` to verify the video at a specific GitHub commit. The script checks the video bytes and the hosted media type. Open the video in a signed-out browser as the final playback check.

## Publication status

1. Published: GitHub main and the production app both run `02614a0`, with v4 app reads, the one-row contributor receipt and the demo video live. `verify-release-hashes.mjs` and `verify-public-release.mjs` passed against production.
2. Attach the verified video URL to the event submission.
3. The independent team session and its results are pending. Keep the user-validation record with the build and release the participants actually used. [Session guide](treasurer-validation.md)
