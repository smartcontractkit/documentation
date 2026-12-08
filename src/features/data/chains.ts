import { ChainMetadata } from "./api/index.ts"

// Cross-networks
export const POR_MVR_FEEDS_URL = "https://reference-data-directory.vercel.app/por-data-feeds.json"

type ChainTags = (
  | "default"
  | "smartData"
  | "rates"
  | "streams"
  | "usGovernmentMacroeconomicData"
  | "tokenizedEquity"
  | "extendedHours"
  | "svr"
  | "svrAtlas"
)[]
export interface ChainNetwork {
  name: string
  explorerUrl: string
  networkType: "mainnet" | "testnet"
  rddUrl?: string
  rddBundleUrl?: string
  queryString: string
  metadata?: ChainMetadata[]
  tags?: ChainTags
}
export interface Chain {
  page: string
  title: string
  img?: string
  networkStatusUrl: string
  networks: ChainNetwork[]
  label: string
  tags?: ChainTags
  l2SequencerFeed?: boolean
  supportedFeatures: ("vrfSubscription" | "vrfDirectFunding" | "feeds")[]
}

export const getNetworkFromQueryString = (
  queryString: string
): { chain: Chain | null; chainNetwork: ChainNetwork | null } => {
  const chain = CHAINS.find((chain) => chain.networks.some((network) => network.queryString === queryString))

  if (!chain) {
    console.warn("getNetworkFromQueryString - No chain found for queryString:", queryString)
    return { chain: null, chainNetwork: null }
  }

  const chainNetwork = chain.networks.filter((network) => network.queryString === queryString)[0]
  return { chain, chainNetwork }
}

export const CHAINS: Chain[] = [
  {
    page: "aptos",
    label: "Aptos",
    title: "Aptos Data Feeds",
    img: "/assets/chains/aptos.svg",
    networkStatusUrl: "https://explorer.aptoslabs.com/",
    tags: ["default", "smartData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Aptos Mainnet",
        explorerUrl: "",
        networkType: "mainnet",
        rddUrl: "https://docs.chain.link/files/json/feeds-aptos-mainnet.json",
        queryString: "aptos-mainnet",
        tags: ["smartData"],
      },
      {
        name: "Aptos Testnet",
        explorerUrl: "",
        networkType: "testnet",
        rddUrl: "https://docs.chain.link/files/json/feeds-aptos-testnet.json",
        queryString: "aptos-testnet",
        tags: ["smartData"],
      },
    ],
  },
  {
    page: "arbitrum",
    label: "Arbitrum",
    title: "Arbitrum Data Feeds",
    img: "/assets/chains/arbitrum.svg",
    networkStatusUrl: "https://arbiscan.freshstatus.io/",
    tags: ["default", "rates", "streams", "smartData", "usGovernmentMacroeconomicData", "svrAtlas"],
    supportedFeatures: ["vrfSubscription", "vrfDirectFunding", "feeds"],
    l2SequencerFeed: true,
    networks: [
      {
        name: "Arbitrum Mainnet",
        explorerUrl: "https://arbiscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-arbitrum-1.json",
        queryString: "arbitrum-mainnet",
        tags: ["streams", "smartData", "usGovernmentMacroeconomicData", "svrAtlas"],
      },
      {
        name: "Arbitrum Sepolia",
        explorerUrl: "https://sepolia.arbiscan.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-arbitrum-1.json",
        rddBundleUrl:
          "https://reference-data-directory.vercel.app/bundle-proxies-ethereum-testnet-sepolia-arbitrum-1.json",
        queryString: "arbitrum-sepolia",
        tags: ["rates", "streams", "smartData", "usGovernmentMacroeconomicData"],
      },
    ],
  },
  {
    page: "arc",
    title: "Arc Data Feeds",
    img: "/assets/chains/arc.svg",
    networkStatusUrl: "https://status.arc.network/",
    tags: ["default", "smartData", "extendedHours", "svrAtlas"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Arc Mainnet",
        explorerUrl: "https://explorer.arc.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-arc-mainnet.json",
        queryString: "arc-mainnet",
        tags: ["smartData", "extendedHours", "svrAtlas"],
      },
    ],
    label: "Arc",
  },
  {
    page: "avalanche",
    title: "Avalanche Data Feeds",
    img: "/assets/chains/avalanche.svg",
    networkStatusUrl: "https://status.avax.network/",
    tags: ["default", "smartData", "rates", "streams", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["vrfSubscription", "vrfDirectFunding", "feeds"],
    networks: [
      {
        name: "Avalanche Mainnet",
        explorerUrl: "https://snowtrace.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-avalanche-mainnet.json",
        queryString: "avalanche-mainnet",
        tags: ["smartData", "streams", "usGovernmentMacroeconomicData"],
      },
      {
        name: "Avalanche Testnet",
        explorerUrl: "https://testnet.snowtrace.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-avalanche-fuji-testnet.json",
        queryString: "avalanche-fuji",
        tags: ["rates", "streams", "smartData"],
      },
    ],
    label: "Avalanche",
  },
  {
    page: "base",
    label: "Base",
    title: "Base Data Feeds",
    img: "/assets/chains/base.svg",
    networkStatusUrl: "https://basescan.statuspage.io/",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData", "tokenizedEquity", "extendedHours", "svrAtlas"],
    supportedFeatures: ["feeds"],
    l2SequencerFeed: true,
    networks: [
      {
        name: "Base Mainnet",
        explorerUrl: "https://basescan.org/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-base-1.json",
        queryString: "base-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData", "extendedHours", "tokenizedEquity", "svrAtlas"],
      },
      {
        name: "Base Sepolia testnet",
        explorerUrl: "https://sepolia.basescan.org/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-base-1.json",
        queryString: "base-sepolia",
        tags: ["smartData"],
      },
    ],
  },
  {
    page: "bnb-chain",
    title: "BNB Chain Data Feeds",
    img: "/assets/chains/bnb-chain.svg",
    networkStatusUrl: "https://bscscan.freshstatus.io/",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData", "svrAtlas"],
    supportedFeatures: ["vrfSubscription", "vrfDirectFunding", "feeds"],
    networks: [
      {
        name: "BNB Chain Mainnet",
        explorerUrl: "https://bscscan.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-bsc-mainnet.json",
        queryString: "bnb-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData", "svrAtlas"],
      },
      {
        name: "BNB Chain Testnet",
        explorerUrl: "https://testnet.bscscan.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-bsc-testnet.json",
        queryString: "bnb-testnet",
      },
    ],
    label: "BNB Chain",
  },
  {
    page: "bob",
    label: "BOB",
    title: "BOB Data Feeds",
    img: "/assets/chains/bob.svg",
    networkStatusUrl: "https://explorer.gobob.xyz/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "BOB Mainnet",
        explorerUrl: "https://explorer.gobob.xyz/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-bitcoin-mainnet-bob-1.json",
        queryString: "bob-mainnet",
      },
    ],
  },
  {
    page: "botanix",
    label: "Botanix",
    title: "Botanix Data Feeds",
    img: "/assets/chains/botanix.svg",
    networkStatusUrl: "",
    tags: ["default", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Botanix Mainnet",
        explorerUrl: "https://botanixscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-bitcoin-mainnet-botanix.json",
        queryString: "botanix-mainnet",
        tags: ["usGovernmentMacroeconomicData"],
      },
      {
        name: "Botanix Testnet",
        explorerUrl: "https://testnet.botanixscan.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-bitcoin-testnet-botanix.json",
        queryString: "botanix-testnet",
      },
    ],
  },
  {
    page: "celo",
    label: "Celo",
    title: "Celo Data Feeds",
    img: "/assets/chains/celo.svg",
    networkStatusUrl: "https://stats.celo.org/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Celo Mainnet",
        explorerUrl: "https://explorer.celo.org/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-celo-mainnet.json",
        queryString: "celo-mainnet",
      },
      {
        name: "Celo Alfajores testnet",
        explorerUrl: "https://explorer.celo.org/alfajores/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-celo-testnet-alfajores.json",
        queryString: "celo-alfajores",
      },
    ],
  },
  {
    page: "ethereum",
    title: "Data Feeds",
    img: "/assets/chains/ethereum.svg",
    networkStatusUrl: "https://ethstats.dev/",
    tags: ["default", "smartData", "rates", "usGovernmentMacroeconomicData", "tokenizedEquity", "extendedHours", "svr"],
    supportedFeatures: ["vrfSubscription", "vrfDirectFunding", "feeds"],
    networks: [
      {
        name: "Ethereum Mainnet",
        explorerUrl: "https://etherscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-mainnet.json",
        rddBundleUrl: "https://reference-data-directory.vercel.app/bundle-proxies-mainnet.json",
        queryString: "ethereum-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData", "tokenizedEquity", "extendedHours", "svr"],
      },
      {
        name: "Sepolia Testnet",
        explorerUrl: "https://sepolia.etherscan.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia.json",
        rddBundleUrl: "https://reference-data-directory.vercel.app/bundle-proxies-ethereum-testnet-sepolia.json",
        queryString: "ethereum-sepolia",
        tags: ["rates", "smartData"],
      },
    ],
    label: "Ethereum",
  },
  {
    page: "gnosis-chain",
    title: "Gnosis Chain (xDai) Data Feeds",
    img: "/assets/chains/gnosis-chain.svg",
    networkStatusUrl: "https://gnosisscan.io/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Gnosis Chain Mainnet",
        explorerUrl: "https://gnosisscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-xdai-mainnet.json",
        queryString: "gnosis-mainnet",
      },
    ],
    label: "Gnosis Chain (xDai)",
  },
  {
    page: "hedera",
    label: "Hedera",
    title: "Hedera Data Feeds",
    img: "/assets/chains/hedera.svg",
    networkStatusUrl: "https://status.hedera.com/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Hedera Mainnet",
        explorerUrl: "https://hashscan.io/mainnet/contract/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-hedera-mainnet.json",
        queryString: "hedera-mainnet",
      },
      {
        name: "Hedera Testnet",
        explorerUrl: "https://hashscan.io/testnet/contract/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-hedera-testnet.json",
        queryString: "hedera-testnet",
      },
    ],
  },
  {
    page: "hyperevm",
    label: "HyperEVM",
    title: "HyperEVM Data Feeds",
    img: "/assets/chains/hyperevm.svg",
    networkStatusUrl: "https://hyperevmscan.statuspage.io/",
    tags: ["default", "smartData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "HyperEVM Mainnet",
        explorerUrl: "https://hyperevmscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-hyperliquid-mainnet.json",
        queryString: "hyperliquid-mainnet",
        tags: ["smartData"],
      },
    ],
  },
  {
    page: "ink",
    label: "Ink",
    title: "Ink Data Feeds",
    img: "/assets/chains/ink.svg",
    networkStatusUrl: "https://status.inkonchain.com/",
    tags: ["default", "tokenizedEquity", "svrAtlas"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Ink Mainnet",
        explorerUrl: "https://explorer.inkonchain.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-ink-1.json",
        queryString: "ink-mainnet",
        tags: ["tokenizedEquity", "svrAtlas"],
      },
      {
        name: "Ink Sepolia testnet",
        explorerUrl: "https://explorer-sepolia.inkonchain.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ink-testnet-sepolia.json",
        queryString: "ink-sepolia",
      },
    ],
  },
  {
    page: "katana",
    label: "Katana",
    title: "Katana Data Feeds",
    img: "/assets/chains/polygonkatana.svg",
    networkStatusUrl: "https://explorer.katanarpc.com",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Katana Mainnet",
        explorerUrl: "https://explorer.katanarpc.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-polygon-mainnet-katana.json",
        queryString: "katara-mainnet",
      },
      {
        name: "Katana Testnet Tatara",
        explorerUrl: "https://explorer.tatara.katana.network/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-polygon-testnet-tatara.json",
        queryString: "katara-testnet-tatara",
      },
    ],
  },
  {
    page: "linea",
    label: "Linea",
    title: "Linea Data Feeds",
    img: "/assets/chains/linea.svg",
    networkStatusUrl: "https://linea.statuspage.io/",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Linea Mainnet",
        explorerUrl: "https://lineascan.build/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-linea-1.json",
        queryString: "linea-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData"],
      },
    ],
  },
  {
    page: "mantle",
    label: "Mantle",
    title: "Mantle Data Feeds",
    img: "/assets/chains/mantle.svg",
    networkStatusUrl: "https://0xmantle.instatus.com/",
    tags: ["default", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Mantle Mainnet",
        explorerUrl: "https://mantlescan.xyz/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-mantle-1.json",
        queryString: "mantle-mainnet",
        tags: ["usGovernmentMacroeconomicData"],
      },
      {
        name: "Mantle testnet",
        explorerUrl: "https://sepolia.mantlescan.xyz/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-mantle-1.json",
        queryString: "mantle-testnet",
      },
    ],
  },
  {
    page: "metis",
    label: "Metis",
    title: "Metis Data Feeds",
    img: "/assets/chains/metis.svg",
    networkStatusUrl: "https://andromeda-explorer.metis.io/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    l2SequencerFeed: true,
    networks: [
      {
        name: "Metis Mainnet",
        explorerUrl: "https://andromeda-explorer.metis.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-andromeda-1.json",
        queryString: "metis-mainnet",
      },
    ],
  },
  {
    page: "MegaETH",
    label: "MegaETH",
    title: "MegaETH Data Feeds",
    img: "/assets/chains/megaeth.svg",
    networkStatusUrl: "https://uptime.megaeth.com/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "MegaETH Mainnet",
        explorerUrl: "https://mega.etherscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-megaeth-mainnet.json",
        queryString: "megaeth-mainnet",
      },
    ],
  },
  {
    page: "monad",
    title: "Monad Data Feeds",
    label: "Monad",
    img: "/assets/chains/monad.svg",
    networkStatusUrl: "https://monadvision.com/",
    tags: ["default", "smartData", "tokenizedEquity", "svrAtlas"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Monad Mainnet",
        explorerUrl: "https://monadvision.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-monad-mainnet.json",
        queryString: "monad-mainnet",
        tags: ["smartData", "tokenizedEquity", "svrAtlas"],
      },
    ],
  },
  {
    page: "optimism",
    label: "OP",
    title: "OP Data Feeds",
    img: "/assets/chains/optimism.svg",
    networkStatusUrl: "https://status.optimism.io/",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData", "tokenizedEquity"],
    supportedFeatures: ["feeds"],
    l2SequencerFeed: true,
    networks: [
      {
        name: "OP Mainnet",
        explorerUrl: "https://optimistic.etherscan.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-optimism-1.json",
        queryString: "optimism-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData", "tokenizedEquity"],
      },
      {
        name: "OP Sepolia",
        explorerUrl: "https://sepolia-optimism.etherscan.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-optimism-1.json",
        queryString: "optimism-sepolia",
      },
    ],
  },
  {
    page: "polygon",
    title: "Polygon Data Feeds",
    label: "Polygon",
    img: "/assets/chains/polygon.svg",
    networkStatusUrl: "https://polygon.io/system",
    tags: ["default", "smartData"],
    supportedFeatures: ["vrfSubscription", "vrfDirectFunding", "feeds"],
    networks: [
      {
        name: "Polygon Mainnet",
        explorerUrl: "https://polygonscan.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-matic-mainnet.json",
        rddBundleUrl: "https://reference-data-directory.vercel.app/bundle-proxies-matic-mainnet.json",
        queryString: "polygon-mainnet",
        tags: ["smartData"],
      },
      {
        name: "Amoy Testnet",
        explorerUrl: "https://amoy.polygonscan.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-polygon-testnet-amoy.json",
        rddBundleUrl: "https://reference-data-directory.vercel.app/bundle-proxies-polygon-testnet-amoy.json",
        queryString: "polygon-amoy",
        tags: ["smartData"],
      },
    ],
  },
  {
    page: "polygonzkevm",
    label: "Polygon zkEVM",
    title: "Polygon zkEVM Data Feeds",
    img: "/assets/chains/polygonzkevm.svg",
    networkStatusUrl: "https://polygonscan.freshstatus.io/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Polygon zkEVM Mainnet",
        explorerUrl: "https://zkevm.polygonscan.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-polygon-zkevm-1.json",
        queryString: "polygon-zkevm-mainnet",
      },
      {
        name: "Polygon zkEVM Cardona Testnet",
        explorerUrl: "https://cardona-zkevm.polygonscan.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-polygon-zkevm-1.json",
        queryString: "polygon-zkevm-testnet",
      },
    ],
  },
  {
    page: "plasma",
    label: "Plasma",
    title: "Plasma Data Feeds",
    img: "/assets/chains/plasma.svg",
    networkStatusUrl: "https://statuspage.incident.io/plasmanetwork",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Plasma Mainnet",
        explorerUrl: "https://plasmascan.to/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-plasma-mainnet.json",
        queryString: "plasma-mainnet",
      },
    ],
  },
  {
    page: "robinhood",
    label: "Robinhood Chain",
    title: "Robinhood Chain Data Feeds",
    img: "/assets/chains/robinhood-chain.svg",
    networkStatusUrl: "https://status.robinhoodchain.offchain.io/",
    tags: ["default", "tokenizedEquity", "svrAtlas"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Robinhood Chain Mainnet",
        explorerUrl: "https://robinhoodchain.blockscout.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json",
        queryString: "robinhood-mainnet",
        tags: ["tokenizedEquity", "svrAtlas"],
      },
    ],
  },
  {
    page: "ronin",
    label: "Ronin",
    title: "Ronin Data Feeds",
    img: "/assets/chains/ronin.svg",
    networkStatusUrl: "https://app.roninchain.com/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Ronin Mainnet",
        explorerUrl: "https://app.roninchain.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ronin-mainnet.json",
        queryString: "ronin-mainnet",
      },
      {
        name: "Ronin Saigon testnet",
        explorerUrl: "https://saigon-app.roninchain.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ronin-testnet-saigon.json",
        queryString: "ronin-testnet",
      },
    ],
  },
  {
    page: "scroll",
    label: "Scroll",
    title: "Scroll Data Feeds",
    img: "/assets/chains/scroll.svg",
    networkStatusUrl: "https://status.scroll.io/",
    tags: ["default", "smartData"],
    supportedFeatures: ["feeds"],
    l2SequencerFeed: true,
    networks: [
      {
        name: "Scroll Mainnet",
        explorerUrl: "https://scrollscan.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-scroll-1.json",
        queryString: "scroll-mainnet",
        tags: ["smartData"],
      },
      {
        name: "Scroll Sepolia testnet",
        explorerUrl: "https://sepolia-blockscout.scroll.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-scroll-1.json",
        queryString: "scroll-sepolia",
      },
    ],
  },
  {
    page: "soneium",
    label: "Soneium",
    title: "Soneium Data Feeds",
    img: "/assets/chains/soneium.svg",
    networkStatusUrl: "https://soneium.blockscout.com",
    tags: ["default", "smartData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Soneium Mainnet",
        explorerUrl: "https://soneium.blockscout.com/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-soneium-mainnet.json",
        queryString: "soneium-mainnet",
        tags: ["smartData"],
      },
      {
        name: "Soneium Minato Testnet",
        explorerUrl: "https://soneium-minato.blockscout.com/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-soneium-1.json",
        queryString: "soneium-minato-testnet",
      },
    ],
  },
  {
    page: "solana",
    label: "Solana",
    title: "Solana Data Feeds",
    img: "/assets/chains/solana.svg",
    networkStatusUrl: "https://status.solana.com/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Solana Mainnet",
        explorerUrl: "https://solscan.io/account/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-solana-mainnet.json",
        queryString: "solana-mainnet",
      },
      {
        name: "Solana Devnet",
        explorerUrl: "https://solscan.io/account/%s?cluster=devnet",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-solana-devnet.json",
        queryString: "solana-devnet",
      },
    ],
  },
  {
    page: "stellar",
    label: "Stellar",
    title: "Stellar Data Feeds",
    img: "/assets/chains/stellar.svg",
    networkStatusUrl: "https://status.stellar.org/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Stellar Mainnet",
        explorerUrl: "",
        networkType: "mainnet",
        rddUrl: "https://docs.chain.link/files/json/feeds-stellar-mainnet.json",
        queryString: "stellar-mainnet",
      },
      {
        name: "Stellar Testnet",
        explorerUrl: "",
        networkType: "testnet",
        rddUrl: "https://docs.chain.link/files/json/feeds-stellar-testnet.json",
        queryString: "stellar-testnet",
      },
    ],
  },
  {
    page: "sonic",
    label: "Sonic",
    title: "Sonic Data Feeds",
    img: "/assets/chains/sonic.svg",
    networkStatusUrl: "",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Sonic Mainnet",
        explorerUrl: "https://sonicscan.org/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-sonic-mainnet.json",
        queryString: "sonic-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData"],
      },
      {
        name: "Sonic Blaze testnet",
        explorerUrl: "https://testnet.sonicscan.org/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-sonic-testnet-blaze.json",
        queryString: "sonic-testnet",
      },
    ],
  },
  {
    page: "starknet",
    label: "Starknet",
    title: "StarkNet Data Feeds",
    img: "/assets/chains/starknet.svg",
    networkStatusUrl: "https://status.starknet.io/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Starknet Mainnet",
        explorerUrl: "https://starkscan.co/contract/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-starknet-1.json",
        queryString: "starknet-mainnet",
      },
      {
        name: "Starknet Sepolia testnet",
        explorerUrl: "https://sepolia.starkscan.co/contract/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-starknet-1.json",
        queryString: "starknet-sepolia-testnet",
      },
    ],
  },
  {
    page: "tempo",
    label: "Tempo",
    title: "Tempo Data Feeds",
    img: "/assets/chains/tempo.svg",
    networkStatusUrl: "https://explore.tempo.xyz/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Tempo Mainnet",
        explorerUrl: "https://explore.tempo.xyz/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-tempo-mainnet.json",
        queryString: "tempo-mainnet",
      },
    ],
  },
  {
    page: "tron",
    label: "TRON",
    title: "TRON Data Feeds",
    img: "/assets/chains/tron.svg",
    networkStatusUrl: "https://tronscan.org",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "TRON Mainnet",
        explorerUrl: "https://tronscan.org/#/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-tron-mainnet.json",
        queryString: "tron-mainnet",
      },
      {
        name: "TRON Nile Testnet",
        explorerUrl: "https://nile.tronscan.org/#/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-tron-testnet-nile.json",
        queryString: "tron-testnet",
      },
    ],
  },
  {
    page: "unichain",
    label: "Unichain",
    title: "Unichain Data Feeds",
    img: "/assets/chains/unichain.svg",
    networkStatusUrl: "https://status.unichain.org/",
    tags: ["default"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "Unichain Mainnet",
        explorerUrl: "https://uniscan.xyz/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-unichain-1.json",
        queryString: "unichain-mainnet",
      },
      {
        name: "Unichain Sepolia",
        explorerUrl: "https://sepolia.uniscan.xyz/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-unichain-1.json",
        queryString: "unichain-sepolia",
      },
    ],
  },
  {
    page: "xlayer",
    label: "X Layer",
    title: "X Layer Data Feeds",
    img: "/assets/chains/xlayer.svg",
    networkStatusUrl: "",
    tags: ["default", "tokenizedEquity"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "X Layer Mainnet",
        explorerUrl: "https://www.oklink.com/xlayer/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-xlayer-1.json",
        queryString: "xlayer-mainnet",
        tags: ["tokenizedEquity"],
      },
    ],
  },
  {
    page: "zksync",
    label: "ZKsync",
    title: "ZKsync Data Feeds",
    img: "/assets/chains/zksync.svg",
    networkStatusUrl: "https://explorer.zksync.io/",
    tags: ["default", "smartData", "usGovernmentMacroeconomicData"],
    supportedFeatures: ["feeds"],
    networks: [
      {
        name: "ZKsync Era Mainnet",
        explorerUrl: "https://explorer.zksync.io/address/%s",
        networkType: "mainnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-zksync-1.json",
        queryString: "zksync-mainnet",
        tags: ["smartData", "usGovernmentMacroeconomicData"],
      },
      {
        name: "ZKsync Sepolia testnet",
        explorerUrl: "https://sepolia.explorer.zksync.io/address/%s",
        networkType: "testnet",
        rddUrl: "https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-zksync-1.json",
        queryString: "zksync-sepolia-testnet",
      },
    ],
  },
]

/** Every mainnet in `CHAINS`, sorted by display name for aggregate feed views. */
const allMainnetNetworksFromChains = (chains: Chain[]): ChainNetwork[] => {
  const mainnets: ChainNetwork[] = []
  for (const chain of chains) {
    for (const network of chain.networks) {
      if (network.networkType === "mainnet") {
        mainnets.push(network)
      }
    }
  }
  mainnets.sort((a, b) => a.name.localeCompare(b.name, "en"))
  return mainnets
}

export const ALL_CHAINS: Chain[] = [
  {
    page: "deprecated",
    title: "All chains",
    img: "/assets/chains/ethereum.svg",
    networkStatusUrl: "https://ethstats.dev/",
    tags: ["default", "smartData"],
    supportedFeatures: ["feeds"],
    networks: allMainnetNetworksFromChains(CHAINS),
    label: "All",
  },
]
