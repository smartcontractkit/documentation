import { jest } from "@jest/globals"

// feedMetadata pulls in the Supabase-backed category helpers; stub the client
// so the visibility predicates can be tested without import.meta.env.
jest.unstable_mockModule("../../../db/supabase.ts", () => ({
  getSupabaseClient: () => null,
  supabase: {},
}))

const { is247Stream, get247Category, matches247StreamFilter } = await import("./twentyFourSeven.ts")
const {
  is247USEquitiesStream,
  matches247USEquitiesStreamFilter,
  is247TokenizedEquityFeed,
  isRegularHoursOnlyFeed,
  isIndexStreamFeed,
  getIndexStreamRegion,
  matchesIndexStreamFilter,
  is24x5StreamFeed,
  getTwapWindowSeconds,
} = await import("./feedMetadata.ts")
const { isFeedVisible, isXstocksTokenizedEquityFeed, shouldHideAddress, shouldHideStreamFeedId } =
  await import("./feedVisibility.ts")

const verifierStream = (docs: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
  contractType: "verifier",
  feedId: "0xfeed",
  pair: ["AAPL", "USD"],
  ...overrides,
  docs,
})

const nonVerifierFeed = (docs: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
  contractType: "aggregator",
  ...overrides,
  docs,
})

describe("is247Stream", () => {
  it.each(["247", "247Perps", "247-TWAP", "247CustomPrice"])("detects stream attributeType %s", (attributeType) => {
    expect(is247Stream(verifierStream({ attributeType }))).toBe(true)
  })

  it.each(["247CustomPrice", "247Smoothed"])("excludes Data Feeds attributeType %s", (attributeType) => {
    expect(is247Stream(nonVerifierFeed({ attributeType }))).toBe(false)
  })

  it("detects the 247Price feed type", () => {
    expect(is247Stream(verifierStream({ feedType: "247Price" }))).toBe(true)
    expect(is247Stream(verifierStream({}, { feedType: "247Price" }))).toBe(true)
  })

  it.each(["PerpsPrice", "TWAP", "Equities", undefined])("rejects attributeType %s", (attributeType) => {
    expect(is247Stream(verifierStream({ attributeType, feedType: "Crypto" }))).toBe(false)
  })
})

describe("get247Category", () => {
  it.each([
    ["247", "twap"],
    ["247-TWAP", "twap"],
    ["247Perps", "perps"],
    ["247CustomPrice", "perps"],
    ["247Smoothed", "smoothed"],
  ])("maps verifier stream attributeType %s to %s", (attributeType, category) => {
    expect(get247Category(verifierStream({ attributeType }))).toBe(category)
  })

  it.each([
    ["247CustomPrice", "smoothed"],
    ["247Smoothed", "smoothed"],
  ])("maps non-verifier Data Feeds attributeType %s to %s", (attributeType, category) => {
    expect(get247Category(nonVerifierFeed({ attributeType }))).toBe(category)
  })

  it.each(["PerpsPrice", "TWAP", "EquityPrice", undefined])("does not classify attributeType %s", (attributeType) => {
    expect(get247Category(verifierStream({ attributeType }))).toBeUndefined()
  })

  it("does not infer a product from the 247Price feed type alone", () => {
    expect(get247Category(verifierStream({ feedType: "247Price" }))).toBeUndefined()
    expect(is247Stream(verifierStream({ feedType: "247Price" }))).toBe(true)
  })
})

describe("isFeedVisible for streamsRwa", () => {
  it("shows 24/7 stream products", () => {
    expect(
      isFeedVisible(verifierStream({ attributeType: "247", feedType: "247Price", schema: "v2" }), "streamsRwa")
    ).toBe(true)
    expect(
      isFeedVisible(verifierStream({ attributeType: "247Perps", feedType: "247Price", schema: "v3" }), "streamsRwa")
    ).toBe(true)
    expect(
      isFeedVisible(
        verifierStream({
          attributeType: "247CustomPrice",
          feedType: "247Price",
          schema: "v11",
          assetClass: "Equities",
        }),
        "streamsRwa"
      )
    ).toBe(true)
  })

  it("keeps the 24/7 Smoothed Data Feeds product off the streams page", () => {
    expect(
      isFeedVisible(
        nonVerifierFeed({ attributeType: "247CustomPrice", feedType: "247Price", assetClass: "Equities" }),
        "streamsRwa"
      )
    ).toBe(false)
  })

  it("includes 24/7 US Equities streams without the dedicated-page option", () => {
    const feed = verifierStream({
      attributeType: "247CustomPrice",
      feedType: "247Price",
      schema: "v11",
      assetClass: "Equities",
    })

    expect(isFeedVisible(feed, "streamsRwa")).toBe(true)
    expect(isFeedVisible(feed, "streamsRwa", "", { show247USEquities: true })).toBe(true)
  })

  it("still respects the hidden flag for 24/7 US Equities streams", () => {
    const feed = verifierStream({
      attributeType: "247CustomPrice",
      feedType: "247Price",
      schema: "v11",
      assetClass: "Equities",
      hidden: true,
    })

    expect(isFeedVisible(feed, "streamsRwa", "", { show247USEquities: true })).toBe(false)
  })

  it("still hides streams flagged hidden in the reference data", () => {
    expect(
      isFeedVisible(
        verifierStream({ attributeType: "247", feedType: "247Price", schema: "v2", hidden: true }),
        "streamsRwa"
      )
    ).toBe(false)
  })

  it("keeps PerpsPrice streams off the RWA page for now", () => {
    expect(
      isFeedVisible(verifierStream({ attributeType: "PerpsPrice", feedType: "PerpsPrice", schema: "v3" }), "streamsRwa")
    ).toBe(false)
  })

  it("excludes 24/7 streams from the other category filters", () => {
    const twentyFourSeven = verifierStream({ attributeType: "247", feedType: "247Price", schema: "v2" })

    expect(isFeedVisible(twentyFourSeven, "streamsRwa", "", { streamCategoryFilter: "equities" })).toBe(false)
    expect(isFeedVisible(twentyFourSeven, "streamsRwa", "", { streamCategoryFilter: "all" })).toBe(true)
  })
})

describe("shouldHideAddress", () => {
  it.each([
    "0xd467dc4668dd8fdd762c7d18a198e85f380d0ed7",
    "0x137ede0803edc0470a2fede55493bc66232b6670",
    "0xaf992a6ad37b4878cf9c31f082b178860e268ce3",
  ])("hides explicitly listed proxy address %s", (proxyAddress) => {
    expect(shouldHideAddress({ proxyAddress, docs: {} })).toBe(true)
  })

  it("leaves unlisted proxy addresses alone", () => {
    expect(shouldHideAddress({ proxyAddress: "0x1234", docs: {} })).toBe(false)
  })

  it("keeps Robinhood 24/5 tokenized equity addresses visible", () => {
    expect(
      shouldHideAddress({
        proxyAddress: "0x2222222222222222222222222222222222222222",
        docs: {
          blockchainName: "Robinhood",
          productTypeCode: "primaryTokenizedPrice",
          productSubType: "calculatedPrice",
        },
      })
    ).toBe(false)
  })

  it("hides calculated-price tokenized equity addresses (Ondo, Coinbase)", () => {
    expect(
      shouldHideAddress({
        proxyAddress: "0x1111111111111111111111111111111111111111",
        docs: { assetClass: "Equity", productTypeCode: "primaryTokenizedPrice", productSubType: "calculatedPrice" },
      })
    ).toBe(true)
  })

  it("hides 24/7 tokenized equity feed addresses for every provider", () => {
    const xStocks = {
      contractType: "",
      proxyAddress: "0x61340784b9fc02bc737b9cd48e416769857b7de6",
      docs: { attributeType: "247CustomPrice" },
    }
    const robinhood247 = {
      proxyAddress: "0x4444444444444444444444444444444444444444",
      docs: {
        blockchainName: "Robinhood",
        attributeType: "247CustomPrice",
        productTypeCode: "247",
      },
    }
    expect(shouldHideAddress(xStocks)).toBe(true)
    expect(shouldHideAddress(robinhood247)).toBe(true)
  })

  it("keeps ordinary feed addresses visible", () => {
    expect(
      shouldHideAddress({
        proxyAddress: "0x3333333333333333333333333333333333333333",
        docs: { assetClass: "Crypto", productTypeCode: "RefPrice" },
      })
    ).toBe(false)
  })
})

describe("shouldHideStreamFeedId", () => {
  it("hides feed IDs for non-equity 24/7 streams", () => {
    expect(shouldHideStreamFeedId(verifierStream({ attributeType: "247", feedType: "247Price" }))).toBe(true)
    expect(shouldHideStreamFeedId(verifierStream({ attributeType: "247Perps", feedType: "247Price" }))).toBe(true)
    expect(
      shouldHideStreamFeedId(
        verifierStream({ attributeType: "247CustomPrice", feedType: "247Price", schema: "v11", assetClass: "Crypto" })
      )
    ).toBe(true)
  })

  it("shows feed IDs for 24/7 US Equities streams", () => {
    expect(
      shouldHideStreamFeedId(
        verifierStream({
          attributeType: "247CustomPrice",
          feedType: "247Price",
          schema: "v11",
          assetClass: "Equities",
        })
      )
    ).toBe(false)
    expect(
      shouldHideStreamFeedId(
        verifierStream({ attributeType: "247", feedType: "247Price", schema: "v2", assetClass: "Equities" })
      )
    ).toBe(false)
    expect(
      shouldHideStreamFeedId(
        verifierStream({ attributeType: "247Perps", feedType: "247Price", assetClass: "Equities" })
      )
    ).toBe(false)
  })

  it("leaves futures stream feed IDs visible", () => {
    expect(
      shouldHideStreamFeedId(
        verifierStream({ attributeType: "FuturesPrice", feedType: "Futures", assetClass: "Futures", schema: "v14" })
      )
    ).toBe(false)
  })

  it("leaves regular TWAP and ordinary streams alone", () => {
    expect(shouldHideStreamFeedId(verifierStream({ attributeType: "TWAP", feedType: "Crypto", schema: "v2" }))).toBe(
      false
    )
    expect(
      shouldHideStreamFeedId(
        nonVerifierFeed({ attributeType: "247CustomPrice", feedType: "247Price", assetClass: "Crypto" })
      )
    ).toBe(false)
    expect(shouldHideStreamFeedId(verifierStream({ attributeType: "EquityPrice", feedType: "Equities" }))).toBe(false)
  })
})

describe("is247TokenizedEquityFeed", () => {
  const dataFeed = (docs: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
    contractType: "aggregator",
    ...overrides,
    docs,
  })

  it("detects non-verifier 24/7 smoothed feeds", () => {
    expect(is247TokenizedEquityFeed(dataFeed({ attributeType: "247Smoothed", assetClass: "Equities" }))).toBe(true)
    expect(is247TokenizedEquityFeed(dataFeed({ attributeType: "247CustomPrice" }))).toBe(true)
  })

  it("excludes verifier streams and ordinary tokenized equity feeds", () => {
    expect(is247TokenizedEquityFeed(dataFeed({ attributeType: "247CustomPrice" }, { contractType: "verifier" }))).toBe(
      false
    )
    expect(is247TokenizedEquityFeed(dataFeed({ attributeType: "TotalReturnMultiplier" }))).toBe(false)
  })

  it("is visible on the tokenized equity page only when opted in", () => {
    const feed = dataFeed({ attributeType: "247Smoothed", assetClass: "Equities" })

    expect(isFeedVisible(feed, "tokenizedEquity")).toBe(false)
    expect(isFeedVisible(feed, "tokenizedEquity", "", { show247TokenizedEquity: true })).toBe(true)
  })

  it("keeps the existing tokenized-equity behavior for hidden entries", () => {
    // Tokenized equity pages have always allowed hidden entries through
    // isFeedVisible; the server still drops hidden entries earlier.
    const feed = dataFeed({ attributeType: "247Smoothed", assetClass: "Equities", hidden: true })

    expect(isFeedVisible(feed, "tokenizedEquity", "", { show247TokenizedEquity: true })).toBe(true)
  })
})

describe("isRegularHoursOnlyFeed", () => {
  const dataFeed = (docs: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
    contractType: "aggregator",
    ...overrides,
    docs,
  })

  it("derives regular-hours-only from the tokenized product and market hours", () => {
    expect(
      isRegularHoursOnlyFeed(
        dataFeed({ productTypeCode: "primaryTokenizedPrice", assetClass: "Equity", marketHours: "NYSE" })
      )
    ).toBe(true)
  })

  it("detects sparse records that only carry the regular-hours attribute type", () => {
    expect(isRegularHoursOnlyFeed(dataFeed({ attributeType: "regular_hours_equity", marketHours: "NYSE" }))).toBe(true)
  })

  it("excludes 24/5 feeds, plain equity price feeds, and streams", () => {
    expect(
      isRegularHoursOnlyFeed(
        dataFeed({ productTypeCode: "primaryTokenizedPrice", assetClass: "Equity", marketHours: "us_equities_24/5" })
      )
    ).toBe(false)
    expect(
      isRegularHoursOnlyFeed(dataFeed({ productTypeCode: "RefPrice", assetClass: "Equity", marketHours: "NYSE" }))
    ).toBe(false)
    expect(
      isRegularHoursOnlyFeed(
        dataFeed({ productTypeCode: "primaryTokenizedPrice", marketHours: "NYSE" }, { contractType: "verifier" })
      )
    ).toBe(false)
  })

  it("narrows the tokenized equity page to regular-hours feeds", () => {
    const regular = dataFeed({ productTypeCode: "primaryTokenizedPrice", assetClass: "Equity", marketHours: "NYSE" })
    const daily = dataFeed({
      productTypeCode: "primaryTokenizedPrice",
      assetClass: "Equity",
      marketHours: "us_equities_24/5",
    })
    const sparse = dataFeed({ attributeType: "regular_hours_equity", marketHours: "NYSE" })

    expect(isFeedVisible(regular, "tokenizedEquity", "", { showRegularHoursOnly: true })).toBe(true)
    expect(isFeedVisible(sparse, "tokenizedEquity", "", { showRegularHoursOnly: true })).toBe(true)
    expect(isFeedVisible(daily, "tokenizedEquity", "", { showRegularHoursOnly: true })).toBe(false)
    expect(isFeedVisible(daily, "tokenizedEquity")).toBe(true)
  })
})

describe("is247USEquitiesStream", () => {
  const usEquities = (docs: Record<string, unknown>) =>
    verifierStream({
      attributeType: "247CustomPrice",
      feedType: "247Price",
      schema: "v11",
      assetClass: "Equities",
      ...docs,
    })

  it("detects both v2 24/7 TWAP and v11 fast/slow equity streams", () => {
    expect(is247USEquitiesStream(usEquities({}))).toBe(true)
    expect(is247USEquitiesStream(usEquities({ attributeType: "247Smoothed" }))).toBe(true)
    expect(is247USEquitiesStream(usEquities({ attributeType: "247", schema: "v2" }))).toBe(true)
  })

  it("rejects non-equity 24/7 products and ordinary equity streams", () => {
    expect(is247USEquitiesStream(usEquities({ assetClass: "Futures" }))).toBe(false)
    expect(is247USEquitiesStream(usEquities({ assetClass: "Forex" }))).toBe(false)
    expect(is247USEquitiesStream(usEquities({ attributeType: "EquityPrice" }))).toBe(false)
  })

  it("rejects non-verifier 24/7 Data Feeds", () => {
    expect(is247USEquitiesStream(nonVerifierFeed({ attributeType: "247CustomPrice", assetClass: "Equities" }))).toBe(
      false
    )
  })

  it("filters rows only when the 24/7 US Equities filter is on", () => {
    const ordinary = verifierStream({ attributeType: "EquityPrice", feedType: "Equities" })
    const v2 = usEquities({ attributeType: "247", schema: "v2" })

    expect(matches247USEquitiesStreamFilter(ordinary, false)).toBe(true)
    expect(matches247USEquitiesStreamFilter(ordinary, true)).toBe(false)
    expect(matches247USEquitiesStreamFilter(usEquities({}), true)).toBe(true)
    expect(matches247USEquitiesStreamFilter(v2, true)).toBe(true)
  })

  it("makes v2 24/7 equity streams visible on the dedicated page", () => {
    const v2 = verifierStream({ attributeType: "247", feedType: "247Price", schema: "v2", assetClass: "Equities" })

    expect(isFeedVisible(v2, "streamsRwa", "", { show247USEquities: true })).toBe(true)
  })

  it("makes v11 24/7 equity streams visible on the dedicated page", () => {
    expect(isFeedVisible(usEquities({}), "streamsRwa", "", { show247USEquities: true })).toBe(true)
  })

  it("splits the 24/7 equity family into product sections", () => {
    const twap = usEquities({ attributeType: "247", schema: "v2" })
    const perps = usEquities({ attributeType: "247CustomPrice", schema: "v11" })
    const perpsAttr = usEquities({ attributeType: "247Perps" })

    expect(matches247USEquitiesStreamFilter(twap, true, "twap")).toBe(true)
    expect(matches247USEquitiesStreamFilter(twap, true, "perps")).toBe(false)
    expect(matches247USEquitiesStreamFilter(perps, true, "perps")).toBe(true)
    expect(matches247USEquitiesStreamFilter(perps, true, "twap")).toBe(false)
    expect(matches247USEquitiesStreamFilter(perps, true, "lending")).toBe(false)
    expect(matches247USEquitiesStreamFilter(perpsAttr, true, "perps")).toBe(true)
  })
})

describe("getTwapWindowSeconds", () => {
  it("parses the window from crypto TWAP stream metadata", () => {
    expect(getTwapWindowSeconds({ name: "BTC/USD-Streams-TWAP-60s-mainnet-production" })).toBe(60)
  })

  it("returns 60 seconds for 24/7 TWAP streams without a window token", () => {
    const stream = verifierStream(
      { attributeType: "247", schema: "v2", assetClass: "Equities" },
      { name: "SKHY/USD-Streams-247-mainnet-production" }
    )

    expect(getTwapWindowSeconds(stream)).toBe(60)
  })

  it("does not infer a TWAP window for non-TWAP 24/7 streams", () => {
    const stream = verifierStream(
      { attributeType: "247CustomPrice", schema: "v11", assetClass: "Equities" },
      { name: "SKHY/USD-Streams-247CustomPrice-mainnet-production" }
    )

    expect(getTwapWindowSeconds(stream)).toBeUndefined()
  })
})

describe("index streams", () => {
  const usIndex = verifierStream({
    assetClass: "Equities",
    assetSubClass: "Index",
    feedType: "Equities",
    marketHours: "US Equities Regular",
    schema: "v11",
  })
  const apacIndex = verifierStream({
    assetClass: "Equities",
    assetSubClass: "Index",
    feedType: "Equities",
    marketHours: "Tokyo",
    schema: "v11",
  })
  const singleName = verifierStream({
    assetClass: "Equities",
    feedType: "Equities",
    marketHours: "Tokyo",
    schema: "v11",
  })

  it("detects index streams by assetSubClass", () => {
    expect(isIndexStreamFeed(usIndex)).toBe(true)
    expect(isIndexStreamFeed(apacIndex)).toBe(true)
    expect(isIndexStreamFeed(singleName)).toBe(false)
  })

  it("groups index streams by exchange market hours", () => {
    expect(getIndexStreamRegion(usIndex)).toBe("us")
    expect(getIndexStreamRegion(apacIndex)).toBe("apac")
    expect(getIndexStreamRegion(singleName)).toBeUndefined()
  })

  it("filters rows to the requested index region", () => {
    expect(matchesIndexStreamFilter(singleName, true, "us")).toBe(false)
    expect(matchesIndexStreamFilter(apacIndex, true, "us")).toBe(false)
    expect(matchesIndexStreamFilter(usIndex, true, "us")).toBe(true)
    expect(matchesIndexStreamFilter(apacIndex, true, "apac")).toBe(true)
    expect(matchesIndexStreamFilter(usIndex, true)).toBe(true)
  })

  it("passes every stream through when the index filter is off", () => {
    expect(matchesIndexStreamFilter(singleName, false)).toBe(true)
    expect(matchesIndexStreamFilter(usIndex, undefined)).toBe(true)
  })

  it("keeps index streams out of the 24/5 family tables", () => {
    expect(is24x5StreamFeed(usIndex)).toBe(false)
    expect(is24x5StreamFeed(verifierStream({ assetSubClass: "Regular Hours", schema: "v11" }))).toBe(true)
  })
})

describe("matches247StreamFilter", () => {
  const twap = verifierStream({ attributeType: "247", feedType: "247Price" })
  const perpsAttr = verifierStream({ attributeType: "247Perps", feedType: "247Price" })
  const perps = verifierStream({ attributeType: "247CustomPrice", feedType: "247Price", schema: "v11" })
  const smoothed = nonVerifierFeed({ attributeType: "247CustomPrice", feedType: "247Price" })
  const equities = verifierStream({ attributeType: "EquityPrice", feedType: "Equities" })

  it("passes every stream through when the 24/7 filter is off", () => {
    expect(matches247StreamFilter(twap, false, "all")).toBe(true)
    expect(matches247StreamFilter(equities, false, "all")).toBe(true)
  })

  it("keeps only 24/7 stream products when the 24/7 filter is on", () => {
    expect(matches247StreamFilter(twap, true, "all")).toBe(true)
    expect(matches247StreamFilter(perpsAttr, true, "all")).toBe(true)
    expect(matches247StreamFilter(perps, true, "all")).toBe(true)
    expect(matches247StreamFilter(smoothed, true, "all")).toBe(false)
    expect(matches247StreamFilter(equities, true, "all")).toBe(false)
  })

  it("splits the 24/7 stream products by product line", () => {
    expect(matches247StreamFilter(twap, true, "twap")).toBe(true)
    expect(matches247StreamFilter(perps, true, "twap")).toBe(false)

    expect(matches247StreamFilter(perps, true, "perps")).toBe(true)
    expect(matches247StreamFilter(perpsAttr, true, "perps")).toBe(true)
    expect(matches247StreamFilter(twap, true, "perps")).toBe(false)
  })
})

describe("isXstocksTokenizedEquityFeed", () => {
  it("matches 24/5 wrapped primary xStocks feeds from the RDD", () => {
    expect(
      isXstocksTokenizedEquityFeed({
        assetName: "Wrapped QQQ xStock",
        docs: { productTypeCode: "primaryTokenizedPrice", productSubType: "calculatedPrice" },
      })
    ).toBe(true)
    expect(
      isXstocksTokenizedEquityFeed({
        assetName: "Wrapped Intel Corp xStock",
        docs: { productTypeCode: "primaryTokenizedPrice" },
      })
    ).toBe(true)
  })

  it("falls back to docs.assetName", () => {
    expect(
      isXstocksTokenizedEquityFeed({
        docs: { productTypeCode: "primaryTokenizedPrice", assetName: "Wrapped NVIDIA xStock" },
      })
    ).toBe(true)
  })

  it("excludes 24/7, Datalink, and other-issuer feeds", () => {
    // 24/7 smoothed xStocks on Optimism use productTypeCode "247".
    expect(isXstocksTokenizedEquityFeed({ assetName: "Wrapped QQQ xStock", docs: { productTypeCode: "247" } })).toBe(
      false
    )
    // Datalink multiplier feeds on Arbitrum use productTypeCode "TokenizedPrice".
    expect(
      isXstocksTokenizedEquityFeed({ assetName: "NVIDIA xStock", docs: { productTypeCode: "TokenizedPrice" } })
    ).toBe(false)
    // Other issuers are excluded even when they share the primary product type.
    expect(
      isXstocksTokenizedEquityFeed({
        assetName: "Coinbase Tokenized Equity",
        docs: { productTypeCode: "primaryTokenizedPrice" },
      })
    ).toBe(false)
  })
})

describe("isFeedVisible for 24/5 xStocks tokenized equity feeds", () => {
  const xstocksFeed = {
    contractType: "aggregator",
    assetName: "Wrapped QQQ xStock",
    docs: {
      assetClass: "TokenizedEquities",
      productTypeCode: "primaryTokenizedPrice",
      productSubType: "calculatedPrice",
      blockchainName: "XLayer",
    },
  }

  it("shows xStocks feeds on the tokenized equity page", () => {
    expect(isFeedVisible(xstocksFeed, "tokenizedEquity")).toBe(true)
    expect(isFeedVisible(xstocksFeed, "tokenizedEquity", "", { tokenizedEquityProvider: "xstocks" })).toBe(true)
  })

  it("keeps other providers out when the xStocks filter is set", () => {
    const coinbaseFeed = {
      contractType: "aggregator",
      assetName: "Coinbase Tokenized Equity",
      docs: { assetClass: "Equity", productTypeCode: "primaryTokenizedPrice", blockchainName: "Base" },
    }
    expect(isFeedVisible(coinbaseFeed, "tokenizedEquity", "", { tokenizedEquityProvider: "xstocks" })).toBe(false)
  })
})

describe("SVR searcher tables", () => {
  it("keeps SVR 2.0 feeds out of the Atlas and Ethereum searcher tables", () => {
    const legacy = {
      path: "eth-usd-svr",
      svrDisplayLabel: "Shared SVR",
      secondaryProxyAddress: "0xsecondary",
      docs: {},
    }
    const svr2 = { path: "arb-usd-svr", svrDisplayLabel: "Aave SVR", docs: {} }

    expect(isFeedVisible(legacy, "svrAtlas")).toBe(true)
    expect(isFeedVisible(svr2, "svrAtlas")).toBe(false)
    expect(isFeedVisible(legacy, "svr")).toBe(true)
    expect(isFeedVisible(svr2, "svr")).toBe(false)
  })
})

describe("SVR 2.0 Data Streams table", () => {
  it("includes only verifier feeds with the requested report IDs", () => {
    const reportId = "0x00036d7a1251e3f67d6658466b5e9e7fe8418af7feac9567ff322bff95cc2401"
    const feed = { contractType: "verifier", feedId: reportId, docs: {} }

    expect(isFeedVisible(feed, "streamsSvr2", "", { feedIds: [reportId] })).toBe(true)
    expect(isFeedVisible(feed, "streamsSvr2", "", { feedIds: [reportId.toUpperCase()] })).toBe(true)
    expect(isFeedVisible(feed, "streamsSvr2", "", { feedIds: ["0xother"] })).toBe(false)
    expect(isFeedVisible({ ...feed, contractType: "aggregator" }, "streamsSvr2", "", { feedIds: [reportId] })).toBe(
      false
    )
    expect(isFeedVisible({ ...feed, feedId: null }, "streamsSvr2", "", { feedIds: [reportId] })).toBe(false)
  })
})

describe("SVR 2.0 searcher table", () => {
  it("shows only SVR 2.0 feeds, including hidden v2-svr feeds", () => {
    const legacy = {
      path: "eth-usd-svr",
      svrDisplayLabel: "Shared SVR",
      secondaryProxyAddress: "0xsecondary",
      docs: {},
    }
    const cutover = { path: "arb-usd-svr", svrDisplayLabel: "Aave SVR", docs: {} }
    const v2 = { path: "avax-usd-v2-svr", name: "AVAX / USD", proxyAddress: "0xproxy", docs: { hidden: true } }

    expect(isFeedVisible(cutover, "svr2")).toBe(true)
    expect(isFeedVisible(v2, "svr2")).toBe(true)
    expect(isFeedVisible(legacy, "svr2")).toBe(false)
    expect(isFeedVisible({ ...v2, docs: { hidden: true } }, "default")).toBe(false)
  })
})
