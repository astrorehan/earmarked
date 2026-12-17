// Recorded facts the docs cite: deployed packages, Onyx transactions and measured results. Every figure and hash here
// comes from docs/ONYX.md, docs/release-verification.md or docs/local-qa.md; tests/docs.test.ts checks the hashes.
import {
  REPO_URL, TESTNET_RELEASE, V3_DEMO,
  explorerPath, hasEarmarks, realms, transactionLink, type Release,
} from '@/lib/budget'
import { NETWORKS } from '@/lib/network'

// Everything recorded in this file happened on the Onyx testnet, so its links always point there. The mainnet records
// live in components/docs/mainnet.ts.
const onyxPath = (realm: string, suffix?: string) => explorerPath(TESTNET_RELEASE, realm, suffix)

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

/** Release 5 and 6 namespaces under the earmarked deployer. */
export const PACKAGE_NAMESPACE_V5 = packageNamespace('5')
export const REALM_NAMESPACE_V5 = realmNamespace('5')
export const PACKAGE_NAMESPACE_V6 = packageNamespace('6')
export const REALM_NAMESPACE_V6 = realmNamespace('6')

export const V3 = realms('3')
export const V4 = realms('4')
export const V5 = realms('5')
export const V6 = realms('6')
export const V4_REIMBURSEMENTS_V5 = `${REALM_NAMESPACE}/reimbursements/v5`
export const BUDGET_V3 = `${PACKAGE_NAMESPACE}/budget/v3`
export const BUDGET_V4 = `${PACKAGE_NAMESPACE_V5}/budget/v4`

/** The deployed source snapshots, matched file by file with `vm/qfile` on 3 December 2026 (v3, v4) and pinned for v5. */
export const SNAPSHOTS = {
  v3: '689b283921a6b97e5ecd91707ed7fa0cb568e794',
  v4: '7e8e96a4e430602140463dcac8311dc4d2efa899',
  v5: '10b6968f163b8ab71c4b3b2bb07610c9202da6fe',
} as const

export const snapshotURL = (commit: string) => `${REPO_URL}/tree/${commit}`
export const sourceURL = (path: string) => `${NETWORKS.testnet.explorerUrl}${path.slice('gno.land'.length)}$source`
export const repoFile = (path: string) => `${REPO_URL}/blob/main/${path}`

export type RecordedTx = { block: string; hash: string }

/** A link to the raw Onyx receipt, labelled with its block. */
export const txLink = (tx: RecordedTx) => `[${tx.block}](${transactionLink(tx.hash, TESTNET_RELEASE)})`

/** The release 6 contract suite as deployed on Onyx on 7 December 2026 (blocks 1,690,052 to 1,693,399, reusing Budget v4). */
export const V6_PACKAGES: { name: string; path: string; kind: string; deploy: RecordedTx }[] = [
  {
    name: 'Budget v4', path: BUDGET_V4, kind: 'Pure package',
    deploy: { block: '1,670,512', hash: 'c2085b7c572c28361c5e7e8e567d8bf7789d39075bc4374cc823a54d5a715c55' },
  },
  {
    name: 'Treasury v6', path: V6.treasury, kind: 'Realm',
    deploy: { block: '1,690,052', hash: 'cdc8777567ef709804685ff906ff116e12ac0cb8dfafbecea7403bc3dc5c4153' },
  },
  {
    name: 'Maintenance v6', path: V6.maintenance, kind: 'Policy realm',
    deploy: { block: '1,690,065', hash: '4e7e37af7d09ba58a3c0604f47b0d9d5471cbd6377a081c913155c980d952efe' },
  },
  {
    name: 'Reimbursements v6', path: V6.reimbursements, kind: 'Policy realm',
    deploy: { block: '1,690,078', hash: '96cebb53d8ac62c399d4e9e59c061a8c3e3a1904b0a35a0ca78af12eba117eea' },
  },
  {
    name: 'Optimistic v6', path: V6.optimistic, kind: 'Policy realm',
    deploy: { block: '1,690,092', hash: 'b7ca6187e5bdc89ba7347b96a1601d53dd63df4992e9fa3d779fbcd764f55f5e' },
  },
  {
    name: 'Escalation v6', path: V6.escalation, kind: 'Policy realm',
    deploy: { block: '1,690,104', hash: 'a59a90441836720acd2188dfb0c1bc6299bd4fb9b369bbbc6ebeec50e6d5d286' },
  },
  {
    name: 'Deposit v6', path: V6.deposit, kind: 'Helper realm',
    deploy: { block: '1,690,116', hash: '6eadf19aed081a88504e8be5ef176430835604698886eafa6b68060aebe0ed8e' },
  },
  {
    name: 'Open Grants v6', path: V6.openGrants, kind: 'Policy realm',
    deploy: { block: '1,693,399', hash: 'aef25c7580d4c74de39d6dc825df257d8f2744d3f069d3738cec410ce173d077' },
  },
  {
    name: 'Stipends v6', path: V6.stipends, kind: 'Policy realm',
    deploy: { block: '1,704,125', hash: '60de1b86a9f9ef0c74cd65929247c24d38d19a0943d5f53d5edee3f9a7199e1a' },
  },
  {
    name: 'Custom Policy v6', path: `${REALM_NAMESPACE_V6}/custom_policy/v6`, kind: 'Example realm',
    deploy: { block: '1,690,260', hash: 'a32d5d3fb4f67c860764b6bb2767f9cdb5752ff2ad8c402c955df39f9f852811' },
  },
  {
    name: 'DAO Sponsor v6', path: `${REALM_NAMESPACE_V6}/dao_sponsor/v6`, kind: 'Example realm',
    deploy: { block: '1,690,270', hash: '9efe17d77f3a50221fa15d06c59049efa43c714eeec66bc4a42effc1a08ef0d2' },
  },
]

/** The release 5 contract suite as deployed on Onyx on 7 December 2026 (blocks 1,670,512 to 1,670,597, kept as fallback). */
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
  // Release 6 Fund #1 (settled earmark showcase, with deposit address send → sweep → return).
  v6DecidePartial: [
    { block: '1,693,028', hash: 'bad14416d2a8a740da87a195658aa7b6d46f221088f922b977d25381111034e4' },
    { block: '1,693,030', hash: 'a33389bb9a9668f75b97214fe80ccbd3d8dce99a4897c2d0da9ab468e4aff7eb' },
    { block: '1,693,032', hash: '635ee3a1763012b8357b330a6aac24eecec671b1eed7664ac2eaa0723162b245' },
  ],
  v6EscalationTier3: [
    { block: '1,693,038', hash: '2933cc21bdb95dcbb0d3459120029598086951083dfa8d11141996da33593dce' },
    { block: '1,693,039', hash: '383f92f4dce6b5143e185e6c154c28fb7b8f3e11cf884f65a870be7f5a091845' },
    { block: '1,693,042', hash: 'bad45ed4cade2e24c3bec9d65be86f7ef8f6e50236cf4f58f2efa4a773ae6946' },
    { block: '1,693,044', hash: 'c876f7da6618a535246d11f1497d08035a32070f9892ade2e15815f06e09b4e2' },
  ],
  v6FreezeUnfreeze: [
    { block: '1,693,048', hash: '921eb8376142f5f376fdd0179d54a7156bdc4fecac9030546d6a229059ed5036' },
    { block: '1,693,050', hash: '7ee1ffc10e646c49b2af7da8b7579f76169cbf39921a1e09406b1e2b9afb3ee6' },
    { block: '1,693,057', hash: '5c0f3eaeeec20a512246602c9ba276ba86c57062a3cdf4abddd874a1e873fb99' },
  ],
  v6DepositSweep: [
    { block: '1,693,058', hash: '7eb4ab19b8e4ce7905e0fef307b81768e350bb9ad1a4614501e3f063f9072319' },
    { block: '1,693,059', hash: 'c1c08a3a7525732cc5de76541d07244f91ff72531f459798c1b8dd564b46b762' },
  ],
  v6DepositReturn: { block: '1,693,062', hash: '27894bcbfec9c50b9b91c18b9f1eb49b8d17a144120ec5ed7dc7de4db6281ef7' },
  v6Redeem: [
    { block: '1,693,060', hash: 'b1442897a70a07e98881c81d36453c05c7b2d7c0622a35855a1f910390d2e5fb' },
    { block: '1,693,061', hash: '5ed2f2d7d750c0bf9cfa68169134d7cd40dfc90b423b4efdfd60b651b327dd02' },
    { block: '1,693,062', hash: '27894bcbfec9c50b9b91c18b9f1eb49b8d17a144120ec5ed7dc7de4db6281ef7' },
    { block: '1,693,063', hash: '67ed1716fe5f1d3c0072fe81eed34e5d75d22ab0d45eb49e476d357aa4e7f936' },
    { block: '1,693,064', hash: '720c90b26221d27b6ee8593d17665f18e89e36e73519aa1ec8c5588ca590b395' },
  ],
  // Release 6 Fund #3 (live showcase for judging, with the AI agent team and session-key proposal #4).
  v6AgentSettled: [
    { block: '1,693,178', hash: '2f7c68366f6cf13a04dc284561e0b6a9609adfa0d9ab62885fbc5ae25ce2533f' },
    { block: '1,693,211', hash: '7ce090be9933d0ff294f0560f3b4cb15e1144658f4c0b00f445a32e4abfd369a' },
    { block: '1,693,212', hash: '0074195e1c4852a4e8bfa1d76fde149cef26716ef3e6eb983c5cfaa467ce5999' },
  ],
  v6AgentVetoed: [
    { block: '1,693,179', hash: '7134b911eebea0faa3da4c67517cbef200989b9b7371239a6af581fb597298e8' },
    { block: '1,693,180', hash: '816411388a0785409a9aec1ee19c0881d8afa86312999e5fdc6a28229d5eee2f' },
  ],
  v6AgentOpen: { block: '1,693,240', hash: '44e493a1448e91edc9032f93a2e9518ae20e12edaec15cdcb42c49e5770b415c' },
  v6AgentSession: [
    { block: '1,693,242', hash: 'dc0a6bed6d48ebec5c2d019dc43682de4eda56f24cfe2981d503577338865824' },
    { block: '1,693,244', hash: 'f06b5f843f18ccca7fe7a454f9afd457fc022773402efb62b3a0df14f9a5ea44' },
  ],
  // Release 6 Fund #4 (Gnome Tavern Open Micro-Grants Pool).
  v6GrantsDeposit: [
    { block: '1,693,420', hash: '98d753248a5eb40743c00e4c2fd8dcbfdcec8fe9e0689f07de9f981b56de106b' },
    { block: '1,693,421', hash: '12250ca1e3505ac9f3e484a7b3c7b2effe2282a0b9346a5c10f48efa1e311de0' },
  ],
  v6GrantsPartial: [
    { block: '1,693,423', hash: '0eda0ef8f925ae62066f42268fb2b9a118031674e5ac52347733e347a85d963c' },
    { block: '1,693,424', hash: '26a055fd8e958c7be1db59bf1adcde51e5173a797d96ca77abea9270e7820a2c' },
    { block: '1,693,425', hash: '865a11e92a03aca8d58f24db3f126893a2cf96419754c28ed2d619818d9f1996' },
    { block: '1,693,426', hash: 'c150feb8d7806ae5806ce1b66c0d267c44f7be618b2165b316e807da68842836' },
  ],
  v6GrantsTooling: [
    { block: '1,693,428', hash: '75095ffb8af08df3a5a81293216adf184239c0fbc573fc2d4723f4140107ddf3' },
    { block: '1,693,429', hash: 'bc0c05c3cdb66e24a2245722bef3d3535d0414fca7f60ecdf8d500e91f3d2e86' },
    { block: '1,693,431', hash: '9a64f2c2fabf2c48d730c09b7443d65bb0c8a6d43559735a452679e34897ecd4' },
  ],
  // Release 6 Fund #5 (GovDAO return proof): plain send to the GovDAO deposit address, sweep, then Return to GovDAO.
  v6GovdaoDeposit: [
    { block: '1,703,886', hash: '9d5b095d978792f5487176dd190230a9aee7f9588eef71c7180be6334e010701' },
    { block: '1,703,887', hash: '52f58a21229ea354fc610bf4d197c20bd1fef0075bd220835f87105e972b7bcf' },
  ],
  v6GovdaoReturn: { block: '1,703,894', hash: '0a1ef93ae05a1b96efde574929d090a83d129ed3f850ab997793519ce60da83b' },
  // Release 6 Fund #6 (contributor stipends): propose, two approvals, then a third account runs PayDue and the payee withdraws.
  v6StipendsSchedule: [
    { block: '1,704,142', hash: '06419e8100d8fecd4037c81d11c18c51556639ad58bac52e2c78143ee622cf0b' },
    { block: '1,704,143', hash: '072438cfeee7ee097b4a625710621f1a76eb2b476bee700e9b0d1657be30691c' },
    { block: '1,704,144', hash: 'c4dfeed9efbe55d6807b991d3c2234da8d40f154799c9d7c8d662e8e559a437e' },
  ],
  v6StipendsPaid: [
    { block: '1,704,176', hash: '0802e1827499acbf0385616c273bab296aae42f886887e0510fafed3bd20d85f' },
    { block: '1,704,177', hash: '3af74ca1c40b4d8836c323a4566b3ef5aa8ac35280871631aa815ab384d3c31c' },
  ],
  // Release 6 Fund #6 Schedule #2: 60 small payments, one due every ~6 hours, left for visitors to run.
  v6StipendsJudges: [
    { block: '1,704,967', hash: 'f2797dc814fff25a3323db4d1e19d7e679b46e58893b11f85e3034c258749910' },
    { block: '1,704,968', hash: '67020033ad2c6bee764a17a863ca12c77a6fdd2328aea7d711f861dfe3df3f2a' },
    { block: '1,704,970', hash: 'f79cbf7ae60e1690eb2fbc53b517c58285bb057ee72778d1ad2e1a87d093da84' },
  ],
  // Release 6 Fund #7: the setup wizard's six-message batch in one signature.
  v6WizardBatch: { block: '1,704,319', hash: 'e998164ac4959784c3cc17738306c9d8b62216ea5fa986a2ddb106343c156d9a' },
} satisfies Record<string, RecordedTx | RecordedTx[]>

/** Read-only spending checks rendered by the v4 Treasury realm itself, at `:program/check/<lane>/<amount>`. */
export const LIVE_CHECKS = {
  reimbursements: onyxPath(V4.treasury, '1/check/reimbursements/150000'),
  emergency: onyxPath(V4.treasury, '1/check/emergency/150000'),
}

/** Read-only spending checks rendered by the fallback v5 Treasury realm on Program C (Fund #3). */
export const LIVE_CHECKS_V5 = {
  earmarkedElsewhere: onyxPath(V5.treasury, '3/check/maintenance/300000'),
  reserveFloor: onyxPath(V5.treasury, '3/check/maintenance/150000'),
  reimbursementsPass: onyxPath(V5.treasury, '3/check/reimbursements/300000'),
  emergencyPass: onyxPath(V5.treasury, '3/check/emergency/150000'),
  agentItemCap: onyxPath(V5.treasury, '3/check/agent/80000'),
}

/** Read-only spending checks rendered by the live v6 Treasury realm on Fund #3. */
export const LIVE_CHECKS_V6 = {
  earmarkedElsewhere: onyxPath(V6.treasury, '3/check/maintenance/300000'),
  reserveFloor: onyxPath(V6.treasury, '3/check/maintenance/150000'),
  reimbursementsPass: onyxPath(V6.treasury, '3/check/reimbursements/300000'),
  emergencyPass: onyxPath(V6.treasury, '3/check/emergency/150000'),
  agentItemCap: onyxPath(V6.treasury, '3/check/agent/80000'),
}

export const LEDGERS = {
  v3Program1: onyxPath(V3.treasury, '1'),
  v3Program2: onyxPath(V3.treasury, '2'),
  v4Program1: onyxPath(V4.treasury, '1'),
  v4Program2: onyxPath(V4.treasury, '2'),
  v4Program3: onyxPath(V4.treasury, '3'),
  v5Directory: onyxPath(V5.treasury),
  v5Program1: onyxPath(V5.treasury, '1'),
  v5Program2: onyxPath(V5.treasury, '2'),
  v5Program2Agent: onyxPath(V5.optimistic, '2/agent'),
  v5Program3: onyxPath(V5.treasury, '3'),
  v5Program3Agent: onyxPath(V5.optimistic, '3/agent'),
  v6Directory: onyxPath(V6.treasury),
  v6Program1: onyxPath(V6.treasury, '1'),
  v6Program1Deposit: onyxPath(V6.deposit, '1/emergency/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq'),
  v6Program2: onyxPath(V6.treasury, '2'),
  v6Program3: onyxPath(V6.treasury, '3'),
  v6Program3Agent: onyxPath(V6.optimistic, '3/agent'),
  v6Program3Donor: onyxPath(V6.treasury, '3/donor/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq'),
  v6Program4: onyxPath(V6.treasury, '4'),
  v6Program4Docs: onyxPath(V6.openGrants, '4/docs'),
  v6Program4Tooling: onyxPath(V6.openGrants, '4/tooling'),
  v6Program4Deposit: onyxPath(V6.deposit, '4/docs/g15yj279rungs8866wc2l2urjw6tedejywdpq8jq'),
  v6Program5: onyxPath(V6.treasury, '5'),
  v6Program5Deposit: onyxPath(V6.deposit, '5/ops/g19fggfr4r6ajvd6ctlx9gd5j5fanerxfmyf737t'),
  govdaoTreasury: `${NETWORKS.testnet.explorerUrl}/r/gov/dao/treasury/v0`,
  v6Program6: onyxPath(V6.treasury, '6'),
  v6Program6Stipends: onyxPath(V6.stipends, '6/stipends'),
  v6Program6Schedule: onyxPath(V6.stipends, '6/stipends/1'),
  v6Program6Schedule2: onyxPath(V6.stipends, '6/stipends/2'),
  v6Program7: onyxPath(V6.treasury, '7'),
  v6Program7Applications: onyxPath(V6.openGrants, '7/applications'),
}

export const NETWORK = { chain: NETWORKS.testnet.chainId, rpc: `${NETWORKS.testnet.rpcUrl}:443`, explorer: NETWORKS.testnet.explorerUrl }
