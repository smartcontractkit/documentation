import type { ChainNetwork } from "~/features/data/chains.ts"
import type {
  SchemaFilterValue,
  StreamsRwaFeedTypeValue,
  TradingHoursFilterValue,
  TwentyFourSevenFilterValue,
  TwentyFourSevenProduct,
} from "../types.ts"
import { getFeedTypeFlags } from "../types.ts"
import { matches247StreamFilter } from "./twentyFourSeven.ts"
import { matchesFuturesCutFilter, type FuturesCutFilterValue } from "./futuresCut.ts"
import {
  enrichFeedWithCategory,
  matches24x5StreamFilter,
  matches247TokenizedEquityFeedFilter,
  matches247USEquitiesStreamFilter,
  matchesApacEquitiesStreamFilter,
  matchesFeedSearch,
  matchesFuturesStreamFilter,
  matchesIndexStreamFilter,
  matchesSelectedFeedCategories,
  type FeedSearchVariant,
  type IndexStreamRegion,
} from "./feedMetadata.ts"
import { isFeedVisible, type FeedVisibilityOptions } from "./feedVisibility.ts"
import { isSvrFeed } from "./svrTypes.ts"
import type { FeedCategoryData } from "../components/useBatchedFeedCategories.ts"

export interface FeedTableFilterParams {
  network: ChainNetwork
  batchedCategoryData: Map<string, FeedCategoryData>
  dataFeedType: string
  ecosystem: string
  selectedFeedCategories: string[]
  searchValue: string
  searchVariant: FeedSearchVariant
  showOnlySVR?: boolean
  visibilityOptions?: FeedVisibilityOptions
  show24x5Feeds?: boolean
  show247Streams?: boolean
  show247USEquities?: boolean
  show247TokenizedEquity?: boolean
  twentyFourSevenFilter?: TwentyFourSevenFilterValue
  twentyFourSevenProduct?: TwentyFourSevenProduct
  showApacEquitiesFeeds?: boolean
  showFuturesFeeds?: boolean
  showIndexStreams?: boolean
  indexRegion?: IndexStreamRegion
  tradingHoursFilter?: TradingHoursFilterValue
  streamCategoryFilter?: StreamsRwaFeedTypeValue
  rwaSchemaFilter?: SchemaFilterValue
  futuresCutFilter?: FuturesCutFilterValue
}

/** Shared mainnet/testnet row pipeline: enrich → visibility → UI filters → search. */
export function filterFeedTableRows({
  network,
  batchedCategoryData,
  dataFeedType,
  ecosystem,
  selectedFeedCategories,
  searchValue,
  searchVariant,
  showOnlySVR = false,
  visibilityOptions = {},
  show24x5Feeds,
  show247Streams,
  show247USEquities,
  show247TokenizedEquity,
  twentyFourSevenFilter,
  twentyFourSevenProduct,
  showApacEquitiesFeeds,
  showFuturesFeeds,
  showIndexStreams,
  indexRegion,
  tradingHoursFilter,
  futuresCutFilter,
}: FeedTableFilterParams) {
  const { isSmartData } = getFeedTypeFlags(dataFeedType, searchVariant)

  const enrichedMetadata = (network.metadata ?? []).map((metadata) =>
    enrichFeedWithCategory(metadata, network, batchedCategoryData)
  )

  return (
    enrichedMetadata
      .sort((a, b) => (a.name.toUpperCase() < b.name.toUpperCase() ? -1 : 1))
      .filter((metadata) => {
        if (showOnlySVR && !isSvrFeed(metadata)) return false
        return isFeedVisible(metadata, dataFeedType as never, ecosystem, visibilityOptions)
      })
      .filter((metadata) => matches24x5StreamFilter(metadata, show24x5Feeds, tradingHoursFilter))
      // The dedicated 24/7 US Equities page owns this family; the generic 24/7
      // TWAP / Perpetual Markets filter deliberately excludes it.
      .filter((metadata) => matches247USEquitiesStreamFilter(metadata, show247USEquities, twentyFourSevenProduct))
      .filter((metadata) => matches247TokenizedEquityFeedFilter(metadata, show247TokenizedEquity))
      .filter(
        (metadata) => show247USEquities || matches247StreamFilter(metadata, show247Streams, twentyFourSevenFilter)
      )
      .filter((metadata) => matchesApacEquitiesStreamFilter(metadata, showApacEquitiesFeeds))
      .filter((metadata) => matchesFuturesStreamFilter(metadata, showFuturesFeeds))
      .filter((metadata) => matchesFuturesCutFilter(metadata, futuresCutFilter))
      .filter((metadata) => matchesIndexStreamFilter(metadata, showIndexStreams, indexRegion))
      .filter((metadata) => matchesSelectedFeedCategories(metadata, selectedFeedCategories, isSmartData))
      .filter((metadata) => matchesFeedSearch(metadata, searchValue, searchVariant))
  )
}
