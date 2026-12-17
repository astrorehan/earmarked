# Earmarked: guide for judges

Earmarked is one treasury on Gno.land with many teams, each spending under its own realm rule. It is built for the
treasury rules in the draft Gno.land Constitution. **It is live on Gno.land mainnet** (`gnoland-1`) with real GNOT, and
the same release runs on the Onyx testnet (`onyx-1`) for practice. Start with one of these three:

1. **[Fund #1, live on mainnet](https://earmarked.space/treasury?program=1&release=mainnet)**: five teams, two earmarks, six requests on
   hold, and an AI agent team. [The same fund in gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1)
2. **[The two-minute judge path](https://earmarked.space/treasury/playground?story=release5)**: the whole story in your browser, no
   wallet.
3. **[Connect your AI](https://earmarked.space/ai)**: add `https://earmarked.space/api/mcp` to Claude, ChatGPT or Claude Code and ask
   about Fund #1.

| | |
|---|---|
| **Web app** | https://earmarked.space (it opens mainnet; the lobby's **Testnet** switch shows Onyx) |
| **Open micro-grants on mainnet** (Fund #2, anyone can apply) | [In the app](https://earmarked.space/treasury?program=2&release=mainnet) · [Grant teams in gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:2) |
| **Recurring stipends on mainnet** (Fund #3, a payment comes due every six hours) | [In the app](https://earmarked.space/treasury/teams/stipends?program=3&release=mainnet) · [Schedules in gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends) |
| **Settled fund on mainnet** (Fund #4, closed and paid back pro rata) | [In the app](https://earmarked.space/treasury?program=4&release=mainnet) · [In gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:4) |
| **GovDAO return on mainnet** (Fund #5, the unspent share went back to the real GovDAO treasury) | [In the app](https://earmarked.space/treasury?program=5&release=mainnet) · [In gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:5) |
| **The same release on Onyx** (free test GNOT) | [Live Fund #3](https://earmarked.space/treasury?program=3&release=6) · [Stipends Fund #6](https://earmarked.space/treasury/teams/stipends?program=6&release=6) · [Fund #7, set up in one signature](https://earmarked.space/treasury?program=7&release=6) · [Release 5 Fund #3](https://earmarked.space/treasury?program=3&release=5) |
| **Documentation** | https://docs.earmarked.space |
| **Deployed packages** | Release 6 under `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/` on both chains. Mainnet: `budget/v4` and the eight release 6 realms, live on 16 December 2026. Onyx: the same plus two example realms (7 and 8 December). `node scripts/verify-release-hashes.mjs --mainnet --onyx` reads every deployed file back from both chains and matches it to this repository |
| **Every transaction** | [`docs/MAINNET.md`](docs/MAINNET.md) for mainnet · [`docs/ONYX.md`](docs/ONYX.md) for Onyx |
| **Entered for** | The Gnome Tavern Hackathon |
| **Support and feedback** | [GitHub issues](https://github.com/astrorehan/earmarked/issues) |

## Earmarked in one minute

**Who decides how a shared fund gets spent?** Usually one multisig, so every payment waits in the same queue, or
the money gets split into separate pots that cannot help each other. And a donor who gives for one purpose has no
way to hold the fund to it.

1. **One fund, many teams.** Each team is its own realm with its own approval rule:
   - a 2-of-3 review
   - a finance approver who can be neither the submitter nor the recipient
   - a three-tier approval matrix
   - a challenge window with a guardian veto
   - an open grants committee that anyone can apply to
   - recurring stipends: approvers agree to a schedule once, then each payment comes due and anyone can run it

   All the teams spend from the same balance.
2. **Donors can earmark.** Money given for Reimbursements can only be spent by Reimbursements. Requests draw from
   the team's earmark first, then from the general pool. A DAO that can only send coins can still earmark: each
   fund and team has a deposit address for a plain bank send.
3. **The chain says no.** A request that would take another team's earmark, dig into the reserve floor or break a
   cap is refused before anything moves. Approvers can approve less than asked, with a note. The sponsor can freeze
   a team at once and unfreeze it only after a timelock.
4. **Leftovers go back.** At close, every donor gets the same share of what is left in each bucket they funded. A
   deposit address sends its share back to the refund address it was made for.

An AI assistant can do all of this with you through MCP. It reads, checks and prepares; a person signs. An agent can
also be a team member, behind two fences: a session key the chain limits to one realm, and the team's own caps and
guardian veto. The live fund has such a team.

The **Hackathon prize pool** template pairs open applications for initial awards with a judge-reviewed milestone team
that pays at month 3 and month 6 after a milestone review—the same shape as this hackathon's Builder Retention prize.
[Testnet Fund #7](https://earmarked.space/treasury?program=7&release=6) was set up from it in one signature
([transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)).

## Built for the treasury rules in the draft Gno.land Constitution

Gno.land's [draft Constitution](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md)
sets rules for its treasuries. Earmarked enforces the same rules in realm code, for any fund:

| The draft Constitution says | Earmarked |
|---|---|
| "A Treasury with a given purpose cannot be used for any other purpose even if there are excess funds" ([lines 226–227](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L226-L227)) | An earmark can only be spent by its team, even when the fund holds more. [Maintenance asking for 300,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/maintenance/300000) in mainnet Fund #1 is refused with `earmarked_elsewhere` |
| Spending is "reviewed by independent committees or entities before and after the spending decision" ([lines 237–240](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L237-L240)) | Before: each team's realm rule (2-of-3 review, a separate finance approver, the three-tier matrix, a guardian veto, an open grants committee). After: every request commits its evidence on chain, and donor receipts, spending checks and grant decisions are gnoweb pages |
| SubDAO funds "may be frozen or returned to the origin Treasury at any time" ([lines 245–248](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L245-L248)) | `FreezeLane` stops a team at once and `RetirePolicy` ends it. At close, every bucket returns pro rata to whoever funded it, and a deposit address forwards its share to the refund address it was made for, such as the treasury that sent the coins |
| Council members "must abstain from voting on matters with any conflict of interests" and must not "collude to reward each other unfairly in any given proposal nor over multiple proposals" ([lines 338–344](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L338-L344)) | Nobody reviews their own request or grant application. The finance approver can be neither submitter nor recipient. The approval matrix adds up every request for the same recipient in a period, so splitting a payment moves it to a higher tier |

### Funding from the GovDAO treasury

Gno.land's own GovDAO treasury (`gno.land/r/gov/dao/treasury/v0`, address `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`) is live on [mainnet](https://gno.land/r/gov/dao/treasury/v0) and [Onyx](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0). It only sends flat payments when a GovDAO proposal passes (`impl.NewTreasuryPaymentRequest`). By sending a GovDAO payment to an Earmarked `deposit/v6` address whose refund address is `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, one standard GovDAO proposal creates a purpose-bound earmark whose unused share comes back to the GovDAO treasury when the fund closes.

- **Proposal script and full test:** [`examples/govdao_funding/`](examples/govdao_funding/) has the `gnokey maketx run` script a GovDAO member runs, plus `propose_test.gno`, which runs the full vote, execution, sweep, partial spend, close and return path in `gno test` against the GovDAO and release 6 realms.
- **Proven on mainnet (Fund #5, 17 December 2026):** 200,000 ugnot arrived at the `ops` deposit address for refund address `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, was swept in, 50,000 was spent under dual control, and after close `deposit.Return` sent 150,000 ugnot straight into the real GovDAO treasury realm. Its mainnet balance rose from `0` to `150,000 ugnot`, visible in [gnoweb](https://gno.land/r/gov/dao/treasury/v0). [Deposit page](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:5/ops/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t) · [Return tx](https://rpc.gno.land:443/tx?hash=0x4ab66347cd0296bf14a909502680eb3afe135ee3775d89ccd72110c3cdd52067) · [Full record](docs/MAINNET.md#what-each-fund-did)
- **Proven on Onyx first (Fund #5, 8 December 2026):** the same path into the Onyx GovDAO treasury. [Return tx](https://rpc.onyx.testnets.gno.land/tx?hash=0x0a1ef93ae05a1b96efde574929d090a83d129ed3f850ab997793519ce60da83b) · [Full record](docs/ONYX.md#release-6--fund-5--govdao-treasury-return-proof-govdao-return-proof)
- **What was not proven on chain:** a passed GovDAO vote. Only GovDAO members can create proposals, so on both chains the deposit was funded with a plain `bank/send` from a showcase account, and the vote-and-execute leg is tested locally in `examples/govdao_funding/propose_test.gno`.

### Recurring payments without a treasury change

A new team rule does not require redeploying the treasury. On Onyx, `stipends/v6` (`gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6`) went live a day after the treasury, at block [1,704,125](https://rpc.onyx.testnets.gno.land/tx?hash=0x60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a), and plugged straight into the already-live `treasury/v6` for contributor stipends and regular bills. Approvers propose and approve schedules by quorum (nobody votes on their own stipend); once due, anyone can call `PayDue` to reserve and approve one installment under the treasury's caps, earmark order, and reserve floor, and any approver or the sponsor can call `StopSchedule` to halt future payments.

- **Proven on mainnet (Fund #3, 17 December 2026):** 150,000 ugnot with a 20,000 reserve floor. Schedule #1 pays 20,000 ugnot every 30 blocks for 3 payments, approved by 2 of 3 approvers. An early `PayDue` was refused in simulation (`payment is not due yet`); once due, a third account ran `PayDue` and the recipient withdrew 20,000 ugnot. [Stipends team](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends) · [Schedule #1](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends/1) · [Propose](https://rpc.gno.land:443/tx?hash=0xb4efeb66f6b3e5226fb932e66e3f332b9096ac96f0fe3cd0adde3966c80c1128) · [Approve quorum](https://rpc.gno.land:443/tx?hash=0xcecd40c29e8f984bc18689afebcb22c408f8713dd75b13f4691698e1e69fb761) · [PayDue #1](https://rpc.gno.land:443/tx?hash=0xe116b665747868a4f26849cb26c0921fd50320b4af75d4ee757909b4e8e5f45d) · [Withdraw #1](https://rpc.gno.land:443/tx?hash=0xc97a2d8772c13700d9c0f8fb629b5752cf08f6c50ad1ec97b3a56c970391dc87) · [Full record](docs/MAINNET.md#what-each-fund-did). Onyx Fund #6 ran the same on 8 December ([record](docs/ONYX.md#release-6--fund-6--contributor-stipends-stipendsv6)).
- **In the app and over MCP:** a stipends team's page lists its schedules with the payee, amount, interval, payments made and the next due block. Approvers use **Propose a recurring payment**, **Approve** or **Reject**, and an approver or the treasurer can **Stop** a schedule. A due payment shows **Run payment** to any connected wallet. For an AI, `prepare_stipend` prepares the same calls, `get_next_actions` lists a due payment as the `pay_due` keeper duty, and `npm run keeper -- --fund 3` finds and runs it (`--fund 6 --release 6` on Onyx).
- **Try it yourself:** Schedule #2 on mainnet ("Community moderator stipend", 500 ugnot to `payee2`, approved at block [2,338,941](https://rpc.gno.land:443/tx?hash=0xee6090e55f5d2915a2f1e57eab92166d8e8764856438e910f70484f1edc96d10)) has a payment come due every 5,510 blocks, about six hours, for 60 payments. The first is due at block 2,344,451 (around 09:00 UTC on 17 December 2026), and they pile up through judging. Schedule #1 still has payments 2 and 3 waiting, so one is due already. Open [mainnet Fund #3's stipends team](https://earmarked.space/treasury/teams/stipends?program=3&release=mainnet) and press **Run payment** from any mainnet wallet (about 0.06 GNOT of gas plus about 0.43 GNOT of storage deposit), or open [Schedule #2](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends/2) in gnoweb and click **Run PayDue**. Each call pays exactly one installment, and the payee then collects it. With free test GNOT, [Onyx Fund #6](https://earmarked.space/treasury/teams/stipends?program=6&release=6) has payments waiting the same way.

## Why this only works on Gno.land

- **The rule is readable code at a fixed path.** A donor can read the exact realm that will spend their money in
  gnoweb (`$source`) before giving. The deployed files match this repository byte for byte.
- **Realms call realms as themselves.** With `cross(cur)` the treasury knows which policy realm is calling, so only
  a team's registered realm can reserve or approve its money. `cur.Sub()` gives every deposit address to the
  deposit realm itself, so a plain bank send becomes a contribution with no proxy contract.
- **Every page is on chain.** `Render()` serves each fund, earmark, spending check, donor receipt, deposit address
  and grant application from the realm itself, with no indexer and no backend.
- **Typed state for AI.** `vm/qeval` returns typed views such as `GetProgram` and `CheckSpend`, which the MCP server
  reads directly.
- **Storage is paid for and given back.** `PruneClosed` frees a closed fund's records. On Onyx it refunded 4.0068 GNOT
  of storage deposit for one fund ([record](docs/ONYX.md#v4-program-2--settled-audit-and-storage-reclamation)).

## The judge path: two minutes, no wallet

The judge link opens **Advanced**. For a shorter, self-paced introduction, try the
[five-step guided demo](https://earmarked.space/treasury/playground). Predict whether Maintenance can spend
0.70 GNOT, adjust the amount, approve a hosting bill and see what Nora gets back. Both demos use the browser
model of the contracts. The next section shows the same rules on the real chain.

| Do this | What you should see |
|---|---|
| Open the [playground](https://earmarked.space/treasury/playground?story=release5) | **Releases 5–6 · Earmarks** is selected: one fund, a sponsor (Claire), a donor (Nora) and four teams. It plays automatically (press **Pause**/**Play**), or move with **Next step**. The rail on the right shows the rule in focus |
| **Earmark** | Nora gives 0.30 GNOT earmarked for Reimbursements. Only Reimbursements can spend it, and its leftovers go back to Nora |
| **Boundary** | Marcus asks Maintenance for 0.70 GNOT. Refused: the fund holds 0.90 GNOT, but 0.30 GNOT is promised to Reimbursements |
| **Partial** | A 0.25 GNOT expense is paid from Nora's earmark first. Oliver approves 0.20 GNOT with a note, and the unused 0.05 GNOT goes straight back into the earmark |
| **Matrix** | A 0.08 GNOT request needs one finance officer. A second 0.08 GNOT for the same person in the same period pushes the total over 0.10 GNOT, so it needs the finance officer and two of three reviewers |
| **Freeze** | Claire freezes a team. A new request on it is stopped at once. Reopening waits out the timelock |
| **Agent** | An AI agent team with a 0.05 GNOT cap. One proposal waits out the review window and is paid. A 0.08 GNOT proposal is refused by the cap: the chain holds the line even if the agent ignores its own check. A guardian vetoes another, with a reason |
| **Redeem** | Claire closes the fund. Nora redeems what is left of her earmarks, Claire the general leftover. Every coin is accounted for |
| Press **Try it yourself** | Free play: switch roles and run your own requests |

The playground runs the release 5 rules, which release 6 keeps. Open grants, deposit addresses and stipends are on chain below.

## See it on mainnet: one minute, no wallet

These pages are the realms' own `Render()` on Gno.land mainnet. Donors put 1.35 GNOT into Fund #1: 0.80 general, 0.40
earmarked for Reimbursements and 0.15 for the AI agent. After one 0.04 GNOT payout it holds 1.31 GNOT. Six requests are
on hold: one per team, and a second from the AI agent.

| Open | What you should see |
|---|---|
| [Fund #1](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1) | The fund's balance, its buckets (general and each earmark) and its five teams with their caps |
| [Maintenance asks for 300,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/maintenance/300000) | **Refused, `earmarked_elsewhere`.** The fund has the money, but it is earmarked for other teams |
| [Maintenance asks for 150,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/maintenance/150000) | **Refused, `reserve_floor`.** Only 100,000 general is free above the floor |
| [Reimbursements asks for 300,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/reimbursements/300000) | **Passes:** 250,000 from its earmark, 50,000 from the general pool |
| [Emergency asks for 150,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/emergency/150000) | **Passes:** the emergency team may dig into the reserve floor |
| [The AI agent asks for 80,000](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/agent/80000) | **Refused, `item_cap`.** The agent's limit is 50,000 per request |
| [The AI agent team](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:1/agent) | The agent's proposer, two guardians and 30-block challenge window. [Proposal 1](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:1/agent/1) was settled by a keeper and paid. [Proposal 2](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:1/agent/2) was vetoed by a guardian ("No invoice yet"). [Proposals 3](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:1/agent/3) and [4](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:1/agent/4) wait for anyone to settle them; proposal 4 was signed with the agent's session key |
| [A donor's receipt](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) | What the donor gave to each bucket, their share, what the bucket has paid out, and what is redeemable now (`0` while the fund is active; it fills in once the fund closes or an early exit opens) |
| [Fund #2's docs grants](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:2/docs) | A three-reviewer committee with a quorum of two. [Application 1](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:2/docs/1) asked for 60,000 and was granted 50,000 with a reason, then collected |
| [Fund #2's docs deposit address](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:2/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) | The address a donor sent 200,000 to with a plain bank send. A keeper swept it into the docs earmark, and the donor's share comes back at close |
| [Fund #3's stipends team](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends) | Three approvers with a quorum of two and two approved schedules. **Due payments** lists every installment whose block has arrived, each with a **Run PayDue** link any account can sign |
| [Fund #1 in the app](https://earmarked.space/treasury?program=1&release=mainnet) | The same fund as a workspace: teams, requests, donors, and what each address may do |

The same pages exist on Onyx for testnet Fund #3, with the same balances: replace `gno.land` with
`onyx.testnets.gno.land` and `v6:1` with `v6:3`, as in [Onyx Fund #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3).

## Ask your AI: three minutes

1. Add `https://earmarked.space/api/mcp` as a custom connector in Claude, or in ChatGPT with developer mode on. In
   Claude Code: `claude mcp add --transport http earmarked https://earmarked.space/api/mcp`. Steps for each app are
   at [earmarked.space/ai](https://earmarked.space/ai).
2. Ask **"Can maintenance in Earmarked fund 1 pay 0.3 GNOT? Explain any limit."** The assistant runs `check_spend`
   on mainnet and explains the earmark refusal above.
3. Ask **"What needs doing in fund 1?"** It runs `get_next_actions`: the open reviews, the proposals anyone can
   settle, and how many blocks each has left.
4. Ask **"Prepare a 0.1 GNOT deposit into fund 1 for reimbursements and give me the sign link."** The link opens
   `/sign` on Earmarked. That page reads the transaction itself, not the assistant's description of it. It shows
   what the transaction does in plain English, on which chain, and sends it to Adena only if it is an Earmarked call.
5. Ask **"Is a stipend payment due in fund 3? Prepare it for me."** It finds the `pay_due` keeper duty with
   `get_next_actions` and prepares `PayDue` with `prepare_keeper`, after checking on chain that the installment's
   block has arrived.

Funds are on mainnet unless you name a testnet release: "fund 3 on release 6" is Onyx Fund #3. The hosted server has
read tools and `prepare_*` tools only. It cannot sign. [Every tool](docs/mcp.md)

## AI agents behind two fences

Gno.land's own plan for agents, the open [`[META] AI agents x Gno`](https://github.com/gnolang/gno/issues/5661)
issue, starts with read tools in `gnomcp` and defers MCP tools that broadcast arbitrary transactions. Earmarked
follows that line and adds what a treasury needs. Its hosted MCP server never signs: it checks a request against the
fund's rules (`check_spend`, `get_next_actions`) and hands back a sign link for a person. `gnomcp` reads any realm;
Earmarked's tools know what a fund allows.

When an agent acts on its own, it sits behind two fences. Both are live in mainnet Fund #1:

1. **The chain's fence: a session key.** The agent's account granted a gnokey session key
   ([session accounts, #5307](https://github.com/gnolang/gno/pull/5307)) that may only call `optimistic/v6`, expires
   after 30 days and may spend at most 2 GNOT, gas included. The chain checks this before any realm code runs: when
   the session key tried to send 1 ugnot, mainnet refused it with `session not allowed error` (simulated at block
   2,338,849). [The grant](https://rpc.gno.land:443/tx?hash=0xc235a6c009789a8ef1934ca49beff7ef83adeeca8f22454de3580c2f189ee917)
2. **The realm's fence: the agent team.** Inside `optimistic/v6` the agent is an ordinary proposer: 50,000 per
   request, 150,000 per period, its own earmark first and the general pool only above the reserve floor, and a
   30-block window in which a guardian can veto. The session key's proposal went through the same checks, and the
   realm saw the agent's own address.
   [Proposal 4](https://rpc.gno.land:443/tx?hash=0x3ed9f9f4167d04b73d804afc7267d8e9794dfaaef92f93efc174155eebf1e3bf) · [The 80,000 refusal](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/check/agent/80000) · [The veto](https://rpc.gno.land:443/tx?hash=0xf8b960d395289abc6732e023c934f38de42add926bf275bcf545d4109f43a022)

A leaked session key can do no more than the agent team allows, and the team's limits do not depend on the agent
behaving. Onyx Fund #3 has the same two fences ([record](docs/ONYX.md#release-6--fund-3--live-showcase-for-judging-gno-ecosystem-q1-earmarked-grant)).

## What a mainnet call costs

Gno.land holds a storage deposit of 100 ugnot for each byte of new state a call writes, paid by the signer; a call that later frees state gets that part back. Reading is free; signing on mainnet pays real GNOT for the gas fee and the storage deposit. The storage deposits below are the largest measured across our 90 mainnet showcase transactions:

| Action | Gas fee (app) | Storage deposit |
|---|---|---|
| Apply for a grant (`Apply`) | 0.0576 GNOT | up to 1.093 GNOT |
| Submit an escalation request (`Submit`) | 0.0576 GNOT | up to 0.842 GNOT |
| Create a fund (`CreateProgram`) | 0.0288 GNOT | up to 0.831 GNOT |
| Add a team (`AddPolicy`) | 0.0288 GNOT | up to 0.816 GNOT |
| Optimistic proposal (`Propose`) | 0.0576 GNOT | up to 0.691 GNOT |
| Submit a milestone (`SubmitMilestone`) | 0.0576 GNOT | up to 0.685 GNOT |
| Submit an expense (`SubmitExpense`) | 0.0576 GNOT | up to 0.609 GNOT |
| Configure a team | 0.0768 GNOT | 0.39 to 0.66 GNOT (by team type) |
| Propose a stipend schedule (`ProposeSchedule`) | 0.0576 GNOT | up to 0.463 GNOT |
| Run a stipend payment (`PayDue`) | 0.0576 GNOT | up to 0.429 GNOT |
| Open a fund (`Open`) | 0.0288 GNOT | up to 0.392 GNOT |
| Donate into an earmark (`Fund`) | 0.0288 GNOT | up to 0.291 GNOT |
| Sweep a deposit address (`Sweep`) | 0.0576 GNOT | up to 0.291 GNOT |
| Votes, reviews, approvals, veto, settle, decide | 0.0384 GNOT | up to 0.021 GNOT |
| Withdraw, redeem, lane freeze or unfreeze | 0.0288 GNOT | 0 (`Redeem` returned ~0.043 GNOT) |
| Return a deposit address (`Return`) | 0.0576 GNOT | 0 (returned ~0.043 GNOT) |

Setting up a whole three-team fund in one signature costs roughly 5 GNOT of storage deposit plus about 0.37 GNOT of gas. Rehearse on the Onyx testnet first, where test GNOT is free from the [faucet](https://faucet.gno.land) and the same funds live at [Live Fund #3](https://earmarked.space/treasury?program=3&release=6), [Fund #4](https://earmarked.space/treasury/teams/tooling?program=4&release=6) (open grants) and [Stipends Fund #6](https://earmarked.space/treasury/teams/stipends?program=6&release=6).

## With a wallet: five minutes

Reading needs no wallet. To act, use [Adena](https://adena.app) on mainnet, where every signature pays gas plus any
storage deposit in real GNOT (see above), or on the Onyx testnet with free test GNOT from the [faucet](https://faucet.gno.land). The app asks Adena
to switch to the fund's chain. Each mainnet fund below has an Onyx twin in brackets.

1. Open [Fund #1](https://earmarked.space/treasury?program=1&release=mainnet) ([testnet Fund #3](https://earmarked.space/treasury?program=3&release=6))
   and connect Adena. Under **Earmarks**, press **Add money** next to Reimbursements and give 0.1 GNOT.
2. Open [Donors](https://earmarked.space/treasury/members?program=1&release=mainnet&by=donors). Your receipt shows what you gave, your
   share of the Reimbursements earmark and what is redeemable now (`0` until the fund closes or an early exit opens).
   Gnoweb shows the same receipt at `treasury/v6:1/donor/<your address>`.
3. Do a keeper's job. Agent proposals 3 and 4 are due, and Emergency #1 is due once its challenge window ends at
   block 2,388,809 (around 19 December). Ask your AI to **"Run a keeper round on fund 1"** and sign the link it gives
   you. Anyone can settle; the money still goes only to the named payee, and the keeper earns nothing and pays the transaction cost. After that, the page shows it as settled.
4. Run a stipend payment on [Fund #3](https://earmarked.space/treasury/teams/stipends?program=3&release=mainnet)
   ([testnet Fund #6](https://earmarked.space/treasury/teams/stipends?program=6&release=6)): press **Run payment** on a schedule marked
   **Payment due**. You are not on the team, yet your wallet may release exactly one installment, still under the
   team's caps and the reserve floor, and the payee then collects it.
5. Or apply for a grant on [Fund #2](https://earmarked.space/treasury/teams/tooling?program=2&release=mainnet)
   ([testnet Fund #4](https://earmarked.space/treasury/teams/tooling?program=4&release=6)): **Apply for a grant**, then paste a public
   link to your proposal (a GitHub issue, gist or HackMD note). The link becomes the memo and its fingerprint the
   evidence, so reviewers open it and the app checks it against the chain with no secret code. Your application waits
   for the committee's review. On mainnet this locks about 1.1 GNOT of storage deposit plus gas; try testnet Fund #4 first if you prefer.
6. Or start your own fund: **New fund** inside any fund, or **Create a fund** on the
   [app lobby](https://earmarked.space/treasury), opens a guided setup with templates (hackathon prize pool, hackathon team fund,
   open-source budget, grant program, open micro-grants, AI agent sub-DAO). Pick mainnet or the testnet. It creates
   the fund, adds and sets up every team, and opens it with a first deposit in **one Adena signature**: one
   transaction, all or nothing. Testnet Fund #7 was made this way
   ([transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)).

Please earmark for **Reimbursements**. A deposit to the general pool or to Maintenance changes the refusals above
for the judges after you.

## Transactions you can open

**Fund #1 on mainnet, the live fund (17 December 2026).** Full table with every hash:
[`docs/MAINNET.md`](docs/MAINNET.md#every-transaction-101).

| What happened | Transaction |
|---|---|
| Fund created, five teams added and registered from their own realms | [Create](https://rpc.gno.land:443/tx?hash=0xcd16a33f395215db23ae5f2dbd7a4f9f2d408cf5cbc9b8a0af5c96f5a282d92f) |
| Sponsor put in 800,000. A donor earmarked 400,000 for Reimbursements and 150,000 for the AI agent | [Open](https://rpc.gno.land:443/tx?hash=0x1865aec81df3518515e845f3cb38909d4a2edcf536ac57af6511532fb39b9deb) · [Earmark](https://rpc.gno.land:443/tx?hash=0x12c7fdfdb848d99b176b307165a514f9b3e10c33c0db45f41141a8bb1a0dd807) · [Earmark](https://rpc.gno.land:443/tx?hash=0xd7377af2e25ef1b34284056a77015a2e53ae594ddb5bf2c36c342395760dff01) |
| The AI agent proposed 40,000, a separate keeper settled it after the window, and the payee collected | [Propose](https://rpc.gno.land:443/tx?hash=0xc0c58c6abb534d78d5f80c7f5d348c20b3d1a7a20e50bd34640c50b66c3f5ad8) · [Settle](https://rpc.gno.land:443/tx?hash=0xc4afc3e0ce53454aaf44f58dba72252a5aaa631a41bdddfac3c809caaebb4c5e) · [Withdraw](https://rpc.gno.land:443/tx?hash=0xb2b08a0a9f86efce12cab8bed83a4c895a7e6db7d6d17289d781856f94c7d1d7) |
| The agent's 80,000 proposal was **refused by the chain** with `item cap exceeded` | Simulated at block 2,338,810, never broadcast |
| A guardian vetoed the agent's 45,000 prepayment: "No invoice yet. Resubmit with the invoice." | [Propose](https://rpc.gno.land:443/tx?hash=0x8fbff36acc026aa99e4c2bd5f2c1ae1cfc38308b7f0a260d8766cd084aee9bee) · [Veto](https://rpc.gno.land:443/tx?hash=0xf8b960d395289abc6732e023c934f38de42add926bf275bcf545d4109f43a022) |
| The agent granted a session key limited to `optimistic/v6` and proposed 20,000 with it. The same key was refused a 1 ugnot bank send | [Grant](https://rpc.gno.land:443/tx?hash=0xc235a6c009789a8ef1934ca49beff7ef83adeeca8f22454de3580c2f189ee917) · [Propose](https://rpc.gno.land:443/tx?hash=0x3ed9f9f4167d04b73d804afc7267d8e9794dfaaef92f93efc174155eebf1e3bf) |

**Fund #4 on mainnet, the whole life of a fund (17 December 2026).** All 21 checks passed.

| What happened | Transaction |
|---|---|
| A 700,000 Maintenance request was refused, `funds are earmarked for another lane` | Simulated at block 2,338,964 |
| An expense of 250,000 was approved for 200,000 with a reason. The 50,000 went back to the earmark | [Submit](https://rpc.gno.land:443/tx?hash=0xba87adc7a2cd9d361ee565f417ede6632d6a881f6d11a320c407f3410009a8dc) · [Partial approval](https://rpc.gno.land:443/tx?hash=0x1a0d9be542221f0015bd10533b38f6620e06b322609d4fa1436cad8b6bfc502f) · [Withdraw](https://rpc.gno.land:443/tx?hash=0x5c1c2c53e2b7a66afe7fd208dfbd7c9f4483592e520a55556a3c614d16775939) |
| A second 80,000 for the same recipient in the same period escalated to Tier 3 and needed two more reviewers | [Submit](https://rpc.gno.land:443/tx?hash=0xc5de1e60098807db535610c11e761a031553a722f69644f180c1f638f3f09bc1) · [Finance](https://rpc.gno.land:443/tx?hash=0xbbe683c146b067419f9b565844ad658b02b155c18199b5df62b6af53742b4085) · [Reviewer](https://rpc.gno.land:443/tx?hash=0x162ad4264f6b85ceba70b7b4c0bba625b66a5772903c343e3f8b189d7e155dee) · [Reviewer](https://rpc.gno.land:443/tx?hash=0x1a7e4fe0fe8697a70572b199d20e8a196d1294d64d3894430afd0b6bc6f80c12) |
| Maintenance frozen (a request on it was refused, `lane is frozen`), then unfrozen after the timelock | [Freeze](https://rpc.gno.land:443/tx?hash=0xe98c24641bcbbe5648d6ae8d5ceb358ce31ebd9a5984f36f47976390cf6560c9) · [Queue](https://rpc.gno.land:443/tx?hash=0x4fea4c54f8c790ba3ade44c36a27c72057ca971ba47021a92f11738674d6978a) · [Unfreeze](https://rpc.gno.land:443/tx?hash=0xce49173a9947561283797c4d4be42b0b667d58f410918e7ca4885fac7425744b) |
| A donor sent 50,000 to the Emergency deposit address with a plain bank send. A keeper swept it into the earmark | [Bank send](https://rpc.gno.land:443/tx?hash=0xfc8d89609ae01e25c443a69b3f78967d5d628f6896096019444a16a72faf0303) · [Sweep](https://rpc.gno.land:443/tx?hash=0x057a9ef2f95aca587b9276cdfc5d811814f12430adfcabd1d1833af0250cc55c) |
| Closed. The deposit's 50,000 went back to its refund address, the donor redeemed 100,000 from the Reimbursements earmark, and the sponsor 440,000 from the general pool. 950,000 in, 950,000 out | [Close](https://rpc.gno.land:443/tx?hash=0x9e654b4d88eab439b1fdd39870b09db9823b9ba804bed95c29bbe64a12cdea5d) · [Finalize](https://rpc.gno.land:443/tx?hash=0x826e5c58116d2719786c4a3e7d38e2c4be66af9ee2ec807850ceea80cdfc4bae) · [Return](https://rpc.gno.land:443/tx?hash=0x141efe65fdcdbb4c1dee61afe4e253cb5164b00d1329478fd423612488a44ef4) · [Donor](https://rpc.gno.land:443/tx?hash=0xf6e12df775d2a80cfebf8382e0794e220137966afe47d7c9dd10c88ae0666813) · [Sponsor](https://rpc.gno.land:443/tx?hash=0x61df45ab1b5eb572465d7721b4578d88d7e7bf0df594f0b3cb0bbc3ae216cac0) |

**Fund #2 on mainnet, open micro-grants (17 December 2026).**

| What happened | Transaction |
|---|---|
| A donor earmarked 200,000 for docs grants by sending it to the docs deposit address. A keeper swept it in | [Bank send](https://rpc.gno.land:443/tx?hash=0x425c29efe82553d5eb278e52610b21dfe80e73513d1c403101b6de4f49163b4f) · [Sweep](https://rpc.gno.land:443/tx?hash=0xea4be479e458b8e648fadba487a0b9a6cbfb1d34de9f76ab7cfbe2b45161738f) |
| An outside applicant asked for 60,000. One reviewer approved 50,000 with a reason, a second approved, and the applicant collected 50,000 | [Apply](https://rpc.gno.land:443/tx?hash=0x5b37a65eb2123b41a34517b9c1520b14036d8dea41ba19fa65bd27bf286cf222) · [Approve in part](https://rpc.gno.land:443/tx?hash=0x618af54be66519c4a01d16c1f7a8431afd74fb44274800793a27ee325eb0467f) · [Approve](https://rpc.gno.land:443/tx?hash=0x025bf8e6f739be3f494d6c2e72087deadeb985be76561fe48c824f7f9bc116ce) · [Collect](https://rpc.gno.land:443/tx?hash=0x67520655a698b39c3bd22d2878e0604b84352e072d820f1393f47ff77af004d4) |
| A reviewer applied too. The chain refused their vote on their own application | [Apply](https://rpc.gno.land:443/tx?hash=0x9a2f8cfca96fbddd8836289748e3c50f610068e3d2644c7c39b4ed8cb3c57d45) · Refused in simulation at block 2,338,883 |

**On the Onyx testnet.** The same stories ran on Onyx first, from 7 December 2026, and every transaction is in
[`docs/ONYX.md`](docs/ONYX.md). Onyx also holds **Fund #7**, set up from the Hackathon prize pool template in one
signature: fund created, an open grants committee (2 of 3) and a milestones team (2 of 3) added and configured, and the
fund opened with 0.5 GNOT. Six messages in one transaction, so it all happened or none of it did
([setup](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)).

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
| Approve an expense paid to yourself as finance approver | `finance officer cannot be the recipient` | `reimbursements_test.gno` `TestExpenseDualControlAndRoleRotation` |
| Split one payment to stay in a lower tier | Escalated to Tier 3 | `escalation_test.gno` `TestTiersAndAntiSplittingExposure` |
| Review your own request after a role change | `requester cannot review their own request` | `escalation_test.gno` `TestRotatedSubmitterCannotReviewOwnRequest` |
| Settle before the challenge window ends, or veto after it | `challenge window is still open`, `challenge window has ended` | `optimistic_test.gno` `TestChallengeVetoSettlementAndRotation` |
| Review your own grant application, or keep two open at once | `reviewers cannot review their own application`, `you already have an open application in this lane` | `open_grants_test.gno` `TestCommitteeDecidesOpenApplications` |
| Point a deposit's refunds back into Earmarked | `refund address must be outside Earmarked` | `deposit_test.gno` `TestPlainTransferSweepCloseAndReturn` |
| Vote on your own stipend, or pay one before its block arrives | `recipient cannot vote on their own schedule`, `payment is not due yet` | `stipends_test.gno` `TestStipendsLifecycleAndApprovals` |
| Let a stipend payment take another team's earmark or dig into the reserve floor | `funds are earmarked for another lane`, `reserve floor exceeded` | `stipends_test.gno` `TestEarmarkIsolationFreezeStopAndPrune` |

And what must hold:
- Every ledger change ends with a conservation check: funded = available + reserved + claimable + paid, for each
  bucket and their total (`TestLedgerConservesFunds`, `TestRefillCyclesNoOverflow`).
- Pro-rata shares use 128-bit `MulDiv`, and the last donor gets the exact remainder (`TestMulDivEdges`,
  `TestProRataThreeDonorsAndLapse`, `TestThreeDonorContributionWeightedClose`).

Run them yourself with Gno v1.8.0 and Node.js 20.9+:

```sh
gno -C contracts test -v ./...        # 48 Gno tests for the package and the eight realms
python3 -B test_local.py "$GNOROOT"   # an in-memory node running signed release 6 transactions
npm ci && npm test                    # 328 unit tests for the app and the MCP server
npm run build && npm run test:e2e     # 101 Playwright browser tests
```

## Current limits

- **Deposits wait for a sweep.** Coins sent to a deposit address sit there until someone calls `Sweep`. Anyone may:
  the **Deposit addresses** panel on the fund's **Donors** tab has a **Sweep into fund** button, and the MCP tool
  `prepare_deposit` prepares the call. A plain send alone does not move the money into the fund. Once the sweep
  is indexed, **For Me** can find the fund using the deposit's refund address.
- **The wallet feed checks recent funds.** It searches up to four pages of transactions for up to 12 distinct
  funds. It flags incomplete results. For ongoing coverage of one fund, open **Follow this fund** and copy
  its **Needs you** URL.
- **Someone has to run due payments.** A stipend payment that comes due stays due until someone calls `PayDue`.
  Anyone may: the team page, the `pay_due` keeper duty over MCP, or the keeper script. Each call pays one
  installment, it must still fit the team's caps and the reserve floor at that moment, and the payee then collects it.
- **Pooled leftovers.** Refund shares are weighted by contribution. While a bucket still holds money, a new deposit
  joins the same pool, so a late donor shares spending that happened before they gave. The app shows the bucket's
  backing and a refund preview before every deposit. Share-priced accounting is planned for the next release.
- **Mainnet costs real GNOT.** Reading is free on both chains. Every signature on mainnet pays gas plus any storage deposit in GNOT (see [What a mainnet call costs](#what-a-mainnet-call-costs)), and the
  showcase funds hold small sums (1.35 GNOT in Fund #1). Rehearse on the testnet first: the lobby's switch and the
  setup both offer it.
- **Holds.** Mainnet Fund #1 and Onyx Fund #3 use 900,000-block holds (about 40 days on mainnet), so their requests
  stay open through judging. Onyx Fund #2 tells the same story with 150,000-block holds, which lapse after about a
  week.
- **Names.** Releases 1 to 4 live under `.../shared_budget/...`, the project's first name. The evidence domain is still
  `shared-budget/v1`, because the deployed contracts hash it.

## Before and after the hackathon

Submissions opened on 23 November 2026 and the repository's first commit is from 28 November. Everything was built
during the event, across six releases on Onyx that all stay live: 1 to 4 under `.../shared_budget/...`, 5 and 6
under `.../earmarked/...` ([record](docs/ONYX.md)). Release 6 went to Gno.land mainnet on 16 December 2026 and its five
showcase funds on 17 December ([record](docs/MAINNET.md)). Reused: the docs page layout follows the author's earlier
project Pusaka. The landing and footer illustrations were made with an image model.

## After judging

Earmarked is live on mainnet, and its showcase funds stay open. If it wins, the GNOT prize pays for the next steps:
share-priced refunds for late donors, a GovDAO proposal that funds a real sub-budget through a deposit address
([`examples/govdao_funding/`](examples/govdao_funding/)), and the funds already proven here, run for real: a hackathon
prize pool, an open grants program and contributor stipends. The Onyx releases stay live for practice.

## If something doesn't work

| Problem | What to do |
|---|---|
| "Gno.land is temporarily unavailable" or "Onyx is temporarily unavailable" | The app reads the chain directly. Press **Retry**, or use the playground, which needs no network |
| A check page gives a different verdict from this guide | Someone added money to the general pool or to Maintenance since this was written. The fund's page shows the current balance |
| Your AI cannot find the tools | Check that the connector points at `https://earmarked.space/api/mcp`. Some apps need a new chat after adding a connector |
| Your AI reads a different fund | Funds are on mainnet unless you name a testnet release: "fund 3 on release 6" is Onyx Fund #3 |
| Adena is on the other network | The app asks Adena to switch to the fund's chain. To add one by hand: mainnet `gnoland-1` with RPC `https://rpc.gno.land:443`, or Onyx `onyx-1` with RPC `https://rpc.onyx.testnets.gno.land:443` |
| Anything else | [Open an issue](https://github.com/astrorehan/earmarked/issues) |
