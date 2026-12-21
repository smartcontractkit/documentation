import { jest } from "@jest/globals"

// feedVisibility imports the Supabase-backed category helpers; stub the client
// so SVR detection can be tested without import.meta.env.
jest.unstable_mockModule("../../../db/supabase.ts", () => ({
  getSupabaseClient: () => null,
  supabase: {},
}))

const {
  getSvrDisplayName,
  getSvrLabels,
  getSvrType,
  getSvrTypeDocLink,
  getSvrTypesOnNetwork,
  isSvr2Type,
  isSvr2Feed,
  isSvrFeed,
  networkHasSvrFeeds,
  DEFAULT_SVR_LABEL,
  SVR_2_LABEL,
} = await import("./svrDetection.ts")

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const feed = (overrides: Record<string, unknown> = {}): any => ({
  name: "LINK / USD",
  path: "link-usd",
  contractAddress: "0x0000000000000000000000000000000000000001",
  ...overrides,
})

const legacyAave = (overrides: Record<string, unknown> = {}) =>
  feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR", secondaryProxyAddress: "0xsecondary", ...overrides })

describe("isSvr2Feed", () => {
  it("detects the -v2-svr path", () => {
    expect(isSvr2Feed(feed({ path: "link-usd-v2-svr" }))).toBe(true)
  })

  it("detects v2-svr and svr-fallback display names", () => {
    expect(isSvr2Feed(feed({ name: "LINK / USD (v2-svr)" }))).toBe(true)
    expect(isSvr2Feed(feed({ name: "LINK / USD (svr-fallback)" }))).toBe(true)
  })

  it("does not flag legacy dual-aggregator SVR feeds", () => {
    expect(isSvr2Feed(legacyAave())).toBe(false)
    expect(
      isSvr2Feed(
        feed({ path: "link-usd-shared-svr", svrDisplayLabel: "Shared SVR", secondaryProxyAddress: "0xsecondary" })
      )
    ).toBe(false)
  })

  it("treats a single-proxy SVR feed as SVR 2.0", () => {
    // Store-backed cutovers keep their old name/label but drop secondaryProxyAddress.
    expect(isSvr2Feed(feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }))).toBe(true)
    expect(isSvr2Feed(feed({ path: "arb-usd-svr", svrDisplayLabel: "Aave SVR" }))).toBe(true)
  })
})

describe("isSvrFeed", () => {
  it("detects feeds by svrDisplayLabel when secondaryProxyAddress is gone", () => {
    expect(isSvrFeed(feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }))).toBe(true)
  })

  it("still detects feeds that only have a secondaryProxyAddress", () => {
    expect(isSvrFeed(feed({ secondaryProxyAddress: "0x0000000000000000000000000000000000000002" }))).toBe(true)
  })

  it("detects SVR 2.0 feeds even without a label or secondary proxy", () => {
    expect(isSvrFeed(feed({ path: "arb-usd-v2-svr" }))).toBe(true)
  })

  it("falls back to the -svr path suffix", () => {
    expect(isSvrFeed(feed({ path: "eth-usd-svr" }))).toBe(true)
  })

  it("ignores standard feeds", () => {
    expect(isSvrFeed(feed())).toBe(false)
  })
})

describe("getSvrType", () => {
  it("returns the variant label", () => {
    expect(getSvrType(feed({ path: "link-usd-v2-svr", svrDisplayLabel: "Aave SVR" }))).toBe("Aave SVR")
    expect(getSvrType(feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }))).toBe("Aave SVR")
  })

  it("keeps variant labels for dual-aggregator feeds", () => {
    expect(getSvrType(legacyAave())).toBe("Aave SVR")
    expect(
      getSvrType(
        feed({ path: "link-usd-shared-svr", svrDisplayLabel: "Shared SVR", secondaryProxyAddress: "0xsecondary" })
      )
    ).toBe("Shared SVR")
  })

  it("uses the default label when no label is provided", () => {
    expect(getSvrType(feed({ path: "eth-usd-svr", secondaryProxyAddress: "0xsecondary" }))).toBe(DEFAULT_SVR_LABEL)
    expect(getSvrType(feed({ path: "eth-usd-v2-svr" }))).toBe(DEFAULT_SVR_LABEL)
  })

  it("returns null for non-SVR feeds", () => {
    expect(getSvrType(feed())).toBeNull()
  })
})

describe("getSvrLabels", () => {
  it("adds SVR 2.0 as a separate label for single-proxy cutovers", () => {
    expect(getSvrLabels(feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }))).toEqual(["Aave SVR", "SVR 2.0"])
    expect(getSvrLabels(feed({ path: "arb-usd-svr", svrDisplayLabel: "Aave SVR" }))).toEqual(["Aave SVR", "SVR 2.0"])
  })

  it("adds SVR 2.0 as a separate label for -v2-svr feeds", () => {
    expect(getSvrLabels(feed({ path: "link-usd-v2-svr", svrDisplayLabel: "Aave SVR" }))).toEqual([
      "Aave SVR",
      "SVR 2.0",
    ])
    expect(getSvrLabels(feed({ path: "link-usd-v2-svr" }))).toEqual([DEFAULT_SVR_LABEL, SVR_2_LABEL])
  })

  it("returns only the variant for legacy dual-aggregator feeds", () => {
    expect(getSvrLabels(legacyAave())).toEqual(["Aave SVR"])
  })

  it("returns no labels for non-SVR feeds", () => {
    expect(getSvrLabels(feed())).toEqual([])
  })
})

describe("isSvr2Type", () => {
  it("matches only the SVR 2.0 label", () => {
    expect(isSvr2Type(SVR_2_LABEL)).toBe(true)
    expect(isSvr2Type("Aave SVR")).toBe(false)
    expect(isSvr2Type("Shared SVR")).toBe(false)
    expect(isSvr2Type(null)).toBe(false)
  })
})

describe("SVR lookups", () => {
  it("links SVR 2.0 to the SVR overview", () => {
    expect(getSvrTypeDocLink(SVR_2_LABEL)).toBe("/data-feeds/svr-feeds/searcher-onboarding-svr-2")
  })

  it("keeps variant anchors", () => {
    expect(getSvrTypeDocLink("Aave SVR")).toBe("/data-feeds/svr-feeds#aave-svr-feeds")
    expect(getSvrTypeDocLink("Shared SVR")).toBe("/data-feeds/svr-feeds#svr-shared")
  })

  it("collects variant and SVR 2.0 labels on a network", () => {
    const network = {
      metadata: [legacyAave(), feed({ path: "link-usd-v2-svr" }), feed()],
    }
    expect(getSvrTypesOnNetwork(network)).toEqual(["Aave SVR", DEFAULT_SVR_LABEL, SVR_2_LABEL])
  })

  it("detects SVR 2.0 cutovers without a secondaryProxyAddress", () => {
    // Single-proxy cutovers are SVR feeds everywhere, but the Atlas and Ethereum
    // searcher tables only list legacy dual-aggregator feeds.
    const network = { metadata: [feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" })] }
    expect(networkHasSvrFeeds(network, "default")).toBe(true)
    expect(networkHasSvrFeeds(network, "svr")).toBe(false)
    expect(networkHasSvrFeeds(network, "svrAtlas")).toBe(false)
  })

  it("still finds legacy dual-aggregator feeds in the searcher tables", () => {
    const network = { metadata: [legacyAave()] }
    expect(networkHasSvrFeeds(network, "svr")).toBe(true)
    expect(networkHasSvrFeeds(network, "svrAtlas")).toBe(true)
  })
})

describe("getSvrDisplayName", () => {
  it("strips internal SVR 2.0 markers from the name", () => {
    expect(getSvrDisplayName(feed({ name: "ARB / USD (v2-svr)" }))).toBe("ARB / USD")
    expect(getSvrDisplayName(feed({ name: "ETH / USD (svr-fallback)" }))).toBe("ETH / USD")
  })

  it("leaves standard names alone", () => {
    expect(getSvrDisplayName(feed())).toBe("LINK / USD")
  })
})
