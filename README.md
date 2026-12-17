> **Judging Earmarked?** Start with [JUDGE.md](JUDGE.md), a three-minute read: the two-minute judge path, the
> transactions you can open, what the chain refuses, and what was built during the Gnome Tavern Hackathon.

# Earmarked

**One shared treasury on Gno.land where every team spends under its own rules.** Maintainers, a finance officer, an
operations lead and an on-call responder all draw from the same fund, each with their own approval rule and limits.
Donors can earmark money for one team. The chain refuses any request that would take someone else's earmark or dig
into the protected reserve. When the fund closes, every donor gets back the same share of what is left.

Your AI assistant can read the fund, check a payment and prepare the transaction. Only a person signs, and the chain
enforces every limit either way.

Earmarked is built for the treasury rules in the draft Gno.land Constitution: money given for one purpose stays
with that purpose, spending is reviewed before and after, a team's funds can be frozen or returned, and nobody
reviews their own request. [JUDGE.md](JUDGE.md#built-for-the-treasury-rules-in-the-draft-gnoland-constitution) maps
each rule to the code.

Built for the [Gnome Tavern Hackathon](https://dorahacks.io/hackathon/gnome-tavern/detail) (23 November to
18 December 2026). **Live on Gno.land mainnet** (`gnoland-1`) with real GNOT, and on the Onyx testnet (`onyx-1`) for
practice with free test GNOT. The app opens mainnet by default; the lobby's **Mainnet / Testnet** switch shows the other.

| | |
|---|---|
| **Web app** | https://earmarked.space |
| **Judge path** (two minutes, no wallet) | https://earmarked.space/treasury/playground?story=release5 |
| **Live fund on mainnet** (Fund #1, open for requests) | [In the app](https://earmarked.space/treasury?program=1&release=mainnet) · [In gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1) |
| **Open micro-grants on mainnet** (Fund #2, anyone can apply) | [In the app](https://earmarked.space/treasury?program=2&release=mainnet) · [Grant teams in gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:2) |
| **Recurring stipends on mainnet** (Fund #3, a payment comes due every six hours) | [In the app](https://earmarked.space/treasury/teams/stipends?program=3&release=mainnet) · [Schedules in gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:3/stipends) |
| **Settled fund on mainnet** (Fund #4, closed and paid back pro rata) | [In the app](https://earmarked.space/treasury?program=4&release=mainnet) · [In gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:4) |
| **GovDAO return on mainnet** (Fund #5, the unspent share went back to the real GovDAO treasury) | [In the app](https://earmarked.space/treasury?program=5&release=mainnet) · [In gnoweb](https://gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:5) |
| **The same release on the Onyx testnet** | [Live Fund #3](https://earmarked.space/treasury?program=3&release=6) · [Fund #7, set up in one signature](https://earmarked.space/treasury?program=7&release=6) ([the transaction](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a)) · [Release 5 Fund #3](https://earmarked.space/treasury?program=3&release=5) |
| **Connect your AI** (Claude, ChatGPT, Gemini, Cursor, VS Code, Claude Code) | https://earmarked.space/ai · MCP endpoint `https://earmarked.space/api/mcp` |
| **Documentation website** | https://docs.earmarked.space |
| **Guide for judges** | [JUDGE.md](JUDGE.md) |
| **Demo video** | [One Treasury, Different Spending Rules](https://youtu.be/ngIifWu1V_g) (YouTube) |
| **On-chain record** | [`docs/MAINNET.md`](docs/MAINNET.md) for mainnet and [`docs/ONYX.md`](docs/ONYX.md) for Onyx: every deployment and transaction, with hashes |
| **Main realm path** (the same on mainnet and Onyx) | `gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6` |

## Who it's for

Earmarked is for money that more than one person puts in and more than one person spends.

| Situation | What it does | Start |
|---|---|---|
| **Running a hackathon?** | Open applications for initial awards and judge-reviewed month 3 and month 6 milestones, with per-team sponsor earmarks and pro-rata leftovers ([testnet Fund #7](https://earmarked.space/treasury?program=7&release=6) was set up from this template in one signature). | [Start from the hackathon template](https://earmarked.space/treasury?setup=hackathon-prize-pool) |
| **Building as a team?** | One team fund instead of one teammate's wallet: a second teammate approves every expense, two teammates approve each prize split, and leftovers return at close. | [Start a team fund](https://earmarked.space/treasury?setup=hackathon-team) |
| **Maintaining open source?** | Two of three maintainers approve each milestone payout, and maintainer stipends are approved once then paid every period. | [Start an open-source budget](https://earmarked.space/treasury?setup=oss-project-budget) |
| **Running a DAO or a grant program?** | Fund it straight from the GovDAO treasury, let anyone on Gno.land apply while a committee decides, and give an AI agent its own capped team that a guardian can veto. | [Start a grant program](https://earmarked.space/treasury?setup=gno-grant-program) |

## Why

A DAO, an open-source project or a grant program usually has one pot of money and several groups that spend it.
Today they choose between two bad options. One multisig votes on every payment, so a small infrastructure bill
waits in the same queue as a large milestone grant. Or the money is split into separate escrows, and one team runs
dry while another sits on cash it cannot share.

Donors have it worse. Someone who gives for infrastructure has no way to make sure it is spent on infrastructure, and
when the program ends, whatever is left goes to whoever holds the keys.

Earmarked keeps one balance and gives each team its own rule. A donor's earmark can only be spent by the team it was
given to. Leftovers go back to the people who gave them.

## How it works

1. **Set up a fund.** A sponsor, a person or a DAO realm, creates the fund, sets a reserve floor that routine
   spending cannot touch, and adds up to eight teams. Each team is its own Gno realm with its own approval rule
   and caps. In the app, **Create a fund** starts from a template (hackathon prize pool, hackathon team fund,
   open-source project budget, Gno grant program, open micro-grants pool, sub-DAO with an AI agent) and does all of this in **one Adena signature**: one
   transaction, all or nothing.
2. **Fund it.** Anyone can add to the general pool or earmark money for one team. A wallet or DAO that can only
   send coins uses a deposit address: a plain bank send to it becomes an earmark once anyone sweeps it in.
3. **Spend under each team's rule.** A request reserves the money at once, from the team's earmark first and then
   the general pool. The team's rule decides who approves it:
   - **Maintenance:** two of three reviewers.
   - **Reimbursements:** a finance officer who can be neither the submitter nor the recipient.
   - **Operations:** a three-tier approval matrix. Splitting one payment into small ones still triggers the higher tier.
   - **Emergency** and an **AI agent** team: pay after a challenge window unless a guardian vetoes.
   - **Open grants:** anyone applies, paid to their own address. A committee decides by quorum, and nobody reviews
     their own application.
   - **Stipends:** recurring payment schedules approved by quorum (nobody votes on their own stipend). Once due,
     anyone can run `PayDue` to release one installment at a time.

   Approvers can approve less than asked, with a note.
4. **The chain says no.** It refuses, before anything moves, any request that would:
   - use another team's earmark
   - dig into the reserve floor
   - exceed a cap

   The sponsor can freeze a team instantly. Unfreezing waits out a timelock.
5. **Close and give back.** At close, each donor redeems the same percentage of what is left in each bucket they
   funded, and a deposit address forwards its share to its refund address. Approved payments stay collectable
   forever.

**Navigate a fund.** Open **Teams** for the full list, or use the arrow beside it to jump to a team. The gear
beside the fund name opens **Settings**. Click the fund name to switch funds or start **Create a fund** from a
template. **For me** counts work waiting specifically for your connected wallet, not tasks anyone can perform.

**[Guided demo](https://earmarked.space/treasury/playground)** lets you run a community fund at your own pace,
without a wallet. Follow Nora’s donation, predict whether Maintenance can spend it, try different amounts and
pay a hosting bill. Close the fund to see what each person gets back. **Advanced** opens the full judge
walkthrough. **Free play** lets you practice different roles on a separate fund. The sidebar takes you back
to the fund you came from.

**Explore the Treasury Map.** Open a fund and choose **Treasury Map** below **Overview**. Select a team to check
a payment without signing, or double-click it to focus on its connections. **Governance** shows who can act;
**Money flow** separates contributions, unpaid requests and payouts. The map uses recent requests and the first
page of each donor list. Open **Transactions** for the full history.

**From the GovDAO treasury.** Gno.land's GovDAO treasury (`gno.land/r/gov/dao/treasury/v0`, live on
[mainnet](https://gno.land/r/gov/dao/treasury/v0) and [Onyx](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0)) can
only send flat payments. Sending a GovDAO payment to an Earmarked deposit address whose refund address is the GovDAO
treasury (`g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`) turns it into a purpose-bound earmark whose unused share returns
to GovDAO at close. On mainnet, [Fund #5](docs/MAINNET.md#what-each-fund-did) did exactly that with real GNOT: 200,000
ugnot in, 50,000 spent under dual control, and the unspent 150,000 back in the mainnet GovDAO treasury at close. Only
GovDAO members can vote to send GovDAO money, so the chain proves the return leg, and
[`examples/govdao_funding/`](examples/govdao_funding/) holds the proposal script and its end-to-end test.

**With your AI.** Add the MCP endpoint to the assistant you already use. It can read funds and requests, check
whether a payment fits, list what needs your attention, and prepare a transaction. Every prepared transaction comes
with a **sign link**: Earmarked rebuilds a plain-English summary from the transaction itself, and you sign in Adena.
The hosted server never holds a key. With the local server, an agent can be a team member behind two fences: a
gnokey session key that the chain limits to one realm, a spend limit and an expiry, and the team's own caps and
guardian veto. In the live fund, the `agent` team does exactly that, and it records why it acted.

**Without opening the app.** **Follow this fund** gives an Atom feed of a fund's activity, or of what waits on one
address, for any feed reader or chat integration. A fund's **Transactions** page exports its full on-chain history
to CSV for the books.

## Built on Gno

| Package | Path under `gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/` | What it does |
|---|---|---|
| [`budget`](contracts/budget/budget.gno) | `p/.../budget/v4` | Pure package: the five-state ledger, checked `int64` and 128-bit `MulDiv` math, the spending check, evidence commitments and the SVG bars. Any realm can import it |
| [`treasury`](contracts/treasury/treasury.gno) | `r/.../treasury/v6` | Holds the money (`ugnot`, bank denoms or GRC20 tokens, including ones listed in `grc20reg`) in general and per-team earmark buckets. Freeze and retire teams, timelocked limit changes, pro-rata `Redeem`, `PruneClosed`. Render pages for every fund, team, earmark, donor receipt and spending check |
| [`maintenance`](contracts/maintenance/maintenance.gno) | `r/.../maintenance/v6` | M-of-N milestone review with deadlock release |
| [`reimbursements`](contracts/reimbursements/reimbursements.gno) | `r/.../reimbursements/v6` | Dual-control expenses with partial approval |
| [`escalation`](contracts/escalation/escalation.gno) | `r/.../escalation/v6` | Three-tier approval matrix with anti-splitting |
| [`optimistic`](contracts/optimistic/optimistic.gno) | `r/.../optimistic/v6` | Challenge window, guardian veto and permissionless settlement. Used by the emergency and AI agent teams |
| [`open_grants`](contracts/open_grants/open_grants.gno) | `r/.../open_grants/v6` | Anyone applies for a micro-grant; a reviewer committee decides by quorum, can grant less with a reason, and never reviews its own application |
| [`stipends`](contracts/stipends/stipends.gno) | `r/.../stipends/v6` | Recurring payments (contributor stipends, monthly bills): approvers approve schedules by quorum with no self-approval, and anyone runs `PayDue` as each installment comes due |
| [`deposit`](contracts/deposit/deposit.gno) | `r/.../deposit/v6` | Deposit addresses (`cur.Sub()`): a plain bank send becomes a contribution to one bucket, and the address's share goes back to its refund address at close |
| [`custom_policy`](examples/custom_policy/custom_policy.gno) | `r/.../custom_policy/v6` | A minimal third-party team rule that plugs into the treasury |
| [`dao_sponsor`](examples/dao_sponsor/dao_sponsor.gno) | `r/.../dao_sponsor/v6` | A DAO realm that sponsors and runs a fund |

Each team realm registers with the treasury through `cross(cur)`, and the treasury checks the calling realm on every
reserve and decision. A new rule is a new realm, with no change to the treasury. Every change to the ledger ends with a
conservation check: funded = available + reserved + claimable + paid, for every bucket and their total. The deployed
files match this repository byte for byte: `node scripts/verify-release-hashes.mjs --mainnet --onyx` reads each one
back from both chains with `vm/qfile`. The treasury, policy, stipends and deposit code on mainnet is byte-identical
to Onyx release 6; only `budget/v4`'s `presentation.gno` changed to pass mainnet's type check (renaming `cap` to
`limit`, hoisting two named segment types and adding an SVG text helper), affecting only how the budget bar is drawn ([why](docs/MAINNET.md#the-packages)).

More: [architecture](docs/architecture.md) · [MCP server](docs/mcp.md) · [mainnet record](docs/MAINNET.md) ·
[Onyx record](docs/ONYX.md)

## What is where

| Folder | What |
|---|---|
| [`contracts/`](contracts/) | The Gno package and realms above, with their tests |
| [`examples/`](examples/) | The custom team rule and the DAO sponsor |
| [`app/`](app/), [`components/`](components/), [`lib/`](lib/) | The web app (Next.js): landing, treasury workspace, playground, `/sign`, `/ai`, docs, and the remote MCP endpoint at `app/api/mcp` |
| [`mcp/`](mcp/) | The local MCP server (stdio) and the keeper that runs due permissionless duties |
| [`scripts/`](scripts/) | Deployment and showcase runner (mainnet and Onyx), release hash checks, Gno test runner |
| [`tests/`](tests/) | Unit tests, Playwright browser tests and Go chain tests |
| [`docs/`](docs/) | Architecture, MCP guide, the mainnet and Onyx records and their evidence JSON |

## Run it

Contracts need [Gno v1.8.0](https://github.com/gnolang/gno/releases/tag/v1.8.0) and Python 3.11+:

```sh
gno -C contracts lint ./...
gno -C contracts test -v ./...           # 48 tests for the package and the eight realms
python3 scripts/test-gno.py "$GNOROOT"   # seeded ledger checks and transaction costs
python3 -B test_local.py "$GNOROOT"      # boots an in-memory node and runs signed release 6 transactions
```

The web app and MCP server need Node.js 20.9+:

```sh
npm ci
npm run typecheck && npm test   # unit tests
npm run build && npm run test:e2e
npm run dev                     # http://localhost:3000
npm run mcp                     # local stdio MCP server, see docs/mcp.md
npm run keeper -- --fund 3                # sign links for due duties on mainnet (expire, settle, stipend payments, queued changes, close)
npm run keeper -- --fund 6 --release 6    # the same on the Onyx testnet
```

The server reads the public Gno.land mainnet and Onyx nodes and their indexers. Set `MAINNET_RPC_URL`,
`MAINNET_INDEXER_URL`, `ONYX_RPC_URL` and `ONYX_INDEXER_URL` to use your own.

To deploy and run the showcases, see [`scripts/README-onyx-release6.md`](scripts/README-onyx-release6.md); the same
script ran them on mainnet.

## Before and after the hackathon

The repository's first commit is dated **28 November 2026**, five days after submissions opened. Everything here
was built during the event, across six releases on Onyx: releases 1 to 4 under `.../shared_budget/...`, the
project's first name, and releases 5 and 6 under `.../earmarked/...`. All six stay live. [`docs/ONYX.md`](docs/ONYX.md)
records each one. Release 6 went to Gno.land mainnet on 16 December 2026 and its five showcase funds on 17 December;
[`docs/MAINNET.md`](docs/MAINNET.md) records every transaction.

Reused: the layout of the docs page follows the author's earlier project Pusaka. The landing and footer illustrations
were made with an image model.

## License

[MIT](LICENSE)
