# Public release verification

Observed on **3 December 2026, 17:06 WIB**, with Onyx at block **1,593,532**. GitHub main resolved to `7e8e96a4e430602140463dcac8311dc4d2efa899`. GitHub recorded a successful Vercel build for that SHA. Confirming the production alias's deployment SHA is part of publication. [Public main](https://github.com/astrorehan/shared-budget/tree/7e8e96a4e430602140463dcac8311dc4d2efa899) · [Vercel build record](https://vercel.com/astrorehans-projects/shared-budget/6WecqiXRfvgFrGyyxYj3oFXEB6Fp)

| Check | Signed-out result |
| --- | --- |
| Realm availability | Raw `vm/qpkgmeta_json` reported both Treasury v3 and v4 as `live`. The v4 Program #1 read-only checks rejected 150,000 ugnot in Reimbursements (`reserve_floor`, maximum 100,000 ugnot) and allowed it in Emergency (maximum 200,000 ugnot). [Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) · [Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000) |
| Public app reads | The landing page showed Treasury v3. The v3 directory, Program #1 workspace data and both 150,000 ugnot checks returned HTTP 200 with the expected results. Their v4 equivalents returned HTTP 400, “Choose a treasury version.” [v3 directory](https://shared-budget-onyx.vercel.app/api/treasury?view=directory&release=3) · [v4 directory](https://shared-budget-onyx.vercel.app/api/treasury?view=directory&release=4) |
| v4 top-up | In block **1,562,779**, hash `67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd` recorded one bank transfer of **100,000 ugnot** from `g12r20ds4wv9zy0cumg9lurdl0l0g3a7ct9lzjnt` to the Treasury. `ProgramFunded` names the same contributor. The deployed decoder showed two rows, including a duplicate ledger entry attributed to the sponsor. The local build showed one row from the contributor. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) · [Public decoded receipt](https://shared-budget-onyx.vercel.app/api/treasury?view=proof&hash=67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) |
| v4 payout | In block **1,562,785**, both receipts showed one bank transfer of **300,000 ugnot** and a `Withdrawn` event for v4 Program #1, Reimbursements item #1. The treasury sent the funds to `g15d6xutfpf8vmk8uymle29606y68c0k8gc8v9jj`. [Raw RPC](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) · [Public decoded receipt](https://shared-budget-onyx.vercel.app/api/treasury?view=proof&hash=3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) |
| Demo video | GitHub main returned HTTP 404 for the original and candidate asset paths. The app's candidate video URL served HTML with HTTP 404 for a normal request and HTTP 206 for a range request. The local build served `video/webm` at `/demo/earmarked.webm` and Chromium played the recording. [GitHub raw file at the observed SHA](https://raw.githubusercontent.com/astrorehan/shared-budget/7e8e96a4e430602140463dcac8311dc4d2efa899/docs/demo/earmarked.webm) · [Candidate WebM](../public/demo/earmarked.webm) · [Transcript](demo/transcript.md) |

Onyx v4 Program #2's four `StorageUnlockEvent` receipts freed **40,068 bytes** and refunded **4.0068 GNOT**. The local Program #1 fixture freed **67,531 bytes** and refunded **6.7531 GNOT** across four calls. Program #3 showed `issuance_closed` at the time of the check. Its creation receipt records a **250,000 ugnot** transfer from the DAO realm and `ProgramOpened` with that realm as sponsor. [Pruning receipts](ONYX.md#v4-program-2--settled-audit-and-storage-reclamation) · [Local fixture](../test_local.py) · [DAO creation and funding receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06) · [DAO ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:3)

## Repeat the smoke check

Run with Node.js 20.9 or newer. The script uses anonymous HTTP reads. It prints the app origin, treasury versions, Onyx height and resolved GitHub SHA. A transport failure, HTTP error or mismatch exits nonzero and includes its cause. The spend checks use the seeded active Program #1 in each release, so a changed balance or issuance status appears as a mismatch.

```sh
node scripts/verify-release-hashes.mjs
node scripts/verify-public-release.mjs
```

Use `--app <origin>` to check a different app build. Use `--ref <published-commit-sha>` to verify the video at a specific GitHub commit. The script checks the video bytes and the hosted media type. Open the video in a signed-out browser as the final playback check.

## Publication status

1. The candidate includes the judge path, demo file and this record. The v4 app reads are pending integration. The one-row contributor receipt passed against live RPC in the local build and awaits public deployment.
2. Publishing the candidate to GitHub and updating the app deployment are pending. At publication, record the public Git SHA and the commit and deployment ID behind the app alias, rerun the smoke from that SHA, and play `/demo/earmarked.webm` signed out. Attach the verified video URL to the event submission once it is available.
3. The independent team session and its results are pending. Keep the user-validation record with the build and release the participants actually used. [Session guide](treasurer-validation.md)
