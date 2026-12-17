/**
 * The chains Earmarked runs on. Release 6 is deployed on both, at the same package paths, so a realm path alone never
 * says which chain an answer came from: every read, link, signature and cache key carries the network as well.
 */
export type NetworkId = 'mainnet' | 'testnet'

export type Network = {
  id: NetworkId
  chainId: string
  /** The chain's full name, for sentences: "on Gno.land mainnet". */
  name: string
  /** One word for badges and switches. */
  label: string
  /** The chain's own name, for short sentences: "Waiting for Gno.land confirmation", "Onyx would refuse it". */
  short: string
  rpcUrl: string
  /** gnoweb, which renders realms and their pages. */
  explorerUrl: string
  indexerUrl: string
  /** Test coins for anyone. Mainnet has none: GNOT is real money there. */
  faucetUrl?: string
  /** Measured pace, used to turn durations into block counts and back. */
  secondsPerBlock: number
  testnet: boolean
}

export const NETWORKS: Record<NetworkId, Network> = {
  mainnet: {
    id: 'mainnet',
    chainId: 'gnoland-1',
    name: 'Gno.land mainnet',
    label: 'Mainnet',
    short: 'Gno.land',
    rpcUrl: 'https://rpc.gno.land:443',
    explorerUrl: 'https://gno.land',
    indexerUrl: 'https://indexer.gno.land/graphql/query',
    // 38,000 blocks from 15 December 2026 08:29 UTC to 17 December 01:50 UTC took 148,838 seconds.
    secondsPerBlock: 3.92,
    testnet: false,
  },
  testnet: {
    id: 'testnet',
    chainId: 'onyx-1',
    name: 'Onyx testnet',
    label: 'Testnet',
    short: 'Onyx',
    rpcUrl: 'https://rpc.onyx.testnets.gno.land',
    explorerUrl: 'https://onyx.testnets.gno.land',
    indexerUrl: 'https://indexer.onyx.testnets.gno.land/graphql/query',
    faucetUrl: 'https://faucet.gno.land/',
    // 89,476 blocks from 3 to 7 December 2026 took 331,457 seconds.
    secondsPerBlock: 3.7,
    testnet: true,
  },
}

export function isNetworkId(value: unknown): value is NetworkId {
  return value === 'mainnet' || value === 'testnet'
}

export function networkByChainId(chainId: string | undefined): Network | undefined {
  return Object.values(NETWORKS).find((network) => network.chainId === chainId)
}
