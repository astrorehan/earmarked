# Idea evaluation

On **27 November 2026 WIB**, we chose Shared Budget for Gnome Tavern. A Gno.land treasury manages one budget for open-source contributors across countries. The **Maintenance** realm handles maintenance payments and the **Reimbursements** realm handles expense reimbursements. Both reserve from the same balance under their own approval rules.

> Let open-source teams fund one treasury and let different Gno realms reserve and spend from it under their own approval rules.

The judging rubric gave **40%** to technical quality and **20% each** to user appeal, creativity, and docs and demo. We aimed to show several contract responsibilities through one realistic example. The reported submission deadline was **18 December at 08:00 WIB**. The estimates assumed one developer and included time for Onyx package activation. [HearthBounty rubric][rubric] · [RealmFlow rubric][realmflow] · [RealmCheck form inspection][form]

## Shared Budget

**Users.** An open-source treasury manager or DAO with contributors in multiple countries may use one budget for code maintenance and infrastructure expenses. They need to delegate approvals by expense type, see outstanding commitments, and recover funds when work expires. Open Collective shows existing invoice and reimbursement workflows with administrator approvals and fiscal-host processing. Gno.land's grant program documents milestone payments. This supports the need for records and approvals. Small teams' willingness to fund a realm still needs validation. [Open Collective expenses][collective] · [Gno.land grant report][grants]

**Public evidence from 27 November 2026.** webpack's Open Collective ledger listed the **Development and communication (09/2026)** invoice and the **Airfare** receipt as `PAID`. Those examples give interviewees something concrete to discuss when explaining who can approve each expense and how they track money already promised. Recruiting a pilot participant was still pending. [webpack invoice][webpackinvoice] · [webpack receipt][webpackreceipt]

**Related projects.** Zodiac Roles v2 on EVM restricts targets, functions, parameters, and recurring allowances. GnoDAO Kit defines roles and approval conditions for treasury actions. HearthBounty handles per-bounty escrow, contributions, disputes, and use across realms. Shared Budget tests two approval workflows competing for the same balance. Treasury enforces the shared balance, caps, recipient, deadline, and refund rules. Separate realms enforce approval conditions visible in the deployed source. [Zodiac Roles v2][zodiac] · [Zodiac allowances][allowances] · [GnoDAO Kit][daokit] · [HearthBounty][hearth] · [HearthBounty on Onyx][hearthlive]

**Risks and estimate.** The estimate was **11–14 working days** for three realms, a small library, tests, and a demo. The largest risks were binding the wrong caller context, tying up the balance for too long, storage charges, and package activation order. Validation calls for two genuine spending workflows that need delegated authority over the same balance. Open Collective or an ordinary transfer can handle a single invoice managed by one person. [Interrealm specification][interrealm] · [Gno storage charges][storage] · [Onyx activation queue][issue]

## Dependency Funding

**Users.** A team with a release budget may want to share some of it with the maintainers of packages that release uses. Sponsors and maintainers need to see the release, its approved dependencies, and each claim. GitHub Sponsors supports one-time and monthly payments. Linux Foundation research found that organizations struggle to itemize some open-source contributions. Both motivate testing attribution at the release level. Teams' willingness to fund Gno dependencies was a hypothesis. [GitHub Sponsors][sponsors] · [Linux Foundation report][lf]

**Related projects.** ReleaseTrail on Onyx records release claims and reviews. CairnFold shows immutable snapshots, membership proofs, and cross-realm claims. In this proposal, a sponsor funds a release campaign and a reviewer approves a bounded manifest of dependency paths and versions that can be compared with Gno source. A claims realm uses the frozen snapshot to distribute the funds. The contract ties allocations to specific versions, caps the total, and returns the remainder after the deadline. A designated person approves the manifest. Automatic source inspection inside the VM would need its own proof of concept. [ReleaseTrail][releasetrail] · [ReleaseTrail on Onyx][releasetraillive] · [CairnFold on Onyx][cairnfoldlive] · [Gno imports and paths][packages]

**Risks and estimate.** The estimate was **8–11 working days** if the first release covered direct dependencies and invited maintainers only. The proposal needed a way to associate package paths with maintainers and address the incentive to add dependencies just to collect funding. Early users would need releases they were willing to fund. [GitHub Sponsors][sponsors] · [CairnFold][cairnfold]

## Rubric comparison

Each score from 1 to 5 estimates what one developer could demonstrate after completing the core scope. The weighted score is `(score / 5) × weight`. Adoption evidence and implementation estimates were still untested. [Rubric weights][rubric] · [RealmFlow scoring notes][realmflow]

| Idea | Technical 40% | User appeal 20% | Creativity 20% | Docs and demo 20% | Total / 100 |
| --- | --- | --- | --- | --- | --- |
| **Shared Budget** | 4.5 · Shared balance, lane caps, atomic reservations, and claims | 3.5 · The benefit is visible when a treasury has two spending workflows | 4 · Two realms reserve from the same balance under different rules | 4 · A single balance and a rejection are easy to verify | **82** |
| **Dependency Funding** | 4 · A sealed manifest, allocations, and versioned claims | 3 · One release requires both a sponsor and maintainers | 4 · Funding is tied to visible import versions | 3.5 · Manifest, approval, and claim take longer to demonstrate | **74** |

## Initial Onyx prototype and demo proposal

The prototype used three realms and one treasury denominated in **test GNOT (`ugnot`)**. The release design added a pure Budget package, claims for approved items, and deadline-based expiry. The project's architecture guide covers roles, pinned realm paths, cross-realm calls, ledger invariants, and failure cases. [Prototype](../spike/README.md) · [Contract architecture](../docs/architecture.md)

1. Open a test program funded with **1,000,000 ugnot** (1 test GNOT). Set the Maintenance cap to **800,000**, the Reimbursements cap to **500,000**, and the per-expense cap to **300,000**. Show the rules and authorized realm addresses.
2. Use separate signing roles to reserve **600,000 ugnot** for maintenance and **300,000** for an expense in one period. With **100,000** available, simulate another expense for **200,000** that fits the reimbursement caps and is rejected for insufficient shared funds.
3. Have the finance officer approve the original expense and its recipient withdraw **300,000 ugnot**. Show the paid claim and verify that a second withdrawal is rejected.
4. In the original scenario, an observer would expire the first milestone after its deadline, and the sponsor would withdraw **700,000 ugnot** after closure. A second example would show successful Maintenance quorum and payout. The subsequent release walkthrough demonstrates both policy payouts and expires a smaller, additional milestone in one program. [Submission plan](submission-plan.md#demo-runs) · [Onyx evidence](../docs/ONYX.md#v2-program-1)
5. Publish a short video and a README with each realm path, role, `gnokey` reproduction steps, and transaction hashes and heights. Link a settled program's `Render()` view for wallet-free inspection. Use separate test accounts for state changes and label simulated rejections. [Gno Quick Start][quick] · [RealmCheck evidence][realmchecklive]

The **27 November** Onyx prototype showed successful reservations of **600,000** and **300,000 ugnot**, followed by a rejected simulation for **200,000** with **100,000** available. The local harness tested a rejection delivered to the node and the return of the demo deposit. Direct user feedback was pending. The dated submission plan records the original validation and readiness checkpoints. [Prototype evidence](../spike/README.md) · [Submission plan](submission-plan.md)

The follow-up from the evaluation was to show the scenario in English to two open-source treasury managers with contributors across countries. Ask for their most recent maintenance payment and reimbursement, who approved them, and what happens on cancellation. Use those examples to test the cross-realm reservation before the 30 November checkpoint.

## Post-event retention

Monthly use depends on managers running new periods and paying expenses. Look for one external project that uses the Treasury or imports Budget for its own workflow. Track completed transactions, repeat users in the next period, and external imports in use. The reported targets of **50/100 unique addresses**, **500/1,500 transactions**, **20/50 monthly active users**, and a community of **200/500** are demanding for small teams. The original evaluation based the entry decision on the initial award and treated retention as a separate goal if real demand emerged. [Event research](event-research.md#tracks-and-prizes) · [RealmCheck retention notes][form]

[rubric]: https://github.com/alphonshhhomenicmtu/hearthbounty/blob/378f1212fc36eafedbd9d0c22f8e4eabc9cbdc78/SPEC.md#2-judging-rubric
[hearth]: https://github.com/alphonshhhomenicmtu/hearthbounty/blob/378f1212fc36eafedbd9d0c22f8e4eabc9cbdc78/SPEC.md
[hearthlive]: https://onyx.testnets.gno.land/r/g1x582angdzrqadgv4382j6y7ju6fj5wll6yuuq4/hearthbounty/v1
[realmflow]: https://github.com/HaeunJang271/RealmFlow/blob/a1847d7cf790a08a848182a89c6a2da768c7ad94/README.md#judging-criteria-alignment
[form]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/docs/SUBMISSION.md#2-pre-submit-checklist
[realmchecklive]: https://onyx.testnets.gno.land/r/g1wt8ndw7u974eazjaxvfjw23w6xrw689cv0ueuu/realmcheck
[collective]: https://docs.opencollective.com/help/expenses-and-getting-paid/submitting-expenses
[webpackinvoice]: https://opencollective.com/webpack/expenses/352146
[webpackreceipt]: https://opencollective.com/webpack/expenses/352635
[grants]: https://gno.land/r/gnoland/blog:p/funding-program-23q4
[zodiac]: https://github.com/zodiaceco/zodiac-modifier-roles-v2
[allowances]: https://docs.roles.gnosisguild.org/general/allowances
[daokit]: https://github.com/samouraiworld/gnodaokit/blob/b8332969e0cc9c2d1c8739f61b133b6e6a583ae1/README.md
[sponsors]: https://docs.github.com/en/sponsors/getting-started-with-github-sponsors/about-github-sponsors
[lf]: https://www.linuxfoundation.org/research/open-source-funding-2024
[releasetrail]: https://github.com/samertall/releasetrail/blob/6b5df3eb4b8cd1988d38a8c8d533d013246daedd/README.md
[releasetraillive]: https://onyx.testnets.gno.land/r/g1z4kaltz0g3qj5ey8jefjwfkeqah428vv4syy85/releasetrail
[cairnfold]: https://github.com/GGGODLIN/cairnfold
[cairnfoldlive]: https://onyx.testnets.gno.land/r/g1st947gecd43mklw0l87x5f9x3a6fxen9m3hnu0/gate/v1
[packages]: https://docs.gno.land/resources/gno-packages/
[interrealm]: https://docs.gno.land/resources/gno-interrealm-v2/
[storage]: https://docs.gno.land/resources/storage-deposit/
[issue]: https://github.com/gnolang/gno/issues/6519
[quick]: https://docs.gno.land/builders/quickstart/
