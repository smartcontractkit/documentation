import rss from "@astrojs/rss"
import type { APIContext } from "astro"
import type { ChangelogItem } from "~/components/ChangelogSnippet/types.ts"
import { getLatestChangelogItems } from "~/components/ChangelogSnippet/changelogJson.ts"
import { buildChangelogFeedItems } from "~/components/ChangelogSnippet/feedBuilder.ts"

const FEED_ITEM_LIMIT = 50

// Build the feed at request time so new changelog entries appear without a full site rebuild.
export const prerender = false

export async function GET(context: APIContext) {
  let logs: ChangelogItem[] = []

  try {
    logs = await getLatestChangelogItems(FEED_ITEM_LIMIT)
  } catch (error) {
    console.error("Failed to load the changelog data for the RSS feed", error)
    return new Response("Changelog feed temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300" },
    })
  }

  const items = buildChangelogFeedItems(logs)

  const lastBuildDate = logs[0]?.["date-of-release"]
    ? new Date(logs[0]["date-of-release"]).toUTCString()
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
