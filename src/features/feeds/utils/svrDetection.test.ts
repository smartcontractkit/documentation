import { jest } from "@jest/globals"

// feedVisibility imports the Supabase-backed category helpers; stub the client
// so SVR detection can be tested without import.meta.env.
jest.unstable_mockModule("../../../db/supabase.ts", () => ({
  getSupabaseClient: () => null,
  supabase: {},
}))

const {
  getSvrBadgeLabel,
  getSvrDisplayName,
  getSvrType,
  getSvrTypeDocLink,
  getSvrTypesOnNetwork,
  isBetaSvrType,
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

describe("isSvr2Feed", () => {
  it("detects the RDD -v2-svr path", () => {
    expect(isSvr2Feed(feed({ path: "link-usd-v2-svr" }))).toBe(true)
  })

  it("detects v2-svr and svr-fallback display names", () => {
    expect(isSvr2Feed(feed({ name: "LINK / USD (v2-svr)" }))).toBe(true)
    expect(isSvr2Feed(feed({ name: "LINK / USD (svr-fallback)" }))).toBe(true)
  })

  it("does not flag classic SVR feeds", () => {
    expect(isSvr2Feed(feed({ path: "link-usd-svr" }))).toBe(false)
    expect(isSvr2Feed(feed({ path: "link-usd-shared-svr", svrDisplayLabel: "Shared SVR" }))).toBe(false)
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
  it("labels SVR 2.0 feeds as SVR 2.0", () => {
    expect(getSvrType(feed({ path: "link-usd-v2-svr", svrDisplayLabel: "Aave SVR" }))).toBe(SVR_2_LABEL)
    expect(getSvrType(feed({ name: "LINK / USD (svr-fallback)" }))).toBe(SVR_2_LABEL)
  })

  it("keeps existing variant labels", () => {
    expect(getSvrType(feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }))).toBe("Aave SVR")
    expect(getSvrType(feed({ path: "link-usd-shared-svr", svrDisplayLabel: "Shared SVR" }))).toBe("Shared SVR")
  })

  it("uses the default label when no RDD label is provided", () => {
    expect(getSvrType(feed({ path: "eth-usd-svr" }))).toBe(DEFAULT_SVR_LABEL)
  })

  it("returns null for non-SVR feeds", () => {
    expect(getSvrType(feed())).toBeNull()
  })
})

describe("isBetaSvrType", () => {
  it("marks only SVR 2.0 as beta", () => {
    expect(isBetaSvrType(SVR_2_LABEL)).toBe(true)
    expect(isBetaSvrType("Aave SVR")).toBe(false)
    expect(isBetaSvrType("Shared SVR")).toBe(false)
    expect(isBetaSvrType(null)).toBe(false)
  })
})

describe("SVR lookups", () => {
  it("links SVR 2.0 to the SVR overview", () => {
    expect(getSvrTypeDocLink(SVR_2_LABEL)).toBe("/data-feeds/svr-feeds")
  })

  it("collects SVR 2.0 alongside legacy labels", () => {
    const network = {
      metadata: [
        feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" }),
        feed({ path: "link-usd-v2-svr" }),
        feed(),
      ],
    }
    expect(getSvrTypesOnNetwork(network)).toEqual(["Aave SVR", "SVR 2.0"])
  })

  it("finds SVR feeds on the SVR page even when secondaryProxyAddress is missing", () => {
    const network = { metadata: [feed({ path: "link-usd-svr", svrDisplayLabel: "Aave SVR" })] }
    expect(networkHasSvrFeeds(network, "svr")).toBe(true)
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

describe("getSvrBadgeLabel", () => {
  it("merges beta into the SVR 2.0 label", () => {
    expect(getSvrBadgeLabel(SVR_2_LABEL)).toBe("SVR 2.0 (Beta)")
    expect(getSvrBadgeLabel("Aave SVR")).toBe("Aave SVR")
  })
})
