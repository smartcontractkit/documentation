import fs from "node:fs/promises"
import path from "node:path"
import { transformPageToMarkdown } from "./transformMarkdown.js"
import type { MarkdownArtifact, TransformConfig } from "./types.js"
import { extractFrontmatter, getIsoStringOrUndefined, toCanonicalUrl, toContentRelative } from "./utils.js"
import { renderSunsetNotice } from "./sunset.js"
import { SUNSET_DOC_ROOTS } from "../../config/sunset.js"
import { withSolutionLayoutContent } from "./solutionContent.js"
import { apiVersionBannerLines } from "./versionBanner.js"

const SITE_BASE = "https://docs.chain.link"
const CONTENT_ROOT = path.resolve("src/content")
const LLMS_DIRECTIVE = "> For the complete documentation index, see [llms.txt](/llms.txt)."

/**
 * Moved pages whose .md URL answers with a "This page has moved" body. Each entry must match its 301 in
 * src/config/redirects/redirects.ts (redirects.test.ts checks it). Moved CCIP pages are handled in [...path].md.ts.
 */
export const MARKDOWN_REDIRECTS: Record<string, string> = {
  "cre/getting-started/conclusion": "cre/getting-started/before-you-build",
  "data-streams/getting-started": "data-streams/tutorials/streams-trade/getting-started",
  "data-streams/getting-started-hardhat": "data-streams/tutorials/streams-trade/getting-started-hardhat",
  "data-streams/reference/streams-direct/streams-direct-interface-ws":
    "data-streams/reference/data-streams-api/interface-ws",
  "data-streams/reference/streams-direct/streams-direct-onchain-verification":
    "data-streams/reference/data-streams-api/onchain-verification",
}

type TransformOutcome = Pick<MarkdownArtifact, "markdown" | "transformMode">

type SpecialResolution = {
  resolvedPath: string
  sourceCanonicalPath: string
  sourcePath: string
}

type CreResolution =
  | { kind: "none" }
  | { kind: "resolved"; path: string; sourcePath: string }
  | { kind: "selector"; goPath: string; tsPath: string }

export function normalizeMarkdownPath(pathParam: string | undefined): string | null {
  if (!pathParam) return null

  let start = 0
  let end = pathParam.length
  while (start < end && pathParam[start] === "/") start++
  while (end > start && pathParam[end - 1] === "/") end--
  const cleanPath = pathParam.slice(start, end)

  if (!cleanPath || /\.(?:md|mdx)$/i.test(cleanPath)) return null

  const segments = cleanPath.split("/")
  if (segments.some((segment) => segment === ".." || segment === "." || segment === "")) {
    return null
  }

  return cleanPath
}

/** True when the path has a Markdown page, without rendering it. Used to resolve redirects and suggest 404 matches. */
export async function markdownPageExists(cleanPath: string): Promise<boolean> {
  const clean = normalizeMarkdownPath(cleanPath)
  if (!clean) return false
  if (renderSunsetNotice(clean)) {
    if (SUNSET_DOC_ROOTS.some((root) => root === clean)) return true
    return !!(await findContentFile(MARKDOWN_REDIRECTS[clean] ?? clean))
  }
  if (MARKDOWN_REDIRECTS[clean]) return true
  if (await findContentFile(clean)) return true
  if (clean === "cre-templates") return !!(await findContentFile("cre/templates"))
  if (clean.startsWith("cre/")) {
    return !!(await findContentFile(`${clean}-go`)) || !!(await findContentFile(`${clean}-ts`))
  }
  return false
}

export async function buildMarkdownArtifact(
  requestPath: string,
  options: { lang?: string; productContext?: string; onDropComponent?: TransformConfig["onDropComponent"] } = {}
): Promise<MarkdownArtifact | null> {
  const cleanPath = normalizeMarkdownPath(requestPath)
  if (!cleanPath) return null
  const notice = renderSunsetNotice(cleanPath)
  if (notice) {
    const sourcePath = await findContentFile(MARKDOWN_REDIRECTS[cleanPath] ?? cleanPath)
    if (!sourcePath && !SUNSET_DOC_ROOTS.some((root) => root === cleanPath)) return null
    if (sourcePath) {
      const raw = await fs.readFile(sourcePath, "utf-8")
      const { fmTitle } = extractFrontmatter(raw)
      const section = cleanPath.split("/")[0]
      const relFromContent = toContentRelative(sourcePath)
      const sourceUrl = toCanonicalUrl(section, relFromContent, SITE_BASE)
      const title = fmTitle || path.basename(sourcePath, path.extname(sourcePath))
      return {
        requestPath: cleanPath,
        routeKind: "normal",
        transformMode: "replacement",
        sourcePath: relFromContent,
        markdown: renderSunsetNotice(cleanPath, { title, sourceUrl })!,
      }
    }
    return {
      requestPath: cleanPath,
      routeKind: "normal",
      transformMode: "replacement",
      sourcePath: sourcePath ? toContentRelative(sourcePath) : undefined,
      markdown: notice,
    }
  }

  const specialResolution = await resolveSpecialCanonicalMarkdownPath(cleanPath)
  if (specialResolution) {
    return buildMarkdownArtifactFromPath(
      cleanPath,
      specialResolution.resolvedPath,
      "special",
      options,
      specialResolution.sourcePath,
      specialResolution.sourceCanonicalPath
    )
  }

  const creResolution = await resolveCreCanonicalMarkdownPath(cleanPath)
  if (creResolution.kind === "selector") {
    return {
      requestPath: cleanPath,
      routeKind: "selector",
      transformMode: "normal",
      markdown: buildCreSelectorMarkdown(cleanPath, creResolution),
    }
  }

  const resolvedPath = creResolution.kind === "resolved" ? creResolution.path : cleanPath
  const redirectTarget = MARKDOWN_REDIRECTS[resolvedPath]
  if (redirectTarget) {
    return {
      requestPath: cleanPath,
      routeKind: "redirect",
      transformMode: "normal",
      markdown: buildMarkdownMovedBody(resolvedPath, redirectTarget),
    }
  }

  return buildMarkdownArtifactFromPath(
    cleanPath,
    resolvedPath,
    "normal",
    options,
    creResolution.kind === "resolved" ? creResolution.sourcePath : undefined
  )
}

export async function transformPageBodyToMarkdown(
  body: string,
  mdxAbsPath: string,
  options: Pick<Partial<TransformConfig>, "siteBase" | "targetLanguage" | "productContext" | "onDropComponent"> = {}
): Promise<TransformOutcome> {
  const transformOptions = {
    siteBase: options.siteBase ?? SITE_BASE,
    targetLanguage: options.targetLanguage,
    productContext: options.productContext,
    onDropComponent: options.onDropComponent,
  }
  const completeBody = withSolutionLayoutContent(body, mdxAbsPath)

  try {
    return {
      transformMode: "normal",
      markdown: await transformPageToMarkdown(completeBody, mdxAbsPath, transformOptions),
    }
  } catch {
    const sanitizedBody = stripRuntimeMdxSyntax(completeBody)

    try {
      return {
        transformMode: "sanitized",
        markdown: await transformPageToMarkdown(sanitizedBody, mdxAbsPath, transformOptions),
      }
    } catch {
      return {
        transformMode: "fallback",
        markdown: buildFallbackMarkdownBody(sanitizedBody),
      }
    }
  }
}

async function resolveSpecialCanonicalMarkdownPath(cleanPath: string): Promise<SpecialResolution | null> {
  const specialPathMap: Record<string, string> = {
    "cre-templates": "cre/templates",
  }

  const resolvedPath = specialPathMap[cleanPath]
  if (!resolvedPath) return null

  const sourcePath = await findContentFile(resolvedPath)
  if (!sourcePath) return null

  return {
    resolvedPath,
    sourceCanonicalPath: cleanPath,
    sourcePath,
  }
}

async function resolveCreCanonicalMarkdownPath(cleanPath: string): Promise<CreResolution> {
  if (!cleanPath.startsWith("cre/")) {
    return { kind: "none" }
  }

  const direct = await findContentFile(cleanPath)
  if (direct) {
    return { kind: "resolved", path: cleanPath, sourcePath: direct }
  }

  const goPath = `${cleanPath}-go`
  const tsPath = `${cleanPath}-ts`
  const [goFile, tsFile] = await Promise.all([findContentFile(goPath), findContentFile(tsPath)])

  if (goFile && tsFile) {
    return { kind: "selector", goPath, tsPath }
  }

  if (goFile) {
    return { kind: "resolved", path: goPath, sourcePath: goFile }
  }

  if (tsFile) {
    return { kind: "resolved", path: tsPath, sourcePath: tsFile }
  }

  return { kind: "none" }
}

async function buildMarkdownArtifactFromPath(
  requestPath: string,
  resolvedPath: string,
  routeKind: "normal" | "special",
  options: { lang?: string; productContext?: string; onDropComponent?: TransformConfig["onDropComponent"] },
  knownSourcePath?: string,
  sourceCanonicalPathOverride?: string
): Promise<MarkdownArtifact | null> {
  const sourcePath = knownSourcePath ?? (await findContentFile(resolvedPath))
  if (!sourcePath) return null

  const raw = await fs.readFile(sourcePath, "utf-8")
  const { body, fmTitle, fmLastModified, fmDescription, whatsNext } = extractFrontmatter(raw)
  const transformed = await transformPageBodyToMarkdown(body, sourcePath, {
    siteBase: SITE_BASE,
    targetLanguage: options.lang,
    productContext: options.productContext,
    onDropComponent: options.onDropComponent,
  })

  const section = resolvedPath.split("/")[0]
  const relFromContent = toContentRelative(sourcePath)
  const derivedSourceUrl = toCanonicalUrl(section, relFromContent, SITE_BASE)
  const sourceUrl = sourceCanonicalPathOverride ? `${SITE_BASE}/${sourceCanonicalPathOverride}` : derivedSourceUrl
  const title = fmTitle || path.basename(sourcePath, path.extname(sourcePath))
  const lastModified = getIsoStringOrUndefined(fmLastModified)
  const headerLines = [
    `# ${title}`,
    `Source: ${sourceUrl}`,
    ...(lastModified ? [`Last Updated: ${lastModified}`] : []),
    "",
    LLMS_DIRECTIVE,
    "",
    ...apiVersionBannerLines(requestPath),
    // CRE template pages show the template's description in their hero.
    ...(isCreTemplateSource(relFromContent) && fmDescription ? [fmDescription, ""] : []),
  ]
  // The /cre-templates hub lists every template; its markdown is the cre/templates guide plus that list.
  const hubLines = requestPath === "cre-templates" ? await creTemplatesHubLines() : []

  return {
    requestPath,
    routeKind,
    transformMode: transformed.transformMode,
    sourcePath: relFromContent,
    markdown: [...headerLines, transformed.markdown.trim(), ...hubLines, ...whatsNextLines(whatsNext)].join("\n"),
  }
}

function isCreTemplateSource(relFromContent: string): boolean {
  return relFromContent.split(/[\\/]/)[0] === "cre-templates"
}

/** Every CRE template, newest first, as the /cre-templates hub lists them. */
async function creTemplatesHubLines(): Promise<string[]> {
  const dir = path.join(CONTENT_ROOT, "cre-templates")
  let files: string[]
  try {
    files = (await fs.readdir(dir)).filter((file) => /\.mdx?$/.test(file))
  } catch {
    return []
  }
  const templates = await Promise.all(
    files.map(async (file) => {
      const raw = await fs.readFile(path.join(dir, file), "utf-8")
      const { fmTitle, fmDescription } = extractFrontmatter(raw)
      const published = raw.match(/^datePublished:\s*"?([^"\n]+)"?\s*$/m)?.[1] ?? ""
      return { id: file.replace(/\.mdx?$/, ""), title: fmTitle, description: fmDescription, published }
    })
  )
  const items = templates
    .flatMap(({ title, ...rest }) => (title ? [{ ...rest, title }] : []))
    .sort((a, b) => b.published.localeCompare(a.published))
    .map(
      ({ id, title, description }) =>
        `- [${title.replace(/([\\[\]])/g, "\\$1")}](/cre-templates/${id})${description ? `: ${description}` : ""}`
    )
  return items.length > 0 ? ["", "## All templates", "", ...items, ""] : []
}

/** The "What's next" section that the page layouts render from frontmatter `whatsnext`. */
function whatsNextLines(whatsNext: [string, string][] | undefined): string[] {
  if (!whatsNext?.length) return []
  const escapeLabel = (label: string) => label.replace(/([\\[\]])/g, "\\$1")
  return ["", "## What's next", "", ...whatsNext.map(([label, url]) => `- [${escapeLabel(label)}](${url})`), ""]
}

async function findContentFile(cleanPath: string): Promise<string | null> {
  const possiblePaths = [
    path.resolve(CONTENT_ROOT, `${cleanPath}.mdx`),
    path.resolve(CONTENT_ROOT, cleanPath, "index.mdx"),
    path.resolve(CONTENT_ROOT, `${cleanPath}.md`),
    path.resolve(CONTENT_ROOT, cleanPath, "index.md"),
  ]

  for (const candidate of possiblePaths) {
    if (!candidate.startsWith(`${CONTENT_ROOT}${path.sep}`)) continue
    try {
      await fs.access(candidate)
      return candidate
    } catch {}
  }

  return null
}

function buildFallbackMarkdownBody(body: string): string {
  return stripFallbackComponentTags(stripRuntimeMdxSyntax(body)).trim()
}

function stripFallbackComponentTags(body: string): string {
  const chunks: string[] = []
  let copiedThrough = 0
  let searchFrom = 0

  while (searchFrom < body.length) {
    const tagStart = body.indexOf("<", searchFrom)
    if (tagStart === -1) break

    const nameStart = body.charCodeAt(tagStart + 1) === 47 ? tagStart + 2 : tagStart + 1
    const firstNameChar = body.charCodeAt(nameStart)
    if (firstNameChar < 65 || firstNameChar > 90) {
      searchFrom = tagStart + 1
      continue
    }

    const tagEnd = body.indexOf(">", nameStart + 1)
    if (tagEnd === -1) {
      chunks.push(body.slice(copiedThrough))
      return chunks.join("")
    }

    chunks.push(body.slice(copiedThrough, tagStart))
    copiedThrough = tagEnd + 1
    searchFrom = copiedThrough
  }

  chunks.push(body.slice(copiedThrough))
  return chunks.join("")
}

function stripRuntimeMdxSyntax(body: string): string {
  const lines = body.split("\n")
  const output: string[] = []
  let skippingExportBlock = false
  let skippingImportBlock = false
  let braceDepth = 0

  for (const line of lines) {
    const trimmed = line.trim()

    if (skippingImportBlock) {
      if (trimmed.includes(" from ") || trimmed.endsWith('"') || trimmed.endsWith("'")) {
        skippingImportBlock = false
      }
      continue
    }

    if (skippingExportBlock) {
      braceDepth += countChar(line, "{")
      braceDepth -= countChar(line, "}")

      if (braceDepth <= 0) {
        skippingExportBlock = false
        braceDepth = 0
      }
      continue
    }

    if (/^import\s+/.test(trimmed)) {
      if (!trimmed.includes(" from ")) skippingImportBlock = true
      continue
    }

    if (/^export\s+(async\s+)?function\s+/.test(trimmed)) {
      skippingExportBlock = true
      braceDepth = countChar(line, "{") - countChar(line, "}")
      continue
    }

    if (/^export\s+(const|let|var)\s+/.test(trimmed)) {
      continue
    }

    output.push(line)
  }

  return output.join("\n")
}

function countChar(value: string, char: string): number {
  return value.split(char).length - 1
}

function buildMarkdownMovedBody(sourcePath: string, targetPath: string): string {
  const sourceUrl = `${SITE_BASE}/${sourcePath}`
  const targetUrl = `/${targetPath}.md`

  return [
    "# Redirect",
    `Source: ${sourceUrl}`,
    "",
    LLMS_DIRECTIVE,
    "",
    "This page has moved.",
    "",
    `Use the current documentation: [${targetPath}](${targetUrl}).`,
    "",
  ].join("\n")
}

function buildCreSelectorMarkdown(canonicalPath: string, resolution: { goPath: string; tsPath: string }): string {
  const canonicalUrl = `${SITE_BASE}/${canonicalPath}`
  return [
    `# ${canonicalPath}`,
    `Source: ${canonicalUrl}`,
    "",
    LLMS_DIRECTIVE,
    "",
    `- Go: /${resolution.goPath}.md`,
    `- TypeScript: /${resolution.tsPath}.md`,
    "",
  ].join("\n")
}
