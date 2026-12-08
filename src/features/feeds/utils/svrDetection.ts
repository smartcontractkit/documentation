import type { DataFeedType } from "../types.ts"
import { type FeedVisibilityOptions, isFeedVisible } from "./feedVisibility.ts"
import { isSvrFeed } from "./svrTypes.ts"

export {
  DEFAULT_SVR_LABEL,
  getSvrBadgeLabel,
  getSvrDisplayName,
  getSvrLabels,
  getSvrType,
  getSvrTypeDocLink,
  getSvrTypesOnNetwork,
  isBetaSvrType,
  isSvr2Feed,
  isSvrFeed,
  SVR_2_LABEL,
} from "./svrTypes.ts"

export function networkHasSvrFeeds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  network: any,
  dataFeedType: DataFeedType,
  ecosystem = "",
  options: FeedVisibilityOptions = {}
): boolean {
  return (
    network?.metadata?.some(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (feed: any) => isSvrFeed(feed) && isFeedVisible(feed, dataFeedType, ecosystem, options)
    ) ?? false
  )
}

export function chainHasSvrFeeds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chain: any,
  dataFeedType: DataFeedType,
  ecosystem = "",
  options: FeedVisibilityOptions = {}
): boolean {
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    chain?.networks?.some((network: any) => networkHasSvrFeeds(network, dataFeedType, ecosystem, options)) ?? false
  )
}
