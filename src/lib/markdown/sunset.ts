import { getSunsetReplacement } from "../../config/sunset.js"

/** Shared by individual Markdown pages, product indexes, and full documentation bundles. */
export function renderSunsetNotice(docsPath: string, page?: { title: string; sourceUrl: string }): string | null {
  const product = getSunsetReplacement(docsPath)
  if (!product) return null
  return [
    `# ${page?.title ?? product.name} — Deprecated`,
    ...(page ? [`Source: ${page.sourceUrl}`] : []),
    "",
    `${product.name} is deprecated.${product.replacement ? ` Use ${product.replacement} instead.` : ""}`,
    "",
    ...(product.status ? [product.status, ""] : []),
    `${product.replacement ? "For new development, use the replacement documentation. " : ""}Do not use the deprecated product's APIs, code examples, or setup instructions.`,
    "",
    `- [${product.docsLabel}](https://docs.chain.link/${product.docsPath}.md)`,
    ...(product.additionalReplacements ?? []).map(
      (replacement) => `- [${replacement.docsLabel}](https://docs.chain.link/${replacement.docsPath}.md)`
    ),
    ...(product.replacement && product.indexPath
      ? [`- [${product.replacement} documentation index](https://docs.chain.link/${product.indexPath})`]
      : []),
    "",
  ].join("\n")
}
