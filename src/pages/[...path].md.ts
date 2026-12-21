import { createHash } from "node:crypto"
import type { APIRoute } from "astro"
import { textPlainHeaders } from "@lib/api/cacheHeaders.js"
import {
  buildMarkdownArtifact,
  markdownPageExists,
  normalizeMarkdownPath,
} from "@lib/markdown/buildMarkdownArtifact.js"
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

// Every site redirect, so a retired URL's .md variant 301s like its HTML page does.
const SITE_REDIRECTS = new Map(
  Object.entries(REDIRECTS).map(([source, destination]) => [trimSlashes(source), destination])
)

export const prerender = false

const LLMS_INDEX_URL = "https://docs.chain.link/llms.txt"

/** A 404 keeps its status and explains where to go next, so an agent does not guess or give up. */
function markdownNotFound(closestMatches: string[]): Response {
  const body = [
    "# Page not found",
    "",
    "This page was removed or moved.",
    "",
    `- Index of all pages: ${LLMS_INDEX_URL}`,
    ...(closestMatches.length ? [`- Closest matches: ${closestMatches.join(", ")}`] : []),
    "",
  ].join("\n")
  return new Response(body, {
    status: 404,
    headers: { ...markdownHeaders, "X-Robots-Tag": "noindex, follow" },
  })
}

/** Ancestors of the requested path that still have a Markdown page, nearest first. */
async function closestMarkdownMatches(requestPath: string): Promise<string[]> {
  const segments = requestPath.split("/")
  const matches: string[] = []
  for (let end = segments.length - 1; end > 0 && matches.length < 3; end--) {
    const candidate = segments.slice(0, end).join("/")
    const lookup = isCcipPath(candidate) ? `ccip/${toContentEntryId(candidate.replace(/^ccip\/?/, ""))}` : candidate
    if (await markdownPageExists(lookup)) matches.push(`https://docs.chain.link/${candidate}.md`)
  }
  return matches
}

/** The .md URL for a redirect target, or the HTML URL when the target has no Markdown page. */
async function markdownRedirectLocation(destination: string): Promise<string> {
  if (/^https?:\/\//.test(destination) || /[?#]/.test(destination)) return destination
  const to = trimSlashes(destination)
  const lookup = isCcipPath(to) ? `ccip/${toContentEntryId(to.replace(/^ccip\/?/, ""))}` : to
  return (await markdownPageExists(lookup)) ? `/${to}.md` : `/${to}`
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
    // The page is missing too: answer with the Markdown 404 body instead of the HTML not-found page.
    if (htmlResponse.status === 404) {
      return markdownNotFound(await closestMarkdownMatches(htmlPath.replace(/^\//, "")))
    }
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

  const notFound = () => (fallback ? htmlFallback(request, htmlPathForMarkdown(params.path)) : markdownNotFound([]))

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
    // A retired URL 301s like its HTML page does, so an agent's stale link lands on the current page.
    const redirectTarget = SITE_REDIRECTS.get(requestPath)
    if (redirectTarget) {
      const location = await markdownRedirectLocation(redirectTarget)
      // Only a .md target takes the request's query (?lang, ?parent). Any other target is an HTML page.
      const keepsQuery = location.endsWith(".md")
      return new Response(null, {
        status: 301,
        headers: {
          ...markdownHeaders,
          Location: keepsQuery ? `${location}${url.search}` : location,
        },
      })
    }
    return fallback ? notFound() : markdownNotFound(await closestMarkdownMatches(requestPath))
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
