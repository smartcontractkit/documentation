import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { GET } from "../../../pages/[...path].md.js"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function pageContext(pathname: string, headers?: HeadersInit) {
  const url = new URL(pathname, "https://docs.chain.link")
  return {
    params: { path: url.pathname.replace(/^\//, "").replace(/\.md$/, "") },
    request: new Request(url, { headers }),
  }
}

describe("markdown html fallback", () => {
  it.each(["any-api/introduction", "chainlink-functions/getting-started", "vrf/v2/subscription"])(
    "serves a deprecation notice for %s without falling back to HTML",
    async (docsPath) => {
      const fetchMock = jest.fn()
      globalThis.fetch = fetchMock as typeof fetch
      const response = await GET(pageContext(`/${docsPath}.md?markdown_fallback=1`) as never)
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toContain("text/markdown")
      expect(await response.text()).toContain("is deprecated.")
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it("returns the html page when the markdown file is missing", async () => {
    const fetchMock = jest.fn(async () => {
      return new Response("<html>changelog</html>", {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          link: '</changelog.md>; rel="alternate"; type="text/markdown"',
          "content-length": "24",
        },
      })
    })
    globalThis.fetch = fetchMock as typeof fetch

    const response = await GET(pageContext("/changelog.md?markdown_fallback=1") as never)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/html")
    expect(response.headers.get("link")).toBeNull()
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(await response.text()).toContain("changelog")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [target, init] = fetchMock.mock.calls[0] as unknown as [URL | string, RequestInit]
    const targetUrl = new URL(target instanceof Request ? target.url : target.toString())
    expect(targetUrl.pathname).toBe("/changelog")
    expect(targetUrl.searchParams.has("markdown_fallback")).toBe(false)
    expect(new Headers(init.headers).get("accept")).toBe("text/html")
  })

  it("maps the home markdown miss back to /", async () => {
    const fetchMock = jest.fn(async () => new Response("<html>home</html>", { status: 200 }))
    globalThis.fetch = fetchMock as typeof fetch

    const response = await GET(
      pageContext("/index.md?markdown_fallback=1", {
        "x-markdown-fallback": "1",
        cookie: "_vercel_jwt=token",
        "x-vercel-protection-bypass": "secret",
      }) as never
    )
    expect(response.status).toBe(200)
    const [target, init] = fetchMock.mock.calls[0] as unknown as [URL | string, RequestInit]
    expect(new URL(target.toString()).pathname).toBe("/")
    // Previews behind deployment protection need these to load the HTML page.
    const sent = new Headers(init.headers)
    expect(sent.get("cookie")).toBe("_vercel_jwt=token")
    expect(sent.get("x-vercel-protection-bypass")).toBe("secret")
  })

  it("keeps a direct miss as 404 with a useful Markdown body", async () => {
    const fetchMock = jest.fn()
    globalThis.fetch = fetchMock as typeof fetch

    const response = await GET(pageContext("/changelog.md") as never)
    expect(response.status).toBe(404)
    expect(response.headers.get("content-type")).toContain("text/markdown")
    expect(response.headers.get("x-robots-tag")).toBe("noindex, follow")
    const body = await response.text()
    expect(body).toContain("# Page not found")
    expect(body).toContain("This page was removed or moved.")
    expect(body).toContain("- Index of all pages: https://docs.chain.link/llms.txt")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("suggests the closest pages that still exist", async () => {
    const response = await GET(pageContext("/vrf/v2/subscriptionz.md") as never)
    expect(response.status).toBe(404)
    expect(await response.text()).toContain(
      "- Closest matches: https://docs.chain.link/vrf/v2.md, https://docs.chain.link/vrf.md"
    )
  })

  it.each([
    ["/docs/selecting-data-feeds.md", "/data-feeds/selecting-data-feeds.md"],
    ["/docs/any-api/api-reference.md", "/any-api/api-reference.md"],
    ["/docs/vrf/v2/subscription.md", "/vrf/v2/subscription.md"],
    ["/docs/addresses-and-job-specs.md", "/"],
  ])("301s the retired URL %s to %s", async (source, destination) => {
    const response = await GET(pageContext(source) as never)
    expect(response.status).toBe(301)
    expect(response.headers.get("location")).toBe(destination)
  })

  it("returns markdown for a versioned api reference page", async () => {
    const fetchMock = jest.fn()
    globalThis.fetch = fetchMock as typeof fetch

    const client = await GET(pageContext("/ccip/v1/evm/api-reference/v1.6.0/client.md") as never)
    expect(client.status).toBe(200)
    expect(client.headers.get("content-type")).toContain("text/markdown")
    expect(await client.text()).toContain("# CCIP v1.6.0 Client Library API Reference")

    const index = await GET(pageContext("/ccip/v1/evm/api-reference/v1.6.0.md?markdown_fallback=1") as never)
    expect(index.status).toBe(200)
    expect(await index.text()).toContain("# CCIP v1.6.0 API Reference")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("still returns markdown for a real page", async () => {
    const fetchMock = jest.fn()
    globalThis.fetch = fetchMock as typeof fetch

    const response = await GET(pageContext("/cre/getting-started/cli-installation.md?markdown_fallback=1") as never)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/markdown")
    expect(await response.text()).toContain("Installing the CRE CLI")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("moved CCIP markdown pages", () => {
  it("301s a moved page to its .md, keeping the query", async () => {
    const response = await GET(pageContext("/ccip/api-reference/aptos/v1.6.0/client.md?lang=fr") as never)
    expect(response.status).toBe(301)
    expect(response.headers.get("location")).toBe("/ccip/v1/aptos/api-reference/v1.6.0/client.md?lang=fr")
  })

  // The CCIP Directory is built from data and has no markdown version.
  it.each([
    ["/ccip/directory.md", "/ccip/directory/mainnet"],
    ["/ccip/supported-networks.md", "/ccip/directory/mainnet"],
    ["/ccip/supported-networks/mainnet.md", "/ccip/directory/mainnet"],
    ["/ccip/supported-networks/testnet.md", "/ccip/directory/testnet"],
    ["/ccip/supported-networks/v1_2_0/mainnet.md", "/ccip/directory/mainnet"],
    ["/ccip/supported-networks/v1_2_0/testnet.md", "/ccip/directory/testnet"],
  ])("301s %s to the HTML page %s, without the query", async (source, destination) => {
    const response = await GET(pageContext(`${source}?lang=fr`) as never)
    expect(response.status).toBe(301)
    expect(response.headers.get("location")).toBe(destination)
    expect((await GET(pageContext(`${destination}.md`) as never)).status).toBe(404)
  })
})

describe("markdown cache validators", () => {
  const pathname = "/ace/supported-networks.md"

  const getMarkdown = (headers?: HeadersInit) => GET(pageContext(pathname, headers) as never)

  it("returns both validators and revalidates the rendered Markdown by ETag", async () => {
    const initial = await getMarkdown()
    expect(initial.status).toBe(200)
    const etag = initial.headers.get("etag") ?? ""
    const lastModified = initial.headers.get("last-modified") ?? ""
    expect(etag).toMatch(/^W\/"[a-f0-9]{64}"$/)
    expect(new Date(lastModified).toUTCString()).toBe(lastModified)

    const response = await getMarkdown({ "If-None-Match": `"stale", ${etag.slice(2)}` })
    expect(response.status).toBe(304)
    expect(response.body).toBeNull()
    expect(response.headers.get("etag")).toBe(etag)
    expect(response.headers.get("last-modified")).toBe(lastModified)
    expect(response.headers.get("cache-control")).toBe(initial.headers.get("cache-control"))
  })

  it("revalidates by date when If-None-Match is absent", async () => {
    const initial = await getMarkdown()
    const lastModified = initial.headers.get("last-modified") ?? ""

    const unchanged = await getMarkdown({ "If-Modified-Since": lastModified })
    expect(unchanged.status).toBe(304)
    expect(unchanged.body).toBeNull()

    const stale = await getMarkdown({ "If-None-Match": '"stale"', "If-Modified-Since": lastModified })
    expect(stale.status).toBe(200)
    expect(await stale.text()).toContain("# Supported Networks")
  })
})
