import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { onRequest } from "../../../middleware.ts"
import middleware, { config } from "../../../../middleware.ts"
import { MARKDOWN_NEGOTIATION_MATCHER } from "../negotiateMarkdown.ts"

const middlewareSourcePath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../middleware.ts")

function pageRequest(pathname: string, accept: string | null): Request {
  const headers = new Headers()
  if (accept !== null) headers.set("accept", accept)
  return new Request(`https://docs.chain.link${pathname}`, { headers })
}

describe("astro middleware", () => {
  it.each([
    {
      pathname: "/data-feeds/starknet",
      link: '</data-feeds/starknet.md>; rel="alternate"; type="text/markdown"',
      robotsTag: null,
    },
    {
      pathname: "/chainlink-functions/getting-started",
      link: '</chainlink-functions/getting-started.md>; rel="alternate"; type="text/markdown"',
      robotsTag: "noindex, follow",
    },
  ])("prerenders $pathname without reading request headers", async ({ pathname, link, robotsTag }) => {
    const request = pageRequest(pathname, "text/markdown")
    Object.defineProperty(request, "headers", {
      get() {
        throw new Error("Prerendering must not read request headers")
      },
    })

    const response = await onRequest(
      {
        url: new URL(request.url),
        request,
        isPrerendered: true,
        rewrite: async () => {
          throw new Error("Prerendering must not rewrite")
        },
      } as never,
      async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    )

    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) return
    expect(response.headers.get("content-type")).toContain("text/html")
    expect(response.headers.get("link")).toBe(link)
    expect(response.headers.get("x-robots-tag")).toBe(robotsTag)
  })

  it("rewrites to the markdown url and keeps the query string", async () => {
    const request = pageRequest("/cre/getting-started/cli-installation?lang=en", "text/markdown")
    let rewritten: string | undefined
    const response = await onRequest(
      {
        url: new URL(request.url),
        request,
        isPrerendered: false,
        rewrite: async (target: string | URL | Request) => {
          rewritten = target instanceof Request ? target.url : target.toString()
          return new Response("markdown", { headers: { "content-type": "text/markdown; charset=utf-8" } })
        },
      } as never,
      async () => new Response("html", { headers: { "content-type": "text/html" } })
    )

    expect(rewritten).toBe(
      "https://docs.chain.link/cre/getting-started/cli-installation.md?lang=en&markdown_fallback=1"
    )
    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) return
    expect(response.headers.get("content-type")).toContain("text/markdown")
  })

  it("adds the markdown link on an html response", async () => {
    const request = pageRequest("/cre/getting-started/cli-installation", "text/html")
    const response = await onRequest(
      {
        url: new URL(request.url),
        request,
        isPrerendered: false,
        rewrite: async () => {
          throw new Error("html requests must not rewrite")
        },
      } as never,
      async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    )

    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) return
    expect(response.headers.get("link")).toBe(
      '</cre/getting-started/cli-installation.md>; rel="alternate"; type="text/markdown"'
    )
  })

  it("advertises deprecation Markdown while keeping sunset pages noindex", async () => {
    const request = pageRequest("/chainlink-functions/getting-started", "text/html")
    const response = await onRequest(
      {
        url: new URL(request.url),
        request,
        isPrerendered: false,
        rewrite: async () => {
          throw new Error("html requests must not rewrite")
        },
      } as never,
      async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    )

    expect(response).toBeInstanceOf(Response)
    if (!(response instanceof Response)) return
    expect(response.headers.get("x-robots-tag")).toBe("noindex, follow")
    expect(response.headers.get("link")).toBe(
      '</chainlink-functions/getting-started.md>; rel="alternate"; type="text/markdown"'
    )
  })

  it("advertises Markdown for deprecated and current VRF versions", async () => {
    const hidden = pageRequest("/vrf/v2/subscription", "text/html")
    const hiddenResponse = await onRequest(
      {
        url: new URL(hidden.url),
        request: hidden,
        rewrite: async () => {
          throw new Error("html requests must not rewrite")
        },
      } as never,
      async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    )
    expect(hiddenResponse).toBeInstanceOf(Response)
    if (!(hiddenResponse instanceof Response)) return
    expect(hiddenResponse.headers.get("x-robots-tag")).toBe("noindex, follow")
    expect(hiddenResponse.headers.get("link")).toBe('</vrf/v2/subscription.md>; rel="alternate"; type="text/markdown"')

    const current = pageRequest("/vrf/v2-5/getting-started", "text/html")
    const currentResponse = await onRequest(
      {
        url: new URL(current.url),
        request: current,
        rewrite: async () => {
          throw new Error("html requests must not rewrite")
        },
      } as never,
      async () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    )
    expect(currentResponse).toBeInstanceOf(Response)
    if (!(currentResponse instanceof Response)) return
    expect(currentResponse.headers.get("x-robots-tag")).toBeNull()
    expect(currentResponse.headers.get("link")).toBe(
      '</vrf/v2-5/getting-started.md>; rel="alternate"; type="text/markdown"'
    )
  })
})

describe("vercel middleware", () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    jest.restoreAllMocks()
  })

  function mockFetch(response: () => Response) {
    const fetchMock = jest.fn(async () => response())
    globalThis.fetch = fetchMock as typeof fetch
    return fetchMock
  }

  function fetchCall(fetchMock: ReturnType<typeof mockFetch>): { url: URL; init: RequestInit } {
    const [target, init] = fetchMock.mock.calls[0] as unknown as [URL | string, RequestInit]
    return { url: new URL(target.toString()), init }
  }

  it("writes the matcher as a string literal", () => {
    const source = readFileSync(middlewareSourcePath, "utf8")
    expect(source).not.toContain("MARKDOWN_NEGOTIATION_MATCHER")
    expect(config.matcher).toEqual([MARKDOWN_NEGOTIATION_MATCHER])
    expect(config.runtime).toBe("nodejs")
  })

  it("serves the markdown page when the caller asks for markdown", async () => {
    const fetchMock = mockFetch(
      () =>
        new Response("# Price Feeds", {
          headers: {
            "content-type": "text/markdown; charset=utf-8",
            "cache-control": "s-max-age=300, stale-while-revalidate",
            "cdn-cache-control": "max-age=300",
            "content-encoding": "br",
            "set-cookie": "_cfuvid=abc",
            "x-vercel-cache": "HIT",
            etag: 'W/"abc"',
          },
        })
    )
    const request = pageRequest("/data-feeds/price-feeds?lang=en", "text/markdown")
    request.headers.set("if-none-match", 'W/"old"')
    request.headers.set("cookie", "_vercel_jwt=token")
    request.headers.set("x-vercel-protection-bypass", "secret")

    const response = await middleware(request)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe("# Price Feeds")
    expect(response.headers.get("content-type")).toContain("text/markdown")
    expect(response.headers.get("etag")).toBe('W/"abc"')
    expect(response.headers.get("x-middleware-rewrite")).toBeNull()
    expect(response.headers.get("x-middleware-next")).toBeNull()

    // The page URL also serves HTML, so no shared cache may keep this response.
    expect(response.headers.get("vary")).toBe("Accept")
    expect(response.headers.get("cache-control")).toBe("private, no-cache")
    expect(response.headers.get("cdn-cache-control")).toBe("no-store")
    expect(response.headers.get("cloudflare-cdn-cache-control")).toBe("no-store")
    expect(response.headers.get("vercel-cdn-cache-control")).toBe("no-store")
    expect(response.headers.get("content-encoding")).toBeNull()
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(response.headers.get("x-vercel-cache")).toBeNull()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const { url, init } = fetchCall(fetchMock)
    expect(url.toString()).toBe("https://docs.chain.link/data-feeds/price-feeds.md?lang=en&markdown_fallback=1")
    expect(init.method).toBe("GET")
    expect(init.redirect).toBe("manual")
    const sent = new Headers(init.headers)
    expect(sent.get("accept")).toBe("text/markdown")
    expect(sent.get("x-markdown-fallback")).toBe("1")
    expect(sent.get("if-none-match")).toBe('W/"old"')
    expect(sent.get("cookie")).toBe("_vercel_jwt=token")
    expect(sent.get("x-vercel-protection-bypass")).toBe("secret")
  })

  it("asks for /index.md on the home page", async () => {
    const fetchMock = mockFetch(() => new Response("<html>home</html>", { headers: { "content-type": "text/html" } }))
    const response = await middleware(pageRequest("/", "text/markdown"))
    expect(response.status).toBe(200)
    expect(fetchCall(fetchMock).url.pathname).toBe("/index.md")
  })

  it.each([301, 304, 404])("passes a %i from the markdown route through", async (status) => {
    mockFetch(
      () =>
        new Response(null, {
          status,
          headers: status === 301 ? { location: "https://docs.chain.link/ccip/directory/mainnet.md" } : {},
        })
    )
    const response = await middleware(pageRequest("/ccip/supported-networks", "text/markdown"))
    expect(response.status).toBe(status)
    expect(response.headers.get("vary")).toBe("Accept")
    if (status === 301) {
      expect(response.headers.get("location")).toBe("https://docs.chain.link/ccip/directory/mainnet.md")
    }
  })

  it.each([
    [
      "throws",
      async () => {
        throw new Error("network down")
      },
    ],
    ["returns a 5xx", async () => new Response("error", { status: 500 })],
  ])("serves the html page when the markdown fetch %s", async (_label, fetchImpl) => {
    jest.spyOn(console, "error").mockImplementation(() => undefined)
    globalThis.fetch = jest.fn(fetchImpl) as typeof fetch

    const response = await middleware(pageRequest("/data-feeds/price-feeds", "text/markdown"))
    expect(response.headers.get("x-middleware-next")).toBe("1")
    expect(response.headers.get("link")).toBe('</data-feeds/price-feeds.md>; rel="alternate"; type="text/markdown"')
  })

  it("passes html through with a markdown link", async () => {
    const fetchMock = mockFetch(() => new Response(null))
    const response = await middleware(pageRequest("/data-feeds/price-feeds", "text/html"))
    expect(response.headers.get("x-middleware-next")).toBe("1")
    expect(response.headers.get("link")).toBe('</data-feeds/price-feeds.md>; rel="alternate"; type="text/markdown"')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("does not fetch markdown for an api path", async () => {
    const fetchMock = mockFetch(() => new Response(null))
    const response = await middleware(pageRequest("/api/page-markdown", "text/markdown"))
    expect(response.headers.get("link")).toBeNull()
    expect(response.headers.get("x-middleware-next")).toBe("1")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("advertises deprecation Markdown while keeping sunset pages noindex", async () => {
    const response = await middleware(pageRequest("/chainlink-automation/getting-started", "text/html"))
    expect(response.headers.get("x-middleware-next")).toBe("1")
    expect(response.headers.get("x-robots-tag")).toBe("noindex, follow")
    expect(response.headers.get("link")).toBe(
      '</chainlink-automation/getting-started.md>; rel="alternate"; type="text/markdown"'
    )
  })

  it("advertises Markdown for deprecated and current VRF versions", async () => {
    const hidden = await middleware(pageRequest("/vrf/v1/introduction", "text/html"))
    expect(hidden.headers.get("x-middleware-next")).toBe("1")
    expect(hidden.headers.get("x-robots-tag")).toBe("noindex, follow")
    expect(hidden.headers.get("link")).toBe('</vrf/v1/introduction.md>; rel="alternate"; type="text/markdown"')

    const current = await middleware(pageRequest("/vrf/v2-5/migration-from-v1", "text/html"))
    expect(current.headers.get("x-middleware-next")).toBe("1")
    expect(current.headers.get("x-robots-tag")).toBeNull()
    expect(current.headers.get("link")).toBe('</vrf/v2-5/migration-from-v1.md>; rel="alternate"; type="text/markdown"')
  })
})
