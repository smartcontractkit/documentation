import { toFeedDescription } from "./feedDescription.ts"
import { buildFeedCategories, extractDeprecationDate, extractListItems, toFeedTitle } from "./feedMetadata.ts"
import type { ChangelogItem } from "./types.ts"

/** Builds the shared RSS item shape for the latest and full-archive feeds. */
export function buildChangelogFeedItems(items: ChangelogItem[]) {
  return items.map((log) => {
    const description = toFeedDescription(log["text-description"] ?? "")
    const listItems = extractListItems(description)
    const deprecationDate = extractDeprecationDate(log["text-description"] ?? "")
    const categories = buildFeedCategories(log, listItems, deprecationDate)

    return {
      title: toFeedTitle(log.name, listItems),
      link: `/changelog/${log.slug}`,
      pubDate: new Date(log["date-of-release"]),
      description,
      categories,
    }
  })
}
