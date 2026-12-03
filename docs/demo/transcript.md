# Shared Budget demo transcript

The 1:44 video is silent with English captions in the picture. It shows a recorded v2 spending scenario and Maintenance payout, followed by two v4 checks on Onyx. [WebM file](../../public/demo/earmarked.webm) · [Current judge path](../../README.md#1-minute-judge-path-no-wallet-required)

| Time | Caption |
| --- | --- |
| 0:00–0:10 | At block 1,468,630, v2 Program 1 had 1,000,000 ugnot. Maintenance and Reimbursements had already reserved 900,000 ugnot. |
| 0:10–0:22 | The 200,000 ugnot expense fits both lane limits. Only 100,000 ugnot is available in the shared pool, so the recorded simulation rejects it. |
| 0:22–0:34 | At 100,000 ugnot, the expense fits both lane limits and exactly matches the remaining shared balance. This is a what-if check. |
| 0:34–0:46 | The app decodes a successful 600,000 ugnot bank transfer from v2 Program 1 at block 1,468,696. |
| 0:46–0:55 | The Withdrawn event identifies Maintenance item 1. Its transaction hash links the decoded receipt to the raw Onyx response. |
| 0:55–1:08 | The raw Onyx JSON shows block 1,468,696 and the same hash. The response encodes it in Base64, and the app displays it in hex. |
| 1:08–1:22 | On a different release, v4 Program 1, two read-only checks use 150,000 ugnot. Reimbursements fails because its reserve floor leaves only 100,000 ugnot spendable. |
| 1:22–1:34 | Emergency passes at 150,000 ugnot. Its priority bypasses the reserve floor, and the program has 200,000 ugnot available in the shared pool. |
| 1:34–1:44 | One pool serves both lanes. Ordinary spending preserves the reserve, while the priority lane can draw from it. |

## Onyx evidence

- v2 payout hash `86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f`. [Raw transaction receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f)
- v4 Program 1 read-only checks for 150,000 ugnot. [Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000) · [Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000)

The WebM is packaged at `/demo/earmarked.webm` in a Next.js build of this candidate. See the publication status for signed-out access to the hosted video. [Public release verification](../release-verification.md)
