## What and why

<!-- The user-facing change and the issue it closes (Closes #…). -->

## Checks

- [ ] `npm run typecheck && npm test` pass
- [ ] Contract changes: `gno test` and `test_local.py` pass, and no deployed file listed in `scripts/verify-release-hashes.mjs` changed
- [ ] User-facing change: entry added at the top of `lib/updates.ts`
- [ ] `package-lock.json` URLs point at `registry.npmjs.org`
