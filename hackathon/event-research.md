# Gnome Tavern Hackathon research

Research snapshot from **27 November 2026, WIB (UTC+7)**. Submissions were open. The reported deadline was **Friday, 18 December 2026 at 08:00 WIB** (01:00 UTC). Gno.land announced **US$40,000** in prizes and follow-on incentives, payable in GNOT. The event page and signed-in DoraHacks flow are the places to check whether a separate join step precedes submission. [Official DoraHacks page][dora] · [26 November Gno.land announcement][update] · [RealmCheck form inspection][form]

DoraHacks presented **Human Verification** during this research. Gno.land confirmed the public date, total prizes, and network. Participant reports supplied the exact time, detailed rules, and form fields below. HearthBounty identified GnoLand (BVI) Limited as the organizer. RealmCheck recorded its form inspection on **27 November at 17:45 WIB** (18:45 WITA) in item 9 of its submission notes. The earlier checklist in those notes is a draft. Kolektif reported filing a BUIDL from Indonesia on 27 November. [Official page][dora] · [HearthBounty notes][spec] · [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

## Links and schedule

| Purpose | Link |
| --- | --- |
| Details, timeline, FAQ, terms, and form access | [Gnome Tavern on DoraHacks][dora] |
| Opening announcement and prize update | [23 November announcement][launch] · [26 November update][update] |
| Rules, eligibility, and submission status | [Official Gno.land Discord][discord] · [Official Gno.land channels][links] |
| Deployment troubleshooting and activation status | [Onyx announcement][onyx] · [Onyx GPAS package status][gpas] · [Activation queue issue][issue] |
| Test GNOT, explorer, and realm source | [Faucet][faucet] · [Onyx gnoweb][web] · [RPC status][rpc] |

| Stage | Time | Source |
| --- | --- | --- |
| Submissions open | Monday, **23 November 2026 at 08:00 WIB** (01:00 UTC) | [Opening announcement][launch] · [24 November HearthBounty notes][spec] |
| Submissions close | Friday, **18 December 2026 at 08:00 WIB** (01:00 UTC) | [Official 18 December date][update] · [Reported form time][form] · [HeirRealm notes][heirform] |
| Judging | 18–21 December 2026, as reported | [RealmCheck inspection][form] · [HearthBounty notes][spec] |
| Winners announced | 21 December 2026 | [RealmCheck inspection][form] |
| Winner KYC deadline | 22 December 2026 | [RealmCheck inspection][form] |
| Initial payout scheduled | 23–24 December 2026 | [RealmCheck inspection][form] |
| Retention | Evaluations at months 3 and 6 | [RealmCheck prize notes][realmcheck] |

Confirm the times and time zones for judging, announcements, KYC, and payments in the event timeline. Participant notes say the schedule and award counts may change. The internal targets were to have a live, verifiable package by **14 December** and to submit by **16 December**. [RealmCheck submission notes][formdocs] · [Shared Budget submission plan](submission-plan.md)

## Eligibility and prior work

| Topic | What the research established | Source |
| --- | --- | --- |
| Solo | The form asks about teammates. RealmCheck documented plans to submit solo. | [RealmCheck team and form notes][formdocs] |
| Team | The form has a teammate option and a `Team Info` section. Confirm team size limits, account requirements per member, and the number of projects allowed per person in the terms or FAQ. | [Form inspection][form] |
| Location | Submission runs online through DoraHacks and requires an Onyx deployment. Kolektif reported choosing `Indonesia` and later seeing `CONFIRMED`. Confirm country, age, and KYC rules for participants based in Indonesia. | [Gno.land invitation][launch] · [Kolektif submission notes][kolektif] |
| Prior work | The form requires disclosure of whether the project is **new or predates the hackathon**. Confirm when work may have started, whether prior hackathon entries are eligible, and how much existing work may be reused. | [Form inspection][form] · [Originality rules recorded by HearthBounty][spec] |
| Rights and licensing | Check the rights to code, dependencies, branding, and assets before publication. The network terms preserve existing ownership and address package publication under the GNO Network GPL, attribution, and a CLA. Confirm the event-specific IP terms and any license requirement for the public repository. | [Network terms §§1–5][networkterms] · [Gno.land network license][license] · [Attribution terms][licensecode] · [Event terms][dora] |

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

Kolektif reported uploading a logo. Confirm whether a logo is required, text length limits, backup contact format, the exact options for prior work, and whether an existing BUIDL can be selected again. The form asks about KYC readiness, and winners are scheduled to complete it for payment. RealmCheck's reading says missing 22 December can delay payment and terms §5 says unclaimed prizes lapse after 30 days. Confirm the exact cutoff time and submission procedure with the organizer. [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

## Deliverables and verification

- **A working Gno application or component on Onyx.** The official invitation calls for an idea implemented in Gno and deployed to Onyx. Participants describe a genuine Gno component, such as a realm or package used by the application. Provide a live URL, the path, and a transaction or call that demonstrates the main feature. [Gno.land announcement][launch] · [HeirRealm requirements][heirform] · [HearthBounty requirements][spec]
- **A public repository, README, brief description, and demo video.** Document how to try the project, run the tests, and find the deployed package paths. Participants reported submitting a YouTube, Vimeo, Loom, or direct `.mp4` URL. They saw no duration or size limit. The internal production target was 90–120 seconds, with playback checked while signed out. [RealmCheck form inspection][form] · [HeirRealm requirements][heirform]
- **Reported disqualification risks.** Idea-only, slide-only, or mockup entries, nonfunctional deployments, private or inaccessible repositories, missing Gno components, copied or duplicate work, mass submissions, and a name starting with `Gno` or branding that implies official affiliation. Keep records of relevant rights and prior work. [HearthBounty notes][spec] · [RealmCheck notes][realmcheck]
- **Evidence for judges.** Supply a direct `Render()` URL showing the important state, links to deployed source and the repository commit, and the hash, height, and before-and-after balances for a transaction. Demonstrate one important rejection that can be repeated. [RealmCheck on Onyx][realmchecklive] · [RealmFlow demo and testing][realmflow]

## Tracks and prizes

The official call accepts any idea using Gno and Onyx. HearthBounty listed examples such as dApps for DeFi, AI, games, or social use, stateful realms, developer tools such as CLIs, SDKs, and agents, and full apps in gnoweb. RealmCheck reported an open theme. Kolektif saw a **Default Track** label on its submission. Check the categories offered by the form and use the event default if it offers one. [Official invitation][launch] · [HearthBounty category examples][spec] · [RealmCheck notes][realmcheck] · [Kolektif submission notes][kolektif]

| Prize | Reported amount | Source |
| --- | --- | --- |
| Total program | **US$40,000** equivalent in GNOT, announced on 26 November | [Gno.land announcement and poster listing 16 projects][update] |
| Initial awards | **US$10,000** total, with US$2,000 for first place, US$1,000 for second, and 14 Builder Awards of US$500 each | [RealmCheck inspection][form] |
| Builder retention | **Up to US$30,000**, subject to conditions at months 3 and 6 | [RealmCheck inspection][form] · [RealmCheck prize summary][realmcheck] |

Reported month 3 and month 6 indicators include a **mainnet** deployment, monthly releases, **50/100 unique addresses**, **500/1,500 transactions or realm calls**, **20/50 monthly active users**, use or imports by **at least one other project**, a community of **200/500**, and **two updates per month**. Confirm how each metric is defined and reported, when it is measured, and how payouts are calculated per project. The 24 November notes recorded US$20,000 and the initial structure. These figures follow the 26 November update and the 27 November form inspection. [Gno.land update][update] · [RealmCheck form inspection][form] · [Early HearthBounty notes][spec]

## Judging

RealmCheck identified the Gno.land team as the judges. HearthBounty, RealmFlow, RealmCheck, and HeirRealm reported the same weights. Confirm the panel, scoring format, public voting, tie-breaks, and whether a live pitch is required. Prepare the video and documentation for asynchronous review. [RealmCheck judging notes][realmcheck] · [HearthBounty rubric][spec] · [RealmFlow rubric][realmflow] · [HeirRealm rubric][heirform]

| Criterion | Weight | Reported focus | Evidence to prepare |
| --- | ---: | --- | --- |
| Technical Quality | **40%** | Correct, clear, idiomatic Gno running in a live deployment | Onyx source, inspectable state and permissions, unit tests, and an end-to-end flow |
| User Appeal | **20%** | A product people would use or share, with a clear and polished experience | One complete user task that is quick to try |
| Creativity | **20%** | An original idea or a fresh use of Gno.land | Two interacting realms with distinct permissions, or a package another project can put to use |
| Docs & Demo | **20%** | A README that explains the product and how to use it, with a demo showing results | Reproduction steps, Onyx and repository links, transaction evidence, and a video showing state changes |

The evidence column contains preparation ideas. The product comparison and project-specific scoring are in the idea evaluation. [HearthBounty rubric][spec] · [RealmFlow rubric][realmflow] · [Idea evaluation](idea-evaluation.md)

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

1. **Registration and eligibility.** Confirm how to join or submit, deadlines and fees if any, team size, entries per person, age and region rules, and the KYC route for participants based in Indonesia.
2. **Prior work.** Check the terms for ownership, dependency and asset reuse, licensing, entries in other hackathons, and work required during the event. Confirm the rules before reusing any prior material.
3. **Submission and judging.** Check required fields, text and media limits, how to resubmit or edit an entry, confirmation status, and any judge session. Ask for the active event channel through the official Discord.
4. **Prizes.** Confirm amounts, payment method, KYC timing and who must complete it for a team, and how retention periods and metrics work. The number of competing BUIDLs also remains unverified. [Official event page][dora] · [RealmCheck form inspection][form] · [Kolektif submission notes][kolektif]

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
[links]: https://gno.land/links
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
