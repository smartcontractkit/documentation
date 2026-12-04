import bundledChangelog from "../../public/changelog.json" with { type: "json" }
import {
  buildChangelogItems,
  getBundledProductChangelogData,
  mapProductChangelogData,
  validateChangelogData,
  validateProductChangelogData,
} from "../components/ChangelogSnippet/changelogJson.ts"
import type { ChangelogJsonData } from "../components/ChangelogSnippet/changelogJson.ts"
import { buildChangelogFeedItems } from "../components/ChangelogSnippet/feedBuilder.ts"

const data = bundledChangelog as ChangelogJsonData
const productData = getBundledProductChangelogData()
const errors = [...validateChangelogData(data), ...validateProductChangelogData(productData)]

if (errors.length > 0) {
  console.error("Changelog validation failed:")
  for (const error of errors.slice(0, 50)) console.error(`- ${error}`)
  process.exit(1)
}

const items = buildChangelogItems(data, productData)
const seen = new Set<string>()
const duplicateSlugs = new Set(items.map((item) => item.slug).filter((slug) => seen.has(slug) || !seen.add(slug)))

if (duplicateSlugs.size > 0) {
  console.error(`Changelog validation failed: duplicate slugs ${[...duplicateSlugs].join(", ")}`)
  process.exit(1)
}

// Also verify that the latest and full feeds can be rendered from this data.
buildChangelogFeedItems(items.slice(0, 50))
buildChangelogFeedItems(items)

const productCount = mapProductChangelogData(productData).length
console.log(
  `Changelog OK: ${items.length} entries (${productCount} from product repositories), ${seen.size} unique slugs, feeds rendered`
)
