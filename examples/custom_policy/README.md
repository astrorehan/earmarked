# Add a micro-grant policy to Shared Budget

This realm lets one designated approver award grants from a shared treasury. The treasury enforces the lane caps, holds the funds, and pays recipients when they withdraw.

1. Copy this directory and set your versioned realm path in both `gnomod.toml` and `packagePath` in `custom_policy.gno`. Publish it on a chain with `budget/v2` and `treasury/v3`.
2. As the sponsor, call treasury `CreateProgram` to make a draft, or use an existing draft. Call `AddPolicy(programID, "micro-grants", policyPath, 1000000, 100000, false)` to give the lane a 1 GNOT period cap and a 0.10 GNOT per-grant cap. The lane honors the protected reserve floor.
3. As the same sponsor, call this realm's `Configure(programID, "micro-grants", approver)`. The realm registers itself against the pinned path. Once all lanes have registered, call treasury `Open(programID)` with a positive ugnot deposit.
4. As the approver, call `ApproveGrant(programID, recipient, amount, memo)`. It returns the assigned item ID. As the recipient, call treasury `Withdraw(programID, "micro-grants", itemID)`.

To implement a different approval rule, keep `RegisterPolicy(cross(cur), ...)` in your sponsor setup. Call `Reserve(cross(cur), ...)` to start a hold and use its returned item ID to track decisions in your realm. Call `Approve`, `Reject`, or `Cancel` from the same realm before the deadline.
