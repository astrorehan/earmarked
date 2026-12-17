import { explorerPath, programURL, realms, transactionLink } from '@/lib/budget'
import { NETWORKS } from '@/lib/network'
import { BUDGET_V4, type RecordedTx } from './evidence'

/**
 * Release 6 on Gno.land mainnet (chain gnoland-1), from docs/evidence/mainnet.json. The packages went live on
 * 16 December 2026; the five showcase funds were built on 17 December 2026 by the same script that built the Onyx ones.
 */
export const MAINNET = realms('mainnet')

const gnoweb = (realm: string, suffix?: string) => explorerPath('mainnet', realm, suffix)

/** A link to the raw mainnet receipt, labelled with its block. */
export const mainnetTxLink = (tx: RecordedTx) => `[${tx.block}](${transactionLink(tx.hash, 'mainnet')})`

export const MAINNET_DEPLOYER = 'g1ws2mxpvj56c7jmsp7ruf37y9rr80ugm24dgfw6'

export const MAINNET_NETWORK = { chain: NETWORKS.mainnet.chainId, rpc: NETWORKS.mainnet.rpcUrl, explorer: NETWORKS.mainnet.explorerUrl }

/** The release 6 suite on mainnet. Budget v4 went live on its third upload: mainnet refused a parameter named cap. */
export const MAINNET_PACKAGES: { name: string; path: string; kind: string; deploy: RecordedTx }[] = [
  {
    name: 'Budget v4', path: BUDGET_V4, kind: 'Pure package',
    deploy: { block: '2,328,977', hash: '6c775b95f2f53f058d53fa46b7706074f77f11d45c8c227f437b84cb0365d54b' },
  },
  {
    name: 'Treasury v6', path: MAINNET.treasury, kind: 'Realm',
    deploy: { block: '2,324,333', hash: 'e8343a0bbdad5e1a82bae3c953d3519879e375ae6f0170bcd0bd6aab6b17de3f' },
  },
  {
    name: 'Maintenance v6', path: MAINNET.maintenance, kind: 'Policy realm',
    deploy: { block: '2,324,340', hash: '5fdd76a04782ad65d607c0b95d3d68fce2eaceb2dd1d27e9cbd0f1f08f0145fc' },
  },
  {
    name: 'Reimbursements v6', path: MAINNET.reimbursements, kind: 'Policy realm',
    deploy: { block: '2,324,344', hash: 'ef914574b7c3cde5e43788e7201dc8005d3aabe53f3b6ad7dea74bba86fcba21' },
  },
  {
    name: 'Optimistic v6', path: MAINNET.optimistic, kind: 'Policy realm',
    deploy: { block: '2,324,348', hash: 'e89ab9a62029a479af32a3cee30d21a498ddb9f9735808ef319dadc7ee8f81d5' },
  },
  {
    name: 'Escalation v6', path: MAINNET.escalation, kind: 'Policy realm',
    deploy: { block: '2,324,352', hash: '124e30eb97410b1c0a61b26b353d92485434623482e646cb6ae7dc5c912b6ca4' },
  },
  {
    name: 'Open Grants v6', path: MAINNET.openGrants, kind: 'Policy realm',
    deploy: { block: '2,324,355', hash: '3e69356310b69c4c3fa20d85481bdcdeb90075d24f98150089185f0e7cd99a6e' },
  },
  {
    name: 'Stipends v6', path: MAINNET.stipends, kind: 'Policy realm',
    deploy: { block: '2,324,359', hash: '67148ee70b4987ba9ec490b804c2a61e01ff3cf12f4b1a9a55ce9ed578d5e7f1' },
  },
  {
    name: 'Deposit v6', path: MAINNET.deposit, kind: 'Helper realm',
    deploy: { block: '2,324,363', hash: '4bd3122eebbb50f8479c5e6d1471a8fef5fe2502494248f97faa861eb9b249aa' },
  },
]

export const MAINNET_RECORDED = {
  liveCreate: [{ block: '2,338,773', hash: 'cd16a33f395215db23ae5f2dbd7a4f9f2d408cf5cbc9b8a0af5c96f5a282d92f' }],
  liveAgentSettled: [{ block: '2,338,810', hash: 'c0c58c6abb534d78d5f80c7f5d348c20b3d1a7a20e50bd34640c50b66c3f5ad8' }, { block: '2,338,843', hash: 'c4afc3e0ce53454aaf44f58dba72252a5aaa631a41bdddfac3c809caaebb4c5e' }, { block: '2,338,845', hash: 'b2b08a0a9f86efce12cab8bed83a4c895a7e6db7d6d17289d781856f94c7d1d7' }],
  liveAgentVetoed: [{ block: '2,338,813', hash: '8fbff36acc026aa99e4c2bd5f2c1ae1cfc38308b7f0a260d8766cd084aee9bee' }, { block: '2,338,815', hash: 'f8b960d395289abc6732e023c934f38de42add926bf275bcf545d4109f43a022' }],
  liveAgentOpen: [{ block: '2,338,847', hash: 'e47c8a1c712742fcd72a49710b7dbb422517c7d0f730543d9c1f3644ff8fd11b' }],
  liveMaintenanceVote: [{ block: '2,338,801', hash: '99002c95fd6d7095953b5728e207ed3889d33ff55e7566e0d2194c26d5d074be' }],
  grantsDeposit: [{ block: '2,338,867', hash: '425c29efe82553d5eb278e52610b21dfe80e73513d1c403101b6de4f49163b4f' }, { block: '2,338,869', hash: 'ea4be479e458b8e648fadba487a0b9a6cbfb1d34de9f76ab7cfbe2b45161738f' }],
  grantsPartial: [{ block: '2,338,874', hash: '618af54be66519c4a01d16c1f7a8431afd74fb44274800793a27ee325eb0467f' }, { block: '2,338,876', hash: '025bf8e6f739be3f494d6c2e72087deadeb985be76561fe48c824f7f9bc116ce' }, { block: '2,338,878', hash: '67520655a698b39c3bd22d2878e0604b84352e072d820f1393f47ff77af004d4' }],
  grantsTooling: [{ block: '2,338,879', hash: '4d5bfc30b8721b6c696de9f2644e56fd5df9afc02cb6362c0b64a545c6d11298' }, { block: '2,338,883', hash: '9a2f8cfca96fbddd8836289748e3c50f610068e3d2644c7c39b4ed8cb3c57d45' }],
  stipendsSchedule: [{ block: '2,338,896', hash: 'b4efeb66f6b3e5226fb932e66e3f332b9096ac96f0fe3cd0adde3966c80c1128' }, { block: '2,338,898', hash: '153676961c1db9c6dc58ef407fdfbf1ab08db5b176d59deca646e8865b871fe4' }, { block: '2,338,900', hash: 'cecd40c29e8f984bc18689afebcb22c408f8713dd75b13f4691698e1e69fb761' }],
  stipendsPaid: [{ block: '2,338,932', hash: 'e116b665747868a4f26849cb26c0921fd50320b4af75d4ee757909b4e8e5f45d' }, { block: '2,338,934', hash: 'c97a2d8772c13700d9c0f8fb629b5752cf08f6c50ad1ec97b3a56c970391dc87' }],
  stipendsJudges: [{ block: '2,338,938', hash: '8ee91f74b738af3fe038c0250d25422621e48b40ddd276cf9d5a4f3d82ca750f' }, { block: '2,338,940', hash: '6d9dc795c77c551b29800e77b0f81b2498f561457b96f041e5ed895d2e883333' }, { block: '2,338,941', hash: 'ee6090e55f5d2915a2f1e57eab92166d8e8764856438e910f70484f1edc96d10' }],
  settledDeposit: [{ block: '2,338,996', hash: 'fc8d89609ae01e25c443a69b3f78967d5d628f6896096019444a16a72faf0303' }, { block: '2,338,998', hash: '057a9ef2f95aca587b9276cdfc5d811814f12430adfcabd1d1833af0250cc55c' }],
  settledPartial: [{ block: '2,338,965', hash: 'ba87adc7a2cd9d361ee565f417ede6632d6a881f6d11a320c407f3410009a8dc' }, { block: '2,338,967', hash: '1a0d9be542221f0015bd10533b38f6620e06b322609d4fa1436cad8b6bfc502f' }],
  settledTier3: [{ block: '2,338,976', hash: 'bbe683c146b067419f9b565844ad658b02b155c18199b5df62b6af53742b4085' }, { block: '2,338,978', hash: '162ad4264f6b85ceba70b7b4c0bba625b66a5772903c343e3f8b189d7e155dee' }, { block: '2,338,980', hash: '1a7e4fe0fe8697a70572b199d20e8a196d1294d64d3894430afd0b6bc6f80c12' }],
  settledFreeze: [{ block: '2,338,985', hash: 'e98c24641bcbbe5648d6ae8d5ceb358ce31ebd9a5984f36f47976390cf6560c9' }, { block: '2,338,988', hash: '4fea4c54f8c790ba3ade44c36a27c72057ca971ba47021a92f11738674d6978a' }, { block: '2,338,995', hash: 'ce49173a9947561283797c4d4be42b0b667d58f410918e7ca4885fac7425744b' }],
  settledReturn: [{ block: '2,339,003', hash: '141efe65fdcdbb4c1dee61afe4e253cb5164b00d1329478fd423612488a44ef4' }],
  settledRedeem: [{ block: '2,339,005', hash: 'f6e12df775d2a80cfebf8382e0794e220137966afe47d7c9dd10c88ae0666813' }, { block: '2,339,007', hash: '61df45ab1b5eb572465d7721b4578d88d7e7bf0df594f0b3cb0bbc3ae216cac0' }],
  govdaoDeposit: [{ block: '2,339,019', hash: '8d6d6b4879801961a301fae707bf9ae12ae950cf6fe02c7578acd387a4032041' }, { block: '2,339,021', hash: '6e25bc4a34cd4cbb5cb5d232763752f9b4ba517715c98a96c35777953a2fccf1' }],
  govdaoReturn: [{ block: '2,339,033', hash: '4ab66347cd0296bf14a909502680eb3afe135ee3775d89ccd72110c3cdd52067' }],
  liveAgentSession: [{ block: '2,338,849', hash: 'c235a6c009789a8ef1934ca49beff7ef83adeeca8f22454de3580c2f189ee917' }, { block: '2,338,852', hash: '3ed9f9f4167d04b73d804afc7267d8e9794dfaaef92f93efc174155eebf1e3bf' }],
} satisfies Record<string, RecordedTx[]>

export const MAINNET_LEDGERS = {
  directory: gnoweb(MAINNET.treasury),
  fund1: gnoweb(MAINNET.treasury, '1'),
  fund1Agent: gnoweb(MAINNET.optimistic, '1/agent'),
  fund2: gnoweb(MAINNET.treasury, '2'),
  fund2Deposit: gnoweb(MAINNET.deposit, '2'),
  fund3: gnoweb(MAINNET.treasury, '3'),
  fund3Stipends: gnoweb(MAINNET.stipends, '3/stipends'),
  fund4: gnoweb(MAINNET.treasury, '4'),
  fund5: gnoweb(MAINNET.treasury, '5'),
  fund5Deposit: gnoweb(MAINNET.deposit, '5/ops/g1x7puf9rvx78ycj6hyazqyqhh95yz8l6y5sk7a4'),
  govdaoTreasury: `${NETWORKS.mainnet.explorerUrl}/r/gov/dao/treasury/v0`,
}

export const MAINNET_FUNDS = {
  live: programURL('mainnet', '1'),
  grants: programURL('mainnet', '2'),
  stipends: programURL('mainnet', '3'),
  settled: programURL('mainnet', '4'),
  govdao: programURL('mainnet', '5'),
}

export const MAINNET_CHECKS = {
  earmarkedElsewhere: gnoweb(MAINNET.treasury, '1/check/maintenance/300000'),
  reserveFloor: gnoweb(MAINNET.treasury, '1/check/maintenance/150000'),
  agentItemCap: gnoweb(MAINNET.treasury, '1/check/agent/80000'),
}
