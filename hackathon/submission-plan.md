# Shared Budget submission plan

Revised **29 November 2026 WIB** for the Gnome Tavern hackathon. Target a judge-ready release by **14 December** and file on **16 December**. The reported cutoff is **18 December at 08:00 WIB**. Verify the time in the signed-in event form. [Event research](event-research.md#links-and-schedule) · [DoraHacks event][event]

## Ranked priorities for the upfront award

The public source, deployed realms and payout receipts are available today. The biggest open question is whether a treasurer can use them to make a spending decision. Start recruiting for priority 2 while building priority 1.

| Rank | Deliverable | Done when |
| --- | --- | --- |
| **1** | **Ship the wallet-free spending check by 4 Dec.** Use the existing landing demo. Give the visitor a 200,000 ugnot reimbursement to evaluate and a 100,000 alternative. This makes the independent policies and their shared balance visible in one decision. | From the public site, a judge can open the check, see which monetary limit binds at block 1,468,630, and open the real 600,000 payout. A copied link restores the amount and block. The recorded refusal is labeled as a simulation. [Demo specification](#one-minute-without-a-wallet) |
| **2** | **Test demand with a treasurer.** One treasurer described how they track commitments and reuse allocations when purchases are canceled. An independent team trying the spending check with its own example is the next step. [Interview note](#treasurer-interview) | Record the decision the team tried to make, who needed the answer, and whether they would send the check to an approver. |
| **3** | **Prove the release a judge will use.** Technical quality is 40%. Run the documented Gno tests and signed fixture from a clean public checkout. Deploy the chosen web commit and compare the public screen with that commit. | An independent reader can reproduce the shared-balance rejection with the ledger intact, see that one Maintenance vote leaves funds reserved, and trace the second vote through withdrawal. Record the tested commit, results and Onyx links. [Verification matrix](../docs/architecture.md#verification-matrix) |
| **4** | **Make the README and video pass a two-minute cold test by 14 Dec.** Lead both with the spending decision. Show the votes and a bank transfer after the visitor understands the stakes. | Two fresh testers starting from the draft BUIDL links, including one on mobile, can explain the refusal and open a payout unaided. Fix the first point of confusion and recheck. The captioned video plays signed out. |
| **5** | **Submit on 16 Dec and confirm the event entry.** Attach the public repository, exact Onyx realm path and URL, public demo and video. | Save the BUIDL URL, event submission ID, timestamp and dashboard status. Follow any pending organizer review. [Filing instructions](event-research.md#registration-and-submission) |

Defer a six-role switcher, extra visual effects and new policy realms until a tester identifies a decision the current flow cannot explain. If time runs short, ship the historical calculation and direct payout link, then protect the cold test and filing date.

## Product decision

**Keep Shared Budget and lead with “Can our release fund cover this expense?”** Start with a Gno project that pays milestone contributors and reimburses operating costs from the same grant. The coordinator knows what work was promised. The finance officer knows which receipts fit policy. Both need to see the money the other has already committed.

The product worth testing is a **shareable spending check**. A maintainer opens a program, checks a proposed amount, and sends an approver a link showing how much fits and which limit binds. A sponsor can follow the same program through to payout. Open Collective documents invoice and receipt approval, and HearthBounty demonstrates per-bounty escrow on Gno. Shared Budget’s distinct use case is deciding how much the next committee can commit while someone else’s approval is still pending. Use webpack’s public invoice and reimbursement as interview prompts. The Onyx example uses test GNOT and synthetic evidence. An independent pilot is still pending. [Examples and related projects](idea-evaluation.md#shared-budget) · [Onyx program][program]

Gno makes the promise enforceable across two separately deployed policies. The Maintenance realm counts reviewer votes. Reimbursements accepts a finance officer’s decision. When either realm requests a reservation, Treasury checks its pinned caller, that policy’s caps, and the one available balance in the same transaction. A clerk can have 200,000 ugnot of spending authority left while the project can safely promise only 100,000. That distinction earns the opening minute of the pitch. [Treasury source](../contracts/treasury/treasury.gno) · [Permissions and ledger](../docs/architecture.md#configuration-and-permissions)

## Eligibility comes first

| Organizer requirement | Evidence checked on 28–29 November WIB | Release action |
| --- | --- | --- |
| Public repository | **Published 29 November.** GitHub reports public visibility. A credential-free HTTPS clone of `f9fa27d` succeeded. The English README, Treasury source and tests opened anonymously. [Public repository](https://github.com/astrorehan/shared-budget) · [Verified source commit](https://github.com/astrorehan/shared-budget/tree/f9fa27d20d8d500f8f95efc548d0c47aed736a62) | Repeat the anonymous clone at the final submission commit and put its permalink on DoraHacks. |
| Working Gno.land deployment | The signed-out Onyx realm and public app returned v2 Program 1. The ledger is closed with 1,000,000 ugnot paid. The three withdrawal receipts contain bank transfers of 300,000, 100,000 and 600,000 ugnot in that order. | Enter `gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2` as the realm path. Use the realm root for the deployment URL and the web app for the website field. Reopen the realm, ledger and a payout on filing day. [Realm root][deployment] · [Onyx ledger][ledger] · [Receipts][run-a] |
| Real use of Gno | The five deployed Gno source files from Budget v1 and the three v2 realms matched the checkout and recorded SHA-256 values after LF normalization. Both policies called Treasury in the recorded run. | Pin the public release commit and link its contracts, the deployed source, and the test commands. A judge can trace a real reservation from a policy to Treasury and then to a bank transfer. [Source hashes](../docs/ONYX.md#source-verification) · [Local verification](../README.md#run-locally) |

A public video, first-time-user results and a confirmed event submission are still outstanding evidence.

## One minute without a wallet

The bare `/treasury` route already selects v2 Program 1. A bare `?program=1` selects the v1 archive, so include the release in shared links. The public landing demo currently shows one historical snapshot under “Follow the funds.” The checkout at `f9fa27d` has an active-holds and final-settlement toggle. Build the check into that component, deploy the selected web release, and verify which version a signed-out judge sees. Link it from the hero, README and DoraHacks with **“Check a 200,000 ugnot expense”**. Keep **“Inspect the settled program”** beside the result. [Public demo][snapshot] · [Component in the checkout](../components/landing/on-chain-demo.tsx) · [Default selection](../components/treasury/screen.tsx) · [Settled workspace][program]

| Elapsed | Judge action | What the experience should reveal |
| --- | --- | --- |
| 0–10 s | Open the spending check. | At **Onyx block 1,468,630**, a sponsor had funded 1,000,000 ugnot. Maintenance had reserved 600,000 and Reimbursements 300,000. The historical balance available to promise was **100,000**. Label the block and both reservations. [Funding][fund] · [Milestone hold][hold-m] · [Expense hold][hold-r] |
| 10–30 s | Try a **200,000** reimbursement, then select **100,000**. | The item limit is 300,000. The period has 500,000 − 300,000 = 200,000 left. The shared fund has 100,000. The larger request is short by **100,000**. The smaller amount fits all three monetary limits at that block. Label the larger refusal **“Onyx simulation · shared balance exceeded”** and the smaller result **“What if”**. Link the recorded inputs, Gno check and repeatable local case. [Reservation check](../contracts/treasury/treasury.gno) · [Local transaction fixture](../test_local.py) |
| 30–45 s | Inspect who authorized the two commitments. | One Maintenance vote left the milestone pending. A second eligible reviewer created the 600,000 claim. One separate finance officer approved the original 300,000 expense. A reviewer cannot vote on their own milestone, and the finance officer cannot be the expense recipient. [First vote][vote-1] · [Quorum][vote-2] · [Expense decision][decision] |
| 45–60 s | Open **“Verify the 600,000 payout”**, then inspect settlement. | Show the amount, recipient and block beside the raw transfer link. The milestone recipient withdrew after closure at block **1,468,696**. The bank transfer event contains `600000ugnot`. The expense recipient withdrew 300,000 and the sponsor withdrew a 100,000 refund. The final **Paid** figure includes all three. [Milestone payout][pay-m] · [Expense payout][pay-r] · [Sponsor refund][refund] |

Give the historical example a stable share link that restores the program, block and amount. Keep both choices usable on a phone or keyboard. Reconstruct the earlier balance from the three linked funding and reservation receipts. During verification, a `vm/qrender` request for height 1,468,630 returned the **closed** ledger. Serve the recorded snapshot with its block even if the indexer is slow, and label the current ledger separately. Use the simulation label for the recorded 200,000 case. Other amounts are calculations. Only a successful reservation in an active program commits funds.

**Ship the decision, arithmetic and payout link first.** If a pilot wants to use the check for their next bill, extend it to an active program. The most that fits is `min(item cap, period cap − usage this period, available)`. Show the observed height and re-read at signing. Explain roles beside the real vote and decision receipts. Revisit the proposed six-role switcher or guided overlay if a cold test identifies a specific confusion those receipts cannot resolve. The existing four-account walkthrough serves builders who want to sign the full flow. [Full walkthrough](../README.md#try-the-treasury)

## Demo runs

| Use | Program | Evidence and limits |
| --- | --- | --- |
| Main judging story | **v2 Program 1** | At the historical block the ledger was 100,000 available and 900,000 reserved. The 200,000 refusal was simulated and therefore has no broadcast receipt. For settlement, follow the smaller second milestone through expiry, finalization and sponsor withdrawal. Final available, reserved and claimable are zero. At each step `funded = available + reserved + claimable + paid`. [Ledger and action receipts][run-a] · [Period 0][period] |
| Real signing clip | **v2 Program 3** | Adena signed program setup, a browser-generated proof submission and withdrawals. The finance officer signed an actual rejection of a different expense. Label the clip with its own program and signer. Its rejection receipt proves a finance decision on Program 3. [Wallet run][run-wallet] · [Signed rejection][reject-3] |
| Technical appendix | **v1 Program 2** | An old reservation expired in period 1, released 200,000 and reduced period 0 usage to zero. Period 1 stayed at its 200,000 cap. The sponsor’s top-up left the cap intact. The deployment record also compares the other program’s balance for isolation. [Rollover and isolation][run-b] |

Use precise verbs in the hero, walkthrough and narration. Expiry releases a hold when someone calls `Expire`. Finalization creates a refund claim. The sponsor **withdraws** the remainder. A matching file commitment lets a reviewer verify the submitted bytes, and the reviewer decides whether the expense is legitimate. [Lifecycle and evidence](../README.md#program-lifecycle)

## Evidence for judges

| Criterion supplied by the organizer | What to put in front of the judge | Acceptance check |
| --- | --- | --- |
| **Technical quality · 40%** | The deployed code, exact source commit, two policy calls, conserved ledger and three bank receipts. | From the public commit, run Gno lint, unit tests and the signed local fixture. Confirm that a direct unauthorized reserve fails, a single vote leaves funds reserved, the failed 200,000 call preserves state, and the post-closure withdrawal pays once. Run the web tests against the release if the UI changes. [Verification matrix](../docs/architecture.md#verification-matrix) |
| **User appeal · 20%** | A treasurer deciding a real spending question, a check they can send to an approver, and one observed improvement. | One prospective treasurer describes an actual case, tries the check, and identifies who would receive the link. Record what they needed to decide and whether they would use it on the next request. |
| **Creativity · 20%** | Show two different decision rules exercising authority over the same coins. Let the judge change the proposed amount while the published policy limits stay fixed. | A viewer can explain how a policy-compliant request still overcommits the fund and point to the Treasury rule both policies must obey. [Deployed realms](../docs/ONYX.md#current-v2-release) |
| **Docs and demo · 20%** | An English README opening with the one-minute check, a captioned video, the direct Onyx ledger and one payout. Follow with package paths, roles, tests and the optional signed run. | A new visitor starts with the draft BUIDL description and its links, gives a one-sentence explanation, explains the refusal, and opens a real payout in **two minutes unaided**. |

## Validation and delivery

### Treasurer interview

On 29 November, one treasurer described using spreadsheets and Google Drive. They prepare low-, normal- and high-income versions of their budget plan (RAB). The normal version is their starting point. They adjust allocations as actual income becomes clear. In the RAB file they mark whether a purchase has been approved, bought or canceled. When a purchase is canceled, they can move its allocation to another need. The treasurer added that, ideally, the team sets aside an emergency fund (“dana darurat”) in advance as a last resort.

When an extra request comes in after the RAB is set, the treasurer can add it to the sheet and flag it for later. The purchase can go ahead once the team considers the funds sufficient. The sheet also has a priority column. The conversation covered their existing workflow. Product testing and willingness to adopt Shared Budget remain open.

For the demo, ask “When this reservation ends, how much becomes available again?” In v2 Program 1, an observer expired the second milestone after its deadline, releasing 100,000 ugnot. The sponsor later withdrew that amount as a refund. Show those as two separate actions so a viewer can distinguish freeing money from paying it out. [Expiry and refund receipts][run-a]

### Schedule

| Target, WIB | Work and decision |
| --- | --- |
| **29–30 Nov** | Verified public repository access and recorded one treasurer’s workflow on 29 Nov. Use the approval, purchase and cancellation example when preparing the demo. |
| **1–4 Dec** | Put the historical check and receipt on the existing landing demo. Run a first cold test with a person unfamiliar with the app. Log elapsed time, amount they believed was free, first point of confusion and receipt opened. Fix the first consequential mistake. |
| **5–9 Dec** | Invite one independent team to bring an example and test with synthetic evidence on Onyx. Ask for a specific next use or a reason to decline. If they care more about reporting at grant close, test sharing the settled program and refund receipt with their sponsor. Choose the use case they actually repeat. |
| **10–14 Dec** | Freeze the candidate. Recheck source, ledger, raw receipts and tests. Run the two-minute test with two fresh people, including one on mobile. Aim for both to pass. Retest a failed step with another person. Record and host the video, match all links to the release, and verify playback signed out. |
| **15–16 Dec** | File via the event’s DoraHacks flow. Recheck the deadline, prior-work disclosure, contact details, KYC readiness, public repo, video, Onyx URL and full realm path. Save the BUIDL URL, event submission ID, timestamp and dashboard status. Check for organizer follow-up. [Form checklist](event-research.md#registration-and-submission) |
| **17–18 Dec** | Keep the interval before the reported **08:00 WIB** cutoff for link or status corrections. |

If time tightens, use the existing block comparison with a written calculation and direct receipt as the entire judge path. Spend the saved time on a cold retest, public source and a working video. If a treasurer declines or outreach gets no reply, record that result and report cold-test findings separately. Claim pilot use once an independent team has actually used the product.

**Suggested BUIDL copy.** “Shared Budget helps open-source teams see what they can still promise from a shared grant. Two reviewers approve maintenance work and a finance officer decides reimbursements. Both draw on one Gno treasury. Try an expense against the fund, then follow a contributor’s payout on Onyx.”

**Video target, 105 seconds.** Open on the bill and the 100,000 available (0–15 s). Try 200,000 and reveal which limit binds (15–40 s). Show the two real votes and finance approval, with a short labeled signing clip using separate test accounts and synthetic evidence (40–70 s). Open the 600,000 bank transfer and reconcile the refund (70–95 s). End on the wallet-free check and public release link (95–105 s).

## If the project wins

The upfront awards are **one $2,000 first place, one $1,000 second place, and fourteen $500 Builder Awards**. Each project can receive one upfront award. A $500 Builder Award can earn **up to $500 more at month 3 and $1,000 more at month 6**, for **up to $2,000 total**. The retention pool is $30,000 and the judges decide each payment. Prizes are paid in GNOT at the market price when sent, with an equal-value USDC exception where the organizer requires it for legal or compliance reasons. The checkpoints run from the winners’ announcement. [Event and terms][event]

| Organizer checkpoint | Month 3 | Month 6 |
| --- | --- | --- |
| Deployment and development | Working mainnet realm and at least one release or mainnet deployment each month | Working mainnet realm and the same monthly cadence |
| Eligible usage | 50 unique addresses to date, 500 transactions calling the project’s realms to date, 20 monthly active addresses | 100 unique addresses to date, 1,500 transactions to date, 50 monthly active addresses |
| External adoption | At least one other project imports or uses Shared Budget. Save its public integration commit or deployed use. | Verify continued or additional external use. |
| Community | At least two public project updates per month | At least two public project updates per month |
| Checkpoint submission | File the month 3 form with deployment link, demo and usage figures. | File the month 6 form with updated evidence. |

Confirm any follower or member thresholds with the organizer. [Retention criteria](event-research.md#tracks-and-prizes)

Start with one independently operated program whose contributors already use Gno and whose grant pays recurring expenses. Ask its sponsor to share a closeout receipt and one other project to use `GetProgram` on its own grants page. Publish two updates each month, such as a release and a consenting pilot’s walkthrough. Follow the pilot’s next spending cycle through to settlement to measure repeat use.

**Size the commitment before counting on the money.** Four completed milestones and four reimbursements per team per month yield about 28 signed transactions at the normal quorum. Six teams at that cadence for three full months would yield about 504 transactions. From 500 at month 3, the remaining 1,000 require roughly 334 per month through month 6. These are workload assumptions to test with pilots. Address diversity and monthly return use need separate evidence.

Keep a monthly record of release tags, mainnet realm paths, eligible signer addresses, transaction hashes, partner use, public updates and channel counts. Count a qualifying transaction hash once across nested realm calls. Exclude team-funded and newly created wallets from usage, and keep testnet demos, read-only page visits and practice accounts outside the mainnet totals. Confirm wallet eligibility and the monthly measurement window with the organizer before filing either checkpoint. [Organizer event][event]

[event]: https://dorahacks.io/hackathon/gnome-tavern/detail
[snapshot]: https://shared-budget-onyx.vercel.app/#live
[program]: https://shared-budget-onyx.vercel.app/treasury?program=1&release=2
[deployment]: https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2
[ledger]: https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1
[period]: https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1/period/0
[run-a]: ../docs/ONYX.md#v2-program-1
[run-wallet]: ../docs/ONYX.md#v2-program-3--public-web-app-and-adena
[run-b]: ../docs/ONYX.md#program-2--rollover-rejection-and-top-up
[fund]: https://rpc.onyx.testnets.gno.land/tx?hash=0xc8820dd5b37a303036d3bfdbb5de58695059d8f991c51177f95200ad39381c39
[hold-m]: https://rpc.onyx.testnets.gno.land/tx?hash=0x7d0105a0ee7ae30fd00bd0f81b2626a0c2c0e337c617ef0c5f6f1653ba26e829
[hold-r]: https://rpc.onyx.testnets.gno.land/tx?hash=0x4334e8a7ede6d75dc4bebe05075755fa27a171d95375aac83cd17b35347d6626
[vote-1]: https://rpc.onyx.testnets.gno.land/tx?hash=0x348a5253b169cdd4f85f72af53b61f806334485d22fa746d0091b61be18aabee
[vote-2]: https://rpc.onyx.testnets.gno.land/tx?hash=0x94cacd4b4ba151149f80d8e0e849c69324283e499b097b13e877104a5b8c394d
[decision]: https://rpc.onyx.testnets.gno.land/tx?hash=0xc0757c4392c6292ab6370ed0668e50c8cc38e68d497c18a14d2564097200558d
[pay-r]: https://rpc.onyx.testnets.gno.land/tx?hash=0x686c6ecc39747b81e07feffe3574432d0ab210250faefb0246cce97ba704b5d5
[pay-m]: https://rpc.onyx.testnets.gno.land/tx?hash=0x86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f
[refund]: https://rpc.onyx.testnets.gno.land/tx?hash=0x625265f51906ae01267e0e93c4d24afee25c8b0a0ae61a989743572b7601dd3d
[reject-3]: https://rpc.onyx.testnets.gno.land/tx?hash=0xbb508905d00fde4a28a95b73c715eed660525b7c8c315bbb67196c94549b15d0
