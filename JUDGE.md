# Earmarked: guide for judges

A three-minute read: what Earmarked is, the two-minute judge path, and where to check every claim. Everything else
is in the [README](README.md).

| | |
|---|---|
| **Web app** | https://earmarked.space |
| **Judge path** (two minutes, no wallet) | https://earmarked.space/treasury/playground?story=release5 |
| **Live fund** (Fund #3 on Onyx, open for requests) | [In the app](https://earmarked.space/treasury?program=3&release=5) · [In gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3) |
| **Settled fund** (Fund #1, closed and paid back) | [In the app](https://earmarked.space/treasury?program=1&release=5) · [In gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:1) |
| **Connect your AI** | https://earmarked.space/ai · MCP endpoint `https://earmarked.space/api/mcp` |
| **Documentation** | https://docs.earmarked.space |
| **Deployed packages** | 8 packages under `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/`, pinned to commit [`10b6968`](https://github.com/astrorehan/earmarked/tree/10b6968f163b8ab71c4b3b2bb07610c9202da6fe). `node scripts/verify-release-hashes.mjs` checks every file against the chain |
| **Every transaction** | [`docs/ONYX.md`](docs/ONYX.md) |
| **Entered for** | The Gnome Tavern Hackathon |
| **Support and feedback** | [GitHub issues](https://github.com/astrorehan/earmarked/issues) |

## Earmarked in one minute

**Who decides how a shared fund gets spent?** Usually one multisig, so every payment waits in the same queue, or
the money gets split into separate pots that cannot help each other. And a donor who gives for one purpose has no
way to hold the fund to it.

Earmarked is one treasury on Gno.land with many teams.

1. **One fund, many teams.** Each team is its own realm with its own approval rule:
   - a 2-of-3 review
   - a finance officer who can be neither the clerk nor the recipient
   - a three-tier approval matrix
   - a challenge window with a guardian veto

   All the teams spend from the same balance.
2. **Donors can earmark.** Money given for Reimbursements can only be spent by Reimbursements. Requests draw from
   the team's earmark first, then from the general pool.
3. **The chain says no.** A request that would take another team's earmark, dig into the reserve floor or break a
   cap is refused before anything moves. Approvers can approve less than asked, with a note. The sponsor can freeze
   a team at once and unfreeze it only after a timelock.
4. **Leftovers go back.** At close, every donor gets the same share of what is left in each bucket they funded.

An AI assistant can do all of this with you through MCP. It reads, checks and prepares; a person signs. With its own
key, an agent can also be a team member under the same caps and guardian veto. The live fund has such a team.

## The judge path: two minutes, no wallet

The playground tells the release 5 story with a cast. It is a browser model of the contracts, so you can watch every
rule without a wallet. The next section shows the same rules on the real chain.

| Do this | What you should see |
|---|---|
| Open the [playground](https://earmarked.space/treasury/playground?story=release5) | **Release 5 · Earmarks** is selected: one fund, a sponsor (Claire), a donor (Nora) and five teams. Press **Play**, or move with **Next step**. The rail on the right shows the rule in focus |
| **Earmark** | Nora gives 0.30 GNOT earmarked for Reimbursements. Only Reimbursements can spend it, and its leftovers go back to Nora |
| **Boundary** | Marcus asks Maintenance for 0.70 GNOT. Refused: the fund holds 0.90 GNOT, but 0.30 GNOT is promised to Reimbursements |
| **Partial** | A 0.25 GNOT expense is paid from Nora's earmark first. Oliver approves 0.20 GNOT with a note, and the unused 0.05 GNOT goes straight back into the earmark |
| **Matrix** | A 0.08 GNOT request needs one finance officer. A second 0.08 GNOT for the same person in the same period pushes the total over 0.10 GNOT, so it needs the finance officer and two of three reviewers |
| **Freeze** | Claire freezes a team. A new request on it is stopped at once. Reopening waits out the timelock |
| **Agent** | An AI agent team with a 0.05 GNOT cap. One proposal waits out the review window and is paid. A 0.08 GNOT proposal is refused by the cap: the chain holds the line even if the agent ignores its own check. A guardian vetoes another, with a reason |
| **Redeem** | Claire closes the fund. Nora redeems what is left of her earmarks, Claire the general leftover. Every coin is accounted for |
| Press **Try it yourself** | Free play: switch roles and run your own requests |

## See it on Onyx: one minute, no wallet

These pages are the realm's own `Render()` on Onyx. Fund #3 holds 1.35 GNOT: 0.80 general, 0.40 earmarked for
Reimbursements and 0.15 for the AI agent. Five requests are on hold, one per team.

| Open | What you should see |
|---|---|
| [Fund #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3) | The fund's balance, its buckets (general and each earmark) and its five teams with their caps |
| [Maintenance asks for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/maintenance/300000) | **Refused, `earmarked_elsewhere`.** The fund has the money, but it is earmarked for other teams |
| [Maintenance asks for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/maintenance/150000) | **Refused, `reserve_floor`.** Only 100,000 general is free above the floor |
| [Reimbursements asks for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/reimbursements/300000) | **Passes:** 250,000 from its earmark, 50,000 from the general pool |
| [Emergency asks for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/emergency/150000) | **Passes:** the emergency team may dig into the reserve floor |
| [The AI agent asks for 80,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/agent/80000) | **Refused, `item_cap`.** The agent's limit is 50,000 per request |
| [The AI agent team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/agent) | Proposal 1 was settled by a keeper and paid. Proposal 2 was vetoed by a guardian ("No invoice yet"). Proposal 3 waits for anyone to settle it |
| [Fund #3 in the app](https://earmarked.space/treasury?program=3&release=5) | The same fund as a workspace: teams, requests, donors, and what each address may do |

## Ask your AI: three minutes

1. Add `https://earmarked.space/api/mcp` as a custom connector in Claude, or in ChatGPT with developer mode on. In
   Claude Code: `claude mcp add --transport http earmarked https://earmarked.space/api/mcp`. Steps for each app are
   at [earmarked.space/ai](https://earmarked.space/ai).
2. Ask **"Can maintenance in Earmarked fund 3 pay 0.3 GNOT? Explain any limit."** The assistant runs `check_spend`
   and explains the earmark refusal above.
3. Ask **"What needs doing in fund 3?"** It runs `get_next_actions`: the open reviews, the proposals anyone can
   settle, and how many blocks each has left.
4. Ask **"Prepare a 0.1 GNOT deposit into fund 3 for reimbursements and give me the sign link."** The link opens
   `/sign` on Earmarked. That page reads the transaction itself, not the assistant's description of it. It shows
   what the transaction does in plain English and sends it to Adena only if it is an Earmarked call.

The hosted server has read tools and `prepare_*` tools only. It cannot sign. [Every tool](docs/mcp.md)

## With a wallet: five minutes, Adena on Onyx

1. Install [Adena](https://adena.app), switch it to Onyx, and get test GNOT from the
   [faucet](https://faucet.gno.land).
2. Open [Fund #3](https://earmarked.space/treasury?program=3&release=5) and connect Adena. Under **Earmarks**, press
   **Add money** next to Reimbursements and give 0.1 GNOT.
3. Open [Donors](https://earmarked.space/treasury/members?program=3&release=5&by=donors). Your receipt shows what you
   gave, your share of the Reimbursements earmark and your estimated payout at close.
4. Do a keeper's job. Proposal 3 on the agent team is due, and Emergency #1 is due once its challenge window ends
   at block 1,735,649 (about 9 December). Ask your AI to **"Run a keeper round on fund 3"** and sign the link it
   gives you. Whoever settles first gets it. After that, the page shows it as settled.

Please earmark for **Reimbursements**. A deposit to the general pool or to Maintenance changes the refusals above
for the judges after you.

## Transactions you can open

**Fund #3, the live fund (7 December 2026).** Full table with every hash:
[`docs/ONYX.md`](docs/ONYX.md#release-5-program-c--fund-3--live-showcase-for-judging-gno-ecosystem-q1-earmarked-grant).

| What happened | Transaction |
|---|---|
| Fund created, five teams added and registered from their own realms | [Create](https://rpc.onyx.testnets.gno.land/tx?hash=0x88f5480c8249d8d49a845ceb59a8cfbd8c3320adc8c411b2577a6a170e4ef9c4) |
| Sponsor put in 800,000. A donor earmarked 400,000 for Reimbursements and 150,000 for the AI agent | [Open](https://rpc.onyx.testnets.gno.land/tx?hash=0x6bcb187fba7bb8a1fc392742a0892ad972d43acf19013e7e54a082fecc6da02e) · [Earmark](https://rpc.onyx.testnets.gno.land/tx?hash=0x8147e27d6b10374cebe066914572b0d1f56ce07149a57fb40e4abe6cae09b0ac) · [Earmark](https://rpc.onyx.testnets.gno.land/tx?hash=0x1584bf6e95550b9924bbf0b7bf36aa8635734558aea250f2f471e0c5628fb5be) |
| The AI agent proposed 40,000, a separate keeper settled it after the window, and the payee collected | [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0xea5c0811d0212b01abf27d8991a75f1a77b056e2211fe19cbffdf12a2f6dae0e) · [Settle](https://rpc.onyx.testnets.gno.land/tx?hash=0x09f6a90ce67e559ae261e5767150b9d6c0be574a39edb18145d7f6d61f0942c0) · [Withdraw](https://rpc.onyx.testnets.gno.land/tx?hash=0xa3cff10a9aeaa4efa3ec99fe566a95f7c500610ddef6b98b69da2d89329d2641) |
| The agent's 80,000 proposal was **refused by the chain** with `item cap exceeded` | Simulated at block 1,685,650, never broadcast |
| A guardian vetoed the agent's 45,000 prepayment: "No invoice yet. Resubmit with the invoice." | [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0x719821772f0d5ce6523b0f257bc10785a33db5cf21ab454d6afbad9b6936c23c) · [Veto](https://rpc.onyx.testnets.gno.land/tx?hash=0x001256c564af37fdaa9de77f614bbde54b3f7e4920d2547b59c2decd8416e8e0) |

**Fund #1, the whole life of a fund (7 December 2026).** 21 of 21 checks passed.
[Full table](docs/ONYX.md#release-5-program-a--fund-1--settled-earmark-showcase-release-5-settled-earmark-showcase)

| What happened | Transaction |
|---|---|
| A 700,000 Maintenance request was refused, `funds are earmarked for another lane` | Simulated at block 1,670,623 |
| An expense of 250,000 was approved for 200,000 with a reason. The 50,000 went back to the earmark | [Submit](https://rpc.onyx.testnets.gno.land/tx?hash=0x8686415401919d6d6094334469d7211f82df6b1fe3ca38633b4db41407955bc7) · [Partial approval](https://rpc.onyx.testnets.gno.land/tx?hash=0x08845babe9a0aecd2f04d4b685c0ddc78ef2d0a7b92f851f998f20e60360407a) · [Withdraw](https://rpc.onyx.testnets.gno.land/tx?hash=0x707e9092cdfe126747fc59ed78d48ffb84d02db2a395c3648a8a8d2a60f8403d) |
| A second 80,000 for the same recipient in the same period escalated to Tier 3 and needed two more reviewers | [Submit](https://rpc.onyx.testnets.gno.land/tx?hash=0x343b9b71f80fe239062de45e9f800e9095ced62e57a7b4b7dc39ed5893df8b90) · [Finance](https://rpc.onyx.testnets.gno.land/tx?hash=0xad86533a2f0a2de576f433414e5a01e64e3a4a4f180998484d51687f30cc0f3d) · [Reviewer](https://rpc.onyx.testnets.gno.land/tx?hash=0xd0f7250d6e1f74cb7636073f363901c967f39e5a0d9f6c76ccb235bf74480cce) · [Reviewer](https://rpc.onyx.testnets.gno.land/tx?hash=0xe7a51ca1b1ba9b644f3b5e232067c0123f8f478bfb026c889fe3a0ec50eb9acc) |
| Maintenance frozen (a request on it was refused, `lane is frozen`), then unfrozen after the timelock | [Freeze](https://rpc.onyx.testnets.gno.land/tx?hash=0x53269dff7268d0303ed39e5fd285609308b85d4cf9872a28659a17274ea23a23) · [Queue](https://rpc.onyx.testnets.gno.land/tx?hash=0xd62d985e719d89e7fd4e586ad3bd9d682884e37fd05dc05ec6266ae54d692992) · [Unfreeze](https://rpc.onyx.testnets.gno.land/tx?hash=0x11150c9ca014f17fdeefb3cc882c3962f0733e44ad0e40c4724a8e8c0b3ca57f) |
| Closed. The donor redeemed 100,000 from the earmark, the sponsor 440,000 from the general pool. 900,000 in, 900,000 out | [Close](https://rpc.onyx.testnets.gno.land/tx?hash=0x1e1afba664f2ab3c35f3fd84ad82dadfc5b8fc91a612d90f04ab1e677d8ec772) · [Finalize](https://rpc.onyx.testnets.gno.land/tx?hash=0x957f7ded75aa5950361c63e7a410e0fe1e5c6c95f650d7c54e9c92a2f9c6463d) · [Donor](https://rpc.onyx.testnets.gno.land/tx?hash=0x731678947f11291be38f83d11920baf514279a03207b576c7e35c6272cc01a05) · [Sponsor](https://rpc.onyx.testnets.gno.land/tx?hash=0x128cf5dff7d6951e968dc51c745f250eeda54a5e3feea1774889671c9b4ea0e7) |

## What the chain refuses

Each row is a Gno test that makes the bad call and expects the realm to abort with that message.

| Someone tries to | Result | Test |
|---|---|---|
| Spend another team's earmark | `funds are earmarked for another lane` | `treasury_test.gno` `TestEarmarkSplitIsolationPartialAndRelease` |
| Dig into the reserve floor from a routine team | `reserve floor exceeded` | `treasury_test.gno` `TestProgramLifecycle` |
| Ask for more than a team's item cap | `item cap exceeded` | `treasury_test.gno` `TestItemIDsAndAutomaticIssuanceCutoff` |
| File or approve on a frozen team | `lane is frozen` | `treasury_test.gno` `TestExitWindowFreezeLateLaneAndTokenRegistration` |
| Collect someone else's payment, or collect twice | `claim is payable only to its recipient`, `claim already paid` | `treasury_test.gno` `TestProgramLifecycle` |
| Take an earmark out early while it is on hold | Blocked until the hold resolves, then equal shares | `treasury_test.gno` `TestBankRunBlockedWhileHeld` |
| Redeem when nothing is redeemable | `nothing to redeem right now` | `treasury_test.gno` `TestAttacksAndSpentEpochUnderContributionModel` |
| Review your own milestone, or vote twice | `recipient cannot review their own milestone`, `reviewer already voted` | `maintenance_test.gno` `TestMilestoneQuorumDeadlockAndCancel` |
| Approve an expense paid to yourself as finance officer | `finance officer cannot be the recipient` | `reimbursements_test.gno` `TestExpenseDualControlAndRoleRotation` |
| Split one payment to stay in a lower tier | Escalated to Tier 3 | `escalation_test.gno` `TestTiersAndAntiSplittingExposure` |
| Review your own request after a role change | `requester cannot review their own request` | `escalation_test.gno` `TestRotatedSubmitterCannotReviewOwnRequest` |
| Settle before the challenge window ends, or veto after it | `challenge window is still open`, `challenge window has ended` | `optimistic_test.gno` `TestChallengeVetoSettlementAndRotation` |

And what must hold:
- Every ledger change ends with a conservation check: funded = available + reserved + claimable + paid, for each
  bucket and their total (`TestLedgerConservesFunds`, `TestRefillCyclesNoOverflow`).
- Pro-rata shares use 128-bit `MulDiv`, and the last donor gets the exact remainder (`TestMulDivEdges`,
  `TestProRataThreeDonorsAndLapse`, `TestThreeDonorContributionWeightedClose`).

Run them yourself with Gno v1.8.0 and Node.js 20.9+:

```sh
gno -C contracts test -v ./...        # 41 Gno tests for the package and the five realms
python3 -B test_local.py "$GNOROOT"   # an in-memory node running signed release 5 transactions
npm ci && npm test                    # 192 unit tests for the app and the MCP server
npm run build && npm run test:e2e     # 67 Playwright browser tests
```

## Current limits

- **The donor page in gnoweb fails.** On Onyx, `treasury/v5:<fund>/donor/<address>` returns an error. Its address
  check calls `revive()`, which Onyx allows only in tests, so the unit tests could not catch it. Every other page
  works: 113 linked pages were checked on 7 December 2026. Deployed packages cannot change, so the fix waits for the
  next package version. Read donor receipts in the [app](https://earmarked.space/treasury/members?program=3&release=5&by=donors),
  with `GetDonor` through `vm/qeval`, or with the MCP tool `get_donor_receipt`.
- **Fund #2 was the first live run.** It tells the same story with 150,000-block holds, which lapse around block
  1,820,700, about 13 December. Fund #3 repeats it with 900,000-block holds so its requests stay open through
  judging.
- **Testnet only.** Everything runs on Onyx with test GNOT.
- **Names.** Releases 1 to 4 live under `.../shared_budget/...`, the project's first name. The evidence domain is still
  `shared-budget/v1`, because the deployed contracts hash it.

## Before and after the hackathon

Submissions opened on 23 November 2026. The repository's first commit is from 28 November. Everything in it was built
during the event, across five releases on Onyx, all still live:

| Release | Paths | What it added |
|---|---|---|
| 1 and 2 | `.../shared_budget/.../v1`, `v2` | One shared pool, a 2-of-3 maintenance team and a dual-control reimbursements team |
| 3 | `.../shared_budget/.../v3` | Up to eight teams, the reserve floor, the optimistic team, `CheckSpend` pages, storage reclamation |
| 4 | `.../shared_budget/.../v4` | GRC20 and bank denoms, DAO sponsors, timelocked limits, two-step sponsor transfer |
| 5 | `.../earmarked/.../v5` | Earmarks, pro-rata refunds, freeze and retire, partial approval, the approval matrix, the AI agent team and MCP |

Reused: the docs page layout follows the author's earlier project Pusaka. The landing and footer illustrations were
made with an image model.

## If something doesn't work

| Problem | What to do |
|---|---|
| "Onyx is temporarily unavailable" | The app reads Onyx directly. Press **Retry**, or use the playground, which needs no network |
| A `/donor/` page in gnoweb shows an error | See Current limits above. Use the app's **Donors** page |
| A check page gives a different verdict from this guide | Someone added money to the general pool or to Maintenance since this was written. The fund's page shows the current balance |
| Your AI cannot find the tools | Check that the connector points at `https://earmarked.space/api/mcp`. Some apps need a new chat after adding a connector |
| Adena does not show Onyx | Add the network by hand: chain ID `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443` |
| Anything else | [Open an issue](https://github.com/astrorehan/earmarked/issues) |
