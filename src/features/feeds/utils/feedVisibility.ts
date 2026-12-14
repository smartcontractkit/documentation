import type { DataFeedType } from "../types.ts"
import {
  getSchemaVersion,
  is247TokenizedEquityFeed,
  is247USEquitiesStream,
  isApacEquitiesStreamFeed,
  isRegularHoursOnlyFeed,
  normalizeCategoryKey,
} from "./feedMetadata.ts"
import { is247Stream } from "./twentyFourSeven.ts"
import { isSvr2Feed, isSvrFeed } from "./svrTypes.ts"

/**
 * Proxy addresses (lowercase) for feeds that should display the contact email
 * instead of a clickable contract address.
 *
 * Add an entry here whenever a feed needs to be "hidden" on the front end
 * regardless of its productSubType. The address-hiding behaviour already
 * applies automatically to any feed with productSubType === "calculatedPrice";
 * this list covers one-off exceptions (e.g. a specific DAI feed on a chain
 * that does not carry that productSubType).
 */
export const CONTACT_EMAIL_PROXY_ADDRESSES = new Set<string>([
  "0x0101166b3b000332000000000000000000000000000000000000000000000000",
  "0x7cf132bd0456af4ecfceaae684fd7967df931141",
  "0xbb65fa58bdb7d33e4a3d1a40a7a9bd99e746367b",
  "0x9eb8a54d0590798880c665c7a6d51b95f4078ad7",
  "0xa261c56cabf7ed6081646b892e57175ab2dd8617",
  // Ethereum Mainnet
  "0xd467dc4668dd8fdd762c7d18a198e85f380d0ed7",
  // Arc Mainnet
  "0x137ede0803edc0470a2fede55493bc66232b6670",
  // Base
  "0xaf992a6ad37b4878cf9c31f082b178860e268ce3",
])

/**
 * Proxy addresses (lowercase) for 24/7 extended-hours feeds, grouped by asset
 * class. Add new feeds to the relevant category to include them on the
 * 24/7 Extended-Hours page and in the badge.
 */
export type ExtendedHoursCategory = "preciousMetals" | "forex"

export const EXTENDED_HOURS_FEED_CATEGORIES: Record<ExtendedHoursCategory, Set<string>> = {
  preciousMetals: new Set(["0x369c67e8b026cc4ef98350f332d7dd52b85b7674"]),
  forex: new Set([
    "0x9eb8a54d0590798880c665c7a6d51b95f4078ad7",
    "0xbb65fa58bdb7d33e4a3d1a40a7a9bd99e746367b",
    "0xa261c56cabf7ed6081646b892e57175ab2dd8617",
  ]),
}

/** Union of all extended-hours proxy addresses, used for the badge and unfiltered visibility. */
export const ALL_EXTENDED_HOURS_PROXY_ADDRESSES = new Set<string>(
  Object.values(EXTENDED_HOURS_FEED_CATEGORIES).flatMap((addresses) => [...addresses])
)

/**
 * Returns true when a feed is a Coinbase (B20) tokenized equity feed on Base.
 * These feeds are identified by their asset name, feed name, or ENS prefix.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isCoinbaseTokenizedEquityFeed(feed: any): boolean {
  if (feed.docs?.productTypeCode !== "primaryTokenizedPrice") return false
  // Only include feeds from the Coinbase chain/feedwatchers on Base. This
  // excludes Robinhood feeds whose underlying stock happens to be Coinbase
  // (e.g. "Coinbase (Robinhood Tokenized Equity)" for the COIN ticker).
  if (feed.docs?.blockchainName !== "Base") return false

  const assetName = (feed.assetName || "").toLowerCase()
  const feedName = (feed.name || "").toLowerCase()
  const ens = (feed.ens || "").toLowerCase()

  return assetName.includes("coinbase") || feedName.startsWith("coinbase ") || ens.startsWith("coinbase-")
}

/**
 * Returns true for the 24/5 wrapped xStocks tokenized equity feeds, which the
 * RDD publishes under the `primaryTokenizedPrice` product type as
 * "Wrapped <Asset> xStock" on X Layer, Monad, and Ink.
 *
 * The product type check keeps out related xStocks products that also carry
 * "xStock" in the asset name: the 24/7 feeds (`247`) on Optimism and the
 * Datalink multiplier feeds (`TokenizedPrice`) on Arbitrum.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isXstocksTokenizedEquityFeed(feed: any): boolean {
  if (feed.docs?.productTypeCode !== "primaryTokenizedPrice") return false
  const assetName = (feed.assetName || feed.docs?.assetName || "").toLowerCase()
  return assetName.includes("xstock")
}

/**
 * Returns true when the feed's contract address should be hidden and replaced
 * with the data-feeds contact email in the UI.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function shouldHideAddress(feed: any, riskTier?: string | null): boolean {
  // 24/7 tokenized equity feeds (247CustomPrice / 247Smoothed) keep their proxy
  // addresses behind the contact email until launch, on every provider. This is
  // checked before the Robinhood exception so its 24/7 feeds stay hidden while
  // its 24/5 feeds keep showing their addresses.
  if (is247TokenizedEquityFeed(feed)) return true

  // Robinhood tokenized equity feeds display their proxy address directly.
  if (feed.docs?.blockchainName === "Robinhood" && feed.docs?.productTypeCode === "primaryTokenizedPrice") {
    return false
  }

  if (feed.docs?.productSubType === "calculatedPrice") return true
  const proxy: string | null | undefined = feed.proxyAddress
  if (proxy != null && CONTACT_EMAIL_PROXY_ADDRESSES.has(proxy.toLowerCase())) return true
  return normalizeCategoryKey(riskTier) === "veryhigh"
}

/**
 * Feature flag for the 24/7 stream family (24/7 TWAP and 24/7 Perpetual Markets).
 * While true, their feed IDs render as a "Contact us" link instead of the ID.
 * Flip to false when these streams are publicly launched and the IDs can ship.
 * 24/7 US Equities streams are launched, so they are excluded below.
 */
export const HIDE_247_STREAM_FEED_IDS = true

/**
 * Returns true when a stream's feedId should be hidden and replaced with a
 * contact link. Add new feed-type checks here to extend the behaviour; remove
 * them (or flip their flag) when the stream goes live.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function shouldHideStreamFeedId(feed: any): boolean {
  // 24/7 US Equities streams are live on the 24/7 US Equities page, so their
  // feed IDs are published even while other 24/7 streams stay behind contact.
  if (is247USEquitiesStream(feed)) return false

  return isApacEquitiesStreamFeed(feed) || (HIDE_247_STREAM_FEED_IDS && is247Stream(feed))
}

/**
 * Determines whether a Datalink feed belongs on a given stream page.
 *
 * streamsRwa is the catch-all for ALL Datalink feeds (used by the dedicated
 * Datalink streams page). Every other stream type opts in via this map.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const DATALINK_STREAM_MATCH: Partial<Record<string, (feed: any) => boolean>> = {
  streamsCrypto: (feed) => feed.docs?.assetClass === "Crypto",
  streamsNav: (feed) => getSchemaVersion(feed) === "v9",
  streamsExRate: (feed) => feed.docs?.productTypeCode === "ExRate",
  streamsBacked: (feed) => feed.docs?.assetClass === "Tokenized Equities",
}

export interface FeedVisibilityOptions {
  showOnlyDEXFeeds?: boolean
  showOnlyDatalinkFeeds?: boolean
  streamCategoryFilter?: string
  rwaSchemaFilter?: string
  cryptoSchemaFilter?: string
  showOnlyMVRFeeds?: boolean
  tokenizedEquityProvider?: string
  /** When set, only show extended-hours feeds in this category (e.g. "preciousMetals"). */
  extendedHoursCategory?: ExtendedHoursCategory
  /**
   * When set, include the 24/7 US Equities stream family. These rows are hidden
   * in the RDD until launch; the hidden flag is still respected upstream, so the
   * table populates once data ops clears it.
   */
  show247USEquities?: boolean
  /** When set, include 24/7 Tokenized Equity Data Feeds on the dedicated page. */
  show247TokenizedEquity?: boolean
  /** When set, only include Data Streams feeds with these report IDs. */
  feedIds?: string[]
  /** When set, only show tokenized equity feeds that publish during regular US trading hours. */
  showRegularHoursOnly?: boolean
}

/**
 * Determines if a feed should be visible based on hidden flags, feed page type,
 * ecosystem (deprecating), and optional UI filters.
 *
 * Shared between table filtering and network availability checks.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isFeedVisible(
  feed: any,
  dataFeedType: DataFeedType,
  ecosystem = "",
  options: FeedVisibilityOptions = {}
): boolean {
  // ===========================================================================
  // 1. Universal Exclusions
  // ===========================================================================
  const isTokenizedEquity = dataFeedType === "tokenizedEquity"
  const isExtendedHours = dataFeedType === "extendedHours"
  const isSvr = dataFeedType === "svr" || dataFeedType === "svrAtlas"
  const isSvr2 = dataFeedType === "svr2"
  const is247USEquities = options.show247USEquities === true && is247USEquitiesStream(feed)
  if (feed.docs?.hidden && !isTokenizedEquity && !isExtendedHours && !isSvr && !isSvr2) return false

  const isDeprecating = ecosystem === "deprecating"
  const isStreamsSvr2 = dataFeedType === "streamsSvr2"
  const isStreams =
    isStreamsSvr2 ||
    dataFeedType === "streamsCrypto" ||
    dataFeedType === "streamsRwa" ||
    dataFeedType === "streamsNav" ||
    dataFeedType === "streamsExRate" ||
    dataFeedType === "streamsBacked"
  const isSmartData = dataFeedType === "smartdata"
  const isRates = dataFeedType === "rates"
  const isUSGovernmentMacroeconomicData = dataFeedType === "usGovernmentMacroeconomicData"

  // ===========================================================================
  // 2. Ecosystem-Specific Logic
  // ===========================================================================
  if (isDeprecating && !feed.docs?.shutdownDate) return false

  let isVisible = false

  // ===========================================================================
  // 3. Data Feed Type Logic (Base Visibility)
  // ===========================================================================
  if (isStreamsSvr2) {
    const reportId = String(feed.feedId ?? "").toLowerCase()
    isVisible =
      feed.contractType === "verifier" &&
      !!reportId &&
      (!options.feedIds?.length || options.feedIds.some((id) => id.toLowerCase() === reportId))
  } else if (isStreams) {
    if (feed.contractType !== "verifier") return false

    const isDatalink = feed.docs?.feedType === "Datalink"

    if (isDatalink) {
      isVisible = dataFeedType === "streamsRwa" || (DATALINK_STREAM_MATCH[dataFeedType]?.(feed) ?? false)
    } else {
      if (dataFeedType === "streamsCrypto") {
        const schemaVersion = getSchemaVersion(feed)
        const feedType = feed.docs?.feedType
        // Only show streams whose schema is explicitly v2 or v3 on the crypto page.
        // Avoid falling back to feedType heuristics when the schema is missing or ambiguous.
        // v2 streams are TWAP streams: only show them when attributeType is TWAP.
        if (schemaVersion === "v2" && feedType === "Crypto" && feed.docs?.attributeType === "TWAP") {
          isVisible = true
        } else if (schemaVersion === "v3" && (feedType === "Crypto" || feedType === "Crypto-DEX")) {
          isVisible = true
        } else {
          isVisible = false
        }
      } else if (dataFeedType === "streamsRwa") {
        // 24/7 streams span multiple schemas but all belong on the RWA page.
        isVisible =
          ["Equities", "Forex", "Futures"].includes(feed.docs?.feedType) || is247Stream(feed) || is247USEquities
      } else if (dataFeedType === "streamsNav") {
        isVisible = getSchemaVersion(feed) === "v9"
      } else if (dataFeedType === "streamsExRate") {
        isVisible = feed.docs?.productTypeCode === "ExRate"
      } else if (dataFeedType === "streamsBacked") {
        const schemaVersion = getSchemaVersion(feed)
        const feedType = feed.docs?.feedType
        // Only show streams whose schema is explicitly v10 on the tokenized asset page.
        if (schemaVersion === "v10" && feedType === "Tokenized Equities") {
          isVisible = true
        } else {
          isVisible = false
        }
      }
    }
  } else if (isSmartData) {
    if (feed.docs?.deliveryChannelCode === "DS") isVisible = false
    else
      isVisible =
        feed.docs?.isMVR === true ||
        feed.docs?.productType === "Proof of Reserve" ||
        feed.docs?.productType === "NAVLink" ||
        feed.docs?.productType === "SmartAUM"
  } else if (isUSGovernmentMacroeconomicData) {
    isVisible = feed.docs?.productTypeCode === "RefMacro"
  } else if (isRates) {
    isVisible = feed.docs?.productType === "Rates" || feed.docs?.productSubType === "Realized Volatility"
  } else if (isTokenizedEquity) {
    // Tokenized equity feeds (Ondo, Robinhood, Coinbase, xStocks)
    // Only show true tokenized equity feeds (primaryTokenizedPrice) on this page.
    // Generic equity price feeds (e.g. RefPrice) are excluded — they are not
    // tokenized equity instruments and should not appear here. xStocks feeds
    // carry assetClass "TokenizedEquities" rather than "Equity"/"Equities".
    const assetClass = feed.docs?.assetClass
    const is247TokenizedEquity = options.show247TokenizedEquity === true && is247TokenizedEquityFeed(feed)
    const isTokenizedProduct =
      (assetClass === "Equity" || assetClass === "Equities" || assetClass === "TokenizedEquities") &&
      feed.contractType !== "verifier" &&
      feed.docs?.productTypeCode === "primaryTokenizedPrice"
    // Sparse RDD records (for example wTBLLx) carry only the attribute type.
    // Keep them on the page until their product taxonomy is filled in.
    const isRegularHoursTokenized = feed.docs?.attributeType === "regular_hours_equity"

    isVisible = options.showRegularHoursOnly
      ? isRegularHoursOnlyFeed(feed)
      : is247TokenizedEquity || isTokenizedProduct || isRegularHoursTokenized
  } else if (isExtendedHours) {
    const proxy = feed.proxyAddress?.toLowerCase()
    isVisible = ALL_EXTENDED_HOURS_PROXY_ADDRESSES.has(proxy)
    if (isVisible && options.extendedHoursCategory) {
      isVisible = EXTENDED_HOURS_FEED_CATEGORIES[options.extendedHoursCategory].has(proxy)
    }
  } else if (isSvr2) {
    // SVR 2.0 feeds are created hidden in the RDD until the auction feed set is
    // published, and only belong on the SVR 2.0 searcher table.
    isVisible = isSvrFeed(feed) && isSvr2Feed(feed)
  } else if (isSvr) {
    // SVR 2.0 has its own searcher guide. Keep those feeds out of the Atlas and
    // Ethereum searcher tables; they only belong on the SVR 2.0 page and the
    // price feed address tables.
    isVisible = isSvrFeed(feed) && !isSvr2Feed(feed)
  } else {
    isVisible =
      !feed.docs?.porType &&
      feed.contractType !== "verifier" &&
      feed.docs?.productType !== "Proof of Reserve" &&
      feed.docs?.productType !== "NAVLink" &&
      feed.docs?.productType !== "SmartAUM" &&
      feed.docs?.productType !== "Rates" &&
      feed.docs?.productTypeCode !== "RefMacro" &&
      !feed.docs?.isMVR
  }

  if (!isVisible) return false

  // ===========================================================================
  // 4. Optional Filters (User Selection)
  // ===========================================================================
  if (dataFeedType === "streamsCrypto" && options.showOnlyDEXFeeds) {
    if (feed.docs?.feedType !== "Crypto-DEX") return false
  }

  if (isStreams && options.showOnlyDatalinkFeeds) {
    if (feed.docs?.feedType !== "Datalink") return false
  }

  if (dataFeedType === "streamsRwa") {
    if (options.streamCategoryFilter === "datalink" && feed.docs.feedType !== "Datalink") return false
    if (options.streamCategoryFilter === "equities" && feed.docs.feedType !== "Equities") return false
    if (options.streamCategoryFilter === "forex" && feed.docs.feedType !== "Forex") return false
    if (options.streamCategoryFilter === "futures" && feed.docs.feedType !== "Futures") return false

    const schemaVersion = getSchemaVersion(feed)
    if (options.rwaSchemaFilter === "v8" && schemaVersion !== "v8") return false
    if (options.rwaSchemaFilter === "v11" && schemaVersion !== "v11") return false
    if (options.rwaSchemaFilter === "v14" && schemaVersion !== "v14") return false
  }

  if (dataFeedType === "streamsCrypto" && options.cryptoSchemaFilter && options.cryptoSchemaFilter !== "all") {
    const schemaVersion = getSchemaVersion(feed)
    const feedType = feed.docs?.feedType
    if (options.cryptoSchemaFilter === "v2" && (schemaVersion !== "v2" || feedType !== "Crypto")) return false
    if (options.cryptoSchemaFilter === "v3" && (schemaVersion !== "v3" || feedType !== "Crypto")) return false
    if (options.cryptoSchemaFilter === "v3-dex" && (schemaVersion !== "v3" || feedType !== "Crypto-DEX")) return false
  }

  if (isSmartData && options.showOnlyMVRFeeds) {
    if (feed.docs?.isMVR !== true) return false
  }

  if (isTokenizedEquity && options.tokenizedEquityProvider) {
    const provider = options.tokenizedEquityProvider.toLowerCase()

    if (provider === "ondo") {
      const assetName = (feed.assetName || "").toLowerCase()
      const isOndoFeed = assetName.includes("ondo") && feed.docs?.productTypeCode === "primaryTokenizedPrice"
      if (!isOndoFeed) return false
    }

    if (provider === "robinhood") {
      if (feed.docs?.productTypeCode !== "primaryTokenizedPrice") return false

      const assetName = (feed.assetName || "").toLowerCase()
      const baseAsset = (feed.docs?.baseAsset || "").toUpperCase()
      const isRobinhoodFeed =
        feed.docs?.blockchainName === "Robinhood" ||
        baseAsset.startsWith("RH") ||
        assetName.includes("robinhood") ||
        (feed.name || "").toLowerCase().startsWith("robinhood ")

      if (!isRobinhoodFeed) return false
    }

    if (provider === "coinbase") {
      if (!isCoinbaseTokenizedEquityFeed(feed)) return false
    }

    if (provider === "xstocks") {
      if (!isXstocksTokenizedEquityFeed(feed)) return false
    }
  }

  return true
}

export function networkHasVisibleFeeds(
  network: any,
  dataFeedType: DataFeedType,
  ecosystem = "",
  options: FeedVisibilityOptions = {}
): boolean {
  return network?.metadata?.some((feed: any) => isFeedVisible(feed, dataFeedType, ecosystem, options)) ?? false
}

export function chainHasVisibleFeeds(
  chain: any,
  dataFeedType: DataFeedType,
  ecosystem = "",
  options: FeedVisibilityOptions = {}
): boolean {
  return (
    chain?.networks?.some((network: any) => networkHasVisibleFeeds(network, dataFeedType, ecosystem, options)) ?? false
  )
}
