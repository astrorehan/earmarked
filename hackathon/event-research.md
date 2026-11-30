# Gnome Tavern Hackathon research

Research began on **27 November 2026, WIB (UTC+7)**. The supplied `gnome.pdf` preserves the organizer's DoraHacks page as printed on **28 November 2026 at 23:18 WIB**. It confirms that submissions close **Friday, 18 December 2026 at 08:00 WIB** (01:00 UTC) and identifies **GnoLand (BVI) Limited** as the organizer. Page numbers below refer to this copy. [Official DoraHacks page][dora]

DoraHacks presented **Human Verification** during the 27 November research. The signed-in form details below come from participant reports. RealmCheck recorded its form inspection on **27 November at 17:45 WIB** (18:45 WITA) in item 9 of its submission notes. Treat the earlier checklist as a draft. Kolektif reported filing a BUIDL from Indonesia on 27 November. [RealmCheck submission notes][formdocs] · [Kolektif submission notes][kolektif]

## Links and schedule

| Purpose | Link |
| --- | --- |
| Details, timeline, FAQ, terms, and form access | [Gnome Tavern on DoraHacks][dora] |
| Opening announcement and prize update | [23 November announcement][launch] · [26 November update][update] |
| Rules, eligibility, and submission status | `#gnome-tavern-hackathon` in the [official Gno.land Discord][discord], identified in Builder's Room (PDF p. 7) |
| Deployment troubleshooting and activation status | [Onyx announcement][onyx] · [Onyx GPAS package status][gpas] · [Activation queue issue][issue] |
| Test GNOT, explorer, and realm source | [Faucet][faucet] · [Onyx gnoweb][web] · [RPC status][rpc] |

| Stage | Time | Source |
| --- | --- | --- |
| Submissions open | Monday, **23 November 2026 at 08:00 WIB** (01:00 UTC) | [Organizer timeline, PDF pp. 1, 3, 6][dora] |
| Submissions close | Friday, **18 December 2026 at 08:00 WIB** (01:00 UTC) | [Organizer timeline, PDF pp. 1, 3, 6][dora] |
| Judging | 18–21 December 2026 | [Organizer timeline, PDF p. 6][dora] |
| Winners announced and contacted for KYC | 21 December 2026 | [Organizer timeline, PDF p. 6][dora] |
| Winner KYC deadline for scheduled payout | 22 December 2026 | [Organizer timeline, PDF p. 6][dora] |
| Initial payout scheduled | 23–24 December 2026 | [Organizer timeline, PDF p. 6][dora] |
| Retention | Evaluations 3 and 6 months after winners are announced | [Builder Retention Prize, PDF p. 5][dora] |

The organizer may change the schedule, rules, prize amounts, and award counts. Updates are posted on DoraHacks. The internal targets were to have a live, verifiable package by **14 December** and to submit by **16 December**. [Terms §11, PDF p. 11][dora] · [Shared Budget submission plan](submission-plan.md)

## Eligibility and prior work

| Topic | What the research established | Source |
| --- | --- | --- |
| Entrants | Individuals and teams can enter worldwide, subject to local law and sanctions screening. Each member must be at least 18 or meet their local age of majority if it is higher. Organizer and affiliate employees and contractors, and judges, are ineligible for prizes. | [Terms §1, PDF p. 9][dora] |
| Multiple projects | Submit each project once. A team may enter multiple distinct projects. The form has a teammate option and a `Team Info` section. | [Terms §2, PDF p. 9][dora] · [Form inspection][form] |
| Prior work and dependencies | Projects started before the hackathon may enter if they meet the submission requirements. Disclose prior work in the form. Third-party components are allowed when their licenses permit use and the submission credits them. | [Terms §§2–3, PDF p. 9][dora] · [Form inspection][form] |
| Ownership and publicity | Entrants retain full ownership. The organizer receives a nonexclusive, worldwide, royalty-free license to display submitted project materials for judging and promotion. Judges can run and test the submission. Deployed code is also subject to the network terms and CLA. | [Terms §7, PDF p. 10][dora] · [Network terms][networkterms] · [Gno.land network license][license] · [Attribution terms][licensecode] |

For code or assets carried over from an earlier project, record the source, license, and work completed during the event. Check the event terms before choosing the project status on the form. [Form inspection][form] · [Event terms][dora]

## Registration and submission

1. Open the event page, complete human verification if it appears, then sign in or create a DoraHacks account. Read the timeline, FAQ, and terms. Follow a separate join step if the signed-in event page offers one. Confirm the exact time, any fee, and whether that step is required. [Official event page][dora] · [Opening announcement][launch]
2. Prepare the project name, a short English description, country, contact details, team information if applicable, prior-work disclosure, and KYC readiness. Open the event's submission flow to reach the organizer questions and BUIDL form. [RealmCheck form inspection][form]
3. Complete the BUIDL with the product description, a public repository with a README, a demo video URL, an accessible deployment URL, and the full realm path. Review the network, links, and required fields against the event page before accepting the terms. [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]
4. Submit to the event and save the BUIDL ID or URL, submission time, and dashboard status. Kolektif reported a BUIDL and a separate event submission ID, with an initial pending status followed by `CONFIRMED`. Check the dashboard for pending entries and confirm the organizer's approval procedure and deadline. [Kolektif submission notes][kolektif]

### Reported form fields

Required markers below come from RealmCheck's inspection. Kolektif adds an example of a filed submission. Check the form and terms in effect when submitting. [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

| Section | What to prepare | Reported requirements |
| --- | --- | --- |
| Organizer questions | Country, contact details, deployment link, realm path, new or existing project, KYC readiness **Yes/No** | Required |
| Organizer questions | Public wallet address, teammate choice, terms checkbox | Wallet optional at submission. Teammate choice is a radio field. Read the terms before accepting. |
| BUIDL | `Name`, `Brief description`, `Description` | Required |
| BUIDL | `Contact Info` with Telegram and a backup contact | Both reported as required |
| BUIDL | `Tags`, `Team Info`, Video/GitHub/Website links | Submission calls for a public GitHub, GitLab, or Bitbucket repository and a video URL. Add the product website when available. |
| Deployment | URL such as `https://onyx.testnets.gno.land/r/<address>/project/v1` and path such as `gno.land/r/<address>/project/v1` | The deployment URL and package path are separate fields. |

Kolektif reported uploading a logo. Confirm whether a logo is required, text length limits, backup contact format, the exact options for prior work, and whether an existing BUIDL can be selected again. [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

### If selected for a prize

Pseudonymous builders can submit. The organizer handles identity verification for winners outside DoraHacks and may ask for tax documentation, such as W-8BEN for a non-US individual. Winners must provide a Gno.land wallet address and complete verification within **30 days of notification** or forfeit the award. Missing **22 December 2026** delays the scheduled payout. A team prize goes to one wallet the team provides, and the team handles the split. [Terms §§2, 5–6, PDF pp. 9–10][dora]

## Deliverables and verification

- **A working Gno application or component on Onyx.** The Gno.land invitation identifies Onyx. The organizer requires a live Gno.land testnet deployment and a genuine Gno component, such as a realm or package. Provide a live URL, the path, and a transaction or call that demonstrates the main feature. [Gno.land announcement][launch] · [Submission requirements, PDF p. 3][dora]
- **A public repository, README, brief description, and demo video.** Document how to try the project, run the tests, and find the deployed package paths. Participants reported submitting a YouTube, Vimeo, Loom, or direct `.mp4` URL. They saw no duration or size limit. The internal production target was 90–120 seconds, with playback checked while signed out. [RealmCheck form inspection][form] · [HeirRealm requirements][heirform]
- **Disqualification risks.** Idea-only, slide-only, or mockup entries, nonfunctional deployments, private or inaccessible repositories, missing Gno components, copied or duplicate work, mass-generated entries, and a name starting with `Gno` or branding that implies official affiliation. Keep records of relevant rights and prior work. [Submission rules and Terms §§2–3, PDF pp. 4, 9][dora]
- **Evidence for judges.** Supply a direct `Render()` URL showing the important state, links to deployed source and the repository commit, and the hash, height, and before-and-after balances for a transaction. Demonstrate one important rejection that can be repeated. [RealmCheck on Onyx][realmchecklive] · [RealmFlow demo and testing][realmflow]

## Tracks and prizes

The official call accepts any idea using Gno and Onyx. HearthBounty listed examples such as dApps for DeFi, AI, games, or social use, stateful realms, developer tools such as CLIs, SDKs, and agents, and full apps in gnoweb. RealmCheck reported an open theme. Kolektif saw a **Default Track** label on its submission. Check the categories offered by the form and use the event default if it offers one. [Official invitation][launch] · [HearthBounty category examples][spec] · [RealmCheck notes][realmcheck] · [Kolektif submission notes][kolektif]

| Prize | Amount | Source |
| --- | --- | --- |
| Total program | **US$40,000** equivalent in GNOT, announced on 26 November | [Gno.land announcement and poster listing 16 projects][update] |
| Initial awards | **US$10,000** total, with US$2,000 for first place, US$1,000 for second, and 14 Builder Awards of US$500 each | [Prizes, PDF p. 4][dora] |
| Builder retention | **Up to US$30,000**, subject to conditions at months 3 and 6 | [Builder Retention Prize, PDF pp. 5–6][dora] |

At months 3 and 6, winners file a form with the deployment link, demo, and usage figures. The published criteria include a working **mainnet** realm, at least one release or mainnet deployment per month, **50/100 unique addresses**, **500/1,500 transactions calling the project's realms**, **20/50 monthly active addresses**, use or imports by **at least one other project**, and **at least two public project updates per month**. Team-funded and newly created wallets are excluded from usage. The judges may award up to the upfront prize amount at month 3 and twice that amount at month 6. [Builder Retention Prize, PDF pp. 5–6][dora]

The previously reported **200/500 community members** figures lack confirmation in the visible criteria of the 28 November copy. Verify them with the organizer before treating them as requirements. [Builder Retention Prize, PDF pp. 5–6][dora] · [Earlier form inspection][form]

## Judging

Gno.land team members score submissions in their areas of expertise. They decide the final ranking in a tie, and their decisions are final. The organizer may award fewer prizes, including zero, if too few entries qualify. The official rubric uses the weights below. [Judging rubric and Terms §4, PDF pp. 4, 9][dora]

| Criterion | Weight | Organizer's focus | Evidence to prepare |
| --- | ---: | --- | --- |
| Technical Quality | **40%** | Correct, clear code that works as described in the deployment | Onyx source, inspectable state and permissions, unit tests, and an end-to-end flow |
| User Appeal | **20%** | A product people would use or share, with a clear and polished experience | One complete user task that is quick to try |
| Creativity | **20%** | An original idea or a fresh use of Gno.land | Two interacting realms with distinct permissions, or a package another project can put to use |
| Docs & Demo | **20%** | A README that explains the product and how to use it, with a demo showing results | Reproduction steps, Onyx and repository links, transaction evidence, and a video showing state changes |

The evidence column contains preparation ideas. The product comparison and project-specific scoring are in the idea evaluation. DoraHacks displayed **69 Builds** and **241 Hackers** at 23:18 WIB on 28 November. The number of qualifying entries remains unknown. [DoraHacks counters, PDF p. 2][dora] · [Idea evaluation](idea-evaluation.md)

## Onyx research

These observations describe the event's testnet and research environment on 27 November. The project README has current local commands, release paths, and CLI examples. [Shared Budget README](../README.md)

1. **Toolchain.** Use `gno`, `gnodev`, and `gnokey`. The RPC reported `onyx-1` and build `v1.8.0-rc.1`. Participants used the stable `v1.8.0` release from the same commit. The official release binaries were available for Linux and macOS, with WSL2 an option for this Windows workspace. The release's `go.mod` specifies Go 1.25.9. [RPC status][rpc] · [Gno v1.8.0][release] · [Release go.mod][gomod] · [Installation guide][install] · [RealmCheck deployment][rco]
2. **Network and test funds.** Use `https://rpc.onyx.testnets.gno.land:443` with chain ID `onyx-1`. Create a testnet key with `gnokey add`, select Onyx in the faucet, and query `bank/balances/<g1...>`. The faucet can require CAPTCHA and rate-limit requests. Adena supports browser wallet demos, and the CLI gives judges a repeatable alternative. [Official networks][networks] · [Faucet][faucet] · [gnokey guide][gnokey] · [RealmCheck deployment][rco] · [Adena][adena]
3. **Build and test locally.** Set the target module path in `gnomod.toml`. Stateful realms use `gno.land/r/<g1...>/...`, and pure packages use `gno.land/p/<g1...>/...`. Run `gno test` and `gno lint` from the module, exercise transactions with `gnodev`, and check `Render()` and state-changing calls. Put shared logic in a pure package and pin dependencies available on the network. [Quick Start][quick] · [Packages and namespaces][packages] · [Testing guide][tests]
4. **Estimate costs and publish in dependency order.** Simulate `gnokey maketx addpkg` and large calls with `-simulate only`. Set `-gas-wanted`, `-gas-fee`, and `-max-deposit` when needed from the result. On 27 November, Onyx returned `storage_price=100ugnot` per byte and `default_deposit=100000000ugnot` (100 GNOT). The gas guide illustrates a base price of 1 ugnot per 1,000 gas. Check prices when simulating and budget for testing, storage, and later deployments. [Gas guide][gas] · [Storage deposit][storage] · [Onyx storage price][storageprice] · [Onyx default deposit][storagecap]
5. **Check activation.** Deploy dependencies first and verify that each is `live` before broadcasting packages that import them. Onyx's `inert` policy separates `MsgAddPackage` from activation by GPAO. An `OK` transaction can mean the package is stored and still pending. Query `vm/qpkgmeta_json` and GPAS with the exact path. Onyx also restricts `maketx run`, so the demo can use addpkg and call. [Onyx announcement][onyx] · [GPAO design][gpao] · [Onyx GPAS][gpas]
6. **Verify from a separate session.** Open the live Onyx URL while signed out, compare deployed source with the release commit, make a real call from a separate test account, and read the state and transaction hash afterward. A new version can use a new path such as `/v2` and has its own activation step. [Package versions][packages] · [RealmCheck verification example][rco]

The following WSL2 example installs the pinned release and checks the CLI. Substitute your own address and package path for the read-only queries. [Installation guide][install] · [gnokey guide][gnokey] · [RealmCheck Onyx guide][rco]

```sh
curl -fsSL https://raw.githubusercontent.com/gnolang/gno/master/misc/install.sh | sh -s -- --version v1.8.0
gno version
gnokey version

EVENT_RPC=https://rpc.onyx.testnets.gno.land:443
gnokey query 'bank/balances/<g1-address>' -remote "$EVENT_RPC"
gnokey query vm/qpkgmeta_json -data 'gno.land/r/<g1-address>/project/v1' -remote "$EVENT_RPC"
gnokey query params/vm:p:storage_price -remote "$EVENT_RPC"
```

RealmCheck reported about 50 minutes of activation time for a batch of seven packages on 27 November. Issue #6519 records packages pending for several days. For a stalled package, record the chain ID, path, transaction hash, and GPAS message, verify dependencies, and use the official Discord if needed. gnomcp can also query and send transactions. The demo can be verified manually with `gnokey`. [RealmCheck deployment][rco] · [Activation queue issue][issue] · [Gno.land Discord][discord] · [gnomcp][mcp]

## Questions to check while signed in

1. **Registration.** Confirm whether a separate join step or fee applies, and whether the form has team size or account requirements.
2. **Prior work.** Check how to disclose prior work and whether a prior entry in a different hackathon needs additional disclosure.
3. **Submission and judging.** Check current required fields, text and media limits, how to edit an entry, confirmation status, and any live judge session.
4. **Prizes.** Confirm who completes KYC for a team, the exact cutoff time for the scheduled payout, and the retention measurement windows and wallet eligibility. [Official event page][dora] · [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

The 27 November follow-up was to confirm form access, region and team eligibility, and prior-work terms in DoraHacks, then run a small Onyx deployment before finalizing the architecture. [Official DoraHacks page][dora] · [Idea evaluation](idea-evaluation.md)

[dora]: https://dorahacks.io/hackathon/gnome-tavern/detail
[launch]: https://x.com/_gnoland/status/2124669292507746748
[update]: https://x.com/_gnoland/status/2125827775835918432
[form]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/docs/SUBMISSION.md#2-pre-submit-checklist
[formdocs]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/docs/SUBMISSION.md
[realmcheck]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/README.md
[kolektif]: https://github.com/Zerxxz/kolektif/blob/5bb45dfcefa05427f27ed3e7e45f9ae67ed56968/SUBMISSION.md#12-filed-on-dorahacks-2026-11-27-0000-utc
[spec]: https://github.com/alphonshhhomenicmtu/hearthbounty/blob/378f1212fc36eafedbd9d0c22f8e4eabc9cbdc78/SPEC.md
[heirform]: https://github.com/Emmanuel-webDev/HeirRealm/blob/e185645e28495f4d8e4d3ccfaa2dd2e9c13a243e/SUBMISSION.md
[realmflow]: https://github.com/HaeunJang271/RealmFlow/blob/a1847d7cf790a08a848182a89c6a2da768c7ad94/README.md
[realmchecklive]: https://onyx.testnets.gno.land/r/g1wt8ndw7u974eazjaxvfjw23w6xrw689cv0ueuu/realmcheck
[discord]: https://discord.com/invite/gnoland
[issue]: https://github.com/gnolang/gno/issues/6519
[gpao]: https://github.com/gnolang/gno/issues/6113
[gpas]: https://gpas.onyx.testnets.gno.land/
[onyx]: https://gno.land/r/gnoland/blog:p/onyx-1
[networks]: https://docs.gno.land/resources/gnoland-networks/
[rpc]: https://rpc.onyx.testnets.gno.land/status
[web]: https://onyx.testnets.gno.land/
[faucet]: https://faucet.gno.land/
[release]: https://github.com/gnolang/gno/releases/tag/v1.8.0
[gomod]: https://github.com/gnolang/gno/blob/v1.8.0/go.mod
[install]: https://docs.gno.land/builders/install/
[gnokey]: https://docs.gno.land/users/interact-with-gnokey/
[rco]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/docs/ONYX-DEPLOY.md
[quick]: https://docs.gno.land/builders/quickstart/
[packages]: https://docs.gno.land/resources/gno-packages/
[tests]: https://docs.gno.land/resources/gno-testing/
[gas]: https://docs.gno.land/resources/gas-fees/
[storage]: https://docs.gno.land/resources/storage-deposit/
[storageprice]: https://rpc.onyx.testnets.gno.land/abci_query?path=%22params%2Fvm%3Ap%3Astorage_price%22
[storagecap]: https://rpc.onyx.testnets.gno.land/abci_query?path=%22params%2Fvm%3Ap%3Adefault_deposit%22
[adena]: https://adena.app/
[mcp]: https://github.com/gnoverse/gno-mcp
[license]: https://gno.land/license
[licensecode]: https://github.com/gnolang/gno/blob/master/LICENSE.md
[networkterms]: https://github.com/gnolang/gno/blob/master/TERMS.md
