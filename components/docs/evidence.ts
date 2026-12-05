// Recorded facts the docs cite: deployed packages, Onyx transactions and measured results. Every figure and hash here
// comes from docs/ONYX.md, docs/release-verification.md or docs/local-qa.md; tests/docs.test.ts checks the hashes.
import { CHAIN_ID, EXPLORER_URL, REPO_URL, RPC_URL, explorerPath, realms, transactionLink, V3_DEMO } from '@/lib/budget'

export const DEPLOYER = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
export const PACKAGE_NAMESPACE = `gno.land/p/${DEPLOYER}/shared_budget`
export const REALM_NAMESPACE = `gno.land/r/${DEPLOYER}/shared_budget`

export const V3 = realms('3')
export const V4 = realms('4')
export const V4_REIMBURSEMENTS_V5 = `${REALM_NAMESPACE}/reimbursements/v5`
export const BUDGET_V3 = `${PACKAGE_NAMESPACE}/budget/v3`

/** The deployed source snapshots, matched file by file with `vm/qfile` on 3 December 2026. */
export const SNAPSHOTS = {
  v3: '689b283921a6b97e5ecd91707ed7fa0cb568e794',
  v4: '7e8e96a4e430602140463dcac8311dc4d2efa899',
} as const

export const snapshotURL = (commit: string) => `${REPO_URL}/tree/${commit}`
export const sourceURL = (path: string) => `${EXPLORER_URL}${path.slice('gno.land'.length)}$source`
export const repoFile = (path: string) => `${REPO_URL}/blob/main/${path}`

export type RecordedTx = { block: string; hash: string }

/** A link to the raw Onyx receipt, labelled with its block. */
export const txLink = (tx: RecordedTx) => `[${tx.block}](${transactionLink(tx.hash)})`

/** The v4 suite as deployed on Onyx, with the block and transaction of each deployment. */
export const V4_PACKAGES: { name: string; path: string; kind: string; deploy: RecordedTx }[] = [
  {
    name: 'Budget v3', path: BUDGET_V3, kind: 'Pure package',
    deploy: { block: '1,562,601', hash: '63152f1f37525a70be65e3f2d03d8feadc1c161879190f1835bf0997711d3d74' },
  },
  {
    name: 'Treasury v4', path: V4.treasury, kind: 'Realm',
    deploy: { block: '1,562,614', hash: '9a99f59f937cb7511e85b86f5caf369d7e560230955ff74cf4cd0ad3e8439b96' },
  },
  {
    name: 'Maintenance v4', path: V4.maintenance, kind: 'Policy realm',
    deploy: { block: '1,562,625', hash: 'caf6f8f2498ef5986f525bc1f41a8dd08ce571b0c7139c0e98e21f39fe3e5b84' },
  },
  {
    name: 'Reimbursements v4', path: V4.reimbursements, kind: 'Policy realm',
    deploy: { block: '1,562,626', hash: 'be7998a7443db2411cc40f95f203385109d227dc6d4bae783576f43573268362' },
  },
  {
    name: 'Optimistic v4', path: V4.optimistic, kind: 'Policy realm',
    deploy: { block: '1,562,627', hash: '321903bc55178cac040fe8e92f850b86a358e0f13e58e6ab0f40e50ba000b3cf' },
  },
  {
    name: 'Custom Policy v1', path: `${REALM_NAMESPACE}/custom_policy/v1`, kind: 'Example realm',
    deploy: { block: '1,562,628', hash: '515828edbd5f374e685a095ae47286999393d1ea58c18c9b1a81c75df24f2b6b' },
  },
  {
    name: 'DAO Sponsor v1', path: `${REALM_NAMESPACE}/dao_sponsor/v1`, kind: 'Example realm',
    deploy: { block: '1,562,722', hash: '93ce1ddf9103f81fcfa60d089badaa6223e8bc4d3a346631142cfa4f594ca3c7' },
  },
]

/** Transactions recorded on Onyx, grouped by what they prove. */
export const RECORDED = {
  // v3 Program 1, the live showcase the app opens by default.
  liveOpen: { block: '1,552,724', hash: V3_DEMO.openTx },
  liveMilestoneHold: { block: '1,552,725', hash: V3_DEMO.milestoneHoldTx },
  liveFirstVote: { block: '1,552,726', hash: V3_DEMO.firstVoteTx },
  liveExpenseHold: { block: '1,552,727', hash: V3_DEMO.expenseHoldTx },
  liveExpenseApprove: { block: '1,552,728', hash: V3_DEMO.expenseDecisionTx },
  liveExpenseWithdraw: { block: '1,552,729', hash: V3_DEMO.expensePayoutTx },
  // v3 Program 2, the settled program that walks every path once.
  quorum: [
    { block: '1,552,738', hash: 'f7fa5bfe74f2d7a8daa61552b5b3132303ea790c30bc809f3a730178da150e05' },
    { block: '1,552,740', hash: '6a01cb832c6d2efe919055899ce31f9e7acb0beeb920b978f24e3ff467822c56' },
    { block: '1,552,741', hash: '00d9022da82b0ba1c77688c8bb11613485ca19a60fa1b3dc982fbf6d1e34ea67' },
  ],
  deadlock: [
    { block: '1,552,757', hash: '888e372059cc3ec8ad1a453e841da2f03e2ff59352bb1791d082bb570b56df00' },
    { block: '1,552,758', hash: '79b0081bd9fca4cfb69b0540199d18864bc764fe18197ca4ba2be6ad67a4031b' },
    { block: '1,552,759', hash: V3_DEMO.deadlockTx },
  ],
  veto: [
    { block: '1,552,760', hash: '04c7b915b25dfb4ae33e596cc44f45659ca92f54660884c33b63681470807ece' },
    { block: '1,552,761', hash: V3_DEMO.vetoTx },
  ],
  settle: [
    { block: '1,552,762', hash: '007b96b6ca21f41133c65c010bdc4dd4638c1a18c1bfbf3fb4d1e2b3b7539f1b' },
    { block: '1,552,767', hash: V3_DEMO.settleTx },
    { block: '1,552,768', hash: '7405b4eb6ba35aa86778ba01ce17d7a068b0f885a913d61ec4bf6811b4c840d0' },
  ],
  close: [
    { block: '1,552,769', hash: '5494724c510188abe550d7c036149b05cb983f4a333b990586cdca256e513b83' },
    { block: '1,552,770', hash: '8ae265cb4869878d59dc261ef1595fc03a01c9fe44575fd57d24afd07ff3f9d5' },
    { block: '1,552,771', hash: 'c06e83e08a46d19b77e1de4feef18f939b5bc56806e2cefc1f0db52c48d0ee5d' },
  ],
  prune: { block: '1,552,772', hash: V3_DEMO.pruneTx },
  // Earlier releases, same rules: a rejected milestone, a rejected expense and expired holds.
  quorumReject: [
    { block: '1,466,747', hash: 'd342130f7692ef494324b00fb2f4002d599f5ad6f4ca93b25260c43e5f8b121d' },
    { block: '1,466,748', hash: 'bcf2c6551b479fdadc48fb4e5e568e06ea097acf3e33fa1320a7fab5d619d9c8' },
  ],
  financeReject: { block: '1,469,299', hash: 'bb508905d00fde4a28a95b73c715eed660525b7c8c315bbb67196c94549b15d0' },
  expire: [
    { block: '1,466,745', hash: '20ee2ac2f50ef7dc52b5e64a45d26368c488574380c072a7cc8688c05ae10beb' },
    { block: '1,468,693', hash: '834234d3ad7e14a078fd775f70cc532d0e512cbdee8756c411d6d01ff6dead1d' },
  ],
  // v4.
  v4TopUp: { block: '1,562,779', hash: '67ee1470da74c9186511c09bd44df0a89245eff8cb2a97c84045ada04bd669bd' },
  v4Payout: { block: '1,562,785', hash: '3895d9d6d6b330b998c1f4f3f6159d38c07410242ed9b10469f062c425a86d65' },
  v4DaoOpen: { block: '1,562,821', hash: '955ee80d11011cb846f1a84a25036821d839fe4fa10d409f10b1b8f6e4b34a06' },
  v4Prune: [
    { block: '1,562,816', hash: '304d965c98deaa1375d538ece43345152f01309cdbeca9ac3ef13118fdf40a67' },
    { block: '1,562,817', hash: '382bb118bd4afaf4c7492af07cc87f578ec76963bb49cfc1506d9c2e5fc873cf' },
    { block: '1,562,818', hash: 'e70b2f354c25f3fe77c3915756dc8d62c963eb33ea2b7a22612b2bb14cd0d1ec' },
    { block: '1,562,819', hash: '8950de0a17abb25bb9831fae70f141adba35f65081e9325bfb9ead24f09d6be5' },
  ],
} satisfies Record<string, RecordedTx | RecordedTx[]>

/** Read-only spending checks rendered by the v4 Treasury realm itself, at `:program/check/<lane>/<amount>`. */
export const LIVE_CHECKS = {
  reimbursements: explorerPath(V4.treasury, '1/check/reimbursements/150000'),
  emergency: explorerPath(V4.treasury, '1/check/emergency/150000'),
}

export const LEDGERS = {
  v3Program1: explorerPath(V3.treasury, '1'),
  v3Program2: explorerPath(V3.treasury, '2'),
  v4Program1: explorerPath(V4.treasury, '1'),
  v4Program2: explorerPath(V4.treasury, '2'),
  v4Program3: explorerPath(V4.treasury, '3'),
}

export const NETWORK = { chain: CHAIN_ID, rpc: `${RPC_URL}:443`, explorer: EXPLORER_URL }
