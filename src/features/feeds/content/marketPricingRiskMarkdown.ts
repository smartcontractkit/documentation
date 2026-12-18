import type { MarketPricingRiskProduct } from "./marketPricingRiskTerms.ts"
import { getMarketPricingRiskTerms } from "./marketPricingRiskTerms.ts"
import { getCategoryListItems, getMarketPricingRiskTiers } from "./marketPricingRiskTiers.ts"

/**
 * The markdown variant of MarketPricingRiskTiers.astro, built from the same content modules.
 * The source strings already use inline markdown links, so they pass through unchanged.
 */
export function marketPricingRiskMarkdown(product: MarketPricingRiskProduct = "feeds"): string {
  const terms = getMarketPricingRiskTerms(product)
  const categoriesAnchor = product === "streams" ? "data-stream-categories" : "data-feed-categories"
  const lines: string[] = [
    `## ${terms.categoriesHeading}`,
    terms.categoriesIntro,
    terms.categoriesListIntro,
    getCategoryListItems(terms)
      .map((item) => `- [${item.icon} ${item.label}](${item.href})`)
      .join("\n"),
    terms.categoriesUnratedNote,
    "## Market pricing risk by category",
    terms.sectionIntro
      .replace("#data-feed-categories", `#${categoriesAnchor}`)
      .replace("#data-stream-categories", `#${categoriesAnchor}`),
  ]
  for (const tier of getMarketPricingRiskTiers(terms)) {
    lines.push(`### ${tier.icon} ${tier.title}`, ...tier.leadParagraphs)
    if (tier.bullets?.length) lines.push(tier.bullets.map((bullet) => `- ${bullet}`).join("\n"))
    lines.push(...tier.closingParagraphs)
  }
  return lines.join("\n\n")
}
