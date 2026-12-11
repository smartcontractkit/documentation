import rss from "@astrojs/rss"
import type { APIContext } from "astro"
import { getBundledChangelogItems } from "~/components/ChangelogSnippet/changelogJson.ts"
import { buildChangelogFeedItems } from "~/components/ChangelogSnippet/feedBuilder.ts"

// Static archive feed: all entries, rebuilt with the docs.
export async function GET(context: APIContext) {
  const logs = getBundledChangelogItems()
  const lastBuildDate = logs[0]?.["date-of-release"]
    ? new Date(logs[0]["date-of-release"]).toUTCString()
    : new Date().toUTCString()

  const response = await rss({
    title: "Chainlink Documentation Changelog (Full Archive)",
    description: "The complete history of Chainlink documentation changelog entries.",
    site: context.site ?? "https://docs.chain.link",
    trailingSlash: false,
    customData: `<language>en-us</language><lastBuildDate>${lastBuildDate}</lastBuildDate><ttl>1440</ttl>`,
    items: buildChangelogFeedItems(logs),
  })

  response.headers.set("Cache-Control", "public, max-age=0, must-revalidate")
  response.headers.set("Access-Control-Allow-Origin", "*")
  return response
}
