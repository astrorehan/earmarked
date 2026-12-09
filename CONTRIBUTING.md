# Contributing to Earmarked

Thanks for taking a look. Earmarked is small and maintained by one person, so the notes below are short and mostly
about keeping the deployed record honest.

## Before you start

- **Bugs:** open an issue with the steps to reproduce it, the fund and release (for example `treasury/v6`, Fund #3) and
  the transaction hash if there is one.
- **Features:** open an issue first and describe the situation you are in. A pull request that adds a feature without an
  agreed issue may be closed, because every merged feature is maintained for good.
- **Security problems:** do not open a public issue. See [SECURITY.md](SECURITY.md).

Issues labelled `good first issue` are scoped so they can be done without knowing the whole codebase.

## Set up

Contracts need [Gno v1.8.0](https://github.com/gnolang/gno/releases/tag/v1.8.0) and Python 3.11+. The web app and MCP
server need Node.js 20.9+. The commands are in [README.md → Run it](README.md#run-it). Before opening a pull request,
run what CI runs:

```sh
npm ci
node scripts/verify-release-hashes.mjs
npm run typecheck && npm test
npm run build && npm run test:e2e

gno -C contracts test -v ./...
python3 scripts/test-gno.py "$GNOROOT"
python3 -B test_local.py "$GNOROOT"
```

## Rules that keep the record honest

- **Deployed contract files are frozen.** Every file of a live release is pinned by hash in
  [`scripts/verify-release-hashes.mjs`](scripts/verify-release-hashes.mjs), and CI fails if one changes. A contract change
  ships as a new release path (for example `treasury/v7`) with its own manifest and an entry in
  [`docs/ONYX.md`](docs/ONYX.md); it never edits a deployed file in place.
- **Fund #3 and Fund #6 on Onyx are live showcases.** Do not spend from them, close them or point tests at them as a
  scratch fund.
- **Lockfile URLs point at `registry.npmjs.org`.** If your npm uses a mirror, rewrite the `resolved` URLs in
  `package-lock.json` before you commit, or `npm ci` in CI fetches from the mirror.

## Branches and pull requests

- `main` is what [earmarked.space](https://earmarked.space) is deployed from.
- Work happens on a branch (the maintainer's is `nimbus`). Larger changes reach `main` through a pull request so CI and
  the review are on record; small fixes may go straight in.
- Keep one topic per pull request. Write commit messages in the imperative, describing the change for a user
  ("Keep the setup wizard open from the lobby"), not the files touched.

## Release notes

User-facing changes get an entry at the top of [`lib/updates.ts`](lib/updates.ts). That list feeds
[`/updates`](https://earmarked.space/updates) and its Atom feed, so there is no separate CHANGELOG file. Each contract
release is tagged (`release-3` … `release-7`) on the commit whose files were deployed.

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
