# Earmarked: guide for judges

Earmarked is one treasury on Gno.land with many teams, each spending under its own realm rule. It is built for the
treasury rules in the draft Gno.land Constitution. Start with one of these three:

1. **[Fund #3, live on Onyx](https://earmarked.space/treasury?program=3&release=6)**: five teams, two earmarks, six
   requests on hold, and an AI agent team. [The same fund in gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3)
2. **[The two-minute judge path](https://earmarked.space/treasury/playground?story=release5)**: the whole story in your
   browser, no wallet.
3. **[Connect your AI](https://earmarked.space/ai)**: add `https://earmarked.space/api/mcp` to Claude, ChatGPT or
   Claude Code and ask about Fund #3.

| | |
|---|---|
| **Web app** | https://earmarked.space |
| **Settled fund** (Fund #1, closed and paid back) | [In the app](https://earmarked.space/treasury?program=1&release=6) · [In gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1) |
| **Open micro-grants** (Fund #4, anyone can apply) | [In the app](https://earmarked.space/treasury?program=4&release=6) · [Grant teams in gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4) |
| **Recurring stipends** (Fund #6, a payment is due now) | [In the app](https://earmarked.space/treasury/teams/stipends?program=6&release=6) · [Schedules in gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends) |
| **Set up in one signature** (Fund #7: created, two teams configured and opened in one transaction) | [In the app](https://earmarked.space/treasury?program=7&release=6) · [The transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a) |
| **Release 5, the fallback** (still live) | [Fund #3 in the app](https://earmarked.space/treasury?program=3&release=5) · [In gnoweb](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3) |
| **Documentation** | https://docs.earmarked.space |
| **Deployed packages** | Release 6: 10 new packages (9 on 7 December, `stipends/v6` on 8 December) plus `budget/v4` from release 5, under `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/`. `node scripts/verify-release-hashes.mjs --onyx` reads every deployed file back from the chain and matches it to this repository |
| **Every transaction** | [`docs/ONYX.md`](docs/ONYX.md) |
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
[Fund #7](https://earmarked.space/treasury?program=7&release=6) was set up from it in one signature
([transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)).

## Built for the treasury rules in the draft Gno.land Constitution

Gno.land's [draft Constitution](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md)
sets rules for its treasuries. Earmarked enforces the same rules in realm code, for any fund:

| The draft Constitution says | Earmarked |
|---|---|
| "A Treasury with a given purpose cannot be used for any other purpose even if there are excess funds" ([lines 226–227](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L226-L227)) | An earmark can only be spent by its team, even when the fund holds more. Maintenance asking for 300,000 in Fund #3 is refused with `earmarked_elsewhere` |
| Spending is "reviewed by independent committees or entities before and after the spending decision" ([lines 237–240](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L237-L240)) | Before: each team's realm rule (2-of-3 review, a separate finance approver, the three-tier matrix, a guardian veto, an open grants committee). After: every request commits its evidence on chain, and donor receipts, spending checks and grant decisions are gnoweb pages |
| SubDAO funds "may be frozen or returned to the origin Treasury at any time" ([lines 245–248](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L245-L248)) | `FreezeLane` stops a team at once and `RetirePolicy` ends it. At close, every bucket returns pro rata to whoever funded it, and a deposit address forwards its share to the refund address it was made for, such as the treasury that sent the coins |
| Council members "must abstain from voting on matters with any conflict of interests" and must not "collude to reward each other unfairly in any given proposal nor over multiple proposals" ([lines 338–344](https://github.com/gnolang/gno/blob/fc79041f4cd1a7b3ed4b316dc5ac14162eb78730/docs/CONSTITUTION.md#L338-L344)) | Nobody reviews their own request or grant application. The finance approver can be neither submitter nor recipient. The approval matrix adds up every request for the same recipient in a period, so splitting a payment moves it to a higher tier |

### Funding from the GovDAO treasury

Gno.land's own GovDAO treasury (`gno.land/r/gov/dao/treasury/v0`, address `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`) is live on [mainnet](https://gno.land/r/gov/dao/treasury/v0) and [Onyx](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0). It only sends flat payments when a GovDAO proposal passes (`impl.NewTreasuryPaymentRequest`). By sending a GovDAO payment to an Earmarked `deposit/v6` address whose refund address is `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, one standard GovDAO proposal creates a purpose-bound earmark whose unused share comes back to the GovDAO treasury when the fund closes.

- **Proposal script and full test:** [`examples/govdao_funding/`](examples/govdao_funding/) has the `gnokey maketx run` script a GovDAO member runs, plus `propose_test.gno`, which runs the full vote, execution, sweep, partial spend, close and return path in `gno test` against the GovDAO and release 6 realms.
- **Proven on Onyx (Fund #5, 8 December 2026):** 200,000 ugnot arrived at the `ops` deposit address for refund address `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, was swept in, 50,000 was spent under dual control, and after close `deposit.Return` sent 150,000 ugnot straight into the real GovDAO treasury realm. Its balance on Onyx rose from `0` to `150,000 ugnot`, visible on [Onyx gnoweb](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0). [Deposit page](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:5/ops/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t) · [Return tx](https://rpc.onyx.testnets.gno.land/tx?hash=0x0a1ef93ae05a1b96efde574929d090a83d129ed3f850ab997793519ce60da83b) · [Full record](docs/ONYX.md#release-6--fund-5--govdao-treasury-return-proof-govdao-return-proof)
- **What was not proven on Onyx:** a live passed GovDAO vote on Onyx. Only GovDAO members can create proposals on chain, so on Onyx the deposit was funded with a plain `bank/send` from a showcase account and the GovDAO vote-and-execute leg is tested locally in `examples/govdao_funding/propose_test.gno`.

### Recurring payments without a treasury change

A new team rule does not require redeploying the treasury. `stipends/v6` (`gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6`, deployed at block [1,704,125](https://rpc.onyx.testnets.gno.land/tx?hash=0x60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a)) plugs directly into the already-live `treasury/v6` for contributor stipends and regular bills. Approvers propose and approve schedules by quorum (nobody votes on their own stipend); once due, anyone can call `PayDue` to reserve and approve one installment under the treasury's caps, earmark order, and reserve floor, and any approver or the sponsor can call `StopSchedule` to halt future payments.

- **Proven on Onyx (Fund #6, 8 December 2026):** 150,000 ugnot in Fund #6 with a 20,000 reserve floor, Schedule #1 paying 20,000 ugnot every 30 blocks for 3 payments, approved by 2 of 3 approvers. An early `PayDue` was refused in simulation (`payment is not due yet`); once due at block 1,704,174, a third account ran `PayDue` and the recipient withdrew 20,000 ugnot. [Stipends team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends) · [Schedule #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends/1) · [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0x06419e8100d8fecd4037c81d11c18c51556639ad58bac52e2c78143ee622cf0b) · [Approve quorum](https://rpc.onyx.testnets.gno.land/tx?hash=0xc4dfeed9efbe55d6807b991d3c2234da8d40f154799c9d7c8d662e8e559a437e) · [PayDue #1](https://rpc.onyx.testnets.gno.land/tx?hash=0x0802e1827499acbf0385616c273bab296aae42f886887e0510fafed3bd20d85f) · [Withdraw #1](https://rpc.onyx.testnets.gno.land/tx?hash=0x3af74ca1c40b4d8836c323a4566b3ef5aa8ac35280871631aa815ab384d3c31c) · [Full record](docs/ONYX.md#release-6--fund-6--contributor-stipends-stipendsv6)
- **In the app and over MCP:** a stipends team's page lists its schedules with the payee, amount, interval, payments made and the next due block. Approvers use **Propose a recurring payment**, **Approve** or **Reject**, and an approver or the treasurer can **Stop** a schedule. A due payment shows **Run payment** to any connected wallet. For an AI, `prepare_stipend` prepares the same calls, `get_next_actions` lists a due payment as the `pay_due` keeper duty, and `npm run keeper -- --fund 6 --release 6` finds and runs it.
- **Try it yourself:** a payment is due whenever you read this. Schedule #2 ("Community moderator stipend", 500 ugnot to `payee2`, approved at block [1,704,970](https://rpc.onyx.testnets.gno.land/tx?hash=0xf79cbf7ae60e1690eb2fbc53b517c58285bb057ee72778d1ad2e1a87d093da84)) has one come due every ~6 hours for 60 payments, so they pile up through judging, and Schedule #1 still has payments 2 and 3 waiting. Open [Fund #6's stipends team](https://earmarked.space/treasury/teams/stipends?program=6&release=6) and press **Run payment** from any Onyx wallet, or open [Schedule #2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends/2) in gnoweb and click **Run PayDue**. Each call pays exactly one installment, and the payee then collects it.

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

The playground runs the release 5 rules, which release 6 keeps. Open grants, deposit addresses and stipends are on Onyx below.

## See it on Onyx: one minute, no wallet

These pages are the realms' own `Render()` on Onyx. Donors put 1.35 GNOT into Fund #3: 0.80 general, 0.40 earmarked
for Reimbursements and 0.15 for the AI agent. After one 0.04 GNOT payout it holds 1.31 GNOT. Six requests are on hold:
one per team, and a second from the AI agent.

| Open | What you should see |
|---|---|
| [Fund #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3) | The fund's balance, its buckets (general and each earmark) and its five teams with their caps |
| [Maintenance asks for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/300000) | **Refused, `earmarked_elsewhere`.** The fund has the money, but it is earmarked for other teams |
| [Maintenance asks for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/150000) | **Refused, `reserve_floor`.** Only 100,000 general is free above the floor |
| [Reimbursements asks for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/reimbursements/300000) | **Passes:** 250,000 from its earmark, 50,000 from the general pool |
| [Emergency asks for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/emergency/150000) | **Passes:** the emergency team may dig into the reserve floor |
| [The AI agent asks for 80,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/agent/80000) | **Refused, `item_cap`.** The agent's limit is 50,000 per request |
| [The AI agent team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent) | The agent's proposer, two guardians and 30-block challenge window. [Proposal 1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/1) was settled by a keeper and paid. [Proposal 2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/2) was vetoed by a guardian ("No invoice yet"). [Proposals 3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/3) and [4](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/4) wait for anyone to settle them; proposal 4 was signed with the agent's session key |
| [A donor's receipt](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) | What the donor gave to each bucket, their share, what the bucket has paid out, and what is redeemable now (`0` while the fund is active; it fills in once the fund closes or an early exit opens) |
| [Fund #4's docs grants](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs) | A three-reviewer committee with a quorum of two. [Application 1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs/1) asked for 60,000 and was granted 50,000 with a reason, then collected |
| [Fund #4's docs deposit address](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:4/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) | The address a donor sent 200,000 to with a plain bank send. A keeper swept it into the docs earmark, and the donor's share comes back at close |
| [Fund #6's stipends team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends) | Three approvers with a quorum of two and two approved schedules. **Due payments** lists every installment whose block has arrived, each with a **Run PayDue** link any account can sign |
| [Fund #3 in the app](https://earmarked.space/treasury?program=3&release=6) | The same fund as a workspace: teams, requests, donors, and what each address may do |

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
5. Ask **"Is a stipend payment due in fund 6? Prepare it for me."** It finds the `pay_due` keeper duty with
   `get_next_actions` and prepares `PayDue` with `prepare_keeper`, after checking on Onyx that the installment's block
   has arrived.

The hosted server has read tools and `prepare_*` tools only. It cannot sign. [Every tool](docs/mcp.md)

## AI agents behind two fences

Gno.land's own plan for agents, the open [`[META] AI agents x Gno`](https://github.com/gnolang/gno/issues/5661)
issue, starts with read tools in `gnomcp` and defers MCP tools that broadcast arbitrary transactions. Earmarked
follows that line and adds what a treasury needs. Its hosted MCP server never signs: it checks a request against the
fund's rules (`check_spend`, `get_next_actions`) and hands back a sign link for a person. `gnomcp` reads any realm;
Earmarked's tools know what a fund allows.

When an agent acts on its own, it sits behind two fences. Both are live in Fund #3:

1. **The chain's fence: a session key.** The agent's account granted a gnokey session key
   ([session accounts, #5307](https://github.com/gnolang/gno/pull/5307)) that may only call `optimistic/v6`, expires
   after 30 days and may spend at most 2 GNOT, gas included. The chain checks this before any realm code runs: when
   the session key tried to send 1 ugnot, Onyx refused it with `session not allowed error` (simulated at block
   1,693,242). [The grant](https://rpc.onyx.testnets.gno.land/tx?hash=0xdc0a6bed6d48ebec5c2d019dc43682de4eda56f24cfe2981d503577338865824)
2. **The realm's fence: the agent team.** Inside `optimistic/v6` the agent is an ordinary proposer: 50,000 per
   request, 150,000 per period, its own earmark first and the general pool only above the reserve floor, and a
   30-block window in which a guardian can veto. The session key's proposal went through the same checks, and the
   realm saw the agent's own address.
   [Proposal 4](https://rpc.onyx.testnets.gno.land/tx?hash=0xf06b5f843f18ccca7fe7a454f9afd457fc022773402efb62b3a0df14f9a5ea44) · [The 80,000 refusal](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/agent/80000) · [The veto](https://rpc.onyx.testnets.gno.land/tx?hash=0x816411388a0785409a9aec1ee19c0881d8afa86312999e5fdc6a28229d5eee2f)

A leaked session key can do no more than the agent team allows, and the team's limits do not depend on the agent
behaving.

## With a wallet: five minutes, Adena on Onyx

1. Install [Adena](https://adena.app), switch it to Onyx, and get test GNOT from the
   [faucet](https://faucet.gno.land).
2. Open [Fund #3](https://earmarked.space/treasury?program=3&release=6) and connect Adena. Under **Earmarks**, press
   **Add money** next to Reimbursements and give 0.1 GNOT.
3. Open [Donors](https://earmarked.space/treasury/members?program=3&release=6&by=donors). Your receipt shows what you
   gave, your share of the Reimbursements earmark and what is redeemable now (`0` until the fund closes or an early
   exit opens). Gnoweb shows the same receipt at `treasury/v6:3/donor/<your address>`.
4. Do a keeper's job. Agent proposals 3 and 4 are due, and Emergency #1 is due once its challenge window ends at
   block 1,743,176. Ask your AI to **"Run a keeper round on fund 3"** and sign the
   link it gives you. Whoever settles first gets it. After that, the page shows it as settled.
5. Run a stipend payment on [Fund #6](https://earmarked.space/treasury/teams/stipends?program=6&release=6): press
   **Run payment** on a schedule marked **Payment due**. You are not on the team, yet your wallet may release exactly
   one installment, still under the team's caps and the reserve floor, and the payee then collects it.
6. Or apply for a grant on [Fund #4](https://earmarked.space/treasury/teams/tooling?program=4&release=6):
   **Apply for a grant**, then paste a public link to your proposal (a GitHub issue, gist or HackMD note). The link
   becomes the memo and its fingerprint the evidence, so reviewers open it and the app checks it against the chain
   with no secret code. Your application waits for the committee's review.
7. Or start your own fund: **New fund** inside any fund, or **Create a fund** on the
   [app lobby](https://earmarked.space/treasury), opens a guided setup with templates (hackathon prize pool, hackathon
   team fund, open-source budget, grant program, open micro-grants, AI agent sub-DAO). It creates the fund, adds and sets up every team, and
   opens it with a first deposit in **one Adena signature**: one transaction, all or nothing. Fund #7 was made this
   way ([transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)).

Please earmark for **Reimbursements**. A deposit to the general pool or to Maintenance changes the refusals above
for the judges after you.

## Transactions you can open

**Fund #3, the live fund (7 December 2026).** Full table with every hash:
[`docs/ONYX.md`](docs/ONYX.md#release-6--fund-3--live-showcase-for-judging-gno-ecosystem-q1-earmarked-grant).

| What happened | Transaction |
|---|---|
| Fund created, five teams added and registered from their own realms | [Create](https://rpc.onyx.testnets.gno.land/tx?hash=0x1949cf19aeb1508f205a101f0f812af94b9d98b2fbf91156905f1b3f7d4e8f55) |
| Sponsor put in 800,000. A donor earmarked 400,000 for Reimbursements and 150,000 for the AI agent | [Open](https://rpc.onyx.testnets.gno.land/tx?hash=0x3e99b00eecff05edcdaec9b6b5ae8b466bd41df783cc1fd903bbdf427b0cf2a6) · [Earmark](https://rpc.onyx.testnets.gno.land/tx?hash=0xdd4c37893a8f58243fd48574811182df22806d122ee30c276525794f4a3e5da4) · [Earmark](https://rpc.onyx.testnets.gno.land/tx?hash=0x99a357aab3b48b0d1e662aff91662e773977fe7e168486ff1cfec41544ccc4a4) |
| The AI agent proposed 40,000, a separate keeper settled it after the window, and the payee collected | [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0x2f7c68366f6cf13a04dc284561e0b6a9609adfa0d9ab62885fbc5ae25ce2533f) · [Settle](https://rpc.onyx.testnets.gno.land/tx?hash=0x7ce090be9933d0ff294f0560f3b4cb15e1144658f4c0b00f445a32e4abfd369a) · [Withdraw](https://rpc.onyx.testnets.gno.land/tx?hash=0x0074195e1c4852a4e8bfa1d76fde149cef26716ef3e6eb983c5cfaa467ce5999) |
| The agent's 80,000 proposal was **refused by the chain** with `item cap exceeded` | Simulated at block 1,693,178, never broadcast |
| A guardian vetoed the agent's 45,000 prepayment: "No invoice yet. Resubmit with the invoice." | [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0x7134b911eebea0faa3da4c67517cbef200989b9b7371239a6af581fb597298e8) · [Veto](https://rpc.onyx.testnets.gno.land/tx?hash=0x816411388a0785409a9aec1ee19c0881d8afa86312999e5fdc6a28229d5eee2f) |
| The agent granted a session key limited to `optimistic/v6` and proposed 20,000 with it. The same key was refused a 1 ugnot bank send | [Grant](https://rpc.onyx.testnets.gno.land/tx?hash=0xdc0a6bed6d48ebec5c2d019dc43682de4eda56f24cfe2981d503577338865824) · [Propose](https://rpc.onyx.testnets.gno.land/tx?hash=0xf06b5f843f18ccca7fe7a454f9afd457fc022773402efb62b3a0df14f9a5ea44) |

**Fund #1, the whole life of a fund (7 December 2026).** All 21 checks passed.
[Full table](docs/ONYX.md#release-6--fund-1--settled-earmark-showcase-release-6-settled-earmark-showcase)

| What happened | Transaction |
|---|---|
| A 700,000 Maintenance request was refused, `funds are earmarked for another lane` | Simulated at block 1,693,027 |
| An expense of 250,000 was approved for 200,000 with a reason. The 50,000 went back to the earmark | [Submit](https://rpc.onyx.testnets.gno.land/tx?hash=0xbad14416d2a8a740da87a195658aa7b6d46f221088f922b977d25381111034e4) · [Partial approval](https://rpc.onyx.testnets.gno.land/tx?hash=0xa33389bb9a9668f75b97214fe80ccbd3d8dce99a4897c2d0da9ab468e4aff7eb) · [Withdraw](https://rpc.onyx.testnets.gno.land/tx?hash=0x635ee3a1763012b8357b330a6aac24eecec671b1eed7664ac2eaa0723162b245) |
| A second 80,000 for the same recipient in the same period escalated to Tier 3 and needed two more reviewers | [Submit](https://rpc.onyx.testnets.gno.land/tx?hash=0x2933cc21bdb95dcbb0d3459120029598086951083dfa8d11141996da33593dce) · [Finance](https://rpc.onyx.testnets.gno.land/tx?hash=0x383f92f4dce6b5143e185e6c154c28fb7b8f3e11cf884f65a870be7f5a091845) · [Reviewer](https://rpc.onyx.testnets.gno.land/tx?hash=0xbad45ed4cade2e24c3bec9d65be86f7ef8f6e50236cf4f58f2efa4a773ae6946) · [Reviewer](https://rpc.onyx.testnets.gno.land/tx?hash=0xc876f7da6618a535246d11f1497d08035a32070f9892ade2e15815f06e09b4e2) |
| Maintenance frozen (a request on it was refused, `lane is frozen`), then unfrozen after the timelock | [Freeze](https://rpc.onyx.testnets.gno.land/tx?hash=0x921eb8376142f5f376fdd0179d54a7156bdc4fecac9030546d6a229059ed5036) · [Queue](https://rpc.onyx.testnets.gno.land/tx?hash=0x7ee1ffc10e646c49b2af7da8b7579f76169cbf39921a1e09406b1e2b9afb3ee6) · [Unfreeze](https://rpc.onyx.testnets.gno.land/tx?hash=0x5c0f3eaeeec20a512246602c9ba276ba86c57062a3cdf4abddd874a1e873fb99) |
| A donor sent 50,000 to the Emergency deposit address with a plain bank send. A keeper swept it into the earmark | [Bank send](https://rpc.onyx.testnets.gno.land/tx?hash=0x7eb4ab19b8e4ce7905e0fef307b81768e350bb9ad1a4614501e3f063f9072319) · [Sweep](https://rpc.onyx.testnets.gno.land/tx?hash=0xc1c08a3a7525732cc5de76541d07244f91ff72531f459798c1b8dd564b46b762) |
| Closed. The deposit's 50,000 went back to its refund address, the donor redeemed 100,000 from the Reimbursements earmark, and the sponsor 440,000 from the general pool. 950,000 in, 950,000 out | [Close](https://rpc.onyx.testnets.gno.land/tx?hash=0xb1442897a70a07e98881c81d36453c05c7b2d7c0622a35855a1f910390d2e5fb) · [Finalize](https://rpc.onyx.testnets.gno.land/tx?hash=0x5ed2f2d7d750c0bf9cfa68169134d7cd40dfc90b423b4efdfd60b651b327dd02) · [Return](https://rpc.onyx.testnets.gno.land/tx?hash=0x27894bcbfec9c50b9b91c18b9f1eb49b8d17a144120ec5ed7dc7de4db6281ef7) · [Donor](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ed1716fe5f1d3c0072fe81eed34e5d75d22ab0d45eb49e476d357aa4e7f936) · [Sponsor](https://rpc.onyx.testnets.gno.land/tx?hash=0x720c90b26221d27b6ee8593d17665f18e89e36e73519aa1ec8c5588ca590b395) |

**Fund #7, set up in one signature (8 December 2026).**

| What happened | Transaction |
|---|---|
| From the Hackathon prize pool template: fund created, an open grants committee (2 of 3) and a milestones team (2 of 3) added and configured, and the fund opened with 0.5 GNOT. Six messages in one transaction, so it all happened or none of it did | [Setup](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a) |

**Fund #4, open micro-grants (7 December 2026).**
[Full table](docs/ONYX.md#release-6--fund-4--gnome-tavern-open-micro-grants-pool)

| What happened | Transaction |
|---|---|
| A donor earmarked 200,000 for docs grants by sending it to the docs deposit address. A keeper swept it in | [Bank send](https://rpc.onyx.testnets.gno.land/tx?hash=0x98d753248a5eb40743c00e4c2fd8dcbfdcec8fe9e0689f07de9f981b56de106b) · [Sweep](https://rpc.onyx.testnets.gno.land/tx?hash=0x12250ca1e3505ac9f3e484a7b3c7b2effe2282a0b9346a5c10f48efa1e311de0) |
| An outside applicant asked for 60,000. One reviewer approved 50,000 with a reason, a second approved, and the applicant collected 50,000 | [Apply](https://rpc.onyx.testnets.gno.land/tx?hash=0x0eda0ef8f925ae62066f42268fb2b9a118031674e5ac52347733e347a85d963c) · [Approve in part](https://rpc.onyx.testnets.gno.land/tx?hash=0x26a055fd8e958c7be1db59bf1adcde51e5173a797d96ca77abea9270e7820a2c) · [Approve](https://rpc.onyx.testnets.gno.land/tx?hash=0x865a11e92a03aca8d58f24db3f126893a2cf96419754c28ed2d619818d9f1996) · [Collect](https://rpc.onyx.testnets.gno.land/tx?hash=0xc150feb8d7806ae5806ce1b66c0d267c44f7be618b2165b316e807da68842836) |
| A reviewer applied too. The chain refused their vote on their own application | [Apply](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a64f2c2fabf2c48d730c09b7443d65bb0c8a6d43559735a452679e34897ecd4) · Refused in simulation at block 1,693,431 |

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
npm ci && npm test                    # 277 unit tests for the app and the MCP server
npm run build && npm run test:e2e     # 76 Playwright browser tests
```

## Current limits

- **Deposits wait for a sweep.** Coins sent to a deposit address sit there until someone calls `Sweep`. Anyone may:
  the **Deposit addresses** panel on the fund's **Donors** tab has a **Sweep into fund** button, and the MCP tool
  `prepare_deposit` prepares the call. A plain send alone does not move the money into the fund.
- **Someone has to run due payments.** A stipend payment that comes due stays due until someone calls `PayDue`.
  Anyone may: the team page, the `pay_due` keeper duty over MCP, or the keeper script. Each call pays one
  installment, it must still fit the team's caps and the reserve floor at that moment, and the payee then collects it.
- **Pooled leftovers.** Refund shares are weighted by contribution. While a bucket still holds money, a new deposit
  joins the same pool, so a late donor shares spending that happened before they gave. The app shows the bucket's
  backing and a refund preview before every deposit. Share-priced accounting is planned for the mainnet release.
- **Fund #2 has short holds.** It tells Fund #3's story with 150,000-block holds, which lapse after about a week.
  Fund #3 uses 900,000-block holds so its requests stay open through judging.
- **Testnet only.** Everything runs on Onyx with test GNOT.
- **Names.** Releases 1 to 4 live under `.../shared_budget/...`, the project's first name. The evidence domain is still
  `shared-budget/v1`, because the deployed contracts hash it.

## Before and after the hackathon

Submissions opened on 23 November 2026 and the repository's first commit is from 28 November. Everything was built
during the event, across six releases on Onyx that all stay live: 1 to 4 under `.../shared_budget/...`, 5 and 6
under `.../earmarked/...` ([record](docs/ONYX.md)). Reused: the docs page layout follows the author's earlier
project Pusaka. The landing and footer illustrations were made with an image model.

## After judging

Earmarked is not on mainnet yet. If it wins, the GNOT prize pays for the mainnet deployment, and the first funds
offered there are the ones already proven here: a GovDAO sub-budget funded by a standard GovDAO payment
([`examples/govdao_funding/`](examples/govdao_funding/)), a hackathon prize pool, an open grants program and
contributor stipends. The Onyx releases stay live.

## If something doesn't work

| Problem | What to do |
|---|---|
| "Onyx is temporarily unavailable" | The app reads Onyx directly. Press **Retry**, or use the playground, which needs no network |
| A check page gives a different verdict from this guide | Someone added money to the general pool or to Maintenance since this was written. The fund's page shows the current balance |
| Your AI cannot find the tools | Check that the connector points at `https://earmarked.space/api/mcp`. Some apps need a new chat after adding a connector |
| Adena does not show Onyx | Add the network by hand: chain ID `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443` |
| Anything else | [Open an issue](https://github.com/astrorehan/earmarked/issues) |
