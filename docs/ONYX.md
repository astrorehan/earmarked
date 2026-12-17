# Earmarked on Onyx

> **Mainnet.** Release 6 also runs on Gno.land mainnet (`gnoland-1`), under the same deployer and paths: the packages
> since 16 December 2026 and five showcase funds with real GNOT since 17 December. Its record is
> [`MAINNET.md`](MAINNET.md). This page records the Onyx testnet (`onyx-1`), where every release was built and tested
> first and where all of them stay live.

Release 6 (`earmarked/.../v6` + `budget/v4`) is live under deployer `g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6` on chain `onyx-1`, deployed on **7 December 2026** between blocks **1,690,052** and **1,693,399**. Release 5 (`.../v5`, blocks 1,670,512 to 1,670,597) stays live beside it with its own funds. Earlier releases (`v1`–`v4`, `shared_budget/...`) remain live under deployer `g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct` and were verified **2 December 2026 WIB** (`v4`), **1 December 2026 WIB** (`v3`), and 28 November 2026 WIB (`v1`/`v2`). [Onyx RPC](https://rpc.onyx.testnets.gno.land/status) · [GPAS](https://gpas.onyx.testnets.gno.land/)

On 7 December 2026, `vm/qfile` matched all 15 release 6 source files in the current checkout against the Onyx deployment after LF normalization (`gnomod.toml` differs only because the chain rewrites it). The release 5 files are pinned to commit [`10b6968`](https://github.com/astrorehan/earmarked/tree/10b6968f163b8ab71c4b3b2bb07610c9202da6fe); on 3 December 2026, `vm/qfile` matched 8 v3 files and 12 v4 files to the Git snapshots below. Run `node scripts/verify-release-hashes.mjs` to check the checkout against every recorded manifest offline, or add `--onyx` to read each file back from the chain with `vm/qfile` and compare it too. [v3 snapshot](https://github.com/astrorehan/earmarked/tree/689b283921a6b97e5ecd91707ed7fa0cb568e794) · [v4 snapshot](https://github.com/astrorehan/earmarked/tree/7e8e96a4e430602140463dcac8311dc4d2efa899) · [Public smoke results](release-verification.md)

## Release 6 (`earmarked` · Live on Onyx)

> **Status:** Release 6 is live on `onyx-1`, deployed on **7 December 2026** (blocks **1,690,052** to **1,693,399**). All 9 new packages are active, and the four showcases ran with full evidence recorded in [`docs/evidence/release-6.json`](evidence/release-6.json). Fund #3 is the live fund for judging and Fund #4 is the open micro-grants pool. On **8 December 2026** a tenth package, `stipends/v6`, joined the same treasury at block **1,704,125** with no treasury change, and Funds #5 (GovDAO return), #6 (stipends) and #7 (one-signature setup) followed. [Onyx gnoweb Directory (`treasury/v6`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6) · [Fund #1 (settled)](https://earmarked.space/treasury?program=1&release=6) · [Fund #3 (live)](https://earmarked.space/treasury?program=3&release=6) · [Fund #4 (open grants)](https://earmarked.space/treasury?program=4&release=6)

Release 6 keeps every release 5 rule and adds:

- **`deposit/v6`:** deposit addresses made with `cur.Sub()`. Each address belongs to one fund, one bucket (the general pool or a team's earmark) and one refund address. A plain bank send to it becomes that bucket's contribution once anyone calls `Sweep`, and after the close `Return` forwards the address's pro-rata share to the refund address. Coins that arrive when the bucket no longer takes deposits go straight back to the refund address when anyone calls `Sweep`. The address is `chain.DerivePkgSubAddr(deposit realm, Subpath(fund, earmark, refundTo))`, so wallets can compute it off-chain.
- **`open_grants/v6`:** a team rule where anyone applies for a micro-grant paid to their own address. A committee of 1 to 7 reviewers decides by quorum and can approve less than asked, with a reason. Nobody reviews their own application, each applicant has one open application per team, and an application whose review window ends can be expired by anyone.
- **`treasury/v6`:** the gnoweb donor page works (its address check no longer calls `revive()`), directory and error pages are titled `# Earmarked`, and `RegisterFromRegistry` binds a GRC20 token listed in `gno.land/r/nt/grc20reg/v0`.
- **`reimbursements/v6`:** pages name the roles "submitter" and "finance approver".

`budget/v4` is reused unchanged. The evidence commitment domain remains `shared-budget/v1`.

### Release 6 packages and paths

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v4 (`p/`, reused from release 5) | [Source](https://onyx.testnets.gno.land/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4$source) | [1,670,512](https://rpc.onyx.testnets.gno.land/tx?hash=0xc2085b7c572c28361c5e7e8e567d8bf7789d39075bc4374cc823a54d5a715c55) |
| Treasury v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6$source) | [1,690,052](https://rpc.onyx.testnets.gno.land/tx?hash=0xcdc8777567ef709804685ff906ff116e12ac0cb8dfafbecea7403bc3dc5c4153) |
| Maintenance v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v6$source) | [1,690,065](https://rpc.onyx.testnets.gno.land/tx?hash=0x4e7e37af7d09ba58a3c0604f47b0d9d5471cbd6377a081c913155c980d952efe) |
| Reimbursements v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6$source) | [1,690,078](https://rpc.onyx.testnets.gno.land/tx?hash=0x96cebb53d8ac62c399d4e9e59c061a8c3e3a1904b0a35a0ca78af12eba117eea) |
| Optimistic v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6$source) | [1,690,092](https://rpc.onyx.testnets.gno.land/tx?hash=0xb7ca6187e5bdc89ba7347b96a1601d53dd63df4992e9fa3d779fbcd764f55f5e) |
| Escalation v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v6$source) | [1,690,104](https://rpc.onyx.testnets.gno.land/tx?hash=0xa59a90441836720acd2188dfb0c1bc6299bd4fb9b369bbbc6ebeec50e6d5d286) |
| Deposit v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6$source) | [1,690,116](https://rpc.onyx.testnets.gno.land/tx?hash=0x6eadf19aed081a88504e8be5ef176430835604698886eafa6b68060aebe0ed8e) |
| Open Grants v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6$source) | [1,693,399](https://rpc.onyx.testnets.gno.land/tx?hash=0xaef25c7580d4c74de39d6dc825df257d8f2744d3f069d3738cec410ce173d077) |
| Stipends v6 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6$source) | [1,704,125](https://rpc.onyx.testnets.gno.land/tx?hash=0x60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a) |
| Custom Policy v6 (Example) | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/custom_policy/v6$source) | [1,690,260](https://rpc.onyx.testnets.gno.land/tx?hash=0xa32d5d3fb4f67c860764b6bb2767f9cdb5752ff2ad8c402c955df39f9f852811) |
| DAO Sponsor v6 (Example) | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/dao_sponsor/v6$source) | [1,690,270](https://rpc.onyx.testnets.gno.land/tx?hash=0x9efe17d77f3a50221fa15d06c59049efa43c714eeec66bc4a42effc1a08ef0d2) |

### Deploy and showcase procedure (`scripts/onyx_release6.py`)

[`scripts/onyx_release6.py`](../scripts/onyx_release6.py) reuses the release 5 tool for gnokey calls, gas simulation, GPAS polling and resumable evidence. See [`scripts/README-onyx-release6.md`](../scripts/README-onyx-release6.md) for all flags.

```bash
python3 scripts/onyx_release6.py status          # balances, package status, evidence summary
python3 scripts/onyx_release6.py accounts        # 19 showcase keys, topped up from earmarked-deployer
python3 scripts/onyx_release6.py deploy          # 10 packages in dependency order, each waits for GPAS "live"
python3 scripts/onyx_release6.py showcase        # Fund #1 (settled, with a deposit address) and Fund #2
python3 scripts/onyx_release6.py live-showcase   # Fund #3, with the agent's session key
python3 scripts/onyx_release6.py grants          # Fund #4, the open micro-grants pool
python3 scripts/onyx_release6.py govdao-return   # Fund #5, return proof into GovDAO treasury/v0
python3 scripts/onyx_release6.py stipends-showcase  # Fund #6, recurring stipends on stipends/v6
python3 scripts/onyx_release6.py stipends-judges     # Fund #6 Schedule #2, a payment due every ~6 hours for visitors
python3 scripts/onyx_release6.py verify          # read-only page and refusal checks
```

### Why `open_grants/v6` went live last

`open_grants/v6` was first submitted at block [1,690,131](https://rpc.onyx.testnets.gno.land/tx?hash=0x03539ba3c2159318da0fca9cff8129b89991a5303702cadbbf6ccb81e1b2919a). Onyx stores a new package as inert until its code review enables it, and this one stayed in the GPAS review queue with no verdict, while the same code passed `gpao verify-one` locally in 0.2 s. Funds #1 to #3 do not use it, so they ran meanwhile.

Small probe packages under `earmarked/probe/...` narrowed it down to one pattern: calling a method that takes `cur realm` directly on a function's result, `mustLane(programID, lane).vote(cur, ...)`. Every probe with that call stayed inert, and every probe that first bound the lane to a variable (`p := mustLane(programID, lane)`, then `p.vote(cur, ...)`) went live. The release uses the second form, with a comment above `vote`. The two parked submissions were withdrawn with `gnokey maketx rejectpkg` (blocks [1,692,920](https://rpc.onyx.testnets.gno.land/tx?hash=0x8bed6e1c66336ac134920c0883a33b0e4a35d93138ee23e0177fc58d896c7b65) and [1,693,395](https://rpc.onyx.testnets.gno.land/tx?hash=0x6f405468b58750cb0dd2d18bf78b5a76abeaa7606ed1c14a4653fe755bcfec35)), and the fixed package went live at block [1,693,399](https://rpc.onyx.testnets.gno.land/tx?hash=0xaef25c7580d4c74de39d6dc825df257d8f2744d3f069d3738cec410ce173d077). The probe packages are test artifacts, not part of the release: the ten that stayed inert were withdrawn the same way (blocks 1,693,639 to 1,693,648), and the four that went live remain under `earmarked/probe/...`.

### Release 6 · Fund #1 · Settled earmark showcase (`Release 6 Settled Earmark Showcase`)

Release 5's settled story on `v6`, with one addition: a plain bank send to a deposit address. `ID = 1`, `reserveFloor = 100,000`, `govDelay = 5`, 4 teams: `maintenance`, `reimbursements`, `operations` on `escalation/v6` with Petty `20,000` / Standard `100,000`, and priority `emergency`. 21 of 21 assertions passed.

- **Sponsor** opens the general bucket with **600,000 ugnot**; **Donor** earmarks **300,000 ugnot** to `reimbursements`.
- Simulated `maintenance` request for **700,000 ugnot** fails with `funds are earmarked for another lane` (`earmarked_elsewhere`).
- `reimbursements` submits **250,000 ugnot**; the finance approver calls `DecidePartial` for **200,000 ugnot** with a reason ("Excluded non-eligible travel line item"), releasing **50,000 ugnot** back to the earmark; the recipient withdraws **200,000 ugnot**.
- `operations` submits two **80,000 ugnot** requests for the same recipient in the same period: #1 settles at **Tier 2** (finance officer), #2 reaches **160,000 ugnot** of exposure and needs **Tier 3** (finance officer and 2 of 3 reviewers); the recipient withdraws both.
- The sponsor freezes `maintenance` (a simulated submission fails with `lane is frozen`), queues the unfreeze and executes it after the 5-block timelock.
- **Deposit address:** the donor sends **50,000 ugnot** with a plain `bank/send` to the `emergency` deposit address `g1ut7zgakqd3mcva0jepvwpj6mj8etzz3rrst329` (computed off-chain and matched against `DepositAddress` on chain). A keeper calls `Sweep`, and the treasury records the deposit address as the `emergency` earmark's donor.
- The fund closes (`CloseIssuance` → `FinalizeClose`). A keeper calls `Return`, which redeems the deposit address's **50,000 ugnot** and forwards it to the donor's refund address. The donor redeems **100,000 ugnot** from `reimbursements` and the sponsor **440,000 ugnot** from general. Final balance: **950,000 ugnot funded, 950,000 paid, 0 remaining**.
- **Live gnoweb links:** [treasury/v6:1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1) · [Web workspace](https://earmarked.space/treasury?program=1&release=6) · [Donor receipt](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) · [Deposit address (returned)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:1/emergency/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) · [Reimbursements earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:1/earmark/reimbursements) · [Partial expense #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6:1/reimbursements/1) · [Operations Tier 3 (#2)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v6:1/operations/2)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #1 (`ugnot`, 100k floor, 5-block `govDelay`) | [1,693,012](https://rpc.onyx.testnets.gno.land/tx?hash=0x8fac0f93821f23d83456a7809d8927f1f1c4c3a338576d0223c36a727aefeab7) |
| Add 4 teams (`maintenance`, `reimbursements`, `operations`, priority `emergency`) | [1,693,013](https://rpc.onyx.testnets.gno.land/tx?hash=0xde702e231a0daf05112dfc0d31969e475011d7d5fb462f2f5ee955bda443fc12) · [1,693,014](https://rpc.onyx.testnets.gno.land/tx?hash=0xaae789b66c992c74246d8b9b338c8be8e42a4cdb7293257a8457b050193efcfc) · [1,693,015](https://rpc.onyx.testnets.gno.land/tx?hash=0xd279659154425f8b1113af8555ca539424718ed6d715a7595744d00ec7396b4c) · [1,693,016](https://rpc.onyx.testnets.gno.land/tx?hash=0x308d586a441f49b5663920e61d4c7491680c6304441dda8395131f3a2ce5dddb) |
| Configure and register all 4 teams via `cross(cur)` | [1,693,017](https://rpc.onyx.testnets.gno.land/tx?hash=0x8c0722daffd791b33149e4fbfa44fccc6ef28345042f1146cb54ceda58ab8cfd) · [1,693,023](https://rpc.onyx.testnets.gno.land/tx?hash=0xdc584a51bf456914a4af2a339465c15efca505f9ba48af14250c5b728064d9e2) · [1,693,024](https://rpc.onyx.testnets.gno.land/tx?hash=0xa159ca566a1681f91a1656effab85283547fc8760292a718d8cfbad7a51f25e1) · [1,693,025](https://rpc.onyx.testnets.gno.land/tx?hash=0x04e80cd0bbbb73c36c2477991f62a64a2dbab62db43d050fbeaedbc65877dd06) |
| Sponsor opens general (600,000) and donor earmarks `reimbursements` (300,000) | [1,693,026](https://rpc.onyx.testnets.gno.land/tx?hash=0xd0a02901ca7c697cf943ab31f267e68cc0a4dc37e929df718f6061c7e4941a0e) · [1,693,027](https://rpc.onyx.testnets.gno.land/tx?hash=0x36d4aec0e93fa13190e2daf12310cf85aae881bb59f527c3210a21c600ed61e1) |
| Simulated `maintenance` 700,000 refused (`funds are earmarked for another lane`) | Simulated at block 1,693,027 (no broadcast) |
| `reimbursements` #1: submit 250k → `DecidePartial` 200k → withdraw 200k | [1,693,028](https://rpc.onyx.testnets.gno.land/tx?hash=0xbad14416d2a8a740da87a195658aa7b6d46f221088f922b977d25381111034e4) · [1,693,030](https://rpc.onyx.testnets.gno.land/tx?hash=0xa33389bb9a9668f75b97214fe80ccbd3d8dce99a4897c2d0da9ab468e4aff7eb) · [1,693,032](https://rpc.onyx.testnets.gno.land/tx?hash=0x635ee3a1763012b8357b330a6aac24eecec671b1eed7664ac2eaa0723162b245) |
| `operations` #1 (80k, Tier 2): submit → finance approve | [1,693,034](https://rpc.onyx.testnets.gno.land/tx?hash=0xa2065356fcce2a86e5037583a1c1ec92030503d61f49c160de021fcc1b5230af) · [1,693,036](https://rpc.onyx.testnets.gno.land/tx?hash=0xe6e978082446c880ac9716629eb82907100b30e9187390d8fc88a745c2f6f47a) |
| `operations` #2 (80k, Tier 3 anti-splitting): submit → finance → reviewer1 → reviewer2 | [1,693,038](https://rpc.onyx.testnets.gno.land/tx?hash=0x2933cc21bdb95dcbb0d3459120029598086951083dfa8d11141996da33593dce) · [1,693,039](https://rpc.onyx.testnets.gno.land/tx?hash=0x383f92f4dce6b5143e185e6c154c28fb7b8f3e11cf884f65a870be7f5a091845) · [1,693,042](https://rpc.onyx.testnets.gno.land/tx?hash=0xbad45ed4cade2e24c3bec9d65be86f7ef8f6e50236cf4f58f2efa4a773ae6946) · [1,693,044](https://rpc.onyx.testnets.gno.land/tx?hash=0xc876f7da6618a535246d11f1497d08035a32070f9892ade2e15815f06e09b4e2) |
| `operations` withdrawals (#1 and #2, 80k each) | [1,693,046](https://rpc.onyx.testnets.gno.land/tx?hash=0xaaedd1f4a4fc8a4003acf1ed12f07c272c0094e082a5abd6aa5529cfc0a826f6) · [1,693,047](https://rpc.onyx.testnets.gno.land/tx?hash=0xb5032ac5cc58106405df508fa0e0d2f85d27938f6f6c6854fd2bc9b1c0b1bd61) |
| `FreezeLane("maintenance")`, simulated submit refused (`lane is frozen`), `QueueUnfreezeLane` → `ExecuteUnfreezeLane` | [1,693,048](https://rpc.onyx.testnets.gno.land/tx?hash=0x921eb8376142f5f376fdd0179d54a7156bdc4fecac9030546d6a229059ed5036) · [1,693,050](https://rpc.onyx.testnets.gno.land/tx?hash=0x7ee1ffc10e646c49b2af7da8b7579f76169cbf39921a1e09406b1e2b9afb3ee6) · [1,693,057](https://rpc.onyx.testnets.gno.land/tx?hash=0x5c0f3eaeeec20a512246602c9ba276ba86c57062a3cdf4abddd874a1e873fb99) |
| Plain `bank/send` of 50,000 to the `emergency` deposit address → keeper `Sweep` | [1,693,058](https://rpc.onyx.testnets.gno.land/tx?hash=0x7eb4ab19b8e4ce7905e0fef307b81768e350bb9ad1a4614501e3f063f9072319) · [1,693,059](https://rpc.onyx.testnets.gno.land/tx?hash=0xc1c08a3a7525732cc5de76541d07244f91ff72531f459798c1b8dd564b46b762) |
| `CloseIssuance` → `FinalizeClose` → keeper `Return` (50k to the refund address) → Donor `Redeem` 100k → Sponsor `Redeem` 440k | [1,693,060](https://rpc.onyx.testnets.gno.land/tx?hash=0xb1442897a70a07e98881c81d36453c05c7b2d7c0622a35855a1f910390d2e5fb) · [1,693,061](https://rpc.onyx.testnets.gno.land/tx?hash=0x5ed2f2d7d750c0bf9cfa68169134d7cd40dfc90b423b4efdfd60b651b327dd02) · [1,693,062](https://rpc.onyx.testnets.gno.land/tx?hash=0x27894bcbfec9c50b9b91c18b9f1eb49b8d17a144120ec5ed7dc7de4db6281ef7) · [1,693,063](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ed1716fe5f1d3c0072fe81eed34e5d75d22ab0d45eb49e476d357aa4e7f936) · [1,693,064](https://rpc.onyx.testnets.gno.land/tx?hash=0x720c90b26221d27b6ee8593d17665f18e89e36e73519aa1ec8c5588ca590b395) |

### Release 6 · Fund #2 · Short-hold run (`Short-Hold Earmark Showcase`)

Fund #3's story with shorter schedules (`periodBlocks = 200,000`, `issueBlocks = 800,000`, `maxHold = 200,000`, 150,000-block holds), so its pending requests lapse after about a week. 15 of 15 assertions passed. [treasury/v6:2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:2) · [Web workspace](https://earmarked.space/treasury?program=2&release=6)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #2, add 5 teams, configure them | [1,693,066](https://rpc.onyx.testnets.gno.land/tx?hash=0x4dbaef3704b5bb49316f9270c6b400ad499c7a1c44723e149ead5784d57204a1) · [1,693,067](https://rpc.onyx.testnets.gno.land/tx?hash=0xed087c0fedf77baa8e1b81971423f1df864ee0f8cb2f07d2e561beb8115e2253) · [1,693,068](https://rpc.onyx.testnets.gno.land/tx?hash=0xd748227a772df838560b05b81f20335744fc1096804f17881a04186ad837fa13) · [1,693,069](https://rpc.onyx.testnets.gno.land/tx?hash=0x2adee7e44a0dc0ef17f12ae7d9f63b237a777c452f6d40f461929519834c3582) · [1,693,070](https://rpc.onyx.testnets.gno.land/tx?hash=0xb82fd26f58f6456e8c607750588427f99571c02300d41d97e4364810368bf1c2) · [1,693,071](https://rpc.onyx.testnets.gno.land/tx?hash=0x386b321b22ed1b6561cf71bda62872f065b72c43a09f11029edc5d9777cb4098) · [1,693,072](https://rpc.onyx.testnets.gno.land/tx?hash=0x576b6c166f2ec9370203a719ebdedc1ad65acaa2b74e76d2461956052d0d5475) · [1,693,073](https://rpc.onyx.testnets.gno.land/tx?hash=0x740d594f120a95ede800caa9f19d4fcf0bd3a1156f0e991cc0c0f7adcb8d603d) · [1,693,074](https://rpc.onyx.testnets.gno.land/tx?hash=0xb9f360e219bffb599c69041548fe338e6f758e5e34dab2af6b78fc2f7a5161fc) · [1,693,075](https://rpc.onyx.testnets.gno.land/tx?hash=0x97f148cb97f85d133a76b85844ff3c3f1fa0a3dd575f43e452cfd2ca36ff07bf) · [1,693,076](https://rpc.onyx.testnets.gno.land/tx?hash=0x365cb3ade6c2872645e4a3be4c6acec5ecf484ad1590a0fa3805cee2479305e1) |
| Open (800k) and earmarks (`reimbursements` 400k, `agent` 150k) | [1,693,077](https://rpc.onyx.testnets.gno.land/tx?hash=0x9272670e17e52c45b8f81dae88e13bdccca591ca85a035a510d57926fb3ba99e) · [1,693,078](https://rpc.onyx.testnets.gno.land/tx?hash=0xccf40587208391ca18accff2feb267de29d1015931db6a9223f2d9e89d207f9b) · [1,693,079](https://rpc.onyx.testnets.gno.land/tx?hash=0x12ca32ee774cf82354e97e024017daea1ccb235498103e38c12ec5ceb8ae83db) |
| Pending requests: `maintenance` #1 + vote, `reimbursements` #1, `operations` #1 + finance vote, `emergency` #1 | [1,693,080](https://rpc.onyx.testnets.gno.land/tx?hash=0xd0e4c8285e9338d6d5b8c7c5bfde2f132cc655d431bf942f14940d2651a2475c) · [1,693,081](https://rpc.onyx.testnets.gno.land/tx?hash=0xbabc8eae81b62ca6140411eee64095057b90f7fa87297bb9ecc19dc45eacd65f) · [1,693,082](https://rpc.onyx.testnets.gno.land/tx?hash=0x1ac3161ba40abb01f60928077b415a6292bdcac984e93b0f0e3d3d834e6e4898) · [1,693,083](https://rpc.onyx.testnets.gno.land/tx?hash=0x72b472796a58fba36e6d1b9f8a925b6225a097fe653acdfb546999944fc5ce97) · [1,693,084](https://rpc.onyx.testnets.gno.land/tx?hash=0x9e8c97b7f7d02ef69a0db396232a769086978e7ed7acb0bf36de4a35775c5493) · [1,693,085](https://rpc.onyx.testnets.gno.land/tx?hash=0x7a421316c6fd6e3e954b47b68b738bbc4d3deddc773186a93375d55fa1ae527d) |
| `agent`: #1 propose → settle → withdraw; 80k refused in simulation (block 1,693,087); #2 propose → veto; #3 open | [1,693,087](https://rpc.onyx.testnets.gno.land/tx?hash=0x3cbf146947904f95e483de6239d478b900ae1ea7530e2e844eb396bd5978750c) · [1,693,120](https://rpc.onyx.testnets.gno.land/tx?hash=0x7f863959ef390e769f010cd67769cb61a4dba7328e695dce868cdd0cfbc62b7f) · [1,693,121](https://rpc.onyx.testnets.gno.land/tx?hash=0xe6fe59f17aa818fdbdfe169755b46b219bdc18ea1de69c9e40c446495dd3b939) · [1,693,089](https://rpc.onyx.testnets.gno.land/tx?hash=0x8d9222a1f8a110fe37226febad45a157b7916a4d1cee7c5afc7a0b3f72aec4af) · [1,693,090](https://rpc.onyx.testnets.gno.land/tx?hash=0x231b0f6d00f4317ed66f0b6279d059953c9d431955504ab80eda4694f0f0b1da) · [1,693,122](https://rpc.onyx.testnets.gno.land/tx?hash=0xd66f0b33cb2932dba4bf39283561649a76492a756305143e8664e7a6224011a7) |

### Release 6 · Fund #3 · Live showcase for judging (`Gno Ecosystem Q1 Earmarked Grant`)

The live fund. `periodBlocks = 1,000,000`, `issueBlocks = 3,000,000`, `maxHold = 1,000,000`, `reserveFloor = 100,000`, `govDelay = 10`, and a **900,000-block hold** on every pending request, so they stay open through judging (deadlines around block 2,593,171). Run on **7 December 2026** between blocks **1,693,157** and **1,693,244**; 15 of 15 assertions passed before the session-key proposal.

- **Sponsor** opens general with **800,000 ugnot**; **Donor** earmarks **400,000 ugnot** to `reimbursements` and **150,000 ugnot** to `agent`.
- Pending requests: `maintenance` 300,000 (1 of 2 votes, from general), `reimbursements` 150,000 (awaiting the finance approver, from its earmark), `operations` 120,000 at Tier 3 (finance voted, awaiting 2 reviewers, from general), `emergency` 180,000 (in a 50,000-block challenge window, from general).
- **AI agent team** (`agent` on `optimistic/v6`: item cap 50,000, period cap 150,000, 30-block guardian window). Every proposal commits a decision record (what the agent checked with `CheckSpend` and why); the record text and nonce are in `docs/evidence/release-6.json` (`agent_records`), so anyone can recompute the commitment with the MCP `verify_evidence` tool.
  - Proposal 1: 40,000 to `payee2` → window passes → a separate **keeper** settles it → `payee2` withdraws.
  - An 80,000 proposal is **refused by the chain** (`item cap exceeded`) in simulation at block 1,693,178.
  - Proposal 2: 45,000 vendor prepayment → **vetoed** by `guardian1` ("No invoice yet. Resubmit with the invoice.").
  - Proposal 3: 30,000 faucet refill → open for any keeper to settle.
  - **Session key:** the agent's account grants `earmarked-agent-session` a gnokey session limited to `vm/exec:.../optimistic/v6`, 30 days and a 2 GNOT spend limit. The same session key is refused a 1 ugnot bank send (`session not allowed error`, simulated at block 1,693,242). Proposal 4 (20,000 ugnot of indexer credits) is signed with the session key; the realm sees the agent's own address as the proposer, so the team rules are unchanged.
- Balances at block 1,693,463, after the story: **1,350,000 funded**, **510,000 available**, **800,000 reserved** across 6 holds, **40,000 paid**. The `CheckSpend` routes give the same verdicts as release 5's Fund #3:
  - [`maintenance` 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/300000) → **FAIL (`earmarked_elsewhere`)**
  - [`maintenance` 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/150000) → **FAIL (`reserve_floor`)**
  - [`reimbursements` 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/reimbursements/300000) → **PASS** (250,000 earmark + 50,000 general)
  - [`emergency` 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/emergency/150000) → **PASS** (may use the reserve floor)
  - [`agent` 80,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/agent/80000) → **FAIL (`item_cap`)**
- **Live gnoweb links:** [treasury/v6:3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3) · [Web workspace](https://earmarked.space/treasury?program=3&release=6) · [Donor receipt](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) · [Reimbursements earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/earmark/reimbursements) · [Agent earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/earmark/agent) · [General bucket](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/earmark/general)
- **Live team pages:** [Maintenance #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v6:3/maintenance/1) · [Reimbursements #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6:3/reimbursements/1) · [Operations #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v6:3/operations/1) · [Emergency #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/emergency/1) (challenge window ends at block 1,743,176) · [Agent team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent) ([Settled #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/1) · [Vetoed #2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/2) · [Open #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/3) · [Session-key #4](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v6:3/agent/4))

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #3 (`ugnot`, 100k floor, 1,000,000-block periods, 3,000,000-block issuance, 1,000,000-block max hold, 10-block `govDelay`) | [1,693,157](https://rpc.onyx.testnets.gno.land/tx?hash=0x1949cf19aeb1508f205a101f0f812af94b9d98b2fbf91156905f1b3f7d4e8f55) |
| Add 5 teams (`maintenance`, `reimbursements`, `operations`, priority `emergency`, `agent`) | [1,693,158](https://rpc.onyx.testnets.gno.land/tx?hash=0xd886911b1d168bfe44b6a5d863d0735ed2d12f85a45d289ee111884ee942922e) · [1,693,159](https://rpc.onyx.testnets.gno.land/tx?hash=0x06ab6d6a6de5ab3aed55419cfa497994c2ecbef1c4d69b0e2536272f1f41fb2f) · [1,693,160](https://rpc.onyx.testnets.gno.land/tx?hash=0x499dca36edc6127aa0081d6d9a0f978f7bea0c730697bd2692c50852ed7b698e) · [1,693,161](https://rpc.onyx.testnets.gno.land/tx?hash=0xd838fd22cfc359e035c48fe1f5995bfdd73fe1cef96d872e107f8ecc19904e39) · [1,693,162](https://rpc.onyx.testnets.gno.land/tx?hash=0x2caab716b0bbdb9e7da933c1bea2b6f267f127a1829f4d6e12917e86cb38a408) |
| Configure and register all 5 teams via `cross(cur)` | [1,693,163](https://rpc.onyx.testnets.gno.land/tx?hash=0x220106afad6f7b7ccf9a688c346c4ea388113334b3c77391fc56719348bb7976) · [1,693,164](https://rpc.onyx.testnets.gno.land/tx?hash=0xb8bbfd9718dc46ad98847723e250792e427d543f0dae9aef4b4c81080e2c28e3) · [1,693,165](https://rpc.onyx.testnets.gno.land/tx?hash=0xe3839fe68f7eada7b6de079e38ea04b49873344cd0cf3e50bd825ed7da54769b) · [1,693,166](https://rpc.onyx.testnets.gno.land/tx?hash=0xf8581f9f0380aa88f3cbfd6963c0eeda6aac866eeb7cae5fd1cb1b344bcb223e) · [1,693,167](https://rpc.onyx.testnets.gno.land/tx?hash=0x4a3ccb3ebce43744411d7a46add8422e7fb1a8e2f145c82621c242b620340d36) |
| Sponsor opens general (800k) and donor earmarks `reimbursements` (400k) and `agent` (150k) | [1,693,168](https://rpc.onyx.testnets.gno.land/tx?hash=0x3e99b00eecff05edcdaec9b6b5ae8b466bd41df783cc1fd903bbdf427b0cf2a6) · [1,693,169](https://rpc.onyx.testnets.gno.land/tx?hash=0xdd4c37893a8f58243fd48574811182df22806d122ee30c276525794f4a3e5da4) · [1,693,170](https://rpc.onyx.testnets.gno.land/tx?hash=0x99a357aab3b48b0d1e662aff91662e773977fe7e168486ff1cfec41544ccc4a4) |
| `maintenance` #1 (300k, 900,000-block hold): submit → reviewer1 vote | [1,693,171](https://rpc.onyx.testnets.gno.land/tx?hash=0xc27641afbc5453b5bb8a883de159a2328950ca150320562e630f01ce8847673d) · [1,693,172](https://rpc.onyx.testnets.gno.land/tx?hash=0x7471feef09e38d4654f6d6f3cbd66094b1200d693c621623f1550a2dd1c99767) |
| `reimbursements` #1 (150k) submit; `operations` #1 (120k, Tier 3) submit → finance vote; `emergency` #1 (180k) propose | [1,693,173](https://rpc.onyx.testnets.gno.land/tx?hash=0x0b1093f00f0def17280ffff83f03bfa50d30f37a7d5bcf56ddc0d1f705e7e682) · [1,693,174](https://rpc.onyx.testnets.gno.land/tx?hash=0x11f0de11dd2ef91c29ad0b66ddfe3f20bfbbebb9e3a367c104d8e055a48419d3) · [1,693,175](https://rpc.onyx.testnets.gno.land/tx?hash=0xe51db5a7f197a8daf1d05c2cf85b4ac7fb04d8120048a17468f4e143ab711880) · [1,693,176](https://rpc.onyx.testnets.gno.land/tx?hash=0x5f15cd8e3ba679b71dafe65bdc4a130755438e14ce79eeac757acd671de5b7c9) |
| `agent` #1 (40k RPC credits): propose → keeper `Settle` → `payee2` `Withdraw` | [1,693,178](https://rpc.onyx.testnets.gno.land/tx?hash=0x2f7c68366f6cf13a04dc284561e0b6a9609adfa0d9ab62885fbc5ae25ce2533f) · [1,693,211](https://rpc.onyx.testnets.gno.land/tx?hash=0x7ce090be9933d0ff294f0560f3b4cb15e1144658f4c0b00f445a32e4abfd369a) · [1,693,212](https://rpc.onyx.testnets.gno.land/tx?hash=0x0074195e1c4852a4e8bfa1d76fde149cef26716ef3e6eb983c5cfaa467ce5999) |
| Simulated `agent` 80,000 overspend refused (`item cap exceeded`) | Simulated at block 1,693,178 (no broadcast) |
| `agent` #2 (45k vendor prepayment): propose → `guardian1` `Veto` | [1,693,179](https://rpc.onyx.testnets.gno.land/tx?hash=0x7134b911eebea0faa3da4c67517cbef200989b9b7371239a6af581fb597298e8) · [1,693,180](https://rpc.onyx.testnets.gno.land/tx?hash=0x816411388a0785409a9aec1ee19c0881d8afa86312999e5fdc6a28229d5eee2f) |
| `agent` #3 (30k workshop faucet refill): open for any keeper to settle | [1,693,240](https://rpc.onyx.testnets.gno.land/tx?hash=0x44e493a1448e91edc9032f93a2e9518ae20e12edaec15cdcb42c49e5770b415c) |
| Session key: `gnokey maketx session create` (`vm/exec:.../optimistic/v6`, 30 days, 2 GNOT) → bank send refused in simulation → `agent` #4 (20k) proposed with the session key | [1,693,242](https://rpc.onyx.testnets.gno.land/tx?hash=0xdc0a6bed6d48ebec5c2d019dc43682de4eda56f24cfe2981d503577338865824) · simulated at block 1,693,242 · [1,693,244](https://rpc.onyx.testnets.gno.land/tx?hash=0xf06b5f843f18ccca7fe7a454f9afd457fc022773402efb62b3a0df14f9a5ea44) |

### Release 6 · Fund #4 · Gnome Tavern Open Micro-Grants Pool

An open grants fund: `ID = 4`, no reserve floor, two `open_grants/v6` teams (`docs` and `tooling`, each with a 400,000 period cap and a 100,000 item cap). Each team's committee is `reviewer1`, `reviewer2` and `reviewer3` with a quorum of 2, up to 10 open applications and a 900,000-block review window. 11 of 11 assertions passed.

- **Sponsor** opens general with **300,000 ugnot**.
- **Community earmark through a deposit address:** the donor sends **200,000 ugnot** with a plain bank send to the `docs` deposit address `g16lz5yaeyc4w8sewutc72qnuhkz589ex9rdff2h`, and a keeper sweeps it into the `docs` earmark. The donor also earmarks **100,000 ugnot** to `tooling` with `Fund`.
- **Partial grant:** `applicant1`, an outside address, applies for **60,000** on `docs` ("Indonesian translation of the Gno.land docs"). `reviewer1` approves **50,000** with a reason ("Core concepts first, the rest next round"), `reviewer2` approves, and the quorum grants the smaller amount. `applicant1` collects **50,000** from the treasury.
- **Refusals in simulation:** a **150,000** application (`item cap exceeded`), a second open application from the same applicant (`you already have an open application in this lane`), and `reviewer3` approving their own application (`reviewers cannot review their own application`).
- **Waiting for review:** `applicant2` asks **80,000** on `tooling` for a session-key helper (1 of 2 approvals), and `reviewer3` asks **20,000** on `tooling` (only the other two reviewers can decide it).
- **Live gnoweb links:** [treasury/v6:4](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:4) · [Web workspace](https://earmarked.space/treasury?program=4&release=6) · [Docs grants](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs) · [Partial grant #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs/1) · [Tooling grants](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/tooling) · [Deposit addresses](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:4) · [Docs deposit address](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:4/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #4 (`ugnot`, no floor), add `docs` and `tooling` on `open_grants/v6`, configure both committees | [1,693,414](https://rpc.onyx.testnets.gno.land/tx?hash=0xa24aa2547b3e72076167a5a515c48aa0b9383033857e45b96cbf4ba799a7f4d5) · [1,693,415](https://rpc.onyx.testnets.gno.land/tx?hash=0xb1d95ec3166dae158249efae0e2e3be86d588953e296c20b6a7cb1c6812ea062) · [1,693,416](https://rpc.onyx.testnets.gno.land/tx?hash=0xc9479b202043bd9bd2970b2a55c6349bd31e38424f50b4a027fe33897b8a263e) · [1,693,417](https://rpc.onyx.testnets.gno.land/tx?hash=0x9d16427dced81de462a642688cbf66efe32a341fc08cf949efb39eb3a1505b26) · [1,693,418](https://rpc.onyx.testnets.gno.land/tx?hash=0x5b75e18a13fa22003e667fa6d0c4547beaf5096a10de497bc696ea83fb102749) |
| Sponsor opens general (300k) | [1,693,419](https://rpc.onyx.testnets.gno.land/tx?hash=0x5cf56ad5f62ad6f2ec8dd043552b817c72a2aee88cb90f8cdc9acaf77da42c93) |
| Plain `bank/send` of 200k to the `docs` deposit address → keeper `Sweep`; donor earmarks `tooling` (100k) | [1,693,420](https://rpc.onyx.testnets.gno.land/tx?hash=0x98d753248a5eb40743c00e4c2fd8dcbfdcec8fe9e0689f07de9f981b56de106b) · [1,693,421](https://rpc.onyx.testnets.gno.land/tx?hash=0x12250ca1e3505ac9f3e484a7b3c7b2effe2282a0b9346a5c10f48efa1e311de0) · [1,693,422](https://rpc.onyx.testnets.gno.land/tx?hash=0xf2bf14ac9ee074ba2104b81bf6f2ff3ac36a35e0a88a9936a63c8b5cdee005f6) |
| `docs` #1: `applicant1` applies (60k) → `reviewer1` approves 50k with a reason → `reviewer2` approves → `applicant1` collects 50k | [1,693,423](https://rpc.onyx.testnets.gno.land/tx?hash=0x0eda0ef8f925ae62066f42268fb2b9a118031674e5ac52347733e347a85d963c) · [1,693,424](https://rpc.onyx.testnets.gno.land/tx?hash=0x26a055fd8e958c7be1db59bf1adcde51e5173a797d96ca77abea9270e7820a2c) · [1,693,425](https://rpc.onyx.testnets.gno.land/tx?hash=0x865a11e92a03aca8d58f24db3f126893a2cf96419754c28ed2d619818d9f1996) · [1,693,426](https://rpc.onyx.testnets.gno.land/tx?hash=0xc150feb8d7806ae5806ce1b66c0d267c44f7be618b2165b316e807da68842836) |
| Simulated 150k application refused (`item cap exceeded`) | Simulated at block 1,693,426 (no broadcast) |
| `tooling` #1: `applicant2` applies (80k) → `reviewer1` approves; a second open application is refused in simulation | [1,693,428](https://rpc.onyx.testnets.gno.land/tx?hash=0x75095ffb8af08df3a5a81293216adf184239c0fbc573fc2d4723f4140107ddf3) · [1,693,429](https://rpc.onyx.testnets.gno.land/tx?hash=0xbc0c05c3cdb66e24a2245722bef3d3535d0414fca7f60ecdf8d500e91f3d2e86) · simulated at block 1,693,429 |
| `tooling` #2: `reviewer3` applies (20k); their own approval is refused in simulation | [1,693,431](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a64f2c2fabf2c48d730c09b7443d65bb0c8a6d43559735a452679e34897ecd4) · simulated at block 1,693,431 |

### Release 6 · Fund #5 · GovDAO treasury return proof (`GovDAO Return Proof`)

Proves the return leg from an Earmarked deposit address straight back into Gno.land's live GovDAO treasury realm (`gno.land/r/gov/dao/treasury/v0`, address `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`, live on [Onyx](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0) and [mainnet](https://gno.land/r/gov/dao/treasury/v0)). Run on **8 December 2026** between blocks **1,703,882** and **1,703,895**; 16 of 16 assertions passed and full evidence is under `govdao_return` in [`docs/evidence/release-6.json`](evidence/release-6.json).

- **Scope of the Onyx proof:** Only GovDAO members can create and pass proposals on chain, so a passed GovDAO vote was not run on Onyx (the full proposal, vote, execution and return path is tested locally in [`examples/govdao_funding/propose_test.gno`](../examples/govdao_funding/propose_test.gno)). On Onyx, a showcase account funded the deposit address with a plain `bank/send`, proving the sweep, partial spend, close and return leg into the real GovDAO treasury realm.
- **Setup:** `ID = 5`, `ugnot`, `reserveFloor = 0`, `govDelay = 0`, one `reimbursements/v6` team (`ops`, caps 500,000). Sponsor opened general with **100,000 ugnot**.
- **Deposit address for GovDAO:** `g1x7puf9rvx78ycj6hyazqyqhh95yz8l6y5sk7a4` (`Subpath = 5/ops.lane/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`), verified against `deposit/v6.DepositAddress`. Before the return, `bank/balances/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t` was **0 ugnot**.
- **Flow:** **200,000 ugnot** sent via `bank/send` → keeper calls `Sweep` → `ops` spends **50,000 ugnot** under dual control (`clerk` submits, `finance` approves, `payee1` withdraws) → sponsor closes and keeper finalizes → keeper calls `deposit.Return`, forwarding **150,000 ugnot** straight to `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t` → sponsor redeems **100,000 ugnot** from general. Final balance: **300,000 ugnot funded, 300,000 paid, 0 remaining**.
- **GovDAO treasury after:** `bank/balances/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t` rose from **0** to **150,000 ugnot** (+150,000), and `vm/qrender gno.land/r/gov/dao/treasury/v0:` displays `| ugnot | 150000 |` under **Coins Banker**.
- **Live gnoweb links:** [treasury/v6:5](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:5) · [Ops earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:5/earmark/ops) · [Expense #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v6:5/ops/1) · [GovDAO deposit address](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:5/ops/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t) · [GovDAO treasury on Onyx](https://onyx.testnets.gno.land/r/gov/dao/treasury/v0) · [GovDAO treasury on mainnet](https://gno.land/r/gov/dao/treasury/v0)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #5 (`ugnot`, no floor), add `ops` on `reimbursements/v6`, configure `clerk`/`finance`, open general (100k) | [1,703,882](https://rpc.onyx.testnets.gno.land/tx?hash=0x5f60b5a3c6c8defc2eec797e5bdb45ccfd894042b5992de35447e844b4704f59) · [1,703,883](https://rpc.onyx.testnets.gno.land/tx?hash=0xe193dbdda307ed32af41cc861d8e6f7ec8008908b6c0b3aa739ddbf511f61afa) · [1,703,884](https://rpc.onyx.testnets.gno.land/tx?hash=0xa5a8cc8bc6abb1861d3d3e14799cbced95b29046104f0254bff5ebbde444ea45) · [1,703,885](https://rpc.onyx.testnets.gno.land/tx?hash=0x2de582741bd385495c4e8471f3f7552fc31a77b089c11a22bcb788ee5517f74f) |
| Plain `bank/send` of 200k to the GovDAO deposit address `g1x7puf9rvx78ycj6hyazqyqhh95yz8l6y5sk7a4` → keeper `Sweep` | [1,703,886](https://rpc.onyx.testnets.gno.land/tx?hash=0x9d5b095d978792f5487176dd190230a9aee7f9588eef71c7180be6334e010701) · [1,703,887](https://rpc.onyx.testnets.gno.land/tx?hash=0x52f58a21229ea354fc610bf4d197c20bd1fef0075bd220835f87105e972b7bcf) |
| `ops` #1 (50k): `clerk` submits → `finance` approves → `payee1` withdraws | [1,703,888](https://rpc.onyx.testnets.gno.land/tx?hash=0xb26773c2c5e58334c74947840554b3af47e14090b63787c3de004edc22906b56) · [1,703,890](https://rpc.onyx.testnets.gno.land/tx?hash=0x5dee5c71dea468c85d3b9bc144949f0be9fe2a285994be66382a9e1f645dcdbf) · [1,703,891](https://rpc.onyx.testnets.gno.land/tx?hash=0x34f2cf770a53fd92e1a3309389f5d93a7d9c213071652bb796f787939c0e81ef) |
| `CloseIssuance` → `FinalizeClose` → keeper `deposit.Return` (150k to `g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t`) → Sponsor `Redeem` (100k general) | [1,703,892](https://rpc.onyx.testnets.gno.land/tx?hash=0x8bff7c13982a0cd1a9b83ab535d2f02d4bb82c65d8f1bd7ea7b54e8df2b4f0af) · [1,703,893](https://rpc.onyx.testnets.gno.land/tx?hash=0xca142d76eb83bf927df76b7c5406a1091e7149b9e8aa3e9a25685ff0be127ce1) · [1,703,894](https://rpc.onyx.testnets.gno.land/tx?hash=0x0a1ef93ae05a1b96efde574929d090a83d129ed3f850ab997793519ce60da83b) · [1,703,895](https://rpc.onyx.testnets.gno.land/tx?hash=0x03648bff065ca022418ddb3ce5b82ef2a4146506d1f8489e7e90e282b5a775ad) |

### Release 6 · Fund #6 · Contributor Stipends (`stipends/v6`)

Proves that a new team rule plugs straight into the already-deployed `treasury/v6` with no change to the treasury. `stipends/v6` was deployed on **8 December 2026** at block [1,704,125](https://rpc.onyx.testnets.gno.land/tx?hash=0x60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a) and activated by GPAS in 41 s (`status = live`). Fund #6 ran between blocks **1,704,137** and **1,704,177**; 19 of 19 assertions passed and full evidence is under `stipends_showcase` in [`docs/evidence/release-6.json`](evidence/release-6.json).

- **Setup:** `ID = 6`, `ugnot`, `reserveFloor = 20,000`, `govDelay = 10`, one `stipends/v6` team (`stipends`, period cap `100,000`, item cap `50,000`, 2-of-3 approvers `reviewer1`, `reviewer2`, `reviewer3`). Sponsor opened general with **150,000 ugnot**.
- **Schedule #1:** `reviewer1` proposed **20,000 ugnot every 30 blocks for 3 payments** ("Monthly contributor stipend") to `payee1` (`g1wv9nlntnwn870wqmmcc9x59fu5hlpqrsnchzf8`). `reviewer1` and `reviewer2` approved it at block **1,704,144**, setting the first due block to **1,704,174**.
- **Refusal in simulation:** `keeper` simulated `PayDue` at block **1,704,144** and was refused with `payment is not due yet`.
- **Permissionless `PayDue` and `Withdraw`:** after block **1,704,174**, `keeper` (a third account) ran `PayDue` at block **1,704,176**, which reserved and approved treasury item `#1` in one call under the treasury's own caps and reserve floor. `payee1` withdrew **20,000 ugnot** at block **1,704,177**.
- **Left active for judges:** Schedule #1 remains active with **2 of 3 payments remaining** (next due block **1,704,204**, catching up one installment per `PayDue` call). Final verified balance after payment #1: **150,000 ugnot funded, 130,000 available, 20,000 paid**.
- **Schedule #2, a payment due every ~6 hours through judging:** `reviewer2` proposed **500 ugnot every 5,838 blocks (~6 hours) for 60 payments** ("Community moderator stipend") to `payee2` (`g1vczd3m2zx3jrcgp3qt96aclg949htu56gxk54w`); `reviewer2` and `reviewer3` approved it at block **1,704,970**, an early `PayDue` was refused in simulation (`payment is not due yet`), and the first payment comes due at block **1,710,808**. None of it is paid by us: about four payments come due each day, so any visitor can run one with any wallet, and the 60 payments (30,000 ugnot) stay inside the team's 100,000 period cap together with Schedule #1. Recorded by `python3 scripts/onyx_release6.py stipends-judges`; evidence under `stipends_judges` in [`docs/evidence/release-6.json`](evidence/release-6.json). [Schedule #2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends/2)
- **Live gnoweb links:** [treasury/v6:6](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:6) · [Stipends team](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends) · [Schedule #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6:6/stipends/1) · [Treasury item #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:6/stipends/1) · [Stipends source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6$source)

| Action | Onyx block and transaction |
| --- | ---: |
| Deploy `stipends/v6` (`gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/stipends/v6`) | [1,704,125](https://rpc.onyx.testnets.gno.land/tx?hash=0x60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a) |
| Create Fund #6 (`ugnot`, 20k reserve floor, 10-block `govDelay`), add `stipends` team, configure 2-of-3 approvers, open general (150k) | [1,704,137](https://rpc.onyx.testnets.gno.land/tx?hash=0x9b39a83eab919916574b60268c842e68624057ff8bfb1af377dad367389be1a7) · [1,704,139](https://rpc.onyx.testnets.gno.land/tx?hash=0x45852f1f70c5b1316ed6f25fd95348e369e987666bafa487b330ca7b647f3070) · [1,704,140](https://rpc.onyx.testnets.gno.land/tx?hash=0x9f1860c20de0eff4112562e2c58f5c4de57423c2e5f2d81500412159b2ae8df4) · [1,704,141](https://rpc.onyx.testnets.gno.land/tx?hash=0x523f11f7b171dc0858ba16e2969e08cf8ab8949126021cc259873ddd94a7de30) |
| Propose Schedule #1 (20k every 30 blocks, 3 payments to `payee1`) → `reviewer1` approves → `reviewer2` approves (quorum active, due block 1,704,174) | [1,704,142](https://rpc.onyx.testnets.gno.land/tx?hash=0x06419e8100d8fecd4037c81d11c18c51556639ad58bac52e2c78143ee622cf0b) · [1,704,143](https://rpc.onyx.testnets.gno.land/tx?hash=0x072438cfeee7ee097b4a625710621f1a76eb2b476bee700e9b0d1657be30691c) · [1,704,144](https://rpc.onyx.testnets.gno.land/tx?hash=0xc4dfeed9efbe55d6807b991d3c2234da8d40f154799c9d7c8d662e8e559a437e) |
| Simulated early `PayDue` refused (`payment is not due yet`) | Simulated at block 1,704,144 (no broadcast) |
| Keeper runs permissionless `PayDue` (payment 1 of 3 → treasury item #1) → `payee1` withdraws 20k | [1,704,176](https://rpc.onyx.testnets.gno.land/tx?hash=0x0802e1827499acbf0385616c273bab296aae42f886887e0510fafed3bd20d85f) · [1,704,177](https://rpc.onyx.testnets.gno.land/tx?hash=0x3af74ca1c40b4d8836c323a4566b3ef5aa8ac35280871631aa815ab384d3c31c) |
| Propose Schedule #2 (500 every 5,838 blocks, 60 payments to `payee2`) → `reviewer2` approves → `reviewer3` approves (active, first due block 1,710,808) | [1,704,967](https://rpc.onyx.testnets.gno.land/tx?hash=0xf2797dc814fff25a3323db4d1e19d7e679b46e58893b11f85e3034c258749910) · [1,704,968](https://rpc.onyx.testnets.gno.land/tx?hash=0x67020033ad2c6bee764a17a863ca12c77a6fdd2328aea7d711f861dfe3df3f2a) · [1,704,970](https://rpc.onyx.testnets.gno.land/tx?hash=0xf79cbf7ae60e1690eb2fbc53b517c58285bb057ee72778d1ad2e1a87d093da84) |

### Release 6 · Fund #7 · One-signature setup (`Gnome Tavern Prize Pool (wizard)`)

Proves the setup wizard's atomic batch on Onyx: one transaction from `sponsor` carried six messages (`CreateProgram`, two `AddPolicy`, two `Configure`, `Open`) and left a fully configured, open fund. Gno runs every message of a transaction or none of them, so a mistake in any step would have left no half-made fund behind. The wizard predicted the new fund's ID as `LatestProgramID() + 1` before signing.

- **Template:** Hackathon prize pool, run on **8 December 2026** at block [1,704,319](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a) (64,704,295 gas used).
- **Fund:** `ID = 7`, `ugnot`, no reserve floor, a 1-day safety delay (`govDelay = 23,352` blocks), opened with **500,000 ugnot**.
- **Teams:** `applications` on `open_grants/v6` (2 of 3 reviewers `reviewer1`, `reviewer2`, `reviewer3`; up to 25 open applications; 1,000,000 per request, 5,000,000 per period) and `milestones` on `maintenance/v6` (`coordinator` asks, 2 of the same 3 reviewers approve; 5,000,000 per request, 10,000,000 per period).
- **Events in the one transaction:** `ProgramCreated` → `PolicyAdded` ×2 → `PolicyRegistered` + `OpenGrantsConfigured` → `PolicyRegistered` + `MaintenanceConfigured` → `ProgramOpened`.
- **Live gnoweb links:** [treasury/v6:7](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:7) · [Applications committee](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:7/applications)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Fund #7, add and configure `applications` (open grants) and `milestones` (maintenance), open with 500k: six messages, one signature | [1,704,319](https://rpc.onyx.testnets.gno.land/tx?hash=0xe998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a) |

### Release 6 page checks

`python3 scripts/onyx_release6.py verify` rendered these pages on Onyx at block 1,693,435 and re-ran the live `CheckSpend` refusals on Fund #3 (12 of 12 passed):

- [Donor page (valid donor)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) shows "Donor Receipt"
- [Donor page (invalid address)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/donor/g1notanaddress) shows "Invalid Gno address."
- [Deposit page (Fund #1, returned)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:1/emergency/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) shows "Deposit address"
- [Deposit page (Fund #4 docs)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/deposit/v6:4/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq) shows "Deposit address"
- [Open grants team (Fund #4 docs)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs) shows "Open grants"
- [Open grants partial grant](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/open_grants/v6:4/docs/1) shows "Grant application 1"
- [Directory](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6) shows "# Earmarked"
- [`CheckSpend(3, maintenance, 300000)`](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/300000) → `earmarked_elsewhere`
- [`CheckSpend(3, maintenance, 150000)`](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/maintenance/150000) → `reserve_floor`
- [`CheckSpend(3, agent, 80000)`](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/agent/80000) → `item_cap`
- [`CheckSpend(3, reimbursements, 300000)`](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/reimbursements/300000) → `allowed`
- [`CheckSpend(3, emergency, 150000)`](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v6:3/check/emergency/150000) → `allowed`

### Release 6 source verification (LF SHA-256)

`node scripts/verify-release-hashes.mjs` checks these files in the current checkout against the hashes below; on 7 December 2026 each matched `vm/qfile` on Onyx after LF normalization. Add `--onyx` to re-read them from the chain.

| Source | SHA-256 |
| --- | --- |
| `contracts/budget/budget.gno` | `683c74795c8c1a83dd9000787db43574a3d8fb580c4c06e3b3ebef4b1772c830` |
| `contracts/budget/presentation.gno` | `ab83fb89473e04ae16ee96be9e3f443816ba5aba14ab75a8b563e948857b88e7` |
| `contracts/treasury/funding.gno` | `f9eb711b17e598e466fafc8a1645d3cecf48a62cdaf6925cdb65acd7b3b03d66` |
| `contracts/treasury/governance.gno` | `32d468909bb133b9756f0c391cdbe30c8c6da8a0a4617f67ecbfab8751a4dc64` |
| `contracts/treasury/render.gno` | `4b2a4e9312754806042bd3f4a9710b6e50b362468a4a784a0fbf7439dc2603cd` |
| `contracts/treasury/treasury.gno` | `1d4d1aa894cfc6fdbd060bb7cdece31cf22f2777d715f3e2a7404ca1dd631a68` |
| `contracts/treasury/views.gno` | `9b706ff3b83dd2032600ffc4ceaeec13549318b33655864720f94c8229fe6c13` |
| `contracts/maintenance/maintenance.gno` | `7346e3a7b4cfd96ae12fa87dcd6f19d8c164a1d8c0cd747d5738e40fc6241318` |
| `contracts/reimbursements/reimbursements.gno` | `289a31071c8338e051e93deec6cfe79883bdd737a57fda1412f66e4cb74df56e` |
| `contracts/optimistic/optimistic.gno` | `42c1da4d5ddd80cf650911d954cdec5d053a9e30db613767f23d52ff216e3a85` |
| `contracts/escalation/escalation.gno` | `67b66030f15e6b373f3e5edbc923fcd9eebf1cbc0914d496b05c2ebde7d889b0` |
| `contracts/deposit/deposit.gno` | `6fc622ed2ed74091a839cc41ce3756653dc599bd7dfd3789f2a2cb726e49823f` |
| `contracts/open_grants/open_grants.gno` | `5530117deb7ff9add00dda4a087fea4914a13986e700197d48879f8ade3fbaa1` |
| `contracts/stipends/stipends.gno` | `5206975c1dfac5426791d7c1e4722cc4338b5fe7c372229dc7872c994c0984cf` |
| `examples/custom_policy/custom_policy.gno` | `3f78d3ea7143bf7e88402ed81fea4a3c8627bdd699284bdc5886f203a8f241be` |
| `examples/dao_sponsor/dao_sponsor.gno` | `caec4ad6948bdb5e2752ab363f92d55fb4e95f1c23d9c960f0ec2078a78ee563` |

## Release 5 (`earmarked` · Live on Onyx, kept as the fallback)

> **Status:** Release 5 is live on `onyx-1`, deployed on **7 December 2026** (blocks **1,670,512** to **1,670,597**). All 8 packages are active, and the three showcases ran with full evidence recorded in [`docs/evidence/release-5.json`](evidence/release-5.json). Its Fund #3 stays open through judging as the fallback; [release 6](#release-6-earmarked--live-on-onyx) Fund #3 is the primary showcase. [Onyx gnoweb Directory (`treasury/v5`)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5) · [Program A (Fund #1, settled)](https://earmarked.space/treasury?program=1&release=5) · [Program C (Fund #3, live)](https://earmarked.space/treasury?program=3&release=5)

Release 5 moves to deployer `g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6` under the `earmarked` namespace (`gno.land/{p,r}/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/...`). It adds:

- donor-restricted lane earmarks with earmark-first spend routing, a general-only reserve floor, and `earmarked_elsewhere` refusals;
- contribution-weighted pro-rata `Redeem` (128-bit `budget.MulDiv`, exact remainder for the last redeemer);
- cap-change exit windows that pause new holds and earmarked deposits on the lane until the change is executed or canceled;
- instant `FreezeLane` with a timelocked unfreeze, irreversible `RetirePolicy`, and timelocked late lane addition (`QueueAddPolicy`);
- `ApprovePartial` / `reimbursements.DecidePartial` with mandatory notes;
- the three-tier `escalation/v5` approval matrix with period-exposure anti-splitting;
- origin-bound GRC20 through `RegisterToken` and a derived `TokenKey`;
- on-chain conservation assertions after every ledger change, and the [Earmarked MCP server](mcp.md).

The evidence commitment domain remains `shared-budget/v1`.

### Release 5 packages and paths

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v4 (`p/`) | [Source](https://onyx.testnets.gno.land/p/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/budget/v4$source) | [1,670,512](https://rpc.onyx.testnets.gno.land/tx?hash=0xc2085b7c572c28361c5e7e8e567d8bf7789d39075bc4374cc823a54d5a715c55) |
| Treasury v5 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5$source) | [1,670,526](https://rpc.onyx.testnets.gno.land/tx?hash=0x1c60b5a98c629527dc2cdbb3f4a4470bcca1928fa7ae182159b9b5f9ce152f35) |
| Maintenance v5 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v5$source) | [1,670,535](https://rpc.onyx.testnets.gno.land/tx?hash=0x81c16510c60a388ae37629b15554f7bc399e328d89f0ebeea7499dde01ced43c) |
| Reimbursements v5 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v5$source) | [1,670,544](https://rpc.onyx.testnets.gno.land/tx?hash=0x792db2667724d45227da4adfb4bce4e31882452ab932bb9ea25778e0da804af0) |
| Optimistic v5 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5$source) | [1,670,560](https://rpc.onyx.testnets.gno.land/tx?hash=0xf4cde3033dfbd5ea6df420e43ff62e67c5641ddaa207615e2ce8d892b7ef9b57) |
| Escalation v5 | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v5$source) | [1,670,572](https://rpc.onyx.testnets.gno.land/tx?hash=0x58e2449b71df5cb4aacc336ce8a33532903dbc87ed81a5b7c7746be3a5cbad1c) |
| Custom Policy v5 (Example) | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/custom_policy/v5$source) | [1,670,584](https://rpc.onyx.testnets.gno.land/tx?hash=0xeb8a18a26e231ef14152834ac9b611ec92f20a202e6ffde82a8a9c1ac524561f) |
| DAO Sponsor v5 (Example) | [Source](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/dao_sponsor/v5$source) | [1,670,597](https://rpc.onyx.testnets.gno.land/tx?hash=0x71c47a8d2804d24067ac6167d54075aea306a601041dcf333a0db293be3165a3) |

### Deploy and showcase procedure (`scripts/onyx_release5.py`)

Deployment and on-chain evidence capture are automated by [`scripts/onyx_release5.py`](../scripts/onyx_release5.py) (standard-library Python 3; simulates gas and storage deposits before every write, polls `vm/qpkgmeta_json` until GPAS activates each package to `"live"`, waits for timelock ETAs, and writes resumable evidence to `docs/evidence/release-5.json`). See [`scripts/README-onyx-release5.md`](../scripts/README-onyx-release5.md) for all flags.

```bash
# 1. Check RPC status, account balances, and package statuses
python3 scripts/onyx_release5.py status

# 2. Preview exact gnokey commands without broadcasting
python3 scripts/onyx_release5.py plan

# 3. Provision and fund the 17 showcase keys from earmarked-deployer
python3 scripts/onyx_release5.py accounts

# 4. Deploy all 8 packages in dependency order and wait for GPAS "live"
python3 scripts/onyx_release5.py deploy

# 5. Execute Program A (settled) and Program B (live active) and record docs/evidence/release-5.json
python3 scripts/onyx_release5.py showcase
```

### Release 5 Program A · Fund #1 · Settled earmark showcase (`Release 5 Settled Earmark Showcase`)

Settled showcase (`ID = 1`, `reserveFloor = 100,000`, `govDelay = 5`, 4 lanes: `maintenance`, `reimbursements`, `operations` on `escalation/v5` with Petty `20,000` / Standard `100,000`, and priority `emergency`; 21 of 21 assertions passed):

- **Sponsor** opens the general bucket with **600,000 ugnot**; **Donor** earmarks **300,000 ugnot** to `reimbursements`.
- Simulated `maintenance` request for **700,000 ugnot** fails with `funds are earmarked for another lane` (`earmarked_elsewhere`).
- `reimbursements` submits **250,000 ugnot**; finance officer calls `DecidePartial` for **200,000 ugnot** with a reason ("Excluded non-eligible travel line item"), releasing **50,000 ugnot** back to the `reimbursements` earmark bucket; recipient withdraws **200,000 ugnot**.
- `operations` (`escalation/v5`) submits two **80,000 ugnot** requests for the same recipient in the same period: #1 settles at **Tier 2** (finance officer), #2 has **160,000 ugnot** cumulative exposure and escalates to **Tier 3** (finance officer + 2 of 3 reviewers); recipient withdraws both (**160,000 ugnot** from general).
- Sponsor calls `FreezeLane("maintenance")` (simulated submission fails with `lane is frozen`), queues `QueueUnfreezeLane` (ETA block 1,670,643), waits for the 5-block ETA, and executes `ExecuteUnfreezeLane`.
- Program closes (`CloseIssuance` → `FinalizeClose`): **Donor** redeems **100,000 ugnot** from `reimbursements` earmark (`Redeem(1, "reimbursements")`), and **Sponsor** redeems **440,000 ugnot** from general (`Redeem(1, "")`). Final aggregate balance: **900,000 ugnot funded, 900,000 paid, 0 remaining**.
- **Live gnoweb links:** [treasury/v5:1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:1) · [Web workspace](https://earmarked.space/treasury?program=1&release=5) · [Donor receipts (app)](https://earmarked.space/treasury/members?program=1&release=5&by=donors) · [Reimbursements earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:1/earmark/reimbursements) · [General bucket](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:1/earmark/general) · [Partial expense #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v5:1/reimbursements/1) · [Operations Tier 2 (#1)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v5:1/operations/1) · [Operations Tier 3 (#2)](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v5:1/operations/2)

| Action | Onyx block and transaction |
| --- | ---: |
| Create Program #1 (`ugnot`, 100k floor, 5-block `govDelay`) | [1,670,613](https://rpc.onyx.testnets.gno.land/tx?hash=0x6eda3b447d0e02d4ffeed94f2270b83d3e72ba0391843b64862d5f2693baca73) |
| Add 4 lanes (`maintenance`, `reimbursements`, `operations`, priority `emergency`) | [1,670,614](https://rpc.onyx.testnets.gno.land/tx?hash=0x7fcce987d286c71ae5679534c104e07a9c080183f22abf1408268ee86446937e) · [1,670,615](https://rpc.onyx.testnets.gno.land/tx?hash=0x7b86e724dc9580f70a3ce46a36180fb272ad9a66b5d91ad75d293e7f9cefb1cb) · [1,670,616](https://rpc.onyx.testnets.gno.land/tx?hash=0x2a7992009658aea0148fd16a3d6798c5cb962e22e744bacc6086370f4712cc95) · [1,670,617](https://rpc.onyx.testnets.gno.land/tx?hash=0x8439ab86519b9d3e84d8f7e5b50dd05426937c20a1c6d8a55669e27d2ce2421f) |
| Configure and register all 4 lanes via `cross(cur)` | [1,670,618](https://rpc.onyx.testnets.gno.land/tx?hash=0x9c23ceda1070927675139f859a22c831a9b1862f3fe4f26b9d66abd4a0744047) · [1,670,619](https://rpc.onyx.testnets.gno.land/tx?hash=0xecd29f98aa77da2536df8590bbedc9d29ee32ed8ba488a7f90532732d63a8d84) · [1,670,620](https://rpc.onyx.testnets.gno.land/tx?hash=0x649821b7995bb8c3479c4b68a7c12273482edd2b93382c014b5f501c08911c8f) · [1,670,621](https://rpc.onyx.testnets.gno.land/tx?hash=0x1b66d6b5a30fa972b9840575c72056a4f44556644132c3a36b83d613300ee50e) |
| Sponsor opens general (600,000 ugnot) and donor earmarks `reimbursements` (300,000 ugnot) | [1,670,622](https://rpc.onyx.testnets.gno.land/tx?hash=0x60d6c7abb0243b3f987277f124b39bea8b4d12f870b592991210a445b012824f) · [1,670,623](https://rpc.onyx.testnets.gno.land/tx?hash=0xe43657d992fe8de05358abd482ba0eff4c7fa2ec32d9bee3fe994578ecaf9018) |
| Simulated `maintenance` 700,000 ugnot refused (`funds are earmarked for another lane`) | Simulated at block 1,670,623 (no broadcast) |
| `reimbursements` #1: submit 250k → `DecidePartial` 200k → withdraw 200k | [1,670,625](https://rpc.onyx.testnets.gno.land/tx?hash=0x8686415401919d6d6094334469d7211f82df6b1fe3ca38633b4db41407955bc7) · [1,670,626](https://rpc.onyx.testnets.gno.land/tx?hash=0x08845babe9a0aecd2f04d4b685c0ddc78ef2d0a7b92f851f998f20e60360407a) · [1,670,627](https://rpc.onyx.testnets.gno.land/tx?hash=0x707e9092cdfe126747fc59ed78d48ffb84d02db2a395c3648a8a8d2a60f8403d) |
| `operations` #1 (80k, Tier 2): submit → finance approve | [1,670,628](https://rpc.onyx.testnets.gno.land/tx?hash=0x0bc956165e5cd495b7b47b937dc7d39e62d29959f1c4792f38ce72c56a8d2ba2) · [1,670,629](https://rpc.onyx.testnets.gno.land/tx?hash=0xa6381672ec1bb92efcb9aa0667cd13c688bc5596eaf241d8591d516ee736944f) |
| `operations` #2 (80k, Tier 3 anti-splitting): submit → finance → reviewer1 → reviewer2 | [1,670,630](https://rpc.onyx.testnets.gno.land/tx?hash=0x343b9b71f80fe239062de45e9f800e9095ced62e57a7b4b7dc39ed5893df8b90) · [1,670,631](https://rpc.onyx.testnets.gno.land/tx?hash=0xad86533a2f0a2de576f433414e5a01e64e3a4a4f180998484d51687f30cc0f3d) · [1,670,632](https://rpc.onyx.testnets.gno.land/tx?hash=0xd0f7250d6e1f74cb7636073f363901c967f39e5a0d9f6c76ccb235bf74480cce) · [1,670,633](https://rpc.onyx.testnets.gno.land/tx?hash=0xe7a51ca1b1ba9b644f3b5e232067c0123f8f478bfb026c889fe3a0ec50eb9acc) |
| `operations` withdrawals (#1 and #2, 80k each) | [1,670,634](https://rpc.onyx.testnets.gno.land/tx?hash=0xb46cf1e2b35b5154d8c8ea646768aea52852d45f81447e5aae5d5ff7f6fc4280) · [1,670,635](https://rpc.onyx.testnets.gno.land/tx?hash=0x6cc56f49e952d60689a78b743495deba1dbc0d0f2a01cfda0160a9efba8b9f48) |
| `FreezeLane("maintenance")`, simulated submit refused (`lane is frozen`), `QueueUnfreezeLane` (ETA 1,670,643) → `ExecuteUnfreezeLane` | [1,670,636](https://rpc.onyx.testnets.gno.land/tx?hash=0x53269dff7268d0303ed39e5fd285609308b85d4cf9872a28659a17274ea23a23) · [1,670,638](https://rpc.onyx.testnets.gno.land/tx?hash=0xd62d985e719d89e7fd4e586ad3bd9d682884e37fd05dc05ec6266ae54d692992) · [1,670,644](https://rpc.onyx.testnets.gno.land/tx?hash=0x11150c9ca014f17fdeefb3cc882c3962f0733e44ad0e40c4724a8e8c0b3ca57f) |
| `CloseIssuance` → `FinalizeClose` → Donor `Redeem` 100k (`reimbursements`) → Sponsor `Redeem` 440k (general) | [1,670,645](https://rpc.onyx.testnets.gno.land/tx?hash=0x1e1afba664f2ab3c35f3fd84ad82dadfc5b8fc91a612d90f04ab1e677d8ec772) · [1,670,646](https://rpc.onyx.testnets.gno.land/tx?hash=0x957f7ded75aa5950361c63e7a410e0fe1e5c6c95f650d7c54e9c92a2f9c6463d) · [1,670,647](https://rpc.onyx.testnets.gno.land/tx?hash=0x731678947f11291be38f83d11920baf514279a03207b576c7e35c6272cc01a05) · [1,670,648](https://rpc.onyx.testnets.gno.land/tx?hash=0x128cf5dff7d6951e968dc51c745f250eeda54a5e3feea1774889671c9b4ea0e7) |

### Release 5 Program B · Fund #2 · First live run (`Gno Ecosystem Q1 Earmarked Grant`)

Live long-horizon active program (`ID = 2`, `periodBlocks = 200,000`, `issueBlocks = 800,000`, `maxHold = 200,000`, `reserveFloor = 100,000`, `govDelay = 10`; 15 of 15 assertions passed) with all four human policy types (`maintenance`, `reimbursements`, `operations` on `escalation/v5`, and priority `emergency`) plus an `agent` lane where an AI agent spends with its own key:

- **Sponsor** opens general with **800,000 ugnot**; **Donor** earmarks **400,000 ugnot** to `reimbursements` and **150,000 ugnot** to `agent`.
- Four live pending requests (`holdBlocks = 150,000`): `maintenance` 300,000 (1 of 2 votes, from general), `reimbursements` 150,000 (awaiting finance, from earmark), `operations` 120,000 Tier 3 (finance voted, awaiting 2 reviewers, from general), `emergency` 180,000 (in 50,000-block challenge window, from general).
- **AI agent lane** (`agent` on `optimistic/v5`: item cap 50,000, period cap 150,000, 30-block guardian window). The proposer is the agent's own key (`earmarked-agent`); `guardian1` and `guardian2` are people who can veto. Every proposal commits a decision record (what the agent checked with `CheckSpend` and why) as its evidence; the record text and nonce are kept in `docs/evidence/release-5.json` (`agent_records`), so anyone can recompute the commitment with the MCP `verify_evidence` tool.
  - Proposal 1: 40,000 to `payee2` for RPC credits → window passes → a separate **keeper** account settles it (`Settle` is open to anyone) → `payee2` withdraws.
  - An 80,000 proposal is **refused by the chain** (`item cap exceeded`) in simulation at block 1,670,687, as it would be for an agent that ignores its own check.
  - Proposal 2: 45,000 vendor prepayment → **vetoed** by `guardian1` inside the window ("No invoice yet. Resubmit with the invoice.").
  - Proposal 3: 30,000 faucet refill → left open; once its window passes, settling it is a duty any keeper (or any person through an AI assistant) can pick up.
- Resulting free balances: **200,000 ugnot general** (`100,000` free + `100,000` floor), **250,000 ugnot `reimbursements` earmark** and **80,000 ugnot `agent` earmark** (`530,000` total available; `780,000` reserved across 5 active holds; `40,000` paid; the `agent` earmark is backed at 73%, 110,000 of 150,000). Live `CheckSpend` routes prove:
  - [`maintenance` for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/maintenance/300000) → **FAIL (`earmarked_elsewhere`)**
  - [`maintenance` for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/maintenance/150000) → **FAIL (`reserve_floor`)**
  - [`reimbursements` for 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/reimbursements/300000) → **PASS** (250,000 earmark + 50,000 general)
  - [`emergency` for 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/emergency/150000) → **PASS** (breaches reserve floor)
  - [`agent` for 80,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/check/agent/80000) → **FAIL (`item_cap`, largest 50,000)**; `agent` for 50,000 → **PASS**
- **Live gnoweb links:** [treasury/v5:2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2) · [Web workspace](https://earmarked.space/treasury?program=2&release=5) · [Donor receipts (app)](https://earmarked.space/treasury/members?program=2&release=5&by=donors) · [Reimbursements earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/earmark/reimbursements) · [Agent earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/earmark/agent) · [General bucket](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:2/earmark/general)
- **Live policy items:** [Maintenance #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v5:2/maintenance/1) · [Reimbursements #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v5:2/reimbursements/1) · [Operations #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v5:2/operations/1) · [Emergency #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:2/emergency/1) · [Agent lane](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:2/agent) ([Settled #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:2/agent/1) · [Vetoed #2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:2/agent/2) · [Open #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:2/agent/3))

| Action | Onyx block and transaction |
| --- | ---: |
| Create Program #2 (`ugnot`, 100k floor, 10-block `govDelay`) | [1,670,649](https://rpc.onyx.testnets.gno.land/tx?hash=0x467135101876cf09e5604f5a2911b05e4b34839d0304e11b453ef6346490f9d3) |
| Add 5 lanes (`maintenance`, `reimbursements`, `operations`, priority `emergency`, `agent`) | [1,670,650](https://rpc.onyx.testnets.gno.land/tx?hash=0xa9126d8667c0fa4ffb6994974c9490976189489371f478804be6eb0a18261935) · [1,670,651](https://rpc.onyx.testnets.gno.land/tx?hash=0xbc7c0009c96f4c7d3ded275e5de469928103fbeeaad766fda0e122eb9dfb5a78) · [1,670,652](https://rpc.onyx.testnets.gno.land/tx?hash=0xf07f71aabdd88481dcb662e6f41df9baf484172fdfd69aaeb176e3125994caf7) · [1,670,671](https://rpc.onyx.testnets.gno.land/tx?hash=0x56c0cf6d93162ef9ac78978b6f27f83de75f9b3667e05e20b10a8983db13dbc0) · [1,670,672](https://rpc.onyx.testnets.gno.land/tx?hash=0x02b080903d7aee49c98e7ffb8f6a226a390a0425c00856ab4144be111f303890) |
| Configure and register all 5 lanes via `cross(cur)` | [1,670,673](https://rpc.onyx.testnets.gno.land/tx?hash=0x9adfcf7e86380daa9de165e68826f1d707395e168b78b02276f4ecb585564964) · [1,670,674](https://rpc.onyx.testnets.gno.land/tx?hash=0xa8345da6fe398a722fb75b7c75fe0166255e55971c4d31221ada9ebf2e41c323) · [1,670,675](https://rpc.onyx.testnets.gno.land/tx?hash=0x93cc27d27e921a7d5724982ec9edc790483b6aa9e1cd3353a70f2ce54e29e905) · [1,670,676](https://rpc.onyx.testnets.gno.land/tx?hash=0x01b826e551825147da51e6af8f547198acff1fc3787097f5c594961a7f6f91cc) · [1,670,677](https://rpc.onyx.testnets.gno.land/tx?hash=0x534de247f9597dc93ab9ad9af361bd50a6898fb67190cd621e20282e63575cd7) |
| Sponsor opens general (800k) and donor earmarks `reimbursements` (400k) and `agent` (150k) | [1,670,678](https://rpc.onyx.testnets.gno.land/tx?hash=0xe77e62c47dd9ede48bb9d9df5b06d88e8fb084a5e2ee2707c763f0bf730bed12) · [1,670,679](https://rpc.onyx.testnets.gno.land/tx?hash=0xdaddce9ddf9e955c42659ac8be12fe72e47317578da0fafd4b195b2d041bb82b) · [1,670,680](https://rpc.onyx.testnets.gno.land/tx?hash=0x14bca3d49a1cb222db952717aa0f78a12d09312d4442661cfc51f55c1a2aa219) |
| `maintenance` #1 (300k): submit → reviewer1 vote | [1,670,681](https://rpc.onyx.testnets.gno.land/tx?hash=0x7346697171a3feb3bd3179d549b937a5471ed1f37e71efc22a7408d4a4946996) · [1,670,682](https://rpc.onyx.testnets.gno.land/tx?hash=0x3186c8fc3bae0c6845e027870f23fffb714e681a54c28c4289fb8cb96317e789) |
| `reimbursements` #1 (150k) submit; `operations` #1 (120k, Tier 3) submit → finance vote; `emergency` #1 (180k) propose | [1,670,683](https://rpc.onyx.testnets.gno.land/tx?hash=0x734fd003d0aa449fae55c1ea2a9db4da1e6d4839edf2a5c262217491110a8e32) · [1,670,684](https://rpc.onyx.testnets.gno.land/tx?hash=0xdecb47509561d815503e03bad295aa2d13878a26c67de669974246f9df97db38) · [1,670,685](https://rpc.onyx.testnets.gno.land/tx?hash=0xc2d32a6992653d90bb366e13f9c2215df98a6b889f330453e2cd252009559736) · [1,670,686](https://rpc.onyx.testnets.gno.land/tx?hash=0x389383fcbe9e0c29a199efa436b8310c846a4c5ac1615eceac50f9a26b5359df) |
| `agent` #1 (40k RPC credits): propose → keeper `Settle` → `payee2` `Withdraw` | [1,670,687](https://rpc.onyx.testnets.gno.land/tx?hash=0x88cb4c6db97a6f0209448c13101b999ea9c4c7edd6ffa39bacb15bc5a5f1deaf) · [1,670,719](https://rpc.onyx.testnets.gno.land/tx?hash=0xdd514692f84308484f4c2bc7bd767f73f7de5ab26ae85dd189c1379588706262) · [1,670,720](https://rpc.onyx.testnets.gno.land/tx?hash=0x592588aad8e983ab3a8bdca70955aa659d5861a082ba0213a7337e02284de8cd) |
| Simulated `agent` 80,000 ugnot overspend refused (`item cap exceeded`) | Simulated at block 1,670,687 (no broadcast) |
| `agent` #2 (45k vendor prepayment): propose → `guardian1` `Veto` ("No invoice yet. Resubmit with the invoice.") | [1,670,689](https://rpc.onyx.testnets.gno.land/tx?hash=0x9000fc6bbbad30f19e3b296a14db64c1eec68ca93c59349c13ec700cfd285b9d) · [1,670,690](https://rpc.onyx.testnets.gno.land/tx?hash=0xc0c36141b1318c3833a1e6a3b129f212840146ef7ec2e2363314a1d6b797bcfd) |
| `agent` #3 (30k workshop faucet refill): open for any keeper to settle | [1,670,721](https://rpc.onyx.testnets.gno.land/tx?hash=0x608ee251abe40e7e6f7f26f86b31bbba20ca31caca35cbb7f008697807ee7b2d) |

### Release 5 Program C · Fund #3 · Live fallback through judging (`Gno Ecosystem Q1 Earmarked Grant`)

Program B's holds last 150,000 blocks. At Onyx's pace on 7 December 2026 (about 3.7 seconds a block), its pending requests reach their deadlines around block 1,820,700, about 13 December 2026, before judging starts on 18 December. Program C runs the same story with longer schedules, so its requests stay open through judging: `periodBlocks = 1,000,000`, `issueBlocks = 3,000,000`, `maxHold = 1,000,000`, and a **900,000-block hold** on every pending request (deadlines around block 2,585,650, roughly five weeks out). Run on **7 December 2026** between blocks **1,685,629** and **1,685,684** with `python3 scripts/onyx_release5.py live-showcase`; 15 of 15 assertions passed. Lanes, amounts, roles and balances match Program B, so every `CheckSpend` route above gives the same verdict on Fund #3.

- **Live gnoweb links:** [treasury/v5:3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3) · [Web workspace](https://earmarked.space/treasury?program=3&release=5) · [Donor receipts (app)](https://earmarked.space/treasury/members?program=3&release=5&by=donors) · [Reimbursements earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/earmark/reimbursements) · [Agent earmark](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/earmark/agent) · [General bucket](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/earmark/general)
- **Live `CheckSpend` routes:** [`maintenance` 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/maintenance/300000) → `earmarked_elsewhere` · [`maintenance` 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/maintenance/150000) → `reserve_floor` · [`reimbursements` 300,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/reimbursements/300000) → pass · [`emergency` 150,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/emergency/150000) → pass · [`agent` 80,000](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/treasury/v5:3/check/agent/80000) → `item_cap`
- **Live policy items:** [Maintenance #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/maintenance/v5:3/maintenance/1) · [Reimbursements #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/reimbursements/v5:3/reimbursements/1) · [Operations #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/escalation/v5:3/operations/1) · [Emergency #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/emergency/1) (challenge window ends at block 1,735,649) · [Agent lane](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/agent) ([Settled #1](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/agent/1) · [Vetoed #2](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/agent/2) · [Open #3](https://onyx.testnets.gno.land/r/g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6/earmarked/optimistic/v5:3/agent/3))

| Action | Onyx block and transaction |
| --- | ---: |
| Create Program #3 (`ugnot`, 100k floor, 1,000,000-block periods, 3,000,000-block issuance, 1,000,000-block max hold, 10-block `govDelay`) | [1,685,629](https://rpc.onyx.testnets.gno.land/tx?hash=0x88f5480c8249d8d49a845ceb59a8cfbd8c3320adc8c411b2577a6a170e4ef9c4) |
| Add 5 lanes (`maintenance`, `reimbursements`, `operations`, priority `emergency`, `agent`) | [1,685,630](https://rpc.onyx.testnets.gno.land/tx?hash=0x8efe7332353d0602b959fd9662e64fe962c7707d0a56686869acd32ddd32bbdd) · [1,685,631](https://rpc.onyx.testnets.gno.land/tx?hash=0x0211bc30adfb788912cd67f53d3cd7492eb5300e70afe325670eb9b989e5198d) · [1,685,632](https://rpc.onyx.testnets.gno.land/tx?hash=0x4c4084fe47a01a408766fcabb91190e4737215f7d20db4ef42f16d8756fd9652) · [1,685,633](https://rpc.onyx.testnets.gno.land/tx?hash=0xa549023fa56531224b4dd4d57eec4b9153508c1aafbb9f1cb86f1049a2c1caad) · [1,685,634](https://rpc.onyx.testnets.gno.land/tx?hash=0xa91c95692e4f309b0d078c9d9857804ed4ef576449973dfefa775d5ad248cc2c) |
| Configure and register all 5 lanes via `cross(cur)` | [1,685,635](https://rpc.onyx.testnets.gno.land/tx?hash=0xd9316f79259aa063d36bf6840f02c69ff4e159f3231f89ca24a7b92a259b8afa) · [1,685,636](https://rpc.onyx.testnets.gno.land/tx?hash=0x2689b754284c17b1ca49badba01c1d7cef9d49bcb6029a123fa9261ccf5c05fb) · [1,685,637](https://rpc.onyx.testnets.gno.land/tx?hash=0x9145a39a4703f10b1c360605f047f4753cf3217828cc17765b0ea07ec05cf612) · [1,685,638](https://rpc.onyx.testnets.gno.land/tx?hash=0xf8eab59455a9d1a3de0da69e939034e8576adc5f9b72e8f31484d050d5877c3d) · [1,685,639](https://rpc.onyx.testnets.gno.land/tx?hash=0x50a1ab70d1b6c2b9b9631053c203f93ab2fbaf4bc4dae96855305241c7b33312) |
| Sponsor opens general (800k) and donor earmarks `reimbursements` (400k) and `agent` (150k) | [1,685,640](https://rpc.onyx.testnets.gno.land/tx?hash=0x6bcb187fba7bb8a1fc392742a0892ad972d43acf19013e7e54a082fecc6da02e) · [1,685,641](https://rpc.onyx.testnets.gno.land/tx?hash=0x8147e27d6b10374cebe066914572b0d1f56ce07149a57fb40e4abe6cae09b0ac) · [1,685,642](https://rpc.onyx.testnets.gno.land/tx?hash=0x1584bf6e95550b9924bbf0b7bf36aa8635734558aea250f2f471e0c5628fb5be) |
| `maintenance` #1 (300k, 900,000-block hold): submit → reviewer1 vote | [1,685,643](https://rpc.onyx.testnets.gno.land/tx?hash=0x7bd1275162584d150beae01847bf38d644cd6aa98eb6b3c77c2775e3692644f0) · [1,685,644](https://rpc.onyx.testnets.gno.land/tx?hash=0x9adca0895850a575dd4aa41651be85d45d6326b01472189a982013997de11f20) |
| `reimbursements` #1 (150k) submit; `operations` #1 (120k, Tier 3) submit → finance vote; `emergency` #1 (180k) propose | [1,685,645](https://rpc.onyx.testnets.gno.land/tx?hash=0xb3fc5281c9eefcec68ec0f96e3a41706556fd59a94307f64ea549a6be54d1b41) · [1,685,646](https://rpc.onyx.testnets.gno.land/tx?hash=0xa7ea8abe1b7e07f9cb3c485c440985c87c433d560ac62cc2ee50999ef2d0ea6f) · [1,685,648](https://rpc.onyx.testnets.gno.land/tx?hash=0xb36057abc465ad2d6f3574be72216f2510934686a15cae07a8b13833bfdd25de) · [1,685,649](https://rpc.onyx.testnets.gno.land/tx?hash=0x11136f180631ce8125e44ce2a36af14ec69192dfd0aa12697b217b245d0f62e9) |
| `agent` #1 (40k RPC credits): propose → keeper `Settle` → `payee2` `Withdraw` | [1,685,650](https://rpc.onyx.testnets.gno.land/tx?hash=0xea5c0811d0212b01abf27d8991a75f1a77b056e2211fe19cbffdf12a2f6dae0e) · [1,685,682](https://rpc.onyx.testnets.gno.land/tx?hash=0x09f6a90ce67e559ae261e5767150b9d6c0be574a39edb18145d7f6d61f0942c0) · [1,685,683](https://rpc.onyx.testnets.gno.land/tx?hash=0xa3cff10a9aeaa4efa3ec99fe566a95f7c500610ddef6b98b69da2d89329d2641) |
| Simulated `agent` 80,000 ugnot overspend refused (`item cap exceeded`) | Simulated at block 1,685,650 (no broadcast) |
| `agent` #2 (45k vendor prepayment): propose → `guardian1` `Veto` ("No invoice yet. Resubmit with the invoice.") | [1,685,652](https://rpc.onyx.testnets.gno.land/tx?hash=0x719821772f0d5ce6523b0f257bc10785a33db5cf21ab454d6afbad9b6936c23c) · [1,685,653](https://rpc.onyx.testnets.gno.land/tx?hash=0x001256c564af37fdaa9de77f614bbde54b3f7e4920d2547b59c2decd8416e8e0) |
| `agent` #3 (30k workshop faucet refill): open for any keeper to settle | [1,685,684](https://rpc.onyx.testnets.gno.land/tx?hash=0x05524fc3822992163a1c350ca4aa407c1ac2ca910bff3e532e0cc2bc989d0d63) |

### Release 5 source verification (LF SHA-256)

The deployed release 5 files are pinned to commit [`10b6968`](https://github.com/astrorehan/earmarked/tree/10b6968f163b8ab71c4b3b2bb07610c9202da6fe), the last commit that changed `contracts/` or `examples/`.

On 7 December 2026, all 13 release 5 `.gno` source files matched the live Onyx deployment (`vm/qfile`, LF-normalized SHA-256; `gnomod.toml` differs only because the chain rewrites it).

| Source | SHA-256 |
| --- | --- |
| `contracts/budget/budget.gno` | `683c74795c8c1a83dd9000787db43574a3d8fb580c4c06e3b3ebef4b1772c830` |
| `contracts/budget/presentation.gno` | `ab83fb89473e04ae16ee96be9e3f443816ba5aba14ab75a8b563e948857b88e7` |
| `contracts/treasury/funding.gno` | `26e1444eab8aba3c41d85737259c01d838cd20794ce115decc7152ffc86080e5` |
| `contracts/treasury/governance.gno` | `32d468909bb133b9756f0c391cdbe30c8c6da8a0a4617f67ecbfab8751a4dc64` |
| `contracts/treasury/render.gno` | `37d38398b75d82854c1a41334f9b20de6dbb41b2a19b3fe6be2b9cf966ce687b` |
| `contracts/treasury/treasury.gno` | `1d4d1aa894cfc6fdbd060bb7cdece31cf22f2777d715f3e2a7404ca1dd631a68` |
| `contracts/treasury/views.gno` | `9b706ff3b83dd2032600ffc4ceaeec13549318b33655864720f94c8229fe6c13` |
| `contracts/maintenance/maintenance.gno` | `2348975725f1b2d1c258aa93fb7256f71be3b28a8930703e10ee8c7d670bd0f8` |
| `contracts/reimbursements/reimbursements.gno` | `3c7eaad9ff1ea1b6284b09e3d7cda2b6fd3ea61be7ea18e31ae04c64b0c49746` |
| `contracts/optimistic/optimistic.gno` | `6a3f7cdd00e87277291c919b8d080e83c13a73061d2757a655f7399a44184be0` |
| `contracts/escalation/escalation.gno` | `68934ecba6ea6eb8ddab7f54851f09b1b9f83287218cb377bd49d4627c806aab` |
| `examples/custom_policy/custom_policy.gno` | `db60a627defcf1f5f2cd75a6aae2e8f18942cde13d4a042a4da50964be45e8c7` |
| `examples/dao_sponsor/dao_sponsor.gno` | `c6e9fb44e16f11e23be9b7dca28b9ba364a81018348d30b6d683c23ef615b74e` |

### Known issue in release 5: gnoweb donor page (fixed in release 6)

The gnoweb route `:id/donor/<g1addr>` on `treasury/v5` fails with `revive() not enabled`. Its address check in `render.gno` calls `revive()`, which Onyx enables only in tests, so the unit tests could not catch it. Transactions and every other Render route work (228 live links checked on 7 December 2026). Read donor receipts with `GetDonor(programID, addr)` through `vm/qeval`, the MCP tool `get_donor_receipt`, or the app's [donor receipts](https://earmarked.space/treasury/members?program=2&release=5&by=donors). Deployed packages are immutable, so `treasury/v5` keeps the bug. `treasury/v6` checks the address without `revive()`, and its donor page renders on Onyx (see [Release 6 page checks](#release-6-page-checks)).

---

## Historical v4 release (DAO-ready · Multi-Asset · 4-Realm AVL & Pruning)

`v4` upgrades the entire protocol stack: deployment-derived realm paths (zero hardcoded namespaces), DAO/realm composability via `OpenFromBanker`/`FundFromBanker` (`banker.IsCanonical`), open third-party funding, multi-denom & `p/nt/grc20/v0` token custody, timelocked governance (`QueueReserveFloor`/`QueuePolicyCaps`), 2-step sponsor transfers, draft hygiene (`RemovePolicy`/`CancelDraft`), true multi-lane reuse across the same policy realm (`PolicyLaneKey`), configurable M-of-N quorum (2–7 reviewers) + `RotateCoordinator` + `ResolveDeadlock`, optimistic self-proposal blocking + 2-block settlement buffer + `RotateProposer`, 100% `p/nt/avl/v0` storage & `PruneClosed` across all four realms, paginated `Render("")`, and `@username` display via `r/sys/users`. [Onyx gnoweb Directory (`treasury/v4`)](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4) · [Public Web App](https://earmarked.space)

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v3 (`p/`) | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v3$source) | [1,562,601](https://rpc.onyx.testnets.gno.land/tx?hash=0x63152f1f37525a70be65e3f2d03d8feadc1c161879190f1835bf0997711d3d74) |
| Treasury v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4$source) | [1,562,614](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a99f59f937cb7511e85b86f5caf369d7e560230955ff74cf4cd0ad3e8439b96) |
| Maintenance v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v4$source) | [1,562,625](https://rpc.onyx.testnets.gno.land/tx?hash=0xcaf6f8f2498ef5986f525bc1f41a8dd08ce571b0c7139c0e98e21f39fe3e5b84) |
| Reimbursements v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v4$source) | [1,562,626](https://rpc.onyx.testnets.gno.land/tx?hash=0xbe7998a7443db2411cc40f95f203385109d227dc6d4bae783576f43573268362) |
| Optimistic v4 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/optimistic/v4$source) | [1,562,627](https://rpc.onyx.testnets.gno.land/tx?hash=0x321903bc55178cac040fe8e92f850b86a358e0f13e58e6ab0f40e50ba000b3cf) |
| Custom Policy v1 (Example) | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/custom_policy/v1$source) | [1,562,628](https://rpc.onyx.testnets.gno.land/tx?hash=0x515828edbd5f374e685a095ae47286999393d1ea58c18c9b1a81c75df24f2b6b) |
| DAO Sponsor v1 (Example) | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/dao_sponsor/v1$source) | [1,562,722](https://rpc.onyx.testnets.gno.land/tx?hash=0x93ce1ddf9103f81fcfa60d089badaa6223e8bc4d3a346631142cfa4f594ca3c7) |

### v4 Program 1 · Four-lane showcase (`Gno Core Q4 Multi-Lane Grant`)

The same `maintenance/v4` realm serves the `maintenance` and `security` lanes. The program has a **100,000 ugnot protected reserve floor** and a **10-block governance timelock**. A sponsor deposited 1,000,000 ugnot and a third-party contributor topped up 100,000 ugnot. At the 3 December smoke check, the program was active with **600,000 ugnot reserved**, **300,000 ugnot paid** and **200,000 ugnot available**, including the reserve floor.

- **Live `gnoweb` SVG ledger:** [treasury/v4:1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1)
- **Live on-chain `CheckSpend` (FAIL · Reserve floor):** [150,000 ugnot on Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/reimbursements/150000)
- **Live on-chain `CheckSpend` (PASS · Emergency priority override):** [150,000 ugnot on Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:1/check/emergency/150000)

| Action | Onyx block and transaction |
| --- | ---: |
| Create program (`ugnot`, 100k floor, 10-block `govDelay`) | [1,562,755](https://rpc.onyx.testnets.gno.land/tx?hash=0x356cb9b6c722586e396b3b224431d6814380423e7a8ad3144a1353dccc9c62a7) |
| Add 4 lanes (`maintenance` + `security` reusing `maintenance/v4`, `reimbursements`, priority `emergency`) | [1,562,756](https://rpc.onyx.testnets.gno.land/tx?hash=0x69952e26d0caeca5378c0b472f13e53f78c95e547ff05f680387998c9436727f) · [1,562,757](https://rpc.onyx.testnets.gno.land/tx?hash=0x9afe7cdc5f29a67167a324a9855cb39924f19f0443cc0837d72a0299da522b86) · [1,562,758](https://rpc.onyx.testnets.gno.land/tx?hash=0x89bf106e8f4ac7b280190728ba4b6cf49cbae0e31e722b902d82915777406aec) · [1,562,759](https://rpc.onyx.testnets.gno.land/tx?hash=0x5d3e422d22429d402869d1e9afda6751d291273d97841f87646ff762948b9190) |
| Configure & register all 4 lanes via `cross(cur)` | [1,562,774](https://rpc.onyx.testnets.gno.land/tx?hash=0x7e244fadad213286cb1ad98ab2efc95cd67c9f042a3c424a8d8fac234a7cb0cb) · [1,562,775](https://rpc.onyx.testnets.gno.land/tx?hash=0xb6e65eb3c21bbdc84453d0bd91251ec7b1f03357644d67d520c5aae669e87359) · [1,562,776](https://rpc.onyx.testnets.gno.land/tx?hash=0x9551e673c58271094fde4db8a6648f15fee505ba0e9fca1d4b60fc9e1a2de41c) · [1,562,777](https://rpc.onyx.testnets.gno.land/tx?hash=0x3fec628ec0e62fae5a80899a112633264d60e99a5767f4df47ce747a92fc337e) |
| Sponsor opens with 1,000,000 ugnot and a contributor adds 100,000 ugnot with `Fund` | [1,562,778](https://rpc.onyx.testnets.gno.land/tx?hash=0x3a167008e5b063e68c36d593f2e87aa214f779493ea84e74ecff29ffa0647248) · [1,562,779](https://rpc.onyx.testnets.gno.land/tx?hash=0x67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd) |
| Maintenance Milestone #1 (500k + 1st approval vote) & Security Milestone #1 (100k) | [1,562,780](https://rpc.onyx.testnets.gno.land/tx?hash=0x39a7990c19f33d7f9db88887806e9c30be79370de1553c15b2153d2c479a43ac) · [1,562,781](https://rpc.onyx.testnets.gno.land/tx?hash=0x6e7b6735ea1b4299e646e153665f25c34dbfe01ad3097bcd9b681052bb5e11f9) · [1,562,782](https://rpc.onyx.testnets.gno.land/tx?hash=0x860740fe891adc8f6d37b3d790ab57db59b9f16e2b3108085a86d6dcd4e18d20) |
| Expense #1 (300k): submit → finance approve → recipient withdraw | [1,562,783](https://rpc.onyx.testnets.gno.land/tx?hash=0x0cf6e45394124876e8d90683bef2bf27a72dd62300161b6f455dc9781e017148) · [1,562,784](https://rpc.onyx.testnets.gno.land/tx?hash=0x4e5cdcf0874da81e329cd1b58a4c7b57adb623ecbb9554acb17f0f1274a097eb) · [1,562,785](https://rpc.onyx.testnets.gno.land/tx?hash=0x3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65) |

### v4 Program 2 · Settled audit and storage reclamation

The program records a 500,000 ugnot quorum payout, a 300,000 ugnot dual-control payout, a 1–1 deadlock release, a Guardian veto, a 150,000 ugnot Emergency payout after permissionless settlement, and a 50,000 ugnot sponsor refund. Its `ClosedPeriod` is 0. The four `PruneClosed` receipts below contain `StorageUnlockEvent` records totaling **40,068 bytes freed** and **4,006,800 ugnot refunded (4.0068 GNOT)**. The local integration fixture reclaimed **67,531 bytes** and refunded **6.7531 GNOT**. [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:2) · [Local fixture](../test_local.py)

| Action | Onyx block and transaction |
| --- | ---: |
| Create & open Program #2 (1,000,000 ugnot, 100k floor) | [1,562,786](https://rpc.onyx.testnets.gno.land/tx?hash=0xd3d4c5e312ddab07be34f5b3dc5cd9907c2c986ad42368746f4e64b4ce73efda) · [1,562,793](https://rpc.onyx.testnets.gno.land/tx?hash=0xcdda39195fa8e46408936537776787cc03df9966e17b856f2b62f99f8e7358ea) |
| Milestone #1 (500k) quorum & withdraw + Expense #1 (300k) approve & withdraw | [1,562,796](https://rpc.onyx.testnets.gno.land/tx?hash=0xbc4c9b4cc71f42049aa408cb7d29586660be8053bcb3e4293a85ae3fc08984ec) · [1,562,797](https://rpc.onyx.testnets.gno.land/tx?hash=0xf096d3bc67a0314da4efb35064e7136a6a0ff9e83fd35cd370a96ced710e102e) · [1,562,799](https://rpc.onyx.testnets.gno.land/tx?hash=0x07c9c19233099e9e71eeb62c44ecd6c45f944587d0b45078ee2ccddb90e1e930) · [1,562,800](https://rpc.onyx.testnets.gno.land/tx?hash=0x84a89be943d792a052e3f69ff7fde6f65e4c064f7bc5a44885e083b5966d7fbe) |
| Milestone #2 (100k to R3): 1–1 split triggers `MilestoneDeadlocked` | [1,562,801](https://rpc.onyx.testnets.gno.land/tx?hash=0x9731d783f1251eadd1aa6547c36c7721137dfafd6ae49162744ad9a4ba22d261) · [1,562,803](https://rpc.onyx.testnets.gno.land/tx?hash=0xef2021100b048788804975ff6899b7ac72d628cfabc0f8e8daf69c1133367f12) |
| Emergency #1 Guardian veto (`-865 B`) + Emergency #2 floor breach, settle & withdraw (`150k`) | [1,562,805](https://rpc.onyx.testnets.gno.land/tx?hash=0xceee8baf5a839369d7f27956582c48c7a2c37f8fb0ff1042c0a9db0b60689c54) · [1,562,811](https://rpc.onyx.testnets.gno.land/tx?hash=0x49781891d21788bd809c2bb834ff879a1b02d6d98fed8f91d6ee2fb34a7b176d) · [1,562,812](https://rpc.onyx.testnets.gno.land/tx?hash=0xe4c4b17b9d5cd63f443a22ac0c5e904739cd36af843d33f7727c4505e0a76e7e) |
| Close, finalize (`ClosedPeriod = 0`), & withdraw 50k sponsor refund | [1,562,813](https://rpc.onyx.testnets.gno.land/tx?hash=0x69cda9c7d444416d4f19ce07c4442cfa961916ee2cb3bcc9bc264bb774b3d64b) · [1,562,814](https://rpc.onyx.testnets.gno.land/tx?hash=0x77937153e533821feb53233a2119f62908688958927c4cf254a0a186fed7c3d8) · [1,562,815](https://rpc.onyx.testnets.gno.land/tx?hash=0x83dc71de791bfc875790ba871db4b0448a1c50ddaad93f1b1c81bb34a5e85a05) |
| **`treasury/v4.PruneClosed(2)` (`-23,214 B` / `2.3214 GNOT` refunded)** | [1,562,816](https://rpc.onyx.testnets.gno.land/tx?hash=0x304d965c98deaa1375d538ece43345152f01309cdbeca9ac3ef13118fdf40a67) |
| **`maintenance/v4.PruneClosed(2, "maintenance")` (`-8,033 B` / `0.8033 GNOT` refunded)** | [1,562,817](https://rpc.onyx.testnets.gno.land/tx?hash=0x382bb118bd4afaf4c7492af07cc87f578ec76963bb49cfc1506d9c2e5fc873cf) |
| **`reimbursements/v4.PruneClosed(2, "reimbursements")` (`-2,771 B` / `0.2771 GNOT` refunded)** | [1,562,818](https://rpc.onyx.testnets.gno.land/tx?hash=0xe70b2f354c25f3fe77c3915756dc8d62c963eb33ea2b7a22612b2bb14cd0d1ec) |
| **`optimistic/v4.PruneClosed(2, "emergency")` (`-6,050 B` / `0.6050 GNOT` refunded)** | [1,562,819](https://rpc.onyx.testnets.gno.land/tx?hash=0x8950de0a17abb25bb9831fae70f141adba35f65081e9325bfb9ead24f09d6be5) |

### v4 Program 3 · DAO realm sponsorship (`DAO Core Engineering Pool`)

The `dao_sponsor/v1` realm (`g1kfjhxtlnwat26g77ufaek0qne0e22ynghccuvs`) created Program #3, configured `maintenance/v4` and funded it with **250,000 ugnot** through `treasury.OpenFromBanker` in one transaction. The realm then rotated the Maintenance coordinator. The issuance window ended at block **1,563,821**. On 3 December, `GetProgram(3).Status` returned **`issuance_closed`** and the ledger still named the DAO realm as sponsor. [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v4:3)

| Action | Onyx block and transaction |
| --- | ---: |
| Fund `dao_sponsor/v1` realm address with 250,000 ugnot | [1,562,820](https://rpc.onyx.testnets.gno.land/tx?hash=0x979b47b847eeab5c82667497eb3cc5dff2d9bca9453b0e125af5a407e67fd492) |
| `dao_sponsor/v1.CreateAndOpen` (creates Program #3, pins `maintenance/v4`, calls `OpenFromBanker`) | [1,562,821](https://rpc.onyx.testnets.gno.land/tx?hash=0x955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06) |
| `dao_sponsor/v1.RotateCoordinator` (DAO realm rotates Maintenance coordinator) | [1,562,822](https://rpc.onyx.testnets.gno.land/tx?hash=0x1a115a85ab8c8359fec9b281879ba378b4acec61a5226a7de7d932e1a0ea8ff7) |

At the 3 December check, `treasury/v4.GetTreasuryBalance()` returned **1,050,000 ugnot** in both bank custody and obligations. Program #1 accounted for 800,000 ugnot and Program #3 for 250,000 ugnot.

### v4 Source verification (LF SHA-256)

These digests describe the deployed v4 files pinned to the [v4 source snapshot](https://github.com/astrorehan/earmarked/tree/7e8e96a4e430602140463dcac8311dc4d2efa899).

| Source | SHA-256 |
| --- | --- |
| [contracts/budget/budget.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/budget/budget.gno) | `b4eff15e1d822d677c524e2112fb08cf93612871fe5d46684d30caf587f742c0` |
| [contracts/budget/presentation.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/budget/presentation.gno) | `6d7c2546117e9c00436bc83d1240febca15d9e94a9f76458b9a9b013fe295eca` |
| [contracts/treasury/treasury.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/treasury.gno) | `8cfd4cc679d0ecd88487387e95fe10fbf95813830d7c5346eda9a7340fa7c75b` |
| [contracts/treasury/funding.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/funding.gno) | `1689f0e1f2d0e8e25d28546e6f0e8236828a99987eb27a8ae98abad1999f4fcb` |
| [contracts/treasury/governance.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/governance.gno) | `86925c148ece1b647a87234d8cebe14871ac5cf5073155fcae842a0bff9a7ffe` |
| [contracts/treasury/views.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/views.gno) | `fa4093ec1032594816a5ac598e6ab4cef797836c4229901280c5b8c6c5867235` |
| [contracts/treasury/render.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/treasury/render.gno) | `26403dfe8d55c822ea156df56a5320f6498607a685e2c04e1e99570cf010da77` |
| [contracts/maintenance/maintenance.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/maintenance/maintenance.gno) | `0215ecf229e67d169fefb56475770815d793322b7ba0b5f058b252265fab21a6` |
| [contracts/reimbursements/reimbursements.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/reimbursements/reimbursements.gno) | `ec009c17bf9d4bb6b02dfd60be192051a0f19d31b6f35873624f79dea1c5897c` |
| [contracts/optimistic/optimistic.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/contracts/optimistic/optimistic.gno) | `d5d8d8eb609709da09b314bb5dbcc3826f6dc7f95f7e7276ad398c3f0d9831bd` |
| [examples/custom_policy/custom_policy.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/examples/custom_policy/custom_policy.gno) | `914dfe910c1d95c4616d7690041118eea2e17383fd25f9a0085c15c842bb0f72` |
| [examples/dao_sponsor/dao_sponsor.gno](https://github.com/astrorehan/earmarked/blob/7e8e96a4e430602140463dcac8311dc4d2efa899/examples/dao_sponsor/dao_sponsor.gno) | `14ef9ea8c00c91eb88b1b727ef4a1133b2f704dcd7dd6bd2150bfa92796d1a3c` |

## v3 release (public app workspace at the 3 December check)

`v3` introduces dynamic N-lane composable policy registration (up to 8 policies per program), a generic reusable `budget/v2` SDK, protected emergency reserve floors, on-chain `CheckSpend`, early 1–1 reviewer deadlock auto-release, `optimistic/v3` challenge-veto & emergency override, frozen `ClosedPeriod`, `PruneClosed` storage-deposit reclamation, and native `gnoweb` SVG allocation/cap meters + `txlink` actions. [Public app](https://earmarked.space) · [Live Active v3 Program 1](https://earmarked.space/treasury?program=1&release=3) · [Onyx gnoweb Directory](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3)

| Package / Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Budget v2 (`p/`) | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v2$source) | [1,552,667](https://rpc.onyx.testnets.gno.land/tx?hash=0x9a99105e9b53d050de294a54ba219636848c9b1328f3f911790ff6785ca677e6) |
| Treasury v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3$source) | [1,552,677](https://rpc.onyx.testnets.gno.land/tx?hash=0x9615e25f2a31677d58bea2dd81d664a1736e977d362392829878b36f5c1074bf) |
| Maintenance v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v3$source) | [1,552,686](https://rpc.onyx.testnets.gno.land/tx?hash=0x11ffee5ef80580e6f37564c4d87b9f6177e31f611310f666af16adcbbcdca992) |
| Reimbursements v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v3$source) | [1,552,688](https://rpc.onyx.testnets.gno.land/tx?hash=0x179ce13f01df8ed74fd5b2d6d4b165442bec4ab22410c0f00212a7018042ae72) |
| Optimistic v3 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/optimistic/v3$source) | [1,552,689](https://rpc.onyx.testnets.gno.land/tx?hash=0x22a9a4b882929428fa3bf4a77bbc3f158add2a1d9084034c4d51f304580dfc38) |

### v3 Program 1 · Live Active Showcase (`Gno Core Q4 Shared Grant`)

Long-horizon active program (`issueBlocks = 900,000`, `periodBlocks = 300,000`) funded with **1,000,000 ugnot (1.00 GNOT)**, a **100,000 ugnot (0.10 GNOT) Protected Reserve Floor**, and three live policies (`maintenance`, `reimbursements`, and priority `emergency` with `canBreachFloor = true`). Maintenance Milestone #1 (`500,000 ugnot`) holds 1 of 2 reviewer votes; Expense #1 (`300,000 ugnot`) is approved and paid; **200,000 ugnot** remains available (`100,000` free + `100,000` protected reserve floor).

- **Live `gnoweb` SVG ledger:** [treasury/v3:1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1)
- **Live on-chain `CheckSpend` (FAIL · Reserve floor):** [150,000 ugnot on Reimbursements](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/reimbursements/150000)
- **Live on-chain `CheckSpend` (PASS · Priority floor breach):** [150,000 ugnot on Emergency](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:1/check/emergency/150000)

| Action | Onyx block and transaction |
| --- | ---: |
| Create program with 100,000 reserve floor | [1,552,717](https://rpc.onyx.testnets.gno.land/tx?hash=0x0bd1d0199aac0131031e34e23cfd6707569bd58f8672fc2db06a01c9d19e8d5b) |
| Add `maintenance`, `reimbursements`, & priority `emergency` lanes | [1,552,718](https://rpc.onyx.testnets.gno.land/tx?hash=0x34a7d5a206d2f7410f0deddc81a726e9aa1f1a29bcce938329f676cacfd5611c) · [1,552,719](https://rpc.onyx.testnets.gno.land/tx?hash=0xa8a93ae3416b55c421b9878d89b119585ae4b1857982b90f4fc968f4a70f7314) · [1,552,720](https://rpc.onyx.testnets.gno.land/tx?hash=0x918b0429cd5b4e3847cd65724be278a6605b531339decaa0a72039c6f101a7a3) |
| Configure & register all 3 policies (`cross(cur)`) | [1,552,721](https://rpc.onyx.testnets.gno.land/tx?hash=0x1238fa189a045411496f68a4d9ff5f7179a55a4b4b476608d176668a605d1872) · [1,552,722](https://rpc.onyx.testnets.gno.land/tx?hash=0xb0181b86fd37104e29ba66ba83f4b243ecd23e1a1781b09a26e019cdf7686c39) · [1,552,723](https://rpc.onyx.testnets.gno.land/tx?hash=0xd8e6a128480afe6339459aed1f39f6f7b647f7336700f12d3b62fc7caa8a01bc) |
| Open with 1,000,000 ugnot (1.00 GNOT) | [1,552,724](https://rpc.onyx.testnets.gno.land/tx?hash=0xd9970ad9fec7f1c6a986b032bfcec0aa5256fe585519d87d4c9dbf9ce2e00088) |
| Reserve 500,000 ugnot for Milestone #1 (`Q4 interrealm audit and docs`) | [1,552,725](https://rpc.onyx.testnets.gno.land/tx?hash=0xf18755a2582f1721dd04c555508c8c4283e09fb23fe81b86ea2dbac9aa7208b0) |
| Reviewer 1 casts 1st approval vote (remains `reserved` awaiting quorum) | [1,552,726](https://rpc.onyx.testnets.gno.land/tx?hash=0xfad9383a53f7bb1c34c93170acdae4140a25570acd6c52434462040ebb9b2147) |
| Reserve 300,000 ugnot for Expense #1 (`Onyx RPC and CI runner hosting`) | [1,552,727](https://rpc.onyx.testnets.gno.land/tx?hash=0x9e36ad7b2294533681f2bb5dc3ce1acfdb18210927c376e1451f855af95f67df) |
| Finance officer approves Expense #1 | [1,552,728](https://rpc.onyx.testnets.gno.land/tx?hash=0xa934280a4d1829e4bbc4b70a02035f6034c69405efea638297b4303b75e9e0e0) |
| Expense recipient withdraws 300,000 ugnot | [1,552,729](https://rpc.onyx.testnets.gno.land/tx?hash=0xf7a824d89ccb0297d45355b4b1efee8ba50f97d86e979f485d9d2b506fd6fd1e) |
| Simulated 150,000 expense rejected (`reserve floor exceeded`) | Simulated at block 1,552,729 (no broadcast) |

### v3 Program 2 · Completed Full-Lifecycle Audit, Deadlock, Veto, Emergency Breach & Storage Reclamation

Proves every `v3` invariant live on Onyx: 2-of-3 quorum payout (`500,000`), dual-control payout (`300,000`), **1–1 reviewer deadlock auto-release** (`MilestoneDeadlocked`), **Guardian veto** (`OptimisticVetoed`), **Emergency floor breach + permissionless settlement** (`150,000`), frozen `ClosedPeriod = 0`, sponsor refund (`50,000`), and **`PruneClosed` reclaiming 23,216 bytes (2.32 GNOT storage deposit refund)** on Onyx! [Onyx gnoweb ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v3:2) · [Web workspace](https://earmarked.space/treasury?program=2&release=3)

| Action | Onyx block and transaction |
| --- | ---: |
| Create & open Program #2 with 1,000,000 ugnot (100,000 reserve floor) | [1,552,730](https://rpc.onyx.testnets.gno.land/tx?hash=0x0c431bc96525c77799ec4c36db6aeeeba0696a9bf8f58cfa5d881e8b89ac8505) · [1,552,737](https://rpc.onyx.testnets.gno.land/tx?hash=0x1f12b438a018f6f63de98083449b220507232adbe3cfee953c0aa4b3a1528e90) |
| Milestone #1 (500,000): 2-of-3 quorum approve & withdraw | [1,552,738](https://rpc.onyx.testnets.gno.land/tx?hash=0xf7fa5bfe74f2d7a8daa61552b5b3132303ea790c30bc809f3a730178da150e05) · [1,552,740](https://rpc.onyx.testnets.gno.land/tx?hash=0x6a01cb832c6d2efe919055899ce31f9e7acb0beeb920b978f24e3ff467822c56) · [1,552,741](https://rpc.onyx.testnets.gno.land/tx?hash=0x00d9022da82b0ba1c77688c8bb11613485ca19a60fa1b3dc982fbf6d1e34ea67) |
| Expense #1 (300,000): Finance officer approve & withdraw | [1,552,742](https://rpc.onyx.testnets.gno.land/tx?hash=0xef9bc44ed4a1ce8c851833950cf6c7823b5785c14fc46aa3ab44a7b35a063db9) · [1,552,743](https://rpc.onyx.testnets.gno.land/tx?hash=0x8752f1daca3a05eb4fb540192b1bf8d6b4b667b873003036e8af13ce95692689) · [1,552,744](https://rpc.onyx.testnets.gno.land/tx?hash=0x80228c702b4676d676ab26b6c074d13a83cf29587422cae03ba9df650b602355) |
| Milestone #2 (100,000 to Reviewer 3): 1–1 split auto-releases via `MilestoneDeadlocked` | [1,552,757](https://rpc.onyx.testnets.gno.land/tx?hash=0x888e372059cc3ec8ad1a453e841da2f03e2ff59352bb1791d082bb570b56df00) · [1,552,758](https://rpc.onyx.testnets.gno.land/tx?hash=0x79b0081bd9fca4cfb69b0540199d18864bc764fe18197ca4ba2be6ad67a4031b) · [1,552,759](https://rpc.onyx.testnets.gno.land/tx?hash=0xa4650a5a519b4a9444fe66f03525df7b303895de3fd2dc1c1b16ebf78d1720e4) |
| Emergency Proposal #1 (150,000): Guardian vetoes before challenge window ends (`-855 bytes`) | [1,552,760](https://rpc.onyx.testnets.gno.land/tx?hash=0x04c7b915b25dfb4ae33e596cc44f45659ca92f54660884c33b63681470807ece) · [1,552,761](https://rpc.onyx.testnets.gno.land/tx?hash=0xc78bb482a04bd6247165e167bab32c41ceee060296508a36cebed1c090a3bbcb) |
| Emergency Proposal #2 (150,000): Breaches 100k floor → Observer settles permissionlessly → Withdraw | [1,552,762](https://rpc.onyx.testnets.gno.land/tx?hash=0x007b96b6ca21f41133c65c010bdc4dd4638c1a18c1bfbf3fb4d1e2b3b7539f1b) · [1,552,767](https://rpc.onyx.testnets.gno.land/tx?hash=0x4998242eb292a35cb0f4069ec88538e4b756f77c06280e0f19bb62506c3141d7) · [1,552,768](https://rpc.onyx.testnets.gno.land/tx?hash=0x7405b4eb6ba35aa86778ba01ce17d7a068b0f885a913d61ec4bf6811b4c840d0) |
| Close issuance, finalize (`ClosedPeriod = 0`), & withdraw 50,000 sponsor refund | [1,552,769](https://rpc.onyx.testnets.gno.land/tx?hash=0x5494724c510188abe550d7c036149b05cb983f4a333b990586cdca256e513b83) · [1,552,770](https://rpc.onyx.testnets.gno.land/tx?hash=0x8ae265cb4869878d59dc261ef1595fc03a01c9fe44575fd57d24afd07ff3f9d5) · [1,552,771](https://rpc.onyx.testnets.gno.land/tx?hash=0xc06e83e08a46d19b77e1de4feef18f939b5bc56806e2cefc1f0db52c48d0ee5d) |
| **`PruneClosed(2)` — prunes 5 records, releases `-23,216 bytes` (2.32 GNOT storage refund)** | [1,552,772](https://rpc.onyx.testnets.gno.land/tx?hash=0x0012baadaa51ed465e24c53600bc367e83c608ea98cc57f389fe85469ba2715e) |

After both programs, `treasury/v3.GetTreasuryBalance()` returns `(700000 int64, 700000 int64)`—exact parity between bank cash and Program #1's remaining obligations (`500,000` reserved + `200,000` available).

### v3 Source verification (LF SHA-256)

These hashes are for the deployed v3 source snapshot at commit [`689b283921a6b97e5ecd91707ed7fa0cb568e794`](https://github.com/astrorehan/earmarked/tree/689b283921a6b97e5ecd91707ed7fa0cb568e794).

| Source | SHA-256 |
| --- | --- |
| [contracts/budget/budget.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/budget/budget.gno) | `5324a9c158b297c86da2bdec61235ffdc4f6ee881ef04554f0506fffa699c054` |
| [contracts/budget/presentation.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/budget/presentation.gno) | `7d155cb77c5ff98870bf789cd024da5ebcc630cae4f4d81cd2f2e457945db202` |
| [contracts/treasury/treasury.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/treasury.gno) | `09e35a48b9555bda73755b60b2df053945066368c358e603d419bf7a765659ef` |
| [contracts/treasury/views.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/views.gno) | `5ffaf16e4b96a047a07fb07fabcc9ad69231b33bdd6cc7c3509c64c934a2affe` |
| [contracts/treasury/render.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/treasury/render.gno) | `ff763432c4ff182f545258bbb9fecd3170c5dd74011f0649d475b26c7f9ba897` |
| [contracts/maintenance/maintenance.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/maintenance/maintenance.gno) | `1070109e3cf1c3ca5b6a97d3d5217d9b2a2bd2185c8577936151e4fa389d0a5e` |
| [contracts/reimbursements/reimbursements.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/reimbursements/reimbursements.gno) | `f0f9c0fe5801e8daa51d1ebff03499260f30d28fdd66817c045279cd6e8d926a` |
| [contracts/optimistic/optimistic.gno](https://github.com/astrorehan/earmarked/blob/689b283921a6b97e5ecd91707ed7fa0cb568e794/contracts/optimistic/optimistic.gno) | `5ce805d6cc12bfe42df451b185391c45d6341951ed14d30c731180060c1ec4d3` |

## v2 archive

v2 rejects block windows above 2,147,483,647 during program creation, before caps and roles are pinned to a draft that could fail to open. It reuses Budget v1 and has independent program IDs and balances. The web treasury can read both releases. [Public app](https://earmarked.space) · [v2 Program 1](https://earmarked.space/treasury?program=1&release=2)

| Realm | Published source | Deployment block and transaction |
| --- | --- | ---: |
| Treasury v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2$source) | [1,468,424](https://rpc.onyx.testnets.gno.land/tx?hash=0x0364a5d8243b2f87cdca5f7305f750f0969ba65cb2a920e288104eb58d2b3233) |
| Maintenance v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v2$source) | [1,468,455](https://rpc.onyx.testnets.gno.land/tx?hash=0x214e1ab3b5bd69ebb5cf61e6e5065434f7058efdd788c2c0edc1cdbef2a8e0d2) |
| Reimbursements v2 | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v2$source) | [1,468,471](https://rpc.onyx.testnets.gno.land/tx?hash=0xe87c05e733277c9b5253a90fc10dad0cadc337764f1d9da04e243292012c7ba9) |

### v2 Program 1

Separate testnet accounts funded **1,000,000 ugnot**, reserved **600,000** for Maintenance and **300,000** for Reimbursements, and left **100,000** available. An additional **200,000 ugnot** expense fit the lane caps and failed in simulation with `shared balance exceeded`. The settled program paid **600,000** to the milestone recipient, **300,000** to the expense recipient, and **100,000** to the sponsor. [Onyx ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1) · [Period 0](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1/period/0) · [Sponsor refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:1/refund/0)

| Action | Onyx block and transaction |
| --- | ---: |
| Create the program | [1,468,586](https://rpc.onyx.testnets.gno.land/tx?hash=0x933e0d4ba7e8705c3bc103ebc667447e38f2b6aeffbfacefadd19e3d5dca3411) |
| Fund after both policies register | [1,468,589](https://rpc.onyx.testnets.gno.land/tx?hash=0xc8820dd5b37a303036d3bfdbb5de58695059d8f991c51177f95200ad39381c39) |
| Reserve 600,000 for a milestone | [1,468,590](https://rpc.onyx.testnets.gno.land/tx?hash=0x7d0105a0ee7ae30fd00bd0f81b2626a0c2c0e337c617ef0c5f6f1653ba26e829) |
| Reserve 300,000 for an expense | [1,468,630](https://rpc.onyx.testnets.gno.land/tx?hash=0x4334e8a7ede6d75dc4bebe05075755fa27a171d95375aac83cd17b35347d6626) |
| Finance officer approves the expense | [1,468,632](https://rpc.onyx.testnets.gno.land/tx?hash=0xc0757c4392c6292ab6370ed0668e50c8cc38e68d497c18a14d2564097200558d) |
| Expense recipient withdraws | [1,468,633](https://rpc.onyx.testnets.gno.land/tx?hash=0x686c6ecc39747b81e07feffe3574432d0ab210250faefb0246cce97ba704b5d5) |
| First reviewer votes | [1,468,634](https://rpc.onyx.testnets.gno.land/tx?hash=0x348a5253b169cdd4f85f72af53b61f806334485d22fa746d0091b61be18aabee) |
| Second vote reaches quorum | [1,468,635](https://rpc.onyx.testnets.gno.land/tx?hash=0x94cacd4b4ba151149f80d8e0e849c69324283e499b097b13e877104a5b8c394d) |
| Sponsor closes issuance | [1,468,637](https://rpc.onyx.testnets.gno.land/tx?hash=0x414c0953f1ccc1248b1a5ec55f4c9090037f91468355cc7337b5f5d14ebf0f66) |
| Observer expires a second milestone | [1,468,693](https://rpc.onyx.testnets.gno.land/tx?hash=0x834234d3ad7e14a078fd775f70cc532d0e512cbdee8756c411d6d01ff6dead1d) |
| Observer finalizes | [1,468,694](https://rpc.onyx.testnets.gno.land/tx?hash=0x538a1f2d3bb149c6f637d12f5f00bef212a3c48baa76af09a317fc9680882c25) |
| Sponsor withdraws the refund | [1,468,695](https://rpc.onyx.testnets.gno.land/tx?hash=0x625265f51906ae01267e0e93c4d24afee25c8b0a0ae61a989743572b7601dd3d) |
| Milestone recipient withdraws after closure | [1,468,696](https://rpc.onyx.testnets.gno.land/tx?hash=0x86eee10acbef572a56eccbe2c26b25aa6d98c4786bb515b762a231df6b90744f) |

### v2 Program 3 · Public web app and Adena

The public app was tested with Adena **1.22.5** on Onyx. The extension signed program creation and both role configurations, opened the program with 1 test GNOT, and submitted a milestone from a browser-generated proof digest. The finance officer verified a separate synthetic file and nonce in the browser before rejecting that expense, then approved the original expense. Two distinct reviewers and the expense recipient signed with `gnokey`. The milestone recipient and sponsor used Adena for their withdrawals. The final ledger records **1,000,000 ugnot paid** and zero reserved or claimable. [Public program](https://earmarked.space/treasury?program=3&release=2) · [Onyx ledger](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v2:3)

| Check | Onyx block and transaction |
| --- | ---: |
| Adena creates a program and the web app opens it from the receipt | [1,469,240](https://rpc.onyx.testnets.gno.land/tx?hash=0x4022366186a31107117fe747d78d4074fd21d8a9fdf48678746ad6e93115d041) |
| Sponsor opens with 1 test GNOT | [1,469,247](https://rpc.onyx.testnets.gno.land/tx?hash=0x92926dec0dda912942064ac22a58522feca30c7c5e084bbe06dfe7835f7de7b6) |
| Coordinator commits a proof produced in the browser | [1,469,250](https://rpc.onyx.testnets.gno.land/tx?hash=0x8d660580c545d84ef02bf467d42ab3683837dd48dfaa8d87276b29868197bc32) |
| Finance officer verifies the synthetic proof and rejects the second expense | [1,469,299](https://rpc.onyx.testnets.gno.land/tx?hash=0xbb508905d00fde4a28a95b73c715eed660525b7c8c315bbb67196c94549b15d0) |
| Finance officer approves the first expense | [1,469,302](https://rpc.onyx.testnets.gno.land/tx?hash=0xa74b538f949a38ddaa2a28d1e48769b8e9ea7d9e933ecd7dcb7ae434401286b3) |
| Expense recipient withdraws 300,000 ugnot | [Receipt](https://rpc.onyx.testnets.gno.land/tx?hash=0x76b1c129a43b38bf011e8833f3b2541358c741a5400bc7e9e689a24b483a00f7) |
| Milestone recipient withdraws 600,000 ugnot | [1,469,309](https://rpc.onyx.testnets.gno.land/tx?hash=0xc057d4b9c5fc9bafce6872e010e04689fb409c951918dfff10d5cf8c1783f6f7) |
| Sponsor withdraws the 100,000 ugnot refund | [1,469,315](https://rpc.onyx.testnets.gno.land/tx?hash=0x23cca0508f8f3355a3ae9636cfe7b956eea5c50c00d6564c72db9530cc68b5a3) |

v2 Program 2 is the unfunded draft used to reproduce the wallet receipt parsing issue.

## v1 archive

| Package | Versioned source | Deployment block and transaction |
| --- | --- | ---: |
| Budget | [Source](https://onyx.testnets.gno.land/p/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/budget/v1$source) | [1,466,525](https://rpc.onyx.testnets.gno.land/tx?hash=0xce5808da94fcba26564495c4161a0671ae730f7121a921651ca3928fc74894a2) |
| Treasury | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1$source) | [1,466,570](https://rpc.onyx.testnets.gno.land/tx?hash=0x1777c492d426e752bc39d977d1fe3e2b598fc75f17cabe0c316f648545526176) |
| Maintenance | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v1$source) | [1,466,614](https://rpc.onyx.testnets.gno.land/tx?hash=0x41a7a734a61582941b41d3a71c1a45f67ca413b068aee3995b92f0c499504cb6) |
| Reimbursements | [Source](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v1$source) | [1,466,615](https://rpc.onyx.testnets.gno.land/tx?hash=0xc83b173d2cd51d0c75b482f0b524b11a88b85eacad7a2528aaab70100f21b4d8) |

## Program 1 · Shared funds, two payouts, and a refund

Maintenance and Reimbursements reserve from the same **1,000,000 ugnot**. Their two reservations leave **100,000 ugnot** available. A second expense of **200,000 ugnot** fits the **300,000** per-item and **500,000** per-period reimbursement caps and is rejected for insufficient shared balance in simulation. A read immediately after simulation confirms the same ledger. [Program 1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1) · [Maintenance votes](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/maintenance/v1:1/1) · [Expense approval](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/reimbursements/v1:1/1)

| Action | Onyx block and transaction |
| --- | ---: |
| Open with 1,000,000 ugnot | [1,466,654](https://rpc.onyx.testnets.gno.land/tx?hash=0x5a69fb4ad55c8d270278053535737e813d2b8abcbdecd90349d34b04061e0f78) |
| Reserve 600,000 for Maintenance | [1,466,655](https://rpc.onyx.testnets.gno.land/tx?hash=0x6e4e19351f8039c1387b14f18341e0084bf6a6e99e86aa24bfa6b9b69c00b16c) |
| Reserve 300,000 for Reimbursements | [1,466,657](https://rpc.onyx.testnets.gno.land/tx?hash=0xb8869d77fabb318d7d918ab79a78b6c5916e76b77fc02243a965769748a8caf1) |
| Finance officer approves the expense | [1,466,660](https://rpc.onyx.testnets.gno.land/tx?hash=0xc22cf6922b1430ffc04181f9b6905b79962930e4a6718d6b52cb64f0440d438d) |
| Expense recipient withdraws 300,000 | [1,466,661](https://rpc.onyx.testnets.gno.land/tx?hash=0xaa2cdfd4d8e9cc1020f05837309340769d809605c4d27505089a32f742e8a17a) |
| First Maintenance vote leaves the hold pending | [1,466,662](https://rpc.onyx.testnets.gno.land/tx?hash=0xcb1a1ed03d8db302b8ac54fbe196eef71f1dd718a377f559db5539cc994c12a6) |
| Second vote creates a 600,000 ugnot claim | [1,466,663](https://rpc.onyx.testnets.gno.land/tx?hash=0x8fabb874f5202da00142436dfe63cd98cad0472911387c2218625493a3238f95) |
| Reserve 100,000 for a second milestone | [1,466,679](https://rpc.onyx.testnets.gno.land/tx?hash=0x334a0f52a177833a9d420b902c46942ccaff786a394a50b22acc2412f2741b52) |
| Sponsor closes issuance | [1,466,680](https://rpc.onyx.testnets.gno.land/tx?hash=0x81d57b7b67148fcefe54634c4804d991262499dbe6cf9240a4121816239c0f06) |
| Observer expires the remaining reservation | [1,466,691](https://rpc.onyx.testnets.gno.land/tx?hash=0x33ed1edffad73532d9819f125965dc711103899b06b80f6c0e8e275b402f3236) |
| Finalize with an unpaid milestone and an unpaid refund | [1,466,692](https://rpc.onyx.testnets.gno.land/tx?hash=0x2d1b9790e60541af1121cf89edc9586e7ec8b612c1cc35b35a8490bcbe54270f) |
| Sponsor withdraws a 100,000 ugnot refund | [1,466,697](https://rpc.onyx.testnets.gno.land/tx?hash=0x031aab9466a93a48333900004c23a98412aa03c009c846e5f6682627096de865) |
| Milestone recipient withdraws 600,000 after closure | [1,466,698](https://rpc.onyx.testnets.gno.land/tx?hash=0xeece0627d9c68ef77d55fa4d3c87642c0b8a1cbe4ee0cedab3d88da7549ea7c6) |

Program 1 ends with **1,000,000 ugnot paid**, including **300,000** to the expense recipient, **600,000** to the maintenance recipient, and **100,000** to the sponsor. The three withdrawal receipts contain bank transfer events for those exact amounts. A second expense withdrawal and finalization with a pending reservation were rejected in Onyx simulation. [Refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1/refund/0) · [Expired item](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:1/maintenance/2)

## Program 2 · Rollover, rejection, and top-up

A second sponsor opens a **400,000 ugnot** program with a **200,000 ugnot** Maintenance cap per period. Program 2 still holds 400,000 after both remaining Program 1 withdrawals. Its first milestone reserves 200,000 in period 0 and its second reserves 200,000 in period 1. While both are pending, the ledger has zero available. [Program 2](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2) · [First milestone](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/maintenance/1) · [Second milestone](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/maintenance/2)

| Action | Onyx block and transaction |
| --- | ---: |
| Open with 400,000 ugnot while Program 1 still has unpaid claims | [1,466,696](https://rpc.onyx.testnets.gno.land/tx?hash=0x604b83a786b33f2ad1a9719023440e6a52e8156687792615f0bde3c9f2ec8e3a) |
| Reserve 200,000 during period 0 | [1,466,699](https://rpc.onyx.testnets.gno.land/tx?hash=0x4dbce17efd36b749637ac8afac56f5c9826897073c6f6094c4e89675381cf5a8) |
| Reserve the remaining 200,000 during period 1 | [1,466,731](https://rpc.onyx.testnets.gno.land/tx?hash=0x2cbfd6dc630f0ca8e33f44b365302e8f0eb1a9b1490928c40499612eb7f590c6) |
| Expire the first reservation during period 1 | [1,466,745](https://rpc.onyx.testnets.gno.land/tx?hash=0x20ee2ac2f50ef7dc52b5e64a45d26368c488574380c072a7cc8688c05ae10beb) |
| First reviewer votes to reject the second milestone | [1,466,747](https://rpc.onyx.testnets.gno.land/tx?hash=0xd342130f7692ef494324b00fb2f4002d599f5ad6f4ca93b25260c43e5f8b121d) |
| Second rejection releases another 200,000 ugnot | [1,466,748](https://rpc.onyx.testnets.gno.land/tx?hash=0xbcf2c6551b479fdadc48fb4e5e568e06ea097acf3e33fa1320a7fab5d619d9c8) |
| Sponsor tops up 100,000 without changing the cap | [1,466,749](https://rpc.onyx.testnets.gno.land/tx?hash=0x74064169469bec79b71961211d0d441d30e8bbec770e3c67142bb69b9f5f7050) |
| Finalize with 500,000 ugnot owed to the sponsor | [1,466,751](https://rpc.onyx.testnets.gno.land/tx?hash=0x193117d26b819099703541b7fea6e347e46afc0c493cfdefbab69b597a03e52a) |
| Sponsor withdraws the 500,000 ugnot refund | [1,466,752](https://rpc.onyx.testnets.gno.land/tx?hash=0xe03241aabbf4a62b125c1b098eb90b2527028067a5759e5c2e2ed3e6711c2013) |

At block **1,466,745**, expiry gives Program 2 **200,000 ugnot** available, reduces Maintenance usage in period 0 to **zero**, and keeps period 1 usage at **200,000**. An additional reservation for **1 ugnot** is rejected by the period cap in simulation. The reviewers then reject the second item. A top-up takes the available funds to **500,000 ugnot** and the sponsor later withdraws that full amount. [Period 0](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/period/0) · [Period 1](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/period/1) · [Refund](https://onyx.testnets.gno.land/r/g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct/shared_budget/treasury/v1:2/refund/0)

After both programs settle, the Treasury's bank balance and outstanding obligations are each **0 ugnot**. Program 1's final ledger is unchanged by Program 2.

### v1 local verification (historical)

At the v1 deployment, the budget and treasury tests covered ledger conservation, checked arithmetic, evidence binding, and the exact deadline block. The in-memory chain exercised signed calls including competing spending lanes, wrong denominations, direct transfers, program isolation, expiry, and rollback when paying storage fails. The browser suite checked both policies, proof verification, receipt recovery across a reload, payouts, and a refund using a simulated Adena provider. [Local transaction fixture](../test_local.py) · [Browser suite](../tests/e2e/treasury.spec.ts) · [README](../README.md)

### v1 and v2 source verification (historical)

At the time, the Budget v1 and realm v2 files returned by `vm/qfile` matched these local files after normalizing line endings to LF. The files in `contracts/` have since moved on to release 5, so these hashes describe the old sources only.

| Source | SHA-256 |
| --- | --- |
| `contracts/budget/budget.gno` | `b63aa8fd1f749acff5c84f4ee4bc7ea4b25eb66083d0df4da14caada1ed9ec4f` |
| `contracts/treasury/treasury.gno` | `d325b139cd2932ec23ec9dfea03197c03a383caaec70ab0c89b5ed3471bbabad` |
| `contracts/treasury/views.gno` | `b72f09d9152a41dea56d98dfaa928f36be827b6ea1d33f7cea105aeaa284c861` |
| `contracts/maintenance/maintenance.gno` | `3f52e4570c2974c2edcea74dbd61c26b559e1a2bda538450d3169b32cd435c97` |
| `contracts/reimbursements/reimbursements.gno` | `80b31f0f92cce2bfbea2cacdf5d0ef213db1e8bee1cfda06a8d6fc2278ee9f27` |
