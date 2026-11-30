# Judge Path Handoff · Make Shared Budget Understandable Without a Wallet

> The [revised submission plan](../hackathon/submission-plan.md) records the decisions from this review, the verified public repository, and the proposed one-minute spending check. The original critique follows.

**The problem.** A full run of Shared Budget needs four Adena accounts, test GNOT for each account, and role switching. Few judges will do all of that. If they leave after the landing page or the wallet dialog, they never see the product work. That costs points on **User Appeal (20%)** and **Docs & Demo (20%)**. The contracts are fine. The gap is in how the product is presented.

**The goal.** A judge who has no wallet understands the product within one minute and can check every claim on-chain. The full multi-account run stays available as an optional deep dive.

Keep the contracts, the separation-of-duties rules, existing workflows, test labels (`tests/e2e/treasury.spec.ts`) and accessibility roles unchanged. Do not weaken role checks to make the demo easier.

---

## 1 · Make the settled program the first thing a judge sees

- **Landing hero (`app/page.tsx`, `.hero-actions`).** "Open the app" currently goes to `/treasury` with no program selected. Make the primary CTA **"See a finished program (no wallet)"** and point it at `/treasury?program=1&release=2`. Turn "Open the app" into the secondary action, or move it below.
- **README top.** Above "Try the treasury", add one line: **"Judge path: no wallet, about 1 minute"** linking to the settled program and the video. Rename the four-account instructions to **"Full run (optional)"** and keep them below.

## 2 · Add a short guided tour on the settled program

When a visitor opens the settled program without a wallet, show a dismissible 3–4 step guide anchored to the real UI. Keep it skippable and remember the dismissal in `localStorage` inside try/catch.

1. **One fund, two committees.** Point at Available / Reserved / Claimable / Paid. Use one sentence on what each means.
2. **Reservations protect the shared balance.** Show that 900,000 of 1,000,000 ugnot was reserved across both lanes, and why a 200,000 expense was refused even though it fit the Reimbursements caps. Label the refusal as a simulation, as the submission plan requires.
3. **Different rules per policy.** Maintenance needed two of three reviewers. Reimbursements needed one finance officer, who cannot be the recipient. Link the actual vote and decision transactions.
4. **Money left exactly as promised.** Link both payouts and the sponsor refund on Onyx, and show that `funded = available + reserved + claimable + paid` holds.

Every step ends with a transaction link, so a judge can verify the claim instead of trusting the copy.

## 3 · Let judges see each role without signing in

Add a read-only **"View as"** switcher (Sponsor · Coordinator · Reviewer · Clerk · Finance officer · Recipient). It changes which actions appear as available or locked and shows a one-line reason for each, such as "Only the finance officer can decide expenses" or "The recipient cannot approve their own expense". No signing is involved. This makes the multi-role design visible without four accounts, and it shows off the creativity and separation-of-duties story.

Skip this item if time is short. Items 1, 2 and 4 matter more.

## 4 · Test with someone who has never seen it

Before submitting, give someone who has never seen the project only the DoraHacks link. Time them. They pass if, within 2 minutes and without help, they can:

- say what the product does in one sentence,
- explain why the 200,000 expense was refused, and
- open one payout transaction on Onyx.

Record where they got stuck and fix that first.

## 5 · Make the demo video follow the same route

Keep the video to about 2–3 minutes. Show the settled program and the tour first. Then show a short cut of the real multi-account flow, so judges see the actual signing without doing it themselves.
