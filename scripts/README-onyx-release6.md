# Earmarked release 6 on Onyx

`scripts/onyx_release6.py` deploys release 6 to Onyx (`onyx-1`) and runs its showcases. It imports [`onyx_release5.py`](onyx_release5.py) for gnokey calls, gas simulation, GPAS polling and resumable evidence, and points it at the v6 packages. It uses only the Python 3 standard library.

Release 6 reuses `budget/v4` and adds `treasury`, `maintenance`, `reimbursements`, `optimistic`, `escalation`, `deposit` and `open_grants` at `v6`, plus the two examples. Evidence goes to [`docs/evidence/release-6.json`](../docs/evidence/release-6.json).

## Prerequisites

- `gnokey` on `PATH` (the script adds `$HOME/.local/toolchain/go/bin` and `$HOME/go/bin`).
- The funded deployer key `earmarked-deployer` (`g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6`) in `~/.config/gno`.
- The keybase passphrase in `~/.config/gno/earmarked/deployer.pass` (mode `600`). It reaches `gnokey` on stdin and is redacted from captured output. New mnemonics are written next to it with mode `600`.

## Commands

Every command takes `--dry-run`, which prints the exact `gnokey` commands without broadcasting or creating keys.

```bash
# Balances, package status and an evidence summary (read-only)
python3 scripts/onyx_release6.py status

# Create missing keys (release 5 roles plus applicant1 and applicant2) and top up from the deployer
python3 scripts/onyx_release6.py accounts

# Deploy the v6 packages in dependency order; each one waits for "live" in GPAS
python3 scripts/onyx_release6.py deploy

# Fund #1: the settled story, plus a plain bank send to a deposit address that is swept
# into the emergency earmark and returned to its refund address after the close.
# Fund #2: the short-hold live story (150,000-block holds).
python3 scripts/onyx_release6.py showcase

# Fund #3: the live judge fund (900,000-block holds). The AI agent also proposes once with
# a gnokey session key that may only call optimistic/v6; the script records that the same
# session key is refused a 1 ugnot bank send. --skip-session leaves the session out.
python3 scripts/onyx_release6.py live-showcase

# Fund #4: the Gnome Tavern Open Micro-Grants Pool (open_grants/v6, a docs earmark funded
# through a deposit address, a partial grant, two waiting applications and three refusals)
python3 scripts/onyx_release6.py grants

# Read-only checks of the v6 gnoweb pages (donor, deposit, open grants) and live refusals
python3 scripts/onyx_release6.py verify
```

Every step is recorded as it lands, so a command that stops halfway resumes where it left off.

## Options

Common: `--rpc`, `--chain-id`, `--gnoweb`, `--home`, `--deployer-key`, `--evidence` (default `docs/evidence/release-6.json`) and `--dry-run`.

- `accounts`: `--default-gnot 5`, `--high-gnot 10`, `--skip-fund`
- `deploy`: `--skip-examples`, `--deposit-multiplier 5.0`, `--activation-timeout 1800`, `--skip NAME` (repeatable: deploy the rest while one package waits for review)
- `live-showcase`: `--tag program_c`, `--title`, `--period-blocks`, `--issue-blocks`, `--max-hold`, `--hold-blocks`, `--skip-session`
- `grants`: `--tag program_d`, `--title`, `--period-blocks`, `--issue-blocks`, `--max-hold`, `--hold-blocks`

## When a package stays in review

Onyx stores a new package as inert until its code review enables it; GPAS shows "in review queue" until then. If a
package stays there while the same code passes `gpao verify-one` locally, deploy the others with `--skip NAME`, then
withdraw the parked submission and submit a fixed one:

```bash
gnokey maketx rejectpkg -pkgpath <path> ... earmarked-deployer   # the creator may withdraw; the fee is not refunded
python3 scripts/onyx_release6.py deploy
```

`open_grants/v6` needed this on 7 December 2026: a method that takes `cur realm`, called directly on a function's
result, kept it inert. See [Why `open_grants/v6` went live last](../docs/ONYX.md#why-open_grantsv6-went-live-last).
