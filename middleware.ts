import { next } from "@vercel/functions"
import {
  MARKDOWN_FALLBACK_HEADER,
  MARKDOWN_FALLBACK_PARAM,
  negotiateMarkdown,
} from "./src/lib/markdown/negotiateMarkdown.js"
import { isSunsetDocsPath } from "./src/config/sunset.js"

// Vercel runs this before static HTML. Astro's src/middleware.ts does not.
// vercel.json redirects run first. The 301 routes from src/config/redirects run after this middleware.
// Write the matcher as a string. Vercel reads this object as text.
// Keep it equal to the matcher exported from negotiateMarkdown.ts.

// Request headers the .md route needs: language, cache validators, and the
// cookie or bypass header that gets past deployment protection on previews.
const FORWARDED_REQUEST_HEADERS = [
  "accept-language",
  "authorization",
  "cookie",
  "if-modified-since",
  "if-none-match",
  "user-agent",
  "x-vercel-protection-bypass",
]

const MARKDOWN_FETCH_TIMEOUT_MS = 20000

// Response headers kept from the .md route. Its cache headers are left out on purpose.
const FORWARDED_RESPONSE_HEADERS = [
  "access-control-allow-headers",
  "access-control-allow-methods",
  "access-control-allow-origin",
  "content-language",
  "content-type",
  "etag",
  "last-modified",
  "location",
  "x-robots-tag",
]

// The .md route sets the cache headers for the .md URL. This response is served at
// the page URL, which also serves HTML, so no shared cache may keep it.
function negotiatedResponseHeaders(upstream: Headers): Headers {
  const headers = new Headers()
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.get(name)
    if (value) headers.set(name, value)
  }
  headers.set("cache-control", "private, no-cache")
  headers.set("cdn-cache-control", "no-store")
  headers.set("cloudflare-cdn-cache-control", "no-store")
  headers.set("vercel-cdn-cache-control", "no-store")
  headers.set("vary", "Accept")
  return headers
}

// A rewrite to the .md route cannot work: the server function only trusts a path
// override signed with a secret that the Astro Vercel adapter keeps to itself, so
// it renders the page URL and returns 404. The .md URL works when requested
// directly, so fetch it and return its response.
async function fetchMarkdown(request: Request, url: URL, markdownPathname: string): Promise<Response | null> {
  const markdownUrl = new URL(url)
  markdownUrl.pathname = markdownPathname
  // The .md route serves HTML when this flag is set and the page has no markdown.
  markdownUrl.searchParams.set(MARKDOWN_FALLBACK_PARAM, "1")

  const headers = new Headers({ accept: "text/markdown", [MARKDOWN_FALLBACK_HEADER]: "1" })
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }

  try {
    const upstream = await fetch(markdownUrl, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers,
      // A redirect source answers 301. Pass it to the caller instead of following it.
      redirect: "manual",
      signal: AbortSignal.timeout(MARKDOWN_FETCH_TIMEOUT_MS),
    })
    if (upstream.status >= 500) {
      console.error(`Markdown fetch for ${markdownUrl.pathname} returned ${upstream.status}`)
      return null
    }
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: negotiatedResponseHeaders(upstream.headers),
    })
  } catch (error) {
    console.error(`Markdown fetch failed for ${markdownUrl.pathname}:`, error)
    return null
  }
}

function htmlResponse(pathname: string, alternatePath: string): Response {
  // Sunset pages keep their URL and stay noindex, but still advertise the deprecation Markdown.
  const headers: Record<string, string> = {
    Link: `<${alternatePath}>; rel="alternate"; type="text/markdown"`,
    ...(isSunsetDocsPath(pathname) ? { "X-Robots-Tag": "noindex, follow" } : {}),
  }
  return next({ headers })
}

export default async function middleware(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const decision = negotiateMarkdown(url.pathname, request.headers.get("accept"))

  if (decision.action === "rewrite") {
    const markdown = await fetchMarkdown(request, url, decision.pathname)
    // If the fetch fails, the caller still gets the HTML page.
    return markdown ?? htmlResponse(url.pathname, decision.pathname)
  }

  if (decision.action === "html") return htmlResponse(url.pathname, decision.alternatePath)

  return next()
}

export const config = {
  matcher: [
    "/((?!api/|_astro/|_image/|_vercel/|samples/)(?!.*\\.(?:avif|css|csv|eot|gif|go|gz|htm|html|ico|jpeg|jpg|js|json|map|md|mdx|mjs|mp3|mp4|otf|pdf|png|py|rs|sol|svg|toml|ts|tsx|ttf|txt|wasm|webm|webmanifest|webp|woff|woff2|xml|yaml|yml|zip)$).*)",
  ],
  runtime: "nodejs",
}
