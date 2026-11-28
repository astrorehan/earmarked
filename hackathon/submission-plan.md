# Shared Budget submission plan

Planning baseline from **28 November 2026 WIB**. The target was an independently testable release by **14 December** and submission by **16 December**. The reported form deadline was **18 December at 08:00 WIB**. The schedule assumed one developer and included time for Onyx activation. [Idea evaluation](idea-evaluation.md) · [Event schedule][event] · [Reported form deadline][form]

The demonstration shows how an open-source treasury manager can delegate maintenance payments and reimbursements from one fund. The two approval workflows apply different rules while sharing the same available balance. [Product guide](../README.md) · [Contract architecture](../docs/architecture.md)

**Recorded status on 28 November.** Budget v1 and the three v2 realms were live on Onyx. The v2 demo program completed both payouts and the sponsor refund. The public web app read v2 and the v1 archive, including transaction history and period usage. The earlier prototype still displayed **600,000 ugnot** reserved for Maintenance, **300,000** for Reimbursements, and **100,000** available. It demonstrated operator authorization, cross-realm calls, and reservation limits. [Public treasury](https://shared-budget-onyx.vercel.app) · [Release evidence](../docs/ONYX.md) · [Prototype evidence](../spike/README.md)

## User validation

Use the webpack maintenance invoice and expense receipt as an initial scenario. The 30 November goal was to show it to an open-source treasury manager and ask who can commit or approve each expense, when money should be released, and how they determine available funds when bills arrive together. Record one rule or piece of information they consider important and use it in a test. Direct feedback was pending at the planning baseline. The fallback was to use the public examples and have another tester verify the workflow by 14 December. [webpack examples and rationale](idea-evaluation.md#shared-budget)

Start a self-guided test with v2 Program 1.

1. Calculate the available balance after the two reservations and explain why a **200,000 ugnot** expense was rejected even though it fit the reimbursement caps.
2. In **Transactions**, find two Maintenance votes, one Reimbursements decision, both payouts, and the sponsor refund. Follow the transaction link and check the originating period for one payment.
3. In a new testnet program, configure roles and reserve funds using synthetic evidence. Use separate accounts to submit and verify the same proof. Record where the tester needed help, how long the workflow took, and one requested change. [v2 Program 1](https://shared-budget-onyx.vercel.app/treasury?program=1&release=2) · [Treasury walkthrough](../README.md#try-the-treasury)

## Original milestones

Dates are internal targets in WIB. The November evaluation also used **9 December** as a checkpoint for all three realms to be live, with two payouts, an expiry, and a demonstrable rejection. [Initial evaluation](idea-evaluation.md) · [Onyx activation research](event-research.md#onyx-research)

| Target | Planned work | Completion evidence |
| --- | --- | --- |
| **28–30 Nov** | Choose the repository owner and deployer namespace, check how the BUIDL attaches to the event, and verify test accounts and balances. Finalize the program and role interfaces. Validate the webpack example with a prospective user. | The setup-to-payout interface is traceable. Record account roles and test GNOT needs, and keep the prototype ledger available. |
| **1–4 Dec** | Implement Budget and Treasury, including registration, funding, item transitions, closure, and withdrawals. Exercise both policy callers and one unauthorized caller locally. Deploy Budget and the Treasury candidate after testing. | Lint, unit tests, and transaction tests pass. Record the Treasury's transaction hash, simulated cost, and GPAS status. Budget and Treasury are live by the target. |
| **5–8 Dec** | Implement both policies, views, and events. Test locally, deploy after dependencies activate, and write instructions from the steps actually run. | A complete local run covers both approval paths, withdrawals, rejection, expiry, and refund. Record each realm's live status or the reason it is pending. |
| **9–11 Dec** | Run both demos on Onyx with separate signing accounts. Compare program and bank balances, events, hashes, and heights. Correct release issues as needed. | Two recipients receive payouts and the sponsor receives a refund. The evidence shows period rollover and program isolation. |
| **12–14 Dec** | Have a second person follow the README. Match Onyx source to the release commit, record and upload the video, and test the links while signed out. | A tester can find the available balance, explain the failed reservation, and trace payouts independently. The submission materials point to the same release. |
| **15–16 Dec** | Complete and check the organizer questions and the BUIDL, then submit on 16 December. | Save the BUIDL URL, event submission ID, timestamp, and initial dashboard status. Recheck the dashboard and address any organizer requests. |
| **17–18 Dec, 08:00 WIB** | Reserve time for link or submission-status corrections. | The form and dashboard show the release submitted before the deadline. |

The fallback for a weak user example was to revise the demo scenario and check it again. For activation delays, inspect the exact package and dependency paths in GPAS while continuing local testing. Under schedule pressure, prioritize one treasury, both fixed policy workflows, and a repeatable CLI demo. Resolve issues affecting fund movement and authorization first. If the core Onyx flow or independent walkthrough fails at the 14 December checkpoint, fix and rerun it before submission. [Activation guidance](../docs/architecture.md#deploy-and-verify-a-release-on-onyx)

The first implementation task in the original plan was to write Treasury cases for one deposit, two reservations from the same balance, rejection when funds run short, and a complete approved withdrawal. The result would confirm the interface before adding the two decision policies. [Verification matrix](../docs/architecture.md#verification-matrix)

## Demo runs

### Run A with two payouts and a refund

Fund a program with **1,000,000 ugnot**. Set the Maintenance cap to **800,000 ugnot**, the Reimbursements cap to **500,000 ugnot**, and the per-expense cap to **300,000 ugnot**. Make the submissions during one period. The amounts below are the expected ledger totals after each step, in ugnot. [Transactions and final ledger](../docs/ONYX.md#v2-program-1)

| Action | Available | Reserved | Claimable | Paid |
| --- | ---: | ---: | ---: | ---: |
| Sponsor opens the program | 1,000,000 | 0 | 0 | 0 |
| Maintenance reserves 600,000 | 400,000 | 600,000 | 0 | 0 |
| Reimbursements reserves 300,000 | 100,000 | 900,000 | 0 | 0 |
| Simulate a second expense of 200,000 that fits the lane caps and exceeds the available balance | 100,000 | 900,000 | 0 | 0 |
| Finance officer approves the expense and the recipient withdraws | 100,000 | 600,000 | 0 | 300,000 |
| Two reviewers approve the first maintenance milestone | 100,000 | 0 | 600,000 | 300,000 |
| Reserve 100,000 for a second milestone and close issuance | 0 | 100,000 | 600,000 | 300,000 |
| An observer expires the second milestone | 100,000 | 0 | 600,000 | 300,000 |
| An observer finalizes and the sponsor withdraws 100,000 | 0 | 0 | 600,000 | 400,000 |
| The milestone recipient withdraws after closure | 0 | 0 | 0 | 1,000,000 |

Capture state after each Maintenance vote and link each payout. Label the balance rejection as a simulation. Link the settled program's `Render()` view for inspection without a wallet.

### Run B with rollover and program isolation

Open a second program with **400,000 ugnot** and a **200,000 ugnot** Maintenance cap per period while the first program already has state. Reserve **200,000** near the end of period 0 with a deadline in period 1. In period 1, reserve another **200,000** from the remaining balance.

Expire the first item and verify that **200,000 ugnot** becomes available, period 0 usage drops to zero, and period 1 stays at its cap and rejects an additional reservation. Have two reviewers reject the second item so **400,000 ugnot** is available. Top up **100,000** and confirm an available balance of **500,000** and a Maintenance cap of **200,000**. Allow enough blocks for both votes and the top-up before the second period ends. Compare the first program before and after to verify isolation. [v1 Program 2 evidence](../docs/ONYX.md#program-2--rollover-rejection-and-top-up)

## Evidence for judges

| Criterion | Evidence to prepare | How to check |
| --- | --- | --- |
| **Technical Quality · 40%** | Active Gno source, pinned versions, lint and tests, role rules, ledger behavior, and payout and closure evidence. | Match the commit, Onyx packages, and events. Run the local tests from the README. |
| **User Appeal · 20%** | An open-source treasury example, one finding from user validation, and the available balance before each decision. | Ask a second tester to identify the free balance, decision maker, and effect of a canceled claim. |
| **Creativity · 20%** | Two realms with distinct rules affect the same treasury. Existing reservations carry across period boundaries. | Reproduce the shared-balance rejection in Run A and check originating-period usage in Run B. |
| **Docs & Demo · 20%** | A public repository with an English README, `Render()` links, full package paths, and a short video from the same release. | Open the links while signed out and trace one reservation through withdrawal. |

Use the project README for the read-only walkthrough, CLI setup, demo roles, and tests. Link the Onyx transaction tables for both runs. The video target was **90–120 seconds**. Show the treasury manager's problem, the two reservations and rejected request, the distinct approval rules, and the payouts and refund. [Project README](../README.md) · [Onyx evidence](../docs/ONYX.md) · [Reported rubric][event]

Before the planned 16 December submission, check the public repository and video URLs, deployment URL, realm path, contact and team details, prior-work disclosure, KYC readiness, and current terms. A prior screenshot showed **Create a new Build**. Save the BUIDL URL and verify that the event submission is recorded in the Gnome Tavern flow. [Submission procedure][event] · [Official event page][dora] · [Example submission status][kolektif]

[event]: event-research.md
[form]: https://github.com/dunoil/realmcheck/blob/e61fd43b3cdf4325638a7a30398a41deb7fef21c/docs/SUBMISSION.md#2-pre-submit-checklist
[dora]: https://dorahacks.io/hackathon/gnome-tavern/detail
[kolektif]: https://github.com/Zerxxz/kolektif/blob/5bb45dfcefa05427f27ed3e7e45f9ae67ed56968/SUBMISSION.md#12-filed-on-dorahacks-2026-11-27-0000-utc
