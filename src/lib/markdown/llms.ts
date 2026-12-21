import { transformPageBodyToMarkdown } from "./buildMarkdownArtifact.js"
import { SVR2_CONTRACTS } from "../../features/feeds/utils/svr2Contracts.ts"
import { SVR2_FEEDS } from "../../features/feeds/utils/svr2Feeds.ts"
import { unescapeMarkdown } from "./formatters.js"
import type { MarkdownArtifact, TransformConfig } from "./types.js"
import { renderSunsetNotice } from "./sunset.js"
import {
  extractFrontmatter,
  getIsoStringOrUndefined,
  inferTitleFromPath,
  toCanonicalUrl,
  toContentRelative,
} from "./utils.js"

const SITE_BASE = "https://docs.chain.link"

function markdownTable(headers: string[], rows: string[][]): string {
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n")
}

/** Expand data-driven guide tables so their content survives the llms markdown transform. */
function expandDataDrivenGuideTables(body: string): string {
  let out = body
  if (out.includes("<Svr2ContractsTable")) {
    const entry = SVR2_CONTRACTS.arbitrum
    const table = markdownTable(
      ["Contract", "Address"],
      entry.contracts.map((row) => [row.label, `\`${row.address}\``])
    )
    out = out.replace(/<Svr2ContractsTable[^>]*\/>/g, table)
  }
  if (out.includes("<Svr2FeedTable")) {
    const table = markdownTable(
      ["Feed", "Data Streams feed ID"],
      SVR2_FEEDS.map((feed) => [feed.pair, `\`${feed.feedId}\``])
    )
    out = out.replace(/<Svr2FeedTable[^>]*\/>/g, table)
  }
  return out
}

// Body text uses transformPageBodyToMarkdown, the same function as the Markdown route.
// unescapeMarkdown only cleans the plain-text llms dump after that transform.
export async function renderLlmsPageMarkdown(
  raw: string,
  absFile: string,
  section: string,
  targetLanguage?: string,
  options: Pick<Partial<TransformConfig>, "onDropComponent"> = {}
): Promise<{ markdown: string; transformMode: MarkdownArtifact["transformMode"] }> {
  const { body, fmTitle, fmLastModified } = extractFrontmatter(raw)
  const relFromContent = toContentRelative(absFile)
  const sourceUrl = toCanonicalUrl(section, relFromContent, SITE_BASE)
  const title = fmTitle || inferTitleFromPath(relFromContent)
  const notice = renderSunsetNotice(relFromContent.replace(/\.(?:md|mdx)$/i, "").replace(/\/index$/, ""), {
    title,
    sourceUrl,
  })
  if (notice) return { markdown: notice.trimEnd(), transformMode: "replacement" }
  const lastModified = getIsoStringOrUndefined(fmLastModified)
  const transformed = await transformPageBodyToMarkdown(expandDataDrivenGuideTables(body), absFile, {
    siteBase: SITE_BASE,
    targetLanguage,
    onDropComponent: options.onDropComponent,
  })
  const cleanedPlain = unescapeMarkdown(transformed.markdown)
  const headerLines = [
    `# ${title}`,
    `Source: ${sourceUrl}`,
    ...(lastModified ? [`Last Updated: ${lastModified}`] : []),
    "",
  ]

  return {
    markdown: [...headerLines, cleanedPlain.trim()].join("\n"),
    transformMode: transformed.transformMode,
  }
}

const CODE_EXAMPLE_DISCLAIMER_MARKERS = [
  "do not use the code in this example",
  "this code represents an example",
  "example code",
  "educational example",
  "educational purposes",
  "community examples",
]

function isCodeExampleDisclaimer(plain: string): boolean {
  if (!plain.includes("as is") || !plain.includes("as available")) return false
  return CODE_EXAMPLE_DISCLAIMER_MARKERS.some((marker) => plain.includes(marker))
}

function isFenceLine(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.startsWith("```") || trimmed.startsWith("~~~")
}

function blockquotePlainText(lines: string[]): string {
  return lines
    .map((line) => line.replace(/^\s*>\s?/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function omitRepeatedDisclaimerBlocks(markdown: string, seen: Set<string>): string {
  const lines = markdown.split("\n")
  const kept: string[] = []
  let index = 0
  let inFence = false

  while (index < lines.length) {
    const line = lines[index]
    if (isFenceLine(line)) {
      inFence = !inFence
      kept.push(line)
      index += 1
      continue
    }

    if (!inFence && line.trim().startsWith(">")) {
      const block: string[] = []
      while (index < lines.length && !isFenceLine(lines[index]) && lines[index].trim().startsWith(">")) {
        block.push(lines[index])
        index += 1
      }
      const plain = blockquotePlainText(block)
      if (isCodeExampleDisclaimer(plain)) {
        if (seen.has(plain)) {
          if (kept.length > 0 && kept[kept.length - 1].trim() === "") kept.pop()
          continue
        }
        seen.add(plain)
      }
      kept.push(...block)
      continue
    }

    kept.push(line)
    index += 1
  }

  return kept.join("\n")
}

// Keep the first copy of each code-example disclaimer where it already appears.
// Drop later copies of that same text.
export function assembleLlmsDocument(pages: string[], options: { deduplicateDisclaimers?: boolean } = {}): string {
  if (options.deduplicateDisclaimers === false) return pages.join("\n\n---\n\n") + "\n"
  const seen = new Set<string>()
  return pages.map((page) => omitRepeatedDisclaimerBlocks(page, seen)).join("\n\n---\n\n") + "\n"
}
