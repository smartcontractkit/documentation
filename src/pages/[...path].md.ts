import { createHash } from "node:crypto"
import type { APIRoute } from "astro"
import { textPlainHeaders } from "@lib/api/cacheHeaders.js"
import { buildMarkdownArtifact, normalizeMarkdownPath } from "@lib/markdown/buildMarkdownArtifact.js"
import { MARKDOWN_FALLBACK_HEADER, MARKDOWN_FALLBACK_PARAM } from "@lib/markdown/negotiateMarkdown.js"
import { toContentEntryId } from "@lib/ccip/contentPathMapping.js"
import { LATEST_CCIP_CONTENT_DIR } from "@config/ccipVersions.js"
import { REDIRECTS } from "@config/redirects/redirects.js"

const markdownHeaders = {
  ...textPlainHeaders,
  "Content-Type": "text/markdown; charset=utf-8",
}
const markdownBuildDate = import.meta.env?.MARKDOWN_BUILD_DATE ?? new Date().toUTCString()

function isNotModified(request: Request, etag: string): boolean {
  const ifNoneMatch = request.headers.get("if-none-match")
  if (ifNoneMatch !== null) {
    return ifNoneMatch === "*" || ifNoneMatch.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag)
  }

  // Development content can change while the server is running.
  if (import.meta.env?.DEV) return false
  const ifModifiedSince = request.headers.get("if-modified-since")
  return ifModifiedSince !== null && Date.parse(markdownBuildDate) <= Date.parse(ifModifiedSince)
}

const isCcipPath = (p: string) => p === "ccip" || p.startsWith("ccip/")
const trimSlashes = (p: string) => p.replace(/^\/+/, "").replace(/\/+$/, "")

// CCIP pages built from data, with no markdown version: a .md redirect to one of them goes to its HTML page.
const HTML_ONLY_CCIP_PAGES = new Set(["ccip/directory/mainnet", "ccip/directory/testnet"])

// The site's CCIP redirects, so moved pages such as today's production URLs keep resolving:
// internal targets get their .md, absolute URLs and targets with a query or hash are used as-is.
const CCIP_MARKDOWN_REDIRECTS = new Map<string, string>()
for (const [source, destination] of Object.entries(REDIRECTS)) {
  const from = trimSlashes(source)
  if (!isCcipPath(from)) continue
  if (/^https?:\/\//.test(destination) || /[?#]/.test(destination)) {
    CCIP_MARKDOWN_REDIRECTS.set(from, destination)
    continue
  }
  const to = trimSlashes(destination.split(/[?#]/)[0])
  if (to && to !== from) CCIP_MARKDOWN_REDIRECTS.set(from, HTML_ONLY_CCIP_PAGES.has(to) ? `/${to}` : `/${to}.md`)
}

export const prerender = false

function plainNotFound(): Response {
  return new Response("Page not found.", { status: 404 })
}

function wantsHtmlFallback(request: Request, url: URL): boolean {
  return url.searchParams.get(MARKDOWN_FALLBACK_PARAM) === "1" || request.headers.get(MARKDOWN_FALLBACK_HEADER) === "1"
}

function htmlPathForMarkdown(pathParam: string | undefined): string {
  const cleaned = normalizeMarkdownPath(pathParam)
  // "/" is rewritten to /index.md. There is no home markdown file.
  if (!cleaned || cleaned === "index") return "/"
  return `/${cleaned}`
}

async function htmlFallback(request: Request, htmlPath: string): Promise<Response> {
  const htmlUrl = new URL(request.url)
  htmlUrl.pathname = htmlPath
  htmlUrl.searchParams.delete(MARKDOWN_FALLBACK_PARAM)

  const headers = new Headers()
  headers.set("accept", "text/html")
  // The cookie and bypass header get past deployment protection on previews.
  for (const name of ["accept-language", "authorization", "cookie", "x-vercel-protection-bypass"]) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }

  try {
    const htmlResponse = await fetch(htmlUrl, { headers, redirect: "manual", signal: AbortSignal.timeout(20000) })
    const outHeaders = new Headers(htmlResponse.headers)
    // The HTML pass adds a Link to the .md URL. That file is the one we just missed.
    outHeaders.delete("link")
    outHeaders.delete("content-encoding")
    outHeaders.delete("content-length")
    outHeaders.set("cache-control", "private, no-store")
    outHeaders.set("cdn-cache-control", "no-store")
    outHeaders.set("vercel-cdn-cache-control", "no-store")
    return new Response(htmlResponse.body, { status: htmlResponse.status, headers: outHeaders })
  } catch {
    return new Response("Page not found.", { status: 404 })
  }
}

export const GET: APIRoute = async ({ params, request }) => {
  const url = new URL(request.url)
  const fallback = wantsHtmlFallback(request, url)
  url.searchParams.delete(MARKDOWN_FALLBACK_PARAM)
  const lang = url.searchParams.get("lang") || undefined
  const productContext = url.searchParams.get("parent") || undefined

  const notFound = () => (fallback ? htmlFallback(request, htmlPathForMarkdown(params.path)) : plainNotFound())

  const requestPath = normalizeMarkdownPath(params.path)
  if (!requestPath) return notFound()

  // Direct /ccip/v2/* paths are not canonical (vercel.json 301s them to /ccip/*); reject here too.
  if (requestPath === `ccip/${LATEST_CCIP_CONTENT_DIR}` || requestPath.startsWith(`ccip/${LATEST_CCIP_CONTENT_DIR}/`)) {
    return notFound()
  }

  // CCIP latest content lives on disk under /v2; map canonical "ccip/x" -> "ccip/v2/x" (v1 unchanged).
  const lookupPath = isCcipPath(requestPath)
    ? `ccip/${toContentEntryId(requestPath.replace(/^ccip\/?/, ""))}`
    : requestPath

  const artifact = await buildMarkdownArtifact(lookupPath, { lang, productContext })
  if (!artifact) {
    // A moved CCIP page 301s like its HTML page does.
    const redirectTarget = CCIP_MARKDOWN_REDIRECTS.get(requestPath)
    if (redirectTarget) {
      // Only a .md target takes the request's query (?lang, ?parent). Any other target is an HTML page.
      const keepsQuery = redirectTarget.endsWith(".md")
      return new Response(null, {
        status: 301,
        headers: {
          ...markdownHeaders,
          Location: keepsQuery ? `${redirectTarget}${url.search}` : redirectTarget,
        },
      })
    }
    return notFound()
  }

  const etag = `"${createHash("sha256").update(artifact.markdown).digest("hex")}"`
  const headers = {
    ...markdownHeaders,
    ETag: `W/${etag}`,
    "Last-Modified": import.meta.env?.DEV ? new Date().toUTCString() : markdownBuildDate,
  }

  if (isNotModified(request, etag)) return new Response(null, { status: 304, headers })
  return new Response(artifact.markdown, { headers })
}
