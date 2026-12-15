/**
 * Shared feed page types and helpers.
 *
 * Import from here instead of FeedList.tsx to avoid circular dependencies
 * between UI components and visibility/filter utilities.
 */

export type DataFeedType =
  | "default"
  | "smartdata"
  | "rates"
  | "usGovernmentMacroeconomicData"
  | "tokenizedEquity"
  | "extendedHours"
  | "svr"
  | "svrAtlas"
  | "svr2"
  | "streamsSvr2"
  | "streamsCrypto"
  | "streamsRwa"
  | "streamsNav"
  | "streamsExRate"
  | "streamsBacked"

export type SchemaFilterValue = "all" | "v2" | "v3" | "v3-dex" | "v8" | "v11" | "v14"
export type StreamsRwaFeedTypeValue = "all" | "datalink" | "equities" | "forex" | "futures"
export type TradingHoursFilterValue = "all" | "regular" | "extended" | "overnight"
/** Top-level availability filter: 24/5 session streams vs 24/7 streams. */
export type MarketHoursFilterValue = "all" | "24x5" | "24x7"
/** 24/7 sub-products, keyed by RDD attribute type. "smoothed" is a Data Feeds product, not a stream. */
export type TwentyFourSevenCategory = "twap" | "perps" | "smoothed"
export type TwentyFourSevenFilterValue = "all" | "twap" | "perps"
/** 24/7 product lines shown as separate sections on asset guides. */
export type TwentyFourSevenProduct = "twap" | "perps" | "lending"

/** Flags derived from the active feed page type. Used by tables and FeedList. */
export interface FeedTypeFlags {
  isStreams: boolean
  isSmartData: boolean
  isRates: boolean
  isUSGovernmentMacroeconomicData: boolean
  isSvr: boolean
  isSvr2: boolean
  /** Standard price feeds table (excludes streams/smartdata/macro/svr; testnet also excludes rates). */
  isDefaultTable: boolean
}

export function getFeedTypeFlags(dataFeedType: string, environment: "mainnet" | "testnet" = "mainnet"): FeedTypeFlags {
  const isStreams =
    dataFeedType === "streamsCrypto" ||
    dataFeedType === "streamsSvr2" ||
    dataFeedType === "streamsRwa" ||
    dataFeedType === "streamsNav" ||
    dataFeedType === "streamsExRate" ||
    dataFeedType === "streamsBacked"
  const isSmartData = dataFeedType === "smartdata"
  const isRates = dataFeedType === "rates"
  const isUSGovernmentMacroeconomicData = dataFeedType === "usGovernmentMacroeconomicData"
  const isSvr = dataFeedType === "svr" || dataFeedType === "svrAtlas"
  const isSvr2 = dataFeedType === "svr2"

  const isDefaultTable =
    environment === "testnet"
      ? !isSmartData && !isRates && !isStreams && !isUSGovernmentMacroeconomicData
      : !isStreams && !isSmartData && !isUSGovernmentMacroeconomicData

  return { isStreams, isSmartData, isRates, isUSGovernmentMacroeconomicData, isSvr, isSvr2, isDefaultTable }
}
