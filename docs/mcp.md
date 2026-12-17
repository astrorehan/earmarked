# Earmarked MCP Server

Earmarked is a multi-policy treasury on Gno.land. It runs on Gno.land mainnet (`gnoland-1`, real GNOT) and on the Onyx
testnet (`onyx-1`, free test GNOT). Every tool takes a `release`: `mainnet`, the default, or `1` to `6` for that
release on Onyx. The release picks the chain for every read, simulation, command and sign link.

Connect any MCP client (Claude, ChatGPT, Gemini, Cursor, VS Code, or Claude Code) to read funds, check authority and limits, verify receipts and payouts, and prepare unsigned calls. On-chain contracts enforce every role, cap, and conflict rule regardless of what the assistant asks.

## Transports

One shared tool registry powers two MCP transports:

1. **Remote HTTP (reads + unsigned prepare tools):** `https://earmarked.space/api/mcp`
   - Stateless Streamable HTTP with CORS enabled for web and desktop MCP clients.
   - No local install and no keys required.
   - Exposes all read tools, all unsigned `prepare_*` tools, prompts, and resources.
   - Never holds keys, never signs, and never broadcasts (`sign_and_broadcast` is never registered on HTTP).
2. **Local stdio (reads + unsigned prepare tools + optional bounded signer):** `npm run mcp`
   - Runs locally over stdio (`tsx mcp/server.ts`).
   - Exposes the same read tools, `prepare_*` tools, prompts, and resources.
   - Optionally exposes `sign_and_broadcast` when `EARMARKED_AGENT_KEY` is set (and supports gnokey session keys via `EARMARKED_AGENT_MASTER`).

## Sign link flow

In chat apps the assistant never holds keys. Every `prepare_*` tool that builds a transaction on mainnet or on release 6 or 5 returns:

- the target realm, method, and argument list;
- a `gnokey maketx call` command and a gnoweb `$help` txlink URL;
- a `signUrl` pointing to Earmarked's `/sign` page (for example, `https://earmarked.space/sign?release=mainnet&realm=...&func=...`), plus one summary line telling the person to open it to review and sign with Adena. The sign page names the chain and asks Adena to switch to it. GRC20 deposits (`OpenToken` / `FundToken`) need a token approval first, so they come with the `gnokey` command and txlink but no `signUrl`.

`prepare_evidence` builds no transaction: it hashes receipt text with a nonce into the `proofDigest` a request carries.

The `/sign` page validates every parameter against the Earmarked realms of mainnet and releases 5 and 6 (`treasury`, `maintenance`, `reimbursements`, `optimistic`, `escalation`, plus `deposit`, `openGrants` and `stipends` on mainnet and release 6) and rebuilds the human-readable summary directly from the call before Adena signs it.

Base URL order for `signUrl`:

1. `EARMARKED_SITE_URL` environment variable when set.
2. In HTTP mode, the request origin when its hostname is `localhost` or `127.0.0.1` (for local development).
3. `https://earmarked.space`.

## Quick setup

### Remote (Claude Code)

```bash
claude mcp add --transport http earmarked https://earmarked.space/api/mcp
```

For Claude custom connectors, ChatGPT developer mode/apps, Cursor, or VS Code, point the MCP client at `https://earmarked.space/api/mcp`.

### Local stdio (Claude Desktop)

Add this entry to `claude_desktop_config.json` for read tools plus unsigned transaction preparation:

```json
{
  "mcpServers": {
    "earmarked": {
      "command": "npm",
      "args": ["--prefix", "/path/to/earmarked", "run", "--silent", "mcp"]
    }
  }
}
```

To enable bounded local signing (`sign_and_broadcast`), point `EARMARKED_AGENT_KEY` at a local `gnokey` key and `EARMARKED_AGENT_PASSWORD_FILE` at a file containing its password:

```json
{
  "mcpServers": {
    "earmarked": {
      "command": "npm",
      "args": ["--prefix", "/path/to/earmarked", "run", "--silent", "mcp"],
      "env": {
        "EARMARKED_AGENT_KEY": "earmarked-agent",
        "EARMARKED_AGENT_PASSWORD_FILE": "/path/to/earmarked-agent.pass"
      }
    }
  }
}
```

Optional environment variables:

- `EARMARKED_AGENT_MASTER`: master key name or `g1` address when `EARMARKED_AGENT_KEY` is a gnokey session key; passes `-master <master>` to `gnokey`.
- `EARMARKED_SITE_URL`: override the base URL used in `signUrl` links.
- `EARMARKED_GNOKEY_BIN`: custom path to the `gnokey` binary (default: `gnokey`).
- `EARMARKED_GNOKEY_HOME`: optional `-home` directory for `gnokey`.

### Run a keeper

Keepers run the permissionless upkeep a fund needs. On mainnet and releases 5 and 6, a ready limit change keeps its team paused until someone executes it.

Run the local keeper CLI (`mcp/keeper.ts`, logic in `lib/mcp/keeper.ts`). `--release` defaults to Gno.land mainnet (`mainnet`). `--broadcast` refuses to start without an explicit `--release`, so a keeper you leave running never follows a changed default to another chain, and the keeper prints its chain when it starts:

```bash
npm run keeper -- --fund 1                      # mainnet Fund #1: sign links for its due duties
npm run keeper -- --fund 3                      # mainnet Fund #3 always has a stipend payment due or coming up
npm run keeper -- --fund 1 --fund 3 --release mainnet --broadcast --watch 60
npm run keeper -- --fund 6 --release 6          # the same stipends on the Onyx testnet (Fund #6)
```

If you ran a broadcasting keeper before mainnet became the default, it now stops at startup until you add `--release 6` (to stay on Onyx) or `--release mainnet`.

It reads due duties with the same code as `get_next_actions` and keeps only permissionless calls (`who === "anyone"`): expire overdue holds, settle optimistic proposals, resolve `maintenance`, `escalation`, and `open_grants` deadlocks, run stipend payments whose block has arrived (`pay_due`, one installment per call), execute queued changes, and finalize funds whose issuance has closed. It reads every page of each team's requests, so a fund with a long history still gets its newest items looked after. A repeated fund ID is read once, and a queued escalation limit change left by a previous sponsor is skipped, because only the current sponsor can cancel it.

- **No key set:** prints a `/sign` link (mainnet and releases 5 and 6) or a gnoweb `$help` link (older releases) for each due duty.
- **With `EARMARKED_AGENT_KEY` and `EARMARKED_AGENT_PASSWORD_FILE` set** (plus optional `EARMARKED_AGENT_MASTER`, `EARMARKED_GNOKEY_BIN`, and `EARMARKED_GNOKEY_HOME`): simulates each call locally with `gnokey`. Setting the key without the password file stops the keeper at startup.
- **With `--broadcast`:** broadcasts calls that pass simulation.
- **With `--watch <seconds>`** (at least `10`): repeats every `N` seconds and skips calls it sent in the previous round while blocks catch up.

## Tools, prompts, and resources

Every fund tool accepts an optional `release` parameter (`"1"`–`"6"`, defaulting to the app's `CURRENT_RELEASE`, currently `"6"`) and returns both a short plain-English summary and structured JSON. All token amounts are raw integer asset units (`1 GNOT = 1,000,000 ugnot`).

### Read tools (remote HTTP and local stdio)

| Tool | Purpose |
| --- | --- |
| `list_funds` | List funds newest first with status, sponsor, asset, and balances. Tags the project's showcase funds and flags funds someone else created. |
| `get_fund` | Read balances, teams with caps and usage, policy roles, pending governance, and (mainnet and releases 5 and 6) general/earmark buckets and freeze/retire flags. |
| `check_spend` | Check if a team can spend an amount: allowed, largest amount that fits, and binding limit (`item_cap`, `period_cap`, `reserve_floor`, `shared_balance`, `earmarked_elsewhere`, `lane_frozen`, `lane_retired`, `exit_window`). |
| `list_requests` | List a team's requests with status or reviewer filters (`all`, `pending`, `review`, `expiring`, `claimable`, `mine`, `paid`, `closed`). |
| `get_request` | Read one request's status, recipient, amount, deadline, memo, evidence commitment, and policy details (votes, challenge window, escalation tier and exposure, open grants applicant, partial approval). |
| `get_activity` | Read recent indexed on-chain events for a fund, one page at a time (the summary gives the cursor for older events). Item events that name only the payee report that address as `recipient`. |
| `verify_payout` | Decode a transaction hash into bank or GRC20 transfers, `Withdrawn`/`Redeemed` events, status, and block height. |
| `verify_evidence` | Recompute the salted SHA-256 proof digest (`nonce \|\| file bytes`) and `shared-budget/v1` commitment and compare against on-chain state. Pass a receipt file as `fileBase64`, or the exact text given to `prepare_evidence` as `content`. |
| `get_donor_receipt` | Mainnet and releases 5 and 6. Read a donor's general and earmarked stakes, pro-rata shares, estimates, and redemptions. |
| `get_deposit_address` | Mainnet and release 6. Derive and inspect a plain-transfer deposit address (`fund`, optional `earmark`, `refundTo`) for a native-coin fund, with its waiting balance, sweep state, live stake, and `gnokey maketx send` command (0.01 GNOT fee). It answers only when the fund and its deposit state read back from the chain, and gives no send command for a bucket that would refund the coins, because coins sent for a fund that does not exist can never be swept or returned. |
| `get_authority` | Explain what an address can and cannot do in a fund right now: roles per team, spend allowances, pending reviews, claimable payouts, redeemable refunds, and contract-enforced limits. |
| `get_next_actions` | List what needs doing now with timing in blocks and prepared unsigned calls (`signUrl` on mainnet and releases 5 and 6). Without `address`, returns only due permissionless keeper duties and counts waiting on each role. |
| `draft_govdao_funding` | Mainnet and release 6. Compute the deposit address (`fund`, optional `earmark`) whose refund address is Gno.land's GovDAO treasury (`gno.land/r/gov/dao/treasury/v0`) and return a ready GovDAO proposal script that pays `amount` into it, with the `gnokey maketx run` commands. The release decides the chain of every output (mainnet by default); a `network` that contradicts it is refused. If the fund closes or the team retires, unspent coins go back to GovDAO, not to whoever proposed it. |

### Prepare tools (remote HTTP and local stdio; unsigned only)

All `prepare_*` tools are non-destructive and never sign or broadcast. Before preparing, they read the fund's chain (except `prepare_evidence` and `prepare_register_token`, which check their input locally) and refuse a call that would fail on-chain, with the reason and the next step: a request over a team's limits, an open grant from an address that already has one open on that team, a withdrawal of a claim that is not approved or already paid, a redeem from a bucket that is not redeemable, a deposit sweep when no coins are waiting, a review the caller is not allowed to cast, or a keeper duty that is not due yet.

| Tool | Purpose |
| --- | --- |
| `prepare_create_fund` | Mainnet and release 6. Turn a template (`hackathon-prize-pool`, `hackathon-team`, `oss-project-budget`, `gno-grant-program`, `open-micro-grants`, `sub-dao-ai-agent`) plus overrides in days and GNOT (title, reserve floor, period, intake window, 1 to 8 teams of any kind with their people and caps, optional opening deposit) into one atomic batch: create the fund, add its teams, configure every role, and open it, with one Adena signature through `signUrl` (plus per-message `gnokey` commands, which are separate transactions and not atomic). Amounts here are human units: `"0.1"` is 0.1 GNOT. On mainnet an omitted opening deposit attaches nothing, so real GNOT moves only when you name an amount. The plan is validated as a whole (addresses, caps, quorums, timing) before any call is built. |
| `prepare_fund` | Prepare `Open` / `Fund` with optional release 5/6 `earmark` and `signUrl`, or `OpenToken` / `FundToken` for GRC20 funds (`gnokey` command and txlink only). |
| `prepare_submit_request` | Prepare a request for `maintenance`, `reimbursements`, `optimistic`, or release 5/6 `escalation`, with `signUrl`. For open grants, use `prepare_apply_open_grant`. |
| `prepare_apply_open_grant` | Mainnet and release 6. Prepare `open_grants.Apply` (`fund`, `team`, `amount`, `holdBlocks`, and either a public `link` or a `proofDigest`, optional `memo`) with `signUrl`; the caller becomes both applicant and payee. With `link`, the link is the memo and its fingerprint the evidence, so reviewers check it with no secret. |
| `prepare_stipend` | Mainnet and release 6. Prepare a `stipends/v6` call with `signUrl`: `propose` (an approver sets `recipient`, `amountPerPayment`, `everyBlocks`, `payments`, optional `memo`), `approve` / `reject` (another approver votes on a pending `schedule`), or `stop` (an approver or the treasurer halts a `schedule`, with a `reason`). Due payments are a keeper duty: `prepare_keeper` with `pay_due`. |
| `prepare_review` | Prepare `approve`, `reject`, `approve_partial` (mainnet and releases 5 and 6: `reimbursements` and `escalation`; mainnet and release 6: `open_grants`), `veto`, or `settle`, with `signUrl`. |
| `prepare_withdraw` | Prepare `Withdraw` for an approved claim (or legacy v1–v4 `refund/0`), with `signUrl`. |
| `prepare_redeem` | Mainnet and releases 5 and 6. Prepare `Redeem` for a donor's pro-rata refund from the general fund or an earmarked team bucket, with `signUrl`. |
| `prepare_deposit` | Mainnet and release 6. Prepare `deposit/v6` calls (`action`: `sweep`, `return`, or `rescue` with `denom`) for a deposit address (`fund`, optional `earmark`, `refundTo`), with `signUrl`. Anyone may call `sweep`, `rescue`, and `return` after close or retirement; during an active team's exit window, only `refundTo` may call `return`. |
| `prepare_register_token` | Mainnet and release 6. Prepare `treasury.RegisterFromRegistry(regKey)` to bind a token listed in `gno.land/r/nt/grc20reg/v0` under its canonical key (`t` plus 24 hex characters, returned by the call); a fund then names the token as asset `grc20:<key>`. Comes with `signUrl`. Anyone may call; idempotent. |
| `prepare_keeper` | Check on-chain state that a keeper duty (`expire`, `settle`, `resolve_deadlock`, `execute_caps`, `execute_unfreeze`, `execute_add_policy`, `execute_reserve_floor`, `execute_limits`, `finalize_close`, or `pay_due` with `team` and `schedule` for a stipend payment whose block has arrived) is due now, refuse with a plain reason if not due, and prepare the unsigned call with `signUrl`. Executing a ready cap change (`execute_caps`) also unpauses that team so it can accept new holds and earmarked deposits again. |
| `prepare_evidence` | Pure local helper. Hash text evidence (such as a decision record, application text, or receipt transcript) with a 32-byte nonce into the exact salted SHA-256 `proofDigest` verified by `verify_evidence`. |

### Local bounded signer (local stdio only)

| Tool | Purpose |
| --- | --- |
| `sign_and_broadcast` | Registered only in local stdio mode when `EARMARKED_AGENT_KEY` is set. Always runs `-simulate only` first; broadcasts only when simulation passes and `confirm: true`. |

#### Session-key setup

Instead of handing the agent its master key, grant a separate `gnokey` session key that can only call one Earmarked realm, with a spend limit and expiry:

```bash
gnokey maketx session create \
  -remote https://rpc.gno.land:443 \
  -chainid gnoland-1 \
  -pubkey <session-pubkey> \
  -allow-paths vm/exec:gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6 \
  -expires-at 30d \
  -spend-limit 2000000ugnot \
  -gas-fee 1000000ugnot -gas-wanted 2000000 -broadcast=true \
  <master-key>
```

Then point the local stdio server (or keeper) at the session key and its master:

```json
{
  "env": {
    "EARMARKED_AGENT_KEY": "earmarked-agent-session",
    "EARMARKED_AGENT_MASTER": "earmarked-agent",
    "EARMARKED_AGENT_PASSWORD_FILE": "/path/to/earmarked-agent-session.pass"
  }
}
```

(For the Onyx testnet use `-remote https://rpc.onyx.testnets.gno.land -chainid onyx-1`.) When `EARMARKED_AGENT_MASTER` is set (key name or `g1` address), `sign_and_broadcast` adds `-master <master>` to `gnokey maketx call`, on the chain of the call's `release`. The realm sees the master address as the caller, while the chain rejects any transaction outside the session's `-allow-paths`, `-spend-limit`, or `-expires-at`. On mainnet, that session key was refused a `1ugnot` bank send (`session not allowed error`, block 2,338,849) and then proposed agent item #4 (`20,000 ugnot`) on Fund #1 (block 2,338,852; see `agent_session` in [mainnet.json](evidence/mainnet.json)). On Onyx it did the same on release 6 Fund #3 (blocks 1,693,242 and 1,693,244; [release-6.json](evidence/release-6.json)).

### Prompts (remote HTTP and local stdio)

- `treasurer_report`: Period summary of a fund (balances, earmarks, caps, pending items, governance).
- `can_we_afford`: Check whether a team can afford a requested spend and explain any binding limit.
- `audit_fund`: Walk paid and claimable requests, verify payouts and evidence, flag splitting/clustering/conflict patterns, and separate "Verified on-chain" from "Needs a human check".
- `agent_spend`: Safe requester workflow (`get_authority` + `check_spend` → `prepare_evidence` → `prepare_submit_request` → `signUrl` or simulated `sign_and_broadcast`).
- `keeper_round`: Call `get_next_actions` without an address, then prepare each due permissionless keeper duty with `prepare_keeper`.

### Resources (remote HTTP and local stdio)

- `earmarked://fund/{release}/{id}`: Live JSON snapshot of a fund.

## Example prompts

On Gno.land mainnet (`release: "mainnet"`, the default), **Fund #1** is the live fund for judging (5 teams, including
the AI `agent` team), **Fund #2** is the Gnome Tavern Open Micro-Grants Pool (`docs` and `tooling` on `open_grants/v6`),
**Fund #3** pays contributor stipends on `stipends/v6`, **Fund #4** is the settled showcase (with a plain-transfer
deposit address) and **Fund #5** returned its unspent share to the GovDAO treasury. The same release on Onyx
(`release: "6"`) has the live **Fund #3**, open grants **Fund #4**, stipends **Fund #6** and **Fund #7**, which was
created, given two configured teams and opened in one signed transaction (the setup wizard's batch). Release 5 stays live
on Onyx as a fallback.

1. **Affordability check:** "Can the `reimbursements` team in Fund #1 afford 300,000 ugnot right now? If not, tell me the largest amount that fits and why."
2. **Authority and to-do check:** "What can `g1...` do in Fund #1 right now, and what actions are waiting on it?"
3. **Prepare a spend with a decision record:** "Check if `agent` in Fund #1 can spend 40,000 ugnot to `g1...` for the Q2 CI runner bill. If allowed, create a decision record digest with `prepare_evidence`, prepare the request, and give me the Adena sign link."
4. **Apply for an open micro-grant:** "Check whether `tooling` in Fund #2 can cover 50,000 ugnot right now. If so, call `prepare_apply_open_grant` with my public proposal link `https://github.com/...` and give me the Adena sign link."
5. **Plain-transfer deposit address:** "Get the deposit address for earmarking to `docs` in Fund #2 with refunds going to `g1...`. Show the waiting balance and, if coins are waiting, prepare the `sweep` call."
6. **Receipt check before voting:** "Verify this base64 receipt and nonce against Fund #1, team `maintenance`, item #1. Tell me whether the SHA-256 commitment matches before preparing my approval."
7. **Keeper round:** "Run a keeper round on Fund #1 and give me sign links for every expired hold, ready settle, deadlock, or elapsed timelock."
8. **Stipend payment:** "Is a stipend payment due in Fund #3? If so, prepare it and give me the sign link."
9. **Fund audit:** "Audit Fund #4. Verify payouts on-chain and flag any split requests, repeated recipients, or end-of-period clusters for human review."
10. **On the testnet:** "Run the same affordability check on Fund #3 on release 6 (the Onyx testnet)."

## Safety model

- **Remote endpoint never signs or broadcasts.** `app/api/mcp/route.ts` exposes read tools and unsigned `prepare_*` tools only. `sign_and_broadcast` is never registered on HTTP.
- **People sign in Adena via `/sign`.** Prepared mainnet, release 5 and release 6 calls return a `signUrl` whose arguments are validated and rebuilt into a plain-English summary on Earmarked before signing.
- **Explicit two-step local signing.** When `EARMARKED_AGENT_KEY` and `EARMARKED_AGENT_PASSWORD_FILE` are configured locally, `sign_and_broadcast`:
  - Calls only the realms of a deployed Earmarked release (`treasury`, every team realm including `open_grants` and `stipends`, and `deposit`). Any other realm path is refused before `gnokey` runs.
  - Invokes `gnokey` with an explicit argument array (`shell: false`), never a shell string.
  - Passes the password only over stdin and redacts it from all returned output.
  - Supports gnokey session keys via `EARMARKED_AGENT_MASTER` (`-master`), letting the chain enforce `-allow-paths`, `-spend-limit`, and `-expires-at` independently of the local process.
  - Always simulates first (`-broadcast=true -simulate only`).
  - Broadcasts only if simulation exits 0 **and** the tool call sets `confirm: true`.
- **On-chain enforcement is final.** The Gno.land realms enforce every limit independently:
  - Per-item caps, per-period caps, shared balance limits, and the protected reserve floor.
  - Earmarked buckets that other teams cannot touch, instant lane freezes, irreversible retirement, and cap-change exit windows that pause new holds and earmarked deposits on that team until executed or canceled (mainnet and releases 5 and 6).
  - Quorum voting, self-approval bans, finance officer conflict checks, escalation tiers with anti-splitting exposure, optimistic guardian vetoes, open grants anti-spam and self-review bans, and deposit address routing that moves coins only into the named bucket or back to `refundTo`.
