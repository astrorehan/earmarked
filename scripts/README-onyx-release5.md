# Earmarked Release 5 — Onyx Deployment & Showcase Tool

`scripts/onyx_release5.py` automates key provisioning, dependency-ordered deployment (with GPAS/GPAO activation polling), on-chain showcase execution, and evidence capture on Onyx (`onyx-1`). It uses only the Python 3 standard library.

## Prerequisites

- `gnokey` on `PATH` (the script automatically adds `$HOME/.local/toolchain/go/bin` and `$HOME/go/bin` to `PATH`).
- Funded deployer key `earmarked-deployer` (`g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6`) in `~/.config/gno`.
- Keybase passphrase stored in `~/.config/gno/earmarked/deployer.pass` (mode `600`). Passphrases are passed to `gnokey` on stdin with `-insecure-password-stdin` and redacted from all captured output.
- Package `gnomod.toml` files updated to the target release 5 namespace (module paths are always read from `gnomod.toml`, never hardcoded).

## Commands

Every mutating subcommand supports `--dry-run` (and `plan` is always dry-run) to print the exact `gnokey` commands without broadcasting or creating keys.

```bash
# 1. Inspect current accounts, package statuses, and evidence summary (read-only)
python3 scripts/onyx_release5.py status

# 2. Preview all planned commands (accounts, deploy, showcase)
python3 scripts/onyx_release5.py plan
python3 scripts/onyx_release5.py plan --phase deploy
python3 scripts/onyx_release5.py plan --phase showcase

# 3. Create missing showcase keys (mode 600 mnemonics in ~/.config/gno/earmarked/)
#    and top up balances from earmarked-deployer (default: 10 GNOT sponsor/donor, 5 GNOT others)
python3 scripts/onyx_release5.py accounts --dry-run
python3 scripts/onyx_release5.py accounts

# 4. Deploy packages in dependency order, simulating gas & waiting for GPAS "live"
python3 scripts/onyx_release5.py deploy --dry-run
python3 scripts/onyx_release5.py deploy              # includes examples/custom_policy and examples/dao_sponsor
python3 scripts/onyx_release5.py deploy --skip-examples

# 5. Run Programs A (settled) and B (active for judges) and write docs/evidence/release-5.json
python3 scripts/onyx_release5.py showcase --dry-run
python3 scripts/onyx_release5.py showcase

# 6. Run Program B's story again as a new fund with longer schedules (Program C, Fund #3 on 7 December 2026),
#    so its requests stay open through judging. Defaults: 1,000,000-block periods and max hold,
#    3,000,000-block issuance, 900,000-block holds.
python3 scripts/onyx_release5.py live-showcase --dry-run
python3 scripts/onyx_release5.py live-showcase
```

## Common Options

- `--rpc URL` — Onyx RPC endpoint (default: `https://rpc.onyx.testnets.gno.land:443`)
- `--chain-id ID` — Chain ID (default: `onyx-1`)
- `--gnoweb URL` — gnoweb base URL for evidence links (default: `https://onyx.testnets.gno.land`)
- `--home DIR` — `gnokey` keybase home (default: `~/.config/gno`)
- `--deployer-key NAME` — Deployer key name (default: `earmarked-deployer`)
- `--evidence PATH` — Output/resume JSON file (default: `docs/evidence/release-5.json`)
- `--dry-run` — Print commands without broadcasting or modifying keys/files

Subcommand-specific options:
- `accounts`: `--default-gnot 5`, `--high-gnot 10`, `--skip-fund`
- `deploy`: `--skip-examples`, `--deposit-multiplier 5.0`, `--activation-timeout 1800` (`0` = wait indefinitely)
- `showcase`: `--reset-evidence` (ignore/delete previous evidence file and start fresh)
- `live-showcase`: `--tag` (evidence key, default `program_c`), `--title`, `--period-blocks`, `--issue-blocks`, `--max-hold`, `--hold-blocks`

## Behavior Notes

- **Gas & storage deposits:** `deploy` and `showcase` simulate each write with `-simulate only`, read `GAS USED`, set `-gas-wanted = ceil(used * 1.3)` (rounded up to 1,000), and derive `-gas-fee` from `auth/gasprice` (default `1ugnot / 1000 gas` with a 10% buffer and `10,000 ugnot` floor). `deploy` queries `params/vm:p:storage_price` and computes a generous `-max-deposit` from non-test package byte size.
- **GPAS activation:** After broadcasting each `addpkg`, `deploy` polls `vm/qpkgmeta_json` with exponential backoff (3s up to 30s) until `"status": "live"`, printing `https://gpas.onyx.testnets.gno.land/` and the package path. Already-live packages are skipped, pending/inert packages resume polling without re-broadcasting, and `"refused"` stops immediately with an error.
- **Block waiting:** Timelock waits (`QueueUnfreezeLane` → `ExecuteUnfreezeLane`) poll RPC `/status` `latest_block_height` until `height >= ETA`.
- **Idempotency & resume:** `showcase` atomically saves `docs/evidence/release-5.json` after every step. Re-running skips steps already recorded as `"ok"` or `"expected_error"` for the same package path and resumes from the next unfinished step.
