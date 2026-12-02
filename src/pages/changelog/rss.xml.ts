import rss from "@astrojs/rss"
import type { APIContext } from "astro"
import type { ChangelogItem } from "~/components/ChangelogSnippet/types.ts"
import {
  buildFeedCategories,
  extractDeprecationDate,
  extractListItems,
  toFeedTitle,
} from "~/components/ChangelogSnippet/feedMetadata.ts"
import { toFeedDescription } from "~/components/ChangelogSnippet/feedDescription.ts"
import { getChangelogItems } from "~/components/ChangelogSnippet/changelogJson.ts"

const FEED_ITEM_LIMIT = 50

// Build the feed at request time so new changelog entries appear without a full site rebuild.
export const prerender = false

export async function GET(context: APIContext) {
  let logs: ChangelogItem[] = []

  try {
    logs = await getChangelogItems()
  } catch (error) {
    console.error("Failed to load the changelog data for the RSS feed", error)
    return new Response("Changelog feed temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" },
    })
  }

  const latest = logs.slice(0, FEED_ITEM_LIMIT)

  const items = latest.map((log) => {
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

  const lastBuildDate = latest[0]?.["date-of-release"]
    ? new Date(latest[0]["date-of-release"]).toUTCString()
    : new Date().toUTCString()

  const response = await rss({
    title: "Chainlink Documentation Changelog",
    description: "Updates, releases, and deprecations across Chainlink products and networks.",
    site: context.site ?? "https://docs.chain.link",
    trailingSlash: false,
    customData: `<language>en-us</language><lastBuildDate>${lastBuildDate}</lastBuildDate><ttl>60</ttl>`,
    items,
  })

  response.headers.set("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300")
  response.headers.set("Access-Control-Allow-Origin", "*")
  return response
}
