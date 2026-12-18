/**
 * Data pages (contract addresses, supported networks, token directories) must carry their data in the
 * markdown variant. These checks mirror the docs agent score's dynamic-content-visibility check, so a
 * regression fails here before it ships. Pages are discovered from src/content, so a new data page is
 * covered without editing this file.
 */
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "@jest/globals"
import { buildMarkdownArtifact } from "@lib/markdown/buildMarkdownArtifact.js"
import { getSunsetReplacement, isSunsetDocsPath, SUNSET_PAGES_STAY_IN_SITEMAP } from "../../../config/sunset.js"

const CONTENT_ROOT = path.resolve("src/content")
// Keep in sync with dynamicContentPaths in the docs agent score config.
const DATA_PAGE_PATTERNS = ["/addresses", "/supported-networks", "/link-token-contracts"]
const ADDRESS = /0x[0-9a-fA-F]{40}/g
const COMPONENT = /(?<!\\)<([A-Z][A-Za-z0-9]*)\b/g
const MIN_ADDRESSES = 3

function contentPages(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return contentPages(full)
    if (!/\.mdx?$/.test(entry.name)) return []
    return [
      path
        .relative(CONTENT_ROOT, full)
        .replace(/\.mdx?$/, "")
        .replace(/(^|\/)index$/, ""),
    ]
  })
}

const dataPages = contentPages(CONTENT_ROOT)
  .filter((p) => DATA_PAGE_PATTERNS.some((pattern) => `/${p}`.includes(pattern)))
  .sort()
const liveDataPages = dataPages.filter((p) => !isSunsetDocsPath(p))
const sunsetDataPages = dataPages.filter((p) => isSunsetDocsPath(p))

/**
 * Fenced code becomes a placeholder line: it still counts as section content, but headings, table pipes
 * and tags inside a code sample are not read as markdown structure.
 */
const CODE_LINE = "(code)"
function proseLines(md: string): string[] {
  const out: string[] = []
  let fence: string | null = null
  for (const line of md.split("\n")) {
    const marker = /^[ \t>]*(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (fence === null) fence = marker
      else if (marker.startsWith(fence[0])) fence = null
      out.push(CODE_LINE)
      continue
    }
    out.push(fence === null ? line : CODE_LINE)
  }
  return out
}

function emptyLeafSections(lines: string[]): string[] {
  const headings = lines.flatMap((line, index) => {
    const h = /^(#{1,6})\s+(.*\S)\s*$/.exec(line)
    return h ? [{ index, level: h[1].length, text: h[2] }] : []
  })
  return headings
    .filter((heading, i) => {
      const next = headings[i + 1]
      if (next && next.level > heading.level) return false
      return lines.slice(heading.index + 1, next?.index ?? lines.length).every((l) => l.trim() === "")
    })
    .map((h) => h.text)
}

const isDelimiterRow = (line: string | undefined) =>
  line !== undefined && line.includes("-") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line)

function tableShape(lines: string[]): { emptyTables: number; dataRows: number } {
  let emptyTables = 0
  let dataRows = 0
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].includes("|") || !isDelimiterRow(lines[i + 1])) continue
    let rows = 0
    while (lines[i + 2 + rows]?.includes("|")) rows++
    if (rows === 0) emptyTables++
    dataRows += rows
    i += 1 + rows
  }
  return { emptyTables, dataRows }
}

describe("data page markdown visibility", () => {
  it("finds the data pages", () => {
    expect(liveDataPages.length).toBeGreaterThan(5)
  })

  it.each(liveDataPages)("%s carries its data in the markdown variant", async (page) => {
    const artifact = await buildMarkdownArtifact(page)
    if (!artifact) throw new Error(`${page} has no markdown variant`)
    const md = artifact.markdown
    const lines = proseLines(md)

    expect(emptyLeafSections(lines)).toEqual([])

    const { emptyTables, dataRows } = tableShape(lines)
    expect(emptyTables).toBe(0)

    const addresses = new Set(md.match(ADDRESS) ?? []).size
    if (addresses < MIN_ADDRESSES && dataRows === 0) {
      const leaked = [...new Set([...lines.join("\n").matchAll(COMPONENT)].map((m) => m[1]))]
      expect(leaked).toEqual([])
    }
  })

  // Sunset pages serve only a deprecation notice as markdown, never their old data.
  it.each(sunsetDataPages)("%s serves a deprecation notice instead of its data", async (page) => {
    const artifact = await buildMarkdownArtifact(page)
    if (!artifact) throw new Error(`${page} has no markdown variant`)
    const replacement = getSunsetReplacement(page)
    if (!replacement) throw new Error(`${page} has no sunset replacement`)

    expect(artifact.transformMode).toBe("replacement")
    // The heading is the page title, so an agent knows which page it is looking at.
    expect(artifact.markdown).toMatch(/^# .+ — Deprecated\n/)
    expect(artifact.markdown).toContain(`Source: https://docs.chain.link/${page}\n`)
    expect(artifact.markdown).toContain(`https://docs.chain.link/${replacement.docsPath}.md`)
    expect(artifact.markdown).not.toMatch(ADDRESS)
  })

  // Sunset pages send noindex, so they stay out of the sitemap.
  it("keeps sunset data pages out of the sitemap", () => {
    expect(sunsetDataPages.length).toBeGreaterThan(0)
    expect(SUNSET_PAGES_STAY_IN_SITEMAP).toBe(false)
  })
})
