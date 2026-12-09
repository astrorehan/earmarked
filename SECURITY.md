# Security policy

Earmarked holds real funds on Gno chains, so please report problems privately.

## Reporting a vulnerability

Use GitHub's private reporting: **[Report a vulnerability](https://github.com/astrorehan/earmarked/security/advisories/new)**
(Security tab → Report a vulnerability). Please include:

- the realm and version (for example `treasury/v6`) or the part of the web app or MCP server affected,
- the steps or transactions that show the problem, ideally reproduced on a local node with `test_local.py`,
- what an attacker could gain: move funds, skip an approval, lock a fund, or read something private.

Please do not test against funds you do not control on Onyx, and do not open a public issue until a fix is out.

## What to expect

This is a one-person project. You should get a first reply within 7 days. Deployed realms cannot be patched in place, so
a contract fix ships as a new release path and the affected release is marked in [`docs/ONYX.md`](docs/ONYX.md) and in
the app.

## Scope

| In scope | Out of scope |
| --- | --- |
| Realms in `contracts/` and `examples/` at their deployed versions | Gno itself, gnoweb, wallets and RPC nodes (report those to their projects) |
| The web app at earmarked.space and its `/api` routes | Testnet faucets and testnet token value |
| The MCP servers in `mcp/` and `app/api/mcp` | Denial of service by sending large volumes of requests |
