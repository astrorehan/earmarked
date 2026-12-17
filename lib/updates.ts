import { explorerPath, realms, REPO_URL, transactionLink } from './budget'

// Every update below the mainnet launch happened on the Onyx testnet.
const onyxTx = (hash: string) => transactionLink(hash, '6')
const onyxPath = (realm: string) => explorerPath('6', realm)

export type UpdateLink = {
  label: string
  href: string
  external?: boolean
}

export type ProjectUpdate = {
  slug: string
  version: string
  title: string
  /** Display date in plain English. */
  dateLabel: string
  /** ISO 8601 timestamp for Atom <updated>. */
  updatedIso: string
  blocks: string
  summary: string
  bullets: readonly string[]
  links: readonly UpdateLink[]
}

const ONYX_RECORD_URL = `${REPO_URL}/blob/main/docs/ONYX.md`

/**
 * Public release notes, newest first. Add a new update by prepending one entry here;
 * both `/updates` and `/updates/feed.xml` read directly from this list.
 */
export const PROJECT_UPDATES: readonly ProjectUpdate[] = [
  {
    slug: 'request-diagrams',
    version: 'App update',
    title: 'Follow a request through each spending rule',
    dateLabel: '17 December 2026',
    updatedIso: '2026-12-17T14:10:00Z',
    blocks: 'Web app · Contracts unchanged',
    summary: 'Switch outcomes in the docs to see how votes, vetoes and spending limits change where the money goes.',
    bullets: [
      'Explore nine examples and 35 outcomes. Diagrams adapt to your screen, and Technical details shows the contract calls and available Onyx receipts.',
      'The shared balance diagram on the home page keeps the moving coins and replaces the rings behind the treasury with a subtle grain texture.',
    ],
    links: [
      { label: 'Explore requests', href: '/docs#request-explorer' },
      { label: 'See the shared balance', href: '/#shared-balance-title' },
    ],
  },
  {
    slug: 'wallet-funds-and-feeds',
    version: 'App update',
    title: 'Find deposits and follow more funds',
    dateLabel: '17 December 2026',
    updatedIso: '2026-12-17T08:00:00Z',
    blocks: 'Web app · Contracts unchanged',
    summary: 'For Me can now find a fund after a deposit is swept, even if the refund wallet has no other role.',
    bullets: [
      'The personal feed checks up to 12 recent funds and warns when it reaches the search limit or cannot read a fund. Use “Follow this fund” for a dedicated subscription.',
      'Links with a release and no fund number open Fund #1 on mainnet and Onyx releases 1–4, and the live Fund #3 on Onyx releases 5 and 6.',
    ],
    links: [{ label: 'For Me', href: '/treasury/for-me?release=mainnet' }],
  },
  {
    slug: 'mainnet-launch',
    version: 'Release 6 · Mainnet',
    title: 'Earmarked is live on Gno.land mainnet',
    dateLabel: '17 December 2026',
    updatedIso: '2026-12-17T03:00:00Z',
    blocks: 'Gno.land mainnet blocks 2,324,333 to 2,339,034 · gnoland-1',
    summary:
      'Release 6 runs on Gno.land mainnet with real GNOT, and the app opens mainnet by default. The Onyx testnet stays one switch away.',
    bullets: [
      'The nine release 6 packages went live on mainnet on 16 December, at the same paths as on Onyx. The treasury, team rules, stipends and deposit code is byte-identical to Onyx release 6. Mainnet refused a parameter named cap, so budget/v4 renamed it and adjusted the code that draws the budget bar.',
      'Five showcase funds hold real GNOT: the live fund with an AI agent team, open micro-grants, contributor stipends, a settled fund paid back pro rata, and a fund whose unspent share went back to the GovDAO treasury.',
      'Every page, signature and receipt names its chain. The lobby switches between Mainnet and Testnet, and older links still open their Onyx funds.',
    ],
    links: [
      { label: 'Live Fund #1', href: '/treasury?program=1&release=mainnet' },
      { label: 'treasury/v6 on mainnet', href: explorerPath('mainnet', realms('mainnet').treasury), external: true },
      {
        label: 'GovDAO return tx',
        href: transactionLink('4ab66347cd0296bf14a909502680eb3afe135ee3775d89ccd72110c3cdd52067', 'mainnet'),
        external: true,
      },
      { label: 'Mainnet record', href: `${REPO_URL}/blob/main/docs/MAINNET.md`, external: true },
    ],
  },
  {
    slug: 'earmarked-logo',
    version: 'App update',
    title: 'A simpler Earmarked logo',
    dateLabel: '13 December 2026',
    updatedIso: '2026-12-13T10:10:00Z',
    blocks: 'Web app · Release 6 contracts unchanged',
    summary: 'The E now stands on its own throughout the app and in your browser tab.',
    bullets: [
      'Removing the folded page gives the E and its detached middle bar more room at small sizes.',
      'The logo appears in emerald on light surfaces and mint on dark ones.',
    ],
    links: [{ label: 'View the icon', href: '/brand/earmarked.svg' }],
  },
  {
    slug: 'treasury-map-and-guided-demo',
    version: 'App update',
    title: 'Explore the Treasury Map and try a five-step guided demo',
    dateLabel: '12 December 2026',
    updatedIso: '2026-12-12T05:00:00Z',
    blocks: 'Web app · Release 6 contracts unchanged',
    summary:
      'Trace how money moves through a fund, see who can approve a request, or practice with a sample donation at your own pace.',
    bullets: [
      'Open Treasury Map from Overview. Select a team to check a payment without signing. Money flow shows contributions, unpaid requests and payouts. Governance shows who can act.',
      'Use the arrow beside Teams to jump to a team. Click the fund name to switch funds or start from a template. For me counts actions waiting for your wallet.',
      'In Guided demo, predict whether Maintenance can use a donation, try a different amount and see what the donor gets back. Advanced keeps the full walkthrough, and Free play lets you switch roles on a separate fund.',
    ],
    links: [
      { label: 'Explore Fund #3 on the map', href: '/treasury/map?program=3&release=6' },
      { label: 'Try the guided demo', href: '/treasury/playground' },
    ],
  },
  {
    slug: 'faster-app',
    version: 'App update',
    title: 'Faster pages, and funds that stay readable when Onyx is down',
    dateLabel: '11 December 2026',
    updatedIso: '2026-12-11T12:00:00Z',
    blocks: 'Web app · Release 6 contracts unchanged',
    summary:
      'Every page now arrives with its figures already in it, the next step is loaded before you click, and a fund that has been opened before still opens when the Onyx node does not answer.',
    bullets: [
      'Fund pages are stored near the visitor and refreshed from Onyx every 30 seconds, then read live as soon as they open. The loading screen at the start of a visit is gone.',
      'Transactions, requests, teams and receipts are fetched while you point at them, so they open without a wait.',
      'The spending check works out its answer on the page at once and then shows Onyx’s own answer with its block.',
      'Transaction history keeps the blocks it has already read, so it no longer reads the whole chain on every visit.',
      'Reads are retried on another connection when the public node hangs or returns an error, and respect its rate limit.',
    ],
    links: [
      { label: 'Open live Fund #3', href: '/treasury?program=3&release=6' },
      { label: 'Try the spending check', href: '/treasury/check?program=3&release=6' },
    ],
  },
  {
    slug: 'use-cases-and-team-fund-template',
    version: 'App update',
    title: 'Use cases on the landing page, Hackathon team fund template and wizard deep links',
    dateLabel: '9 December 2026',
    updatedIso: '2026-12-09T10:00:00Z',
    blocks: 'Web app · Release 6 contracts unchanged',
    summary:
      'Added a use-case layer across the landing page, setup wizard and AI guide, plus a Hackathon team fund template and direct /treasury?setup=<template> deep links.',
    bullets: [
      'Added the “Who it’s for” section to the landing page with four situations—hackathon organizers, hackathon teams, open-source maintainers, and DAOs and grant programs—each opening the setup wizard with its matching template.',
      'Added the Hackathon team fund template (hackathon-team) in the setup wizard and MCP prepare_create_fund: Expenses (reimbursements, approved by a second teammate) and Prize split (stipends, approved by two teammates, then anyone can run the payment).',
      'Added audience labels to every template card in the setup wizard, reordered templates to lead with hackathons, and added /treasury?setup=<template> deep links that open the wizard preselected for guests and connected wallets alike.',
      'Added a Hackathon team fund example prompt on /ai and documented the four use cases in README.md and JUDGE.md.',
    ],
    links: [
      { label: 'Who it’s for', href: '/#use-cases' },
      { label: 'Start a team fund', href: '/treasury?setup=hackathon-team' },
      { label: 'Start from the hackathon template', href: '/treasury?setup=hackathon-prize-pool' },
      { label: 'Connect your AI', href: '/ai' },
    ],
  },
  {
    slug: 'stipends-govdao-one-signature',
    version: 'Release 6 additions',
    title: 'Recurring stipends, GovDAO funding and one-signature setup',
    dateLabel: '8 December 2026',
    updatedIso: '2026-12-08T18:00:00Z',
    blocks: 'Blocks 1,703,882–1,704,970',
    summary:
      'A new stipends team rule plugs into the live treasury/v6 with no redeploy, a GovDAO payment can fund an earmark that returns its leftover to the GovDAO treasury, and a new fund can be created, staffed and opened in one signature.',
    bullets: [
      'Added stipends/v6: approvers agree to a recurring payment once, each payment then comes due on its own, and anyone can run it under the team’s caps and the reserve floor. Fund #6 paid its first installment through a third account, and its Schedule #2 brings a small payment due every ~6 hours for anyone to run.',
      'The app shows each stipends team’s schedules with Run payment, Approve, Reject and Stop. Over MCP, prepare_stipend prepares the same calls and the keeper runs due payments as the pay_due duty.',
      'Proved the GovDAO return leg on Onyx: Fund #5 sent 150,000 ugnot of unspent earmark straight into gno.land/r/gov/dao/treasury/v0. The proposal script and its full vote-to-return test are in examples/govdao_funding.',
      'Added the setup wizard: templates for grant programs, open micro-grants, open-source budgets, hackathon prize pools and AI agent sub-DAOs build one atomic transaction. Fund #7 was created, given two configured teams and opened in a single signature.',
      'Added fund and address Atom feeds with a Follow button, CSV export of a fund’s history, and public-link evidence for grant applications that reviewers can check with no secret code.',
    ],
    links: [
      { label: 'Stipends team (Fund #6)', href: '/treasury/teams/stipends?program=6&release=6' },
      { label: 'Fund #7, set up in one signature', href: '/treasury?program=7&release=6' },
      {
        label: 'GovDAO return tx',
        href: onyxTx('0a1ef93ae05a1b96efde574929d090a83d129ed3f850ab997793519ce60da83b'),
        external: true,
      },
      {
        label: 'One-signature setup tx',
        href: onyxTx('e998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a'),
        external: true,
      },
      { label: 'On-chain record', href: `${ONYX_RECORD_URL}#release-6--fund-6--contributor-stipends-stipendsv6`, external: true },
    ],
  },
  {
    slug: 'release-6',
    version: 'Release 6',
    title: 'Deposit addresses and open micro-grants on Onyx',
    dateLabel: '7 December 2026',
    updatedIso: '2026-12-07T18:00:00Z',
    blocks: 'Blocks 1,690,052–1,693,399',
    summary:
      'Release 6 adds plain-transfer deposit addresses, an open micro-grants committee realm, and registry-backed GRC20 support while keeping every release 5 rule.',
    bullets: [
      'Added deposit addresses (deposit/v6) using cur.Sub() so plain bank transfers become general or earmarked contributions once swept, and return pro rata to their refund address at close.',
      'Added open micro-grants (open_grants/v6) where anyone applies to a committee that decides by quorum, can approve less than asked with a reason, and never reviews its own application.',
      'Fixed the gnoweb donor receipt page in treasury/v6 and added RegisterFromRegistry for GRC20 tokens listed in grc20reg.',
      'Opened live showcases on Onyx: Fund #3 (five teams plus an AI agent using a gnokey session key), Fund #4 (open micro-grants pool), and Fund #1 (settled with deposit-address return).',
    ],
    links: [
      { label: 'Live Fund #3', href: '/treasury?program=3&release=6' },
      { label: 'Open micro-grants (Fund #4)', href: '/treasury?program=4&release=6' },
      { label: 'treasury/v6 in gnoweb', href: onyxPath(realms('6').treasury), external: true },
      {
        label: 'Deploy tx',
        href: onyxTx('cdc8777567ef709804685ff906ff116e12ac0cb8dfafbecea7403bc3dc5c4153'),
        external: true,
      },
      { label: 'On-chain record', href: `${ONYX_RECORD_URL}#release-6-earmarked--live-on-onyx`, external: true },
    ],
  },
  {
    slug: 'release-5',
    version: 'Release 5',
    title: 'Earmarks, pro-rata refunds, three-tier escalation and MCP',
    dateLabel: '7 December 2026',
    updatedIso: '2026-12-07T09:00:00Z',
    blocks: 'Blocks 1,670,512–1,670,597',
    summary:
      'Release 5 moves the protocol to the earmarked namespace and adds donor-restricted earmarks, three-tier escalation, partial approvals, and an MCP server.',
    bullets: [
      'Added donor-restricted earmarks with earmark-first spend routing, a general-only reserve floor, and contribution-weighted pro-rata Redeem at close.',
      'Added three-tier approval escalation (escalation/v5) with period-exposure anti-splitting, partial approvals with required notes, instant team freeze with timelocked unfreeze, and cap-change exit windows.',
      'Shipped the Earmarked MCP server (/api/mcp) and /sign review page so AI assistants read funds and prepare sign links while people sign in Adena.',
      'Verified all 13 deployed source files against Onyx with vm/qfile and kept Fund #3 on treasury/v5 open as the fallback showcase.',
    ],
    links: [
      { label: 'Release 5 Fund #3', href: '/treasury?program=3&release=5' },
      { label: 'Connect your AI', href: '/ai' },
      { label: 'treasury/v5 in gnoweb', href: onyxPath(realms('5').treasury), external: true },
      {
        label: 'Deploy tx',
        href: onyxTx('1c60b5a98c629527dc2cdbb3f4a4470bcca1928fa7ae182159b9b5f9ce152f35'),
        external: true,
      },
      {
        label: 'On-chain record',
        href: `${ONYX_RECORD_URL}#release-5-earmarked--live-on-onyx-kept-as-the-fallback`,
        external: true,
      },
    ],
  },
  {
    slug: 'release-4',
    version: 'Release 4',
    title: 'DAO sponsorship, multi-asset custody and AVL storage pruning',
    dateLabel: '2 December 2026',
    updatedIso: '2026-12-02T12:00:00Z',
    blocks: 'Blocks 1,562,601–1,562,722',
    summary:
      'Release 4 upgrades the stack for DAO realm sponsors, multi-denom and GRC20 custody, timelocked governance, and full AVL storage reclamation.',
    bullets: [
      'Added DAO realm composability via OpenFromBanker and FundFromBanker, open third-party top-ups, and multi-asset custody for bank denoms and GRC20 tokens.',
      'Added timelocked reserve floor and cap changes, two-step sponsor transfers, configurable M-of-N quorums (2–7 reviewers), and multi-lane reuse of the same policy realm.',
      'Moved storage to p/nt/avl/v0 across all four realms, with PruneClosed freeing 40,068 bytes and refunding 4.0068 GNOT of storage deposit on Onyx Program #2.',
    ],
    links: [
      { label: 'Release 4 Fund #1', href: '/treasury?program=1&release=4' },
      { label: 'treasury/v4 in gnoweb', href: onyxPath(realms('4').treasury), external: true },
      {
        label: 'Deploy tx',
        href: onyxTx('9a99f59f937cb7511e85b86f5caf369d7e560230955ff74cf4cd0ad3e8439b96'),
        external: true,
      },
      {
        label: 'On-chain record',
        href: `${ONYX_RECORD_URL}#historical-v4-release-dao-ready--multi-asset--4-realm-avl--pruning`,
        external: true,
      },
    ],
  },
  {
    slug: 'release-3',
    version: 'Release 3',
    title: 'Dynamic teams, reserve floor, CheckSpend and optimistic policy',
    dateLabel: '1 December 2026',
    updatedIso: '2026-12-01T12:00:00Z',
    blocks: 'Blocks 1,552,667–1,552,689',
    summary:
      'Release 3 replaces fixed lanes with up to eight pluggable team realms, adds a protected reserve floor, and introduces optimistic challenge-veto spending.',
    bullets: [
      'Added dynamic policy registration (up to 8 teams per fund), a protected reserve floor, and on-chain CheckSpend routes.',
      'Added optimistic/v3 with a challenge window, guardian veto, permissionless settlement, and optional reserve floor override for emergency teams.',
      'Added early 1–1 reviewer deadlock auto-release, PruneClosed storage reclamation (2.32 GNOT refunded on Onyx Program #2), and on-chain SVG allocation meters in gnoweb.',
    ],
    links: [
      { label: 'Release 3 Fund #1', href: '/treasury?program=1&release=3' },
      { label: 'treasury/v3 in gnoweb', href: onyxPath(realms('3').treasury), external: true },
      {
        label: 'Deploy tx',
        href: onyxTx('9615e25f2a31677d58bea2dd81d664a1736e977d362392829878b36f5c1074bf'),
        external: true,
      },
      {
        label: 'On-chain record',
        href: `${ONYX_RECORD_URL}#v3-release-public-app-workspace-at-the-3-december-check`,
        external: true,
      },
    ],
  },
  {
    slug: 'releases-1-2',
    version: 'Releases 1 & 2',
    title: 'Initial shared treasury, milestones and reimbursements on Onyx',
    dateLabel: '28 November 2026',
    updatedIso: '2026-11-28T12:00:00Z',
    blocks: 'Blocks 1,466,525–1,468,471',
    summary:
      'The first Onyx deployments established the five-state shared ledger, competing maintenance and reimbursement teams, and end-to-end Adena verification.',
    bullets: [
      'Deployed treasury/v1, pure package budget/v1 (five-state ledger and evidence commitments), 2-of-3 maintenance milestones, and dual-control reimbursements on Onyx.',
      'Released v2 the same day to reject out-of-range block windows at draft creation, reusing budget/v1.',
      'Verified competing reservations, shared-balance refusal, expiry, payouts, and sponsor refunds end to end with Adena and gnokey.',
    ],
    links: [
      { label: 'Release 2 Fund #1', href: '/treasury?program=1&release=2' },
      { label: 'treasury/v2 in gnoweb', href: onyxPath(realms('2').treasury), external: true },
      { label: 'treasury/v1 in gnoweb', href: onyxPath(realms('1').treasury), external: true },
      {
        label: 'v1 deploy tx',
        href: onyxTx('1777c492d426e752bc39d977d1fe3e2b598fc75f17cabe0c316f648545526176'),
        external: true,
      },
      { label: 'On-chain record', href: `${ONYX_RECORD_URL}#v2-archive`, external: true },
    ],
  },
] as const
