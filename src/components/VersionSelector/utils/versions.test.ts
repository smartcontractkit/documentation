import { describe, expect, test } from "@jest/globals"
import {
  buildVersionUrl,
  detectApiReference,
  getAvailableVersionsForPage,
  getSelectableVersions,
  getVersionUrlPrefix,
  parseApiReferencePath,
} from "./versions.ts"
import type { ProductConfig } from "../types/index.ts"
import { isPageAvailableInVersion } from "@config/versions/page-availability.ts"

const ccip: ProductConfig = { name: "ccip", basePath: "/ccip/api-reference" }
const chainlinkLocal: ProductConfig = { name: "chainlink-local", basePath: "/chainlink-local/api-reference" }

describe("parseApiReferencePath", () => {
  test.each([
    [
      "/ccip/evm/api-reference/v2.0.0/overview",
      { product: "ccip", vmType: "evm", version: "v2.0.0", page: "overview" },
    ],
    [
      "/ccip/v1/evm/api-reference/v1.6.1/client",
      { product: "ccip", urlPrefix: "v1", vmType: "evm", version: "v1.6.1", page: "client" },
    ],
    [
      "/ccip/v1/svm/api-reference/v1.6.0/overview",
      { product: "ccip", urlPrefix: "v1", vmType: "svm", version: "v1.6.0", page: "overview" },
    ],
    [
      "/chainlink-local/api-reference/v0.3.1/aggregator-interface",
      { product: "chainlink-local", version: "v0.3.1", page: "aggregator-interface" },
    ],
    ["/ccip/v1/evm/api-reference", { product: "ccip", urlPrefix: "v1", vmType: "evm" }],
  ])("parses %s", (path, expected) => {
    expect(parseApiReferencePath(path)).toEqual(expected)
  })

  test("returns null for non API reference paths", () => {
    expect(parseApiReferencePath("/ccip/overview")).toBeNull()
    expect(parseApiReferencePath("/ccip/v1/evm/service-limits")).toBeNull()
  })
})

describe("detectApiReference", () => {
  test("recognises the canonical CCIP v2 API reference URL", () => {
    expect(detectApiReference("/ccip/evm/api-reference/v2.0.0/overview")).toEqual({
      isApiReference: true,
      product: "ccip",
      isVersioned: true,
    })
  })

  test("recognises the /ccip/v1/... API reference URL", () => {
    expect(detectApiReference("/ccip/v1/evm/api-reference/v1.6.1/client")).toEqual({
      isApiReference: true,
      product: "ccip",
      isVersioned: true,
    })
  })

  test("ignores products without a version config", () => {
    expect(detectApiReference("/data-feeds/api-reference/v1.0.0/foo")).toEqual({
      isApiReference: true,
      product: undefined,
      isVersioned: true,
    })
  })
})

describe("getVersionUrlPrefix", () => {
  test("v2.0.0 is canonical, v1.x API references live under /ccip/v1", () => {
    expect(getVersionUrlPrefix("ccip", "v2.0.0", "evm")).toBe("")
    expect(getVersionUrlPrefix("ccip", "v1.6.1", "evm")).toBe("v1")
    expect(getVersionUrlPrefix("ccip", "v1.5.0", "evm")).toBe("v1")
  })

  test("non-CCIP products have no URL prefix", () => {
    expect(getVersionUrlPrefix("chainlink-local", "v0.3.1")).toBe("")
  })
})

describe("getSelectableVersions", () => {
  test("offers every v1.x EVM API reference from a /ccip/v1 page", () => {
    expect(getSelectableVersions("ccip", "/ccip/v1/evm/api-reference/v1.6.1/client")).toEqual([
      "v1.6.1",
      "v1.6.0",
      "v1.5.1",
      "v1.5.0",
    ])
  })

  test("does not cross the docs-version boundary from a canonical v2 page", () => {
    expect(getSelectableVersions("ccip", "/ccip/evm/api-reference/v2.0.0/overview")).toEqual(["v2.0.0"])
  })

  test("single-version chain families have nothing to select", () => {
    expect(getSelectableVersions("ccip", "/ccip/v1/svm/api-reference/v1.6.0/overview")).toEqual(["v1.6.0"])
  })

  test("lists every chainlink-local API version", () => {
    const versions = getSelectableVersions("chainlink-local", "/chainlink-local/api-reference/v0.3.1/index")
    expect(versions[0]).toBe("v0.3.1")
    expect(versions).toContain("v0.2.1")
  })
})

describe("buildVersionUrl", () => {
  test("keeps the /ccip/v1 prefix and the page slug", () => {
    expect(buildVersionUrl(ccip, "/ccip/v1/evm/api-reference/v1.6.1/client", "v1.6.1", "v1.5.0")).toBe(
      "/ccip/v1/evm/api-reference/v1.5.0/client"
    )
  })

  test("keeps the chain family for CCIP", () => {
    expect(buildVersionUrl(ccip, "/ccip/v1/evm/api-reference/v1.5.0/burn-mint-erc20", "v1.5.0", "v1.6.1")).toBe(
      "/ccip/v1/evm/api-reference/v1.6.1/burn-mint-erc20"
    )
  })

  test("builds canonical v2 URLs without a docs-version prefix", () => {
    expect(buildVersionUrl(ccip, "/ccip/evm/api-reference/v2.0.0/overview", "v2.0.0", "v2.0.0")).toBe(
      "/ccip/evm/api-reference/v2.0.0/overview"
    )
  })

  test("handles products without a chain family", () => {
    expect(
      buildVersionUrl(chainlinkLocal, "/chainlink-local/api-reference/v0.3.1/aggregator-interface", "v0.3.1", "v0.2.1")
    ).toBe("/chainlink-local/api-reference/v0.2.1/aggregator-interface")
  })

  test("switching to the version index drops the page slug", () => {
    expect(buildVersionUrl(ccip, "/ccip/v1/evm/api-reference/v1.6.1", "v1.6.1", "v1.6.0")).toBe(
      "/ccip/v1/evm/api-reference/v1.6.0"
    )
  })
})

describe("isPageAvailableInVersion", () => {
  test("pages without an entry exist in every version", () => {
    expect(isPageAvailableInVersion("ccip", "client", "v1.5.0")).toBe(true)
    expect(isPageAvailableInVersion("ccip", undefined, "v1.5.0")).toBe(true)
  })

  test("notAvailableIn excludes only the listed versions", () => {
    expect(isPageAvailableInVersion("ccip", "burn-mint-erc20", "v1.5.0")).toBe(false)
    expect(isPageAvailableInVersion("ccip", "burn-mint-erc20", "v1.6.1")).toBe(true)
  })

  test("onlyAvailableIn restricts to the listed versions", () => {
    expect(isPageAvailableInVersion("chainlink-local", "mock-evm2evm-offramp", "v0.2.1")).toBe(true)
    expect(isPageAvailableInVersion("chainlink-local", "mock-evm2evm-offramp", "v0.3.1")).toBe(false)
  })
})

describe("getAvailableVersionsForPage", () => {
  test("drops versions that do not document the page", () => {
    // burn-mint-erc20 does not exist in v1.5.0
    expect(getAvailableVersionsForPage("ccip", "/ccip/v1/evm/api-reference/v1.5.1/burn-mint-erc20")).toEqual([
      "v1.6.1",
      "v1.6.0",
      "v1.5.1",
    ])
  })

  test("keeps a page restricted to a single version", () => {
    expect(
      getAvailableVersionsForPage("chainlink-local", "/chainlink-local/api-reference/v0.2.1/mock-evm2evm-offramp")
    ).toEqual(["v0.2.1"])
  })

  test("never hides the version in the URL", () => {
    // v1.5.0 has no burn-mint-erc20 page, but the reader is on it, so it stays selectable
    expect(getAvailableVersionsForPage("ccip", "/ccip/v1/evm/api-reference/v1.5.0/burn-mint-erc20")).toContain("v1.5.0")
  })

  test("pages with no availability entry keep every version in the set", () => {
    expect(getAvailableVersionsForPage("ccip", "/ccip/v1/evm/api-reference/v1.6.1/client")).toEqual([
      "v1.6.1",
      "v1.6.0",
      "v1.5.1",
      "v1.5.0",
    ])
  })
})

describe("versions published but absent from ALL", () => {
  // v1.6.2 / v1.6.3 exist on disk but are deliberately left out of ALL (their sidebar entries are
  // commented out). They must still keep the /ccip/v1 prefix, or their canonical/alternate links
  // point at /ccip/evm/api-reference/... which does not exist.
  test.each(["v1.6.2", "v1.6.3"])("%s keeps the /ccip/v1 prefix", (version) => {
    expect(getVersionUrlPrefix("ccip", version, "evm")).toBe("v1")
    expect(buildVersionUrl(ccip, `/ccip/v1/evm/api-reference/${version}/client`, version, version)).toBe(
      `/ccip/v1/evm/api-reference/${version}/client`
    )
  })

  test("an unlisted version inherits the current page's prefix", () => {
    // Guards against a future version being added to content without a URL_PREFIXES entry.
    expect(buildVersionUrl(ccip, "/ccip/v1/evm/api-reference/v1.6.1/client", "v1.6.1", "v1.9.9")).toBe(
      "/ccip/v1/evm/api-reference/v1.9.9/client"
    )
  })

  test("an explicit empty prefix still wins over the current prefix", () => {
    // v2.0.0 is canonical, so it must not inherit "v1" from a v1 page.
    expect(buildVersionUrl(ccip, "/ccip/v1/evm/api-reference/v1.6.1/client", "v1.6.1", "v2.0.0")).toBe(
      "/ccip/evm/api-reference/v2.0.0/client"
    )
  })
})
