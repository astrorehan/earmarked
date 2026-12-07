// Recorded facts the docs cite: deployed packages, Onyx transactions and measured results. Every figure and hash here
// comes from docs/ONYX.md, docs/release-verification.md or docs/local-qa.md; tests/docs.test.ts checks the hashes.
import {
  CHAIN_ID, EXPLORER_URL, REPO_URL, RPC_URL, V3_DEMO,
  explorerPath, hasEarmarks, realms, transactionLink, type Release,
} from '@/lib/budget'

export const LEGACY_DEPLOYER = 'g1aj9pzthj36aav0kff2zcmx9llapa7ng7xzcfct'
export const RELEASE5_DEPLOYER = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'

/** Historical deployer for releases 1–4; use `deployerForRelease` for release-aware links. */
export const DEPLOYER = LEGACY_DEPLOYER

export function deployerForRelease(release: Release): string {
  return hasEarmarks(release) ? RELEASE5_DEPLOYER : LEGACY_DEPLOYER
}

export function packageNamespace(release: Release): string {
  return hasEarmarks(release)
    ? `gno.land/p/${RELEASE5_DEPLOYER}/earmarked`
    : `gno.land/p/${LEGACY_DEPLOYER}/shared_budget`
}

export function realmNamespace(release: Release): string {
  return hasEarmarks(release)
    ? `gno.land/r/${RELEASE5_DEPLOYER}/earmarked`
    : `gno.land/r/${LEGACY_DEPLOYER}/shared_budget`
}

/** Historical namespaces for releases 1–4. */
export const PACKAGE_NAMESPACE = packageNamespace('4')
export const REALM_NAMESPACE = realmNamespace('4')

/** Release 5 namespaces under the new earmarked deployer. */
export const PACKAGE_NAMESPACE_V5 = packageNamespace('5')
export const REALM_NAMESPACE_V5 = realmNamespace('5')

export const V3 = realms('3')
export const V4 = realms('4')
export const V5 = realms('5')
export const V4_REIMBURSEMENTS_V5 = `${REALM_NAMESPACE}/reimbursements/v5`
export const BUDGET_V3 = `${PACKAGE_NAMESPACE}/budget/v3`
export const BUDGET_V4 = `${PACKAGE_NAMESPACE_V5}/budget/v4`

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

/** The release 5 contract suite as deployed on Onyx on 7 December 2026 (blocks 1,670,512 to 1,670,597). */
export const V5_PACKAGES: { name: string; path: string; kind: string; deploy: RecordedTx }[] = [
  {
    name: 'Budget v4', path: BUDGET_V4, kind: 'Pure package',
    deploy: { block: '1,670,512', hash: 'c2085b7c572c28361c5e7e8e567d8bf7789d39075bc4374cc823a54d5a715c55' },
  },
  {
    name: 'Treasury v5', path: V5.treasury, kind: 'Realm',
    deploy: { block: '1,670,526', hash: '1c60b5a98c629527dc2cdbb3f4a4470bcca1928fa7ae182159b9b5f9ce152f35' },
  },
  {
    name: 'Maintenance v5', path: V5.maintenance, kind: 'Policy realm',
    deploy: { block: '1,670,535', hash: '81c16510c60a388ae37629b15554f7bc399e328d89f0ebeea7499dde01ced43c' },
  },
  {
    name: 'Reimbursements v5', path: V5.reimbursements, kind: 'Policy realm',
    deploy: { block: '1,670,544', hash: '792db2667724d45227da4adfb4bce4e31882452ab932bb9ea25778e0da804af0' },
  },
  {
    name: 'Optimistic v5', path: V5.optimistic, kind: 'Policy realm',
    deploy: { block: '1,670,560', hash: 'f4cde3033dfbd5ea6df420e43ff62e67c5641ddaa207615e2ce8d892b7ef9b57' },
  },
  {
    name: 'Escalation v5', path: V5.escalation, kind: 'Policy realm',
    deploy: { block: '1,670,572', hash: '58e2449b71df5cb4aacc336ce8a33532903dbc87ed81a5b7c7746be3a5cbad1c' },
  },
  {
    name: 'Custom Policy v5', path: `${REALM_NAMESPACE_V5}/custom_policy/v5`, kind: 'Example realm',
    deploy: { block: '1,670,584', hash: 'eb8a18a26e231ef14152834ac9b611ec92f20a202e6ffde82a8a9c1ac524561f' },
  },
  {
    name: 'DAO Sponsor v5', path: `${REALM_NAMESPACE_V5}/dao_sponsor/v5`, kind: 'Example realm',
    deploy: { block: '1,670,597', hash: '71c47a8d2804d24067ac6167d54075aea306a601041dcf333a0db293be3165a3' },
  },
]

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
  // Release 5 Program A (Fund #1, settled showcase).
  v5DecidePartial: [
    { block: '1,670,625', hash: '8686415401919d6d6094334469d7211f82df6b1fe3ca38633b4db41407955bc7' },
    { block: '1,670,626', hash: '08845babe9a0aecd2f04d4b685c0ddc78ef2d0a7b92f851f998f20e60360407a' },
    { block: '1,670,627', hash: '707e9092cdfe126747fc59ed78d48ffb84d02db2a395c3648a8a8d2a60f8403d' },
  ],
  v5EscalationTier3: [
    { block: '1,670,630', hash: '343b9b71f80fe239062de45e9f800e9095ced62e57a7b4b7dc39ed5893df8b90' },
    { block: '1,670,631', hash: 'ad86533a2f0a2de576f433414e5a01e64e3a4a4f180998484d51687f30cc0f3d' },
    { block: '1,670,632', hash: 'd0f7250d6e1f74cb7636073f363901c967f39e5a0d9f6c76ccb235bf74480cce' },
    { block: '1,670,633', hash: 'e7a51ca1b1ba9b644f3b5e232067c0123f8f478bfb026c889fe3a0ec50eb9acc' },
  ],
  v5FreezeUnfreeze: [
    { block: '1,670,636', hash: '53269dff7268d0303ed39e5fd285609308b85d4cf9872a28659a17274ea23a23' },
    { block: '1,670,638', hash: 'd62d985e719d89e7fd4e586ad3bd9d682884e37fd05dc05ec6266ae54d692992' },
    { block: '1,670,644', hash: '11150c9ca014f17fdeefb3cc882c3962f0733e44ad0e40c4724a8e8c0b3ca57f' },
  ],
  v5Redeem: [
    { block: '1,670,645', hash: '1e1afba664f2ab3c35f3fd84ad82dadfc5b8fc91a612d90f04ab1e677d8ec772' },
    { block: '1,670,646', hash: '957f7ded75aa5950361c63e7a410e0fe1e5c6c95f650d7c54e9c92a2f9c6463d' },
    { block: '1,670,647', hash: '731678947f11291be38f83d11920baf514279a03207b576c7e35c6272cc01a05' },
    { block: '1,670,648', hash: '128cf5dff7d6951e968dc51c745f250eeda54a5e3feea1774889671c9b4ea0e7' },
  ],
  // Release 5 Program B (Fund #2, live active showcase, agent team).
  v5AgentSettled: [
    { block: '1,670,687', hash: '88cb4c6db97a6f0209448c13101b999ea9c4c7edd6ffa39bacb15bc5a5f1deaf' },
    { block: '1,670,719', hash: 'dd514692f84308484f4c2bc7bd767f73f7de5ab26ae85dd189c1379588706262' },
    { block: '1,670,720', hash: '592588aad8e983ab3a8bdca70955aa659d5861a082ba0213a7337e02284de8cd' },
  ],
  v5AgentVetoed: [
    { block: '1,670,689', hash: '9000fc6bbbad30f19e3b296a14db64c1eec68ca93c59349c13ec700cfd285b9d' },
    { block: '1,670,690', hash: 'c0c36141b1318c3833a1e6a3b129f212840146ef7ec2e2363314a1d6b797bcfd' },
  ],
  v5AgentOpen: { block: '1,670,721', hash: '608ee251abe40e7e6f7f26f86b31bbba20ca31caca35cbb7f008697807ee7b2d' },
  // Release 5 Program C (Fund #3): Program B's story again with 900,000-block holds, live through judging.
  v5LiveAgentSettled: [
    { block: '1,685,650', hash: 'ea5c0811d0212b01abf27d8991a75f1a77b056e2211fe19cbffdf12a2f6dae0e' },
    { block: '1,685,682', hash: '09f6a90ce67e559ae261e5767150b9d6c0be574a39edb18145d7f6d61f0942c0' },
    { block: '1,685,683', hash: 'a3cff10a9aeaa4efa3ec99fe566a95f7c500610ddef6b98b69da2d89329d2641' },
  ],
  v5LiveAgentVetoed: [
    { block: '1,685,652', hash: '719821772f0d5ce6523b0f257bc10785a33db5cf21ab454d6afbad9b6936c23c' },
    { block: '1,685,653', hash: '001256c564af37fdaa9de77f614bbde54b3f7e4920d2547b59c2decd8416e8e0' },
  ],
  v5LiveAgentOpen: { block: '1,685,684', hash: '05524fc3822992163a1c350ca4aa407c1ac2ca910bff3e532e0cc2bc989d0d63' },
} satisfies Record<string, RecordedTx | RecordedTx[]>

/** Read-only spending checks rendered by the v4 Treasury realm itself, at `:program/check/<lane>/<amount>`. */
export const LIVE_CHECKS = {
  reimbursements: explorerPath(V4.treasury, '1/check/reimbursements/150000'),
  emergency: explorerPath(V4.treasury, '1/check/emergency/150000'),
}

/** Read-only spending checks rendered by the live v5 Treasury realm on Program C (Fund #3). */
export const LIVE_CHECKS_V5 = {
  earmarkedElsewhere: explorerPath(V5.treasury, '3/check/maintenance/300000'),
  reserveFloor: explorerPath(V5.treasury, '3/check/maintenance/150000'),
  reimbursementsPass: explorerPath(V5.treasury, '3/check/reimbursements/300000'),
  emergencyPass: explorerPath(V5.treasury, '3/check/emergency/150000'),
  agentItemCap: explorerPath(V5.treasury, '3/check/agent/80000'),
}

export const LEDGERS = {
  v3Program1: explorerPath(V3.treasury, '1'),
  v3Program2: explorerPath(V3.treasury, '2'),
  v4Program1: explorerPath(V4.treasury, '1'),
  v4Program2: explorerPath(V4.treasury, '2'),
  v4Program3: explorerPath(V4.treasury, '3'),
  v5Directory: explorerPath(V5.treasury),
  v5Program1: explorerPath(V5.treasury, '1'),
  v5Program2: explorerPath(V5.treasury, '2'),
  v5Program2Agent: explorerPath(V5.optimistic, '2/agent'),
  v5Program3: explorerPath(V5.treasury, '3'),
  v5Program3Agent: explorerPath(V5.optimistic, '3/agent'),
}

export const NETWORK = { chain: CHAIN_ID, rpc: `${RPC_URL}:443`, explorer: EXPLORER_URL }
