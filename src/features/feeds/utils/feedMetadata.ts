import { resolveFeedCategory } from "~/db/feedCategories.js"
import type { ChainNetwork } from "~/features/data/chains.ts"
import type { TradingHoursFilterValue, TwentyFourSevenProduct } from "../types.ts"
import type { FeedCategoryData } from "../components/useBatchedFeedCategories.ts"
import { getFeedCategoryFromBatch, getNetworkIdentifier } from "../components/useBatchedFeedCategories.ts"
import { getStreamCategoryFromBatch } from "../components/useBatchedStreamCategories.ts"
import { StreamsNetworksData } from "../data/StreamsNetworksData.ts"
import { isFeedIdAddressedNetwork } from "./feedIdAddressedNetworks.ts"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FeedMetadata = any

/** Normalize category keys for comparison (e.g. "very high" → "veryhigh"). */
export function normalizeCategoryKey(value?: string | null): string | undefined {
  return value?.toLowerCase().replace(/\s+/g, "")
}

/** Normalize user search input and feed fields for substring matching. */
export function normalizeSearchText(value?: string | null): string {
  return (value ?? "").toLowerCase().replaceAll(" ", "")
}

/** Product-tier tokens in docs.schema that map to a report schema version. */
const SCHEMA_ALIASES: Record<string, string> = {
  Premium: "v3",
}

/**
 * Resolve RWA stream schema version from docs.schema or clicProductName suffix.
 * Shared by feed visibility, stream filters, and table rendering.
 */
export function getSchemaVersion(feed: FeedMetadata): string | undefined {
  const schema = feed.docs?.schema
  if (schema) return SCHEMA_ALIASES[schema] ?? schema

  const clicProductName = feed.docs?.clicProductName
  if (!clicProductName) return undefined

  const match = clicProductName.match(/-0(\d{2})$/)
  if (!match) return undefined

  if (match[1] === "02") return "v2"
  if (match[1] === "03") return "v3"
  if (match[1] === "04" || match[1] === "08") return "v8"
  if (match[1] === "09") return "v9"
  if (match[1] === "11") return "v11"
  if (match[1] === "14") return "v14"

  return undefined
}

export function getFeedContractAddress(network: ChainNetwork, metadata: FeedMetadata): string | undefined {
  if (isFeedIdAddressedNetwork(network.name)) return metadata.proxyAddress ?? undefined
  return metadata.contractAddress ?? metadata.proxyAddress ?? undefined
}

/** Attach Supabase/RDD-derived finalCategory used for risk icons and category filters. */
export function enrichFeedWithCategory(
  metadata: FeedMetadata,
  network: ChainNetwork,
  batchedCategoryData: Map<string, FeedCategoryData>
): FeedMetadata {
  const isStream = metadata.contractType === "verifier" && metadata.feedId

  if (isStream) {
    const batchFinal =
      batchedCategoryData?.size && metadata.feedId
        ? getStreamCategoryFromBatch(batchedCategoryData, metadata.feedId).final
        : null

    const finalCategory = resolveFeedCategory(batchFinal, metadata.docs?.shutdownDate, metadata.feedCategory)
    return { ...metadata, finalCategory }
  }

  const contractAddress = getFeedContractAddress(network, metadata)
  const networkIdentifier = getNetworkIdentifier(network)

  const batchFinal =
    contractAddress && batchedCategoryData?.size
      ? getFeedCategoryFromBatch(batchedCategoryData, contractAddress, networkIdentifier).final
      : null

  // Feed-ID-addressed networks (Aptos/Stellar) are not in Supabase yet, so fall
  // back to the RDD feedCategory for any category, not just "new"/"custom".
  const finalCategory = resolveFeedCategory(
    batchFinal,
    metadata.docs?.shutdownDate,
    metadata.feedCategory,
    isFeedIdAddressedNetwork(network.name)
  )

  return { ...metadata, finalCategory }
}

function matchesTradingHours(metadata: FeedMetadata, tradingHoursFilter: TradingHoursFilterValue): boolean {
  if (tradingHoursFilter === "all") return true

  const assetSubClass = metadata.docs?.assetSubClass
  const clicProductName = metadata.docs?.clicProductName || ""

  const isRegularHours =
    assetSubClass === "Regular Hours" ||
    (clicProductName.includes("RegularHours") &&
      !clicProductName.includes("ExtendedHours") &&
      !clicProductName.includes("OvernightHours"))
  const isExtendedHours = assetSubClass === "Extended Hours" || clicProductName.includes("ExtendedHours")
  const isOvernightHours = assetSubClass === "Overnight Hours" || clicProductName.includes("OvernightHours")

  if (tradingHoursFilter === "regular") return isRegularHours
  if (tradingHoursFilter === "extended") return isExtendedHours
  if (tradingHoursFilter === "overnight") return isOvernightHours

  return true
}

/** 24/5 US Equities session feeds (Regular, Extended, Overnight). Identified by RDD session metadata. */
export function isV1124x5SessionFeed(metadata: FeedMetadata): boolean {
  const assetSubClass = metadata.docs?.assetSubClass
  if (assetSubClass === "Regular Hours" || assetSubClass === "Extended Hours" || assetSubClass === "Overnight Hours") {
    return true
  }

  const marketHours = metadata.docs?.marketHours
  if (typeof marketHours === "string" && marketHours.startsWith("US Equities")) {
    return true
  }

  const attributeType = metadata.docs?.attributeType
  if (
    typeof attributeType === "string" &&
    (attributeType.includes("RegularHours") ||
      attributeType.includes("ExtendedHours") ||
      attributeType.includes("OvernightHours"))
  ) {
    return true
  }

  const clicProductName = metadata.docs?.clicProductName || ""
  return (
    clicProductName.includes("RegularHours") ||
    clicProductName.includes("ExtendedHours") ||
    clicProductName.includes("OvernightHours")
  )
}

/** v11 streams with US 24/5 session coverage (Regular, Extended, or Overnight hours). */
export function is24x5StreamFeed(metadata: FeedMetadata): boolean {
  // Index streams publish during regular US hours but are a separate product
  // family with their own table, so keep them out of the 24/5 family tables.
  if (isIndexStreamFeed(metadata)) return false
  return getSchemaVersion(metadata) === "v11" && isV1124x5SessionFeed(metadata)
}

/** 24/5 stream filter used by FeedList and feed tables. */
export function matches24x5StreamFilter(
  metadata: FeedMetadata,
  show24x5Feeds: boolean | undefined,
  tradingHoursFilter: TradingHoursFilterValue | undefined
): boolean {
  if (!show24x5Feeds) return true

  if (!is24x5StreamFeed(metadata)) return false

  return matchesTradingHours(metadata, tradingHoursFilter ?? "all")
}

/** APAC exchange market-hours tags as they appear in the RDD `docs.marketHours` field. */
const APAC_MARKET_HOURS_TAGS = new Set(["Tokyo", "Seoul", "Taiwan", "Taipei", "Shanghai", "Shenzhen", "HK"])

export function isApacEquitiesStreamFeed(metadata: FeedMetadata): boolean {
  const feedType = metadata.feedType || metadata.docs?.feedType
  if (feedType !== "Equities") return false

  const marketHours = metadata.docs?.marketHours
  return typeof marketHours === "string" && APAC_MARKET_HOURS_TAGS.has(marketHours)
}

/** APAC equities stream filter used by FeedList and feed tables. */
export function matchesApacEquitiesStreamFilter(
  metadata: FeedMetadata,
  showApacEquitiesFeeds: boolean | undefined
): boolean {
  if (!showApacEquitiesFeeds) return true
  return isApacEquitiesStreamFeed(metadata)
}

/** Regional group used to split the index tables across the US and APAC equity pages. */
export type IndexStreamRegion = "us" | "apac"

/** Index streams (US500, US100, US30, 225.JP, KR200.KR) are tagged with RDD `assetSubClass` "Index". */
export function isIndexStreamFeed(metadata: FeedMetadata): boolean {
  return metadata.docs?.assetSubClass === "Index"
}

/**
 * Regional group for an index stream, derived from its exchange market hours.
 * APAC index streams track Tokyo or Seoul; US index streams use US equity hours.
 */
export function getIndexStreamRegion(metadata: FeedMetadata): IndexStreamRegion | undefined {
  if (!isIndexStreamFeed(metadata)) return undefined
  return isApacEquitiesStreamFeed(metadata) ? "apac" : "us"
}

/** Index stream filter used by the dedicated Indices tables on the equity pages. */
export function matchesIndexStreamFilter(
  metadata: FeedMetadata,
  showIndexStreams: boolean | undefined,
  region?: IndexStreamRegion
): boolean {
  if (!showIndexStreams) return true
  if (!isIndexStreamFeed(metadata)) return false
  if (!region) return true
  return getIndexStreamRegion(metadata) === region
}

/**
 * 24/7 US Equities streams are the equity members of the RDD `247` family.
 * The family spans schemas: the live public streams are v2 `247` (TWAP), and
 * the fast/slow-price product is v11 `247CustomPrice`. Both belong on the
 * dedicated 24/7 page, so do not require a schema version here.
 */
export function is247USEquitiesStream(metadata: FeedMetadata): boolean {
  const attributeType = metadata.docs?.attributeType
  if (typeof attributeType !== "string" || !/^247/i.test(attributeType)) return false

  const assetClass = metadata.docs?.assetClass
  return assetClass === "Equities" || assetClass === "Equity"
}

/** Match one 24/7 product line by RDD attribute type. */
export function is247Product(metadata: FeedMetadata, product: TwentyFourSevenProduct): boolean {
  const attributeType = metadata.docs?.attributeType
  if (typeof attributeType !== "string") return false

  if (product === "twap") return /^247(-twap)?$/i.test(attributeType)
  if (product === "perps") return /^247perps/i.test(attributeType)
  return /^247(customprice|smoothed)/i.test(attributeType)
}

/** 24/7 US Equities stream filter used by the dedicated 24/7 page. */
export function matches247USEquitiesStreamFilter(
  metadata: FeedMetadata,
  show247USEquities: boolean | undefined,
  product?: TwentyFourSevenProduct
): boolean {
  if (!show247USEquities) return true
  if (!is247USEquitiesStream(metadata)) return false
  if (!product) return true

  return is247Product(metadata, product)
}

/**
 * 24/7 Tokenized Equity Data Feeds are the onchain Oracle Price feeds derived
 * from 24/7 US Equities streams. They are non-verifier feeds and carry a 24/7
 * attribute type (currently `247CustomPrice` / `247Smoothed`).
 */
export function is247TokenizedEquityFeed(metadata: FeedMetadata): boolean {
  if (metadata.contractType === "verifier") return false

  const attributeType = metadata.docs?.attributeType
  return typeof attributeType === "string" && /^247(customprice|smoothed)/i.test(attributeType)
}

/**
 * Tokenized equity feeds that publish during the regular US trading session only.
 *
 * Derived from RDD metadata rather than a hand-maintained list: regular-hours
 * feeds report `marketHours` "NYSE" (or "US Equities Regular"), while 24/5
 * feeds report "us_equities_24/5". Sparse RDD records such as wTBLLx carry the
 * explicit `regular_hours_equity` attribute type instead of the full taxonomy.
 */
export function isRegularHoursOnlyFeed(metadata: FeedMetadata): boolean {
  if (metadata.contractType === "verifier") return false

  const docs = metadata.docs ?? {}
  const isTokenizedProduct =
    docs.productTypeCode === "primaryTokenizedPrice" || docs.attributeType === "regular_hours_equity"
  if (!isTokenizedProduct) return false

  return docs.marketHours === "NYSE" || docs.marketHours === "US Equities Regular"
}

/** 24/7 Tokenized Equity feed filter used by the dedicated 24/7 page. */
export function matches247TokenizedEquityFeedFilter(
  metadata: FeedMetadata,
  show247TokenizedEquity: boolean | undefined
): boolean {
  if (!show247TokenizedEquity) return true
  return is247TokenizedEquityFeed(metadata)
}

/** Futures streams use the v14 schema. */
export function isFuturesStreamFeed(metadata: FeedMetadata): boolean {
  return getSchemaVersion(metadata) === "v14"
}

/** Futures stream filter used by FeedList and feed tables. */
export function matchesFuturesStreamFilter(metadata: FeedMetadata, showFuturesFeeds: boolean | undefined): boolean {
  if (!showFuturesFeeds) return true
  return isFuturesStreamFeed(metadata)
}

/**
 * Futures generic feeds don't carry an explicit cut field in the RDD, so the
 * front/second/third cut is derived from the base asset naming that data ops
 * uses today: the second feed is "NY USOIL 2" (`future-USOIL2`), and a third
 * feed would carry a `3` suffix. The front feed has no numeric suffix.
 *
 * This is deliberately best-effort. If the RDD ever publishes `docs.feedCut`,
 * that value wins. Feed paths are not used because the front UK Oil feed path
 * contains a "-2-" that does not refer to the cut.
 */
export function getFuturesFeedCutLabel(metadata: FeedMetadata): "Front" | "Second" | "Third" {
  const explicit = typeof metadata.docs?.feedCut === "string" ? metadata.docs.feedCut.toLowerCase() : ""
  if (["front", "first", "1"].includes(explicit)) return "Front"
  if (["second", "2"].includes(explicit)) return "Second"
  if (["third", "3"].includes(explicit)) return "Third"

  for (const candidate of [metadata.docs?.baseAssetEntityId, metadata.docs?.baseAsset]) {
    if (typeof candidate !== "string" || !candidate) continue
    const normalized = candidate.toUpperCase().replace(/[^A-Z0-9]/g, "")
    if (normalized.endsWith("3")) return "Third"
    if (normalized.endsWith("2")) return "Second"
    return "Front"
  }

  return "Front"
}

/** Doc links for marketStatus and trading hours, resolved per feed in the stream table schema expander. */
export function getMarketStatusDocLink(
  metadata: FeedMetadata,
  schemaKey: string
): { label: string; href: string } | undefined {
  if (schemaKey === "v8") {
    return { label: "Status values", href: "/data-streams/reference/report-schema-v8#market-status-values" }
  }

  if (schemaKey === "v10") {
    return { label: "Market hours", href: "/data-streams/market-hours" }
  }

  if (schemaKey === "v11") {
    if (isApacEquitiesStreamFeed(metadata)) {
      return { label: "Status values", href: "/data-streams/reference/report-schema-v11#standard-hours-feeds" }
    }
    if (is247USEquitiesStream(metadata)) {
      return { label: "Market status", href: "/data-streams/rwa-streams/24-7-us-equities#market-status" }
    }
    if (isV1124x5SessionFeed(metadata)) {
      return { label: "Status values", href: "/data-streams/reference/report-schema-v11#24-5-us-equities-feeds" }
    }
    return { label: "Status values", href: "/data-streams/reference/report-schema-v11#market-status-values" }
  }

  if (schemaKey === "v14") {
    return { label: "Status values", href: "/data-streams/reference/report-schema-v14#market-status-values" }
  }

  return undefined
}

export function getTradingHoursDocLink(
  metadata: FeedMetadata,
  schemaKey: string
): { label: string; href: string } | undefined {
  if (schemaKey !== "v8" && schemaKey !== "v11" && schemaKey !== "v10" && schemaKey !== "v14") return undefined

  if (isApacEquitiesStreamFeed(metadata)) {
    return { label: "Trading hours", href: "/data-streams/market-hours#apac-equities" }
  }

  if (is247USEquitiesStream(metadata)) {
    return { label: "Trading hours", href: "/data-streams/market-hours#24-7-us-equities" }
  }

  if (schemaKey === "v11" && isV1124x5SessionFeed(metadata)) {
    return { label: "Trading hours", href: "/data-streams/market-hours#rwa-market-hours" }
  }

  if (schemaKey === "v14") {
    return { label: "Trading hours", href: "/data-streams/rwa-streams/futures#trading-hours" }
  }

  return { label: "Trading hours", href: "/data-streams/market-hours" }
}

/** Canonical asset type label for filtering (matches the "Asset type" column in tables). */
export function getFeedAssetType(metadata: FeedMetadata): string | undefined {
  const raw = metadata.feedType || metadata.docs?.feedType || metadata.docs?.assetClass
  if (!raw || typeof raw !== "string") return undefined

  if (raw.toLowerCase() === "crypto") return "Crypto"

  return raw.trim()
}

/** Category chip filter for SmartData product types vs asset-type feeds. */
export function matchesSelectedFeedCategories(
  metadata: FeedMetadata,
  selectedFeedCategories: string[],
  isSmartData: boolean
): boolean {
  if (isSmartData) {
    if (selectedFeedCategories.includes("MVR") && metadata.docs?.isMVR) return true

    return (
      selectedFeedCategories.length === 0 ||
      (metadata.docs?.productType && selectedFeedCategories.includes(metadata.docs.productType)) ||
      (metadata.docs?.assetClass && selectedFeedCategories.includes(metadata.docs.assetClass))
    )
  }

  if (selectedFeedCategories.length === 0) return true

  const assetType = getFeedAssetType(metadata)
  return assetType !== undefined && selectedFeedCategories.includes(assetType)
}

export type FeedSearchVariant = "mainnet" | "testnet"

/** Search box filter shared by mainnet and testnet tables. */
export function matchesFeedSearch(metadata: FeedMetadata, searchValue: string, variant: FeedSearchVariant): boolean {
  if (!searchValue) return true

  const query = normalizeSearchText(searchValue)
  const fields = [metadata.name, metadata.proxyAddress, metadata.assetName, metadata.feedType, metadata.feedId]

  if (variant === "mainnet") {
    fields.push(
      metadata.secondaryProxyAddress,
      metadata.docs?.porType,
      metadata.docs?.porAuditor,
      metadata.docs?.porSource
    )
  }

  return fields.some((field) => normalizeSearchText(field).includes(query))
}

/** Whether streams verifier address data exists for each environment. */
export function getStreamsVerifierEnvironmentAvailability(): { mainnet: boolean; testnet: boolean } {
  return {
    mainnet: StreamsNetworksData.some((network) => Boolean(network.mainnet)),
    testnet: StreamsNetworksData.some((network) => Boolean(network.testnet)),
  }
}

export function mergeStreamEnvironmentAvailability(feedAvailability: { mainnet: boolean; testnet: boolean }): {
  mainnet: boolean
  testnet: boolean
} {
  const verifierAvailability = getStreamsVerifierEnvironmentAvailability()

  return {
    mainnet: feedAvailability.mainnet || verifierAvailability.mainnet,
    testnet: feedAvailability.testnet || verifierAvailability.testnet,
  }
}

/** Extract the TWAP window length (in seconds) from stream metadata, if present. */
export function getTwapWindowSeconds(metadata: FeedMetadata): number | undefined {
  const clicProductName = metadata.docs?.clicProductName
  if (typeof clicProductName === "string") {
    const match = clicProductName.match(/-TWAP-(\d+)s-/i)
    if (match) {
      const seconds = Number.parseInt(match[1], 10)
      if (!Number.isNaN(seconds)) return seconds
    }
  }

  const name = metadata.name || metadata.docs?.clicProductName
  if (typeof name === "string") {
    const match = name.match(/-TWAP-(\d+)s/i)
    if (match) {
      const seconds = Number.parseInt(match[1], 10)
      if (!Number.isNaN(seconds)) return seconds
    }
  }

  return undefined
}
