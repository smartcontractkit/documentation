import bundledChangelog from "../../public/changelog.json" with { type: "json" }
import { mapChangelogData, validateChangelogData } from "../components/ChangelogSnippet/changelogJson.ts"
import type { ChangelogJsonData } from "../components/ChangelogSnippet/changelogJson.ts"
import { buildChangelogFeedItems } from "../components/ChangelogSnippet/feedBuilder.ts"

const data = bundledChangelog as ChangelogJsonData
const errors = validateChangelogData(data)

if (errors.length > 0) {
  console.error("Changelog validation failed:")
  for (const error of errors.slice(0, 50)) console.error(`- ${error}`)
  process.exit(1)
}

const items = mapChangelogData(data)
const slugs = new Set(items.map((item) => item.slug))

if (slugs.size !== items.length) {
  console.error(`Changelog validation failed: ${items.length} entries but ${slugs.size} unique slugs`)
  process.exit(1)
}

// Also verify that the latest and full feeds can be rendered from this data.
buildChangelogFeedItems(items.slice(0, 50))
buildChangelogFeedItems(items)

console.log(`Changelog OK: ${items.length} entries, ${slugs.size} unique slugs, feeds rendered`)
