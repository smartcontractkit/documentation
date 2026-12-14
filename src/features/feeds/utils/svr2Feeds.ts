/**
 * Data Streams report IDs for the SVR 2.0 auction feed set on Arbitrum.
 *
 * These are Data Streams feed IDs (used in gateway `state_update.price_reports`
 * and bids), not onchain Data Feeds proxy addresses. The Data Streams feed list
 * renders each report's details from the RDD; this list identifies which report
 * IDs belong to the SVR 2.0 auction set.
 */
export interface Svr2Feed {
  pair: string
  feedId: string
}

export const SVR2_FEEDS: Svr2Feed[] = [
  { pair: "BTC / USD", feedId: "0x00039d9e45394f473ab1f050a1b963e6b05351e52d71e507509ada0c95ed75b8" },
  { pair: "ETH / USD", feedId: "0x000362205e10b3a147d02792eccee483dca6c7b44ecce7012cb8c6e0b68b3ae9" },
  { pair: "LINK / USD", feedId: "0x00036d7a1251e3f67d6658466b5e9e7fe8418af7feac9567ff322bff95cc2401" },
  { pair: "AAVE / USD", feedId: "0x0003481a2f7fe21c01d427f39035541d2b7a53db9c76234dc36082e6ad6db7f5" },
  { pair: "ARB / USD", feedId: "0x00030ab7d02fbba9c6304f98824524407b1f494741174320cfd17a2c22eec1de" },
  { pair: "EURC / USD", feedId: "0x00030f2b89e4498002a62638cc61ae91a9690c33830601fc64bc131a07f0c5cb" },
  { pair: "GHO / USD", feedId: "0x00036792986ec2fa0b725f3fb906a88bbba79d0df28836f4b37312a8a49cadcc" },
  { pair: "USDC / USD", feedId: "0x00038f83323b6b08116d1614cf33a9bd71ab5e0abf0c9f1b783a74a43e7bd992" },
  { pair: "USDT / USD", feedId: "0x0003a910a43485e0685ff5d6d366541f5c21150f0634c5b14254392d1a1c06db" },
  { pair: "DAI / USD", feedId: "0x0003a9efc56074727bde001b0f0301eef38db844278734c32aa8b72dcb7902ba" },
]

/** Report IDs for the SVR 2.0 auction feed set, used to filter the Data Streams feed list. */
export const SVR2_FEED_IDS = SVR2_FEEDS.map(({ feedId }) => feedId)
