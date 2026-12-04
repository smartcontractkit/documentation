import rss from "@astrojs/rss"
import type { APIContext } from "astro"
import { getBundledChangelogItems } from "~/components/ChangelogSnippet/changelogJson.ts"
import { buildChangelogFeedItems } from "~/components/ChangelogSnippet/feedBuilder.ts"

const FEED_ITEM_LIMIT = 50

export async function GET(context: APIContext) {
  const latest = getBundledChangelogItems().slice(0, FEED_ITEM_LIMIT)
  const items = buildChangelogFeedItems(latest)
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

  response.headers.set("Cache-Control", "public, max-age=0, must-revalidate")
  response.headers.set("Access-Control-Allow-Origin", "*")
  return response
}
