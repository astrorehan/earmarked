# Treasurer and approver session

Status on 3 December 2026 is **prepared, awaiting a session**. Allow 15 minutes with a treasurer and a separate approver from the same team outside the Shared Budget project. Have each person use their usual device in a signed-out browser. One person facilitates and records observations.

## Prepare one redacted budget row

Have the team pick an upcoming reimbursement they can discuss. Replace names, vendor, purpose and other identifiers with labels such as “Team A” and “Invoice A.” Keep the relevant amounts and period in the same unit. For sensitive figures, use consistently scaled amounts that preserve the spending decision. Keep the row private during the session.

| Field | Team's redacted value |
| --- | --- |
| Period, lane and proposed amount | |
| Available pool after existing holds and claims | |
| Protected reserve floor | |
| Per-item cap | |
| Period cap and amount already used | |

Privately work out the reference decision before the session. For an ordinary reimbursement, the maximum is the smallest of the item cap, remaining period room, and available pool minus the protected floor. Floor the last two amounts at zero. The smallest room binds. The app exercise uses a shared Onyx fixture with known limits. Use the team's redacted row for their own decision and the fixture to observe the app workflow.

## Run the session

| Time | Prompt and observable pass criteria |
| --- | --- |
| 0–3 min | Give the treasurer the redacted row. Ask, “Can we promise this reimbursement this period? What's the most we could reserve?” Pass when they explain the reference decision and binding limit in their own words. Have the approver record an independent answer before the handoff. |
| 3–7 min | Send the [recorded spending check](https://shared-budget-onyx.vercel.app/?program=1&release=2&block=1468630&amount=200000#live) to the treasurer. Ask them to decide at **200,000 ugnot**, try **100,000 ugnot**, then return to 200,000 and send the result using **Copy this check**. Pass when they identify that 200,000 fits the lane limits and exceeds shared room by 100,000, then recognize that 100,000 fits as a what-if. |
| 7–10 min | Have the approver open only the copied link in a fresh browser session. Ask what they received and which limit binds. Pass if it reopens v2 Program #1 at block **1,468,630**, with **Reimbursements**, **200,000 ugnot** and the same shortfall. Also ask for the maximum they would recommend on the team's private row. |
| 10–13 min | Ask the approver to find the paid Maintenance item linked beside the recorded check and verify it in the raw Onyx receipt. Pass if they find one bank transfer of **600,000 ugnot** and the `Withdrawn` event for Maintenance item #1 at block **1,468,696**. Ask them to explain how the historical payout relates to the rehearsal and what remains to approve on the team's own invoice. [Facilitator's receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f) |
| 13–15 min | Ask each person, “Would you use this check and link for your next expense? Where would the link go, and what would you need before using it?” Capture their answers verbatim with their permission. |

## Record the result

Use a single session record with the date, anonymous team and role labels, app URL and deployed SHA, demo block, device/browser and the reference decision from the redacted row. Save the copied public demo link, payout hash and both participants' intended next use.

| Task | Elapsed time | Observed decision or evidence | Confusion or help given | Pass, assisted, or blocked |
| --- | --- | --- | --- | --- |
| Redacted budget decision | | | | |
| Spending check | | | | |
| Share and reopen | | | | |
| Payout verification | | | | |

Label the outcome as a facilitated user test of the fixture. Reserve claims of pilot use for independently observed team use. Obtain permission before publishing any participant quotes, screenshots or details from their budget.
