import {
  buildFeedCategories,
  extractDeprecationDate,
  extractListItems,
  extractNetworks,
  toFeedTitle,
} from "./feedMetadata.ts"

describe("extractListItems", () => {
  it("parses sessions and networks from the simplified description", () => {
    expect(
      extractListItems(
        `<ul><li><a href="x">CBRS / USD (Regular Hours)</a></li><li><a href="y">ARS / USD</a> (Base)</li></ul>`
      )
    ).toEqual([
      { pair: "CBRS / USD", session: "Regular Hours", network: null },
      { pair: "ARS / USD", session: null, network: "Base" },
    ])
  })

  it("does not double-unescape entities", () => {
    expect(extractListItems(`<ul><li><a href="x">&amp;lt; / USD</a></li></ul>`)).toEqual([
      { pair: "&lt; / USD", session: null, network: null },
    ])
  })

  it("decodes entities in list labels", () => {
    expect(extractListItems(`<ul><li><a href="x">B&amp;B / USD</a></li></ul>`)).toEqual([
      { pair: "B&B / USD", session: null, network: null },
    ])
  })
})

describe("toFeedTitle", () => {
  it("collapses sessions and adds the first items to generic Data Streams titles", () => {
    const items = [
      { pair: "CBRS / USD", session: "Regular Hours", network: null },
      { pair: "CBRS / USD", session: "Extended Hours", network: null },
      { pair: "CBRS / USD", session: "Overnight Hours", network: null },
      { pair: "IRFB / USDC", session: null, network: null },
      { pair: "ONYC / USD", session: null, network: null },
      { pair: "STRK / USD", session: null, network: null },
      { pair: "TRUSD / USD", session: null, network: null },
      { pair: "TTWO / USD", session: "Regular Hours", network: null },
      { pair: "TTWO / USD", session: "Extended Hours", network: null },
      { pair: "U / USD", session: null, network: null },
    ]

    expect(toFeedTitle("Added support to Data Streams", items)).toBe(
      "Added support to Data Streams: CBRS / USD (3 sessions), IRFB / USDC, ONYC / USD +4 more"
    )
  })

  it("keeps per-network Data Feeds entries distinct", () => {
    const items = [
      { pair: "ARS / USD", session: null, network: "Arc" },
      { pair: "ARS / USD", session: null, network: "Base" },
      { pair: "ARS / USD", session: null, network: "Ethereum" },
      { pair: "GBP / USD", session: null, network: "Arc" },
    ]

    expect(toFeedTitle("Added support to Data Feeds", items)).toBe(
      "Added support to Data Feeds: ARS / USD (Arc), ARS / USD (Base), ARS / USD (Ethereum) +1 more"
    )
  })

  it("rewrites the CCT title without repeating the generic suffix", () => {
    expect(
      toFeedTitle("Cross-chain token (CCT) standard: Added support for new tokens", [
        { pair: "XSGD", session: null, network: null },
        { pair: "XUSD", session: null, network: null },
      ])
    ).toBe("Cross-chain token (CCT) standard: XSGD, XUSD")
  })

  it("leaves specific titles alone", () => {
    expect(toFeedTitle("Announcing CCIP 2.0", [{ pair: "CCIP 2.0", session: null, network: null }])).toBe(
      "Announcing CCIP 2.0"
    )
  })
})

describe("extractDeprecationDate", () => {
  it.each([
    ["<p>... scheduled for deprecation on November 5th, 2026. See ...</p>", "2026-11-05"],
    ["<p>Chainlink CCIP is deactivating support for the following blockchains on Nov 30, 2026: ...</p>", "2026-11-30"],
    ["<p>... will be fully shut down on or shortly after <strong>September 30, 2026</strong>.</p>", "2026-09-30"],
    ["<p>... scheduled for shutdown on May 6th, 2026.</p>", "2026-05-06"],
    ["<p>... remove production dependencies by October 12, 2026.</p>", "2026-10-12"],
    ["<p>... access terminating on September 1st, 2026.</p>", "2026-09-01"],
    ["<p>... will be deprecated on February 16th, 2026.</p>", "2026-02-16"],
    ["<p>... will stop being performed on August 29, 2024.</p>", "2024-08-29"],
    ["<p>... scheduled for deprecation on 2026-12-11. See ...</p>", "2026-12-11"],
    ["<p>... will be fully shut down on <strong>2026-12-11</strong>.</p>", "2026-12-11"],
  ])("parses %s", (html, expected) => {
    expect(extractDeprecationDate(html)).toBe(expected)
  })

  it("returns null for an impossible ISO date", () => {
    expect(extractDeprecationDate("<p>... scheduled for deprecation on 2026-13-45.</p>")).toBeNull()
  })

  it("returns null when there is no deprecation date", () => {
    expect(extractDeprecationDate("<p>No date here</p>")).toBeNull()
  })
})

describe("extractNetworks", () => {
  it("reads the hidden network fields used by the changelog cards", () => {
    expect(
      extractNetworks(
        `<div class="log-item__list-chains"><img alt="Corn" data-network="x"><div fs-cmsfilter-field="network" class="hidden">Corn</div><div fs-cmsfilter-field="network" class="hidden">Core</div></div>`
      )
    ).toEqual(["Corn", "Core"])
  })

  it("falls back to image alt text", () => {
    expect(extractNetworks(`<div><img data-network="x" alt="Base"></div>`)).toEqual(["Base"])
  })
})

describe("buildFeedCategories", () => {
  it("exposes new streams with type, topic, and stream categories", () => {
    expect(
      buildFeedCategories(
        { type: "Integration", topic: "Data Streams", name: "Added support to Data Streams" },
        [
          { pair: "CBRS / USD", session: "Regular Hours", network: null },
          { pair: "IRFB / USDC", session: null, network: null },
        ],
        null
      )
    ).toEqual([
      "Integration",
      "type:Integration",
      "change:addition",
      "Data Streams",
      "topic:Data Streams",
      "stream:CBRS / USD",
      "stream:IRFB / USDC",
    ])
  })

  it("exposes deprecated feeds with network and effective date categories", () => {
    expect(
      buildFeedCategories(
        {
          type: "Deprecation",
          topic: "Data Feeds",
          name: "Feeds scheduled for deprecation",
          networks: `<div fs-cmsfilter-field="network" class="hidden">Base</div>`,
        },
        [{ pair: "STG / USD", session: null, network: "Base" }],
        "2026-11-05"
      )
    ).toEqual([
      "Deprecation",
      "type:Deprecation",
      "change:deprecation",
      "Data Feeds",
      "topic:Data Feeds",
      "network:Base",
      "date:2026-11-05",
      "feed:STG / USD (Base)",
    ])
  })

  it("binds pair and network so the same pair on two chains stays distinct", () => {
    const categories = buildFeedCategories(
      { type: "Deprecation", topic: "Data Feeds", name: "Feeds scheduled for deprecation" },
      [
        { pair: "MIMATIC / USD", session: null, network: "Arbitrum" },
        { pair: "MIMATIC / USD", session: null, network: "Avalanche" },
      ],
      null
    )

    expect(categories).toContain("feed:MIMATIC / USD (Arbitrum)")
    expect(categories).toContain("feed:MIMATIC / USD (Avalanche)")
    expect(categories).not.toContain("feed:MIMATIC / USD")
  })

  it("uses token categories for CCT updates", () => {
    const categories = buildFeedCategories(
      {
        type: "Integration",
        topic: "CCIP",
        name: "Cross-chain token (CCT) standard: Added support for new tokens",
      },
      [
        { pair: "XSGD", session: null, network: null },
        { pair: "XUSD", session: null, network: null },
      ],
      null
    )

    expect(categories).toContain("change:addition")
    expect(categories).toContain("token:XSGD")
    expect(categories).toContain("token:XUSD")
  })

  it("skips network categories when an entry lists all supported networks", () => {
    const networks = Array.from(
      { length: 21 },
      (_, index) => `<div fs-cmsfilter-field="network" class="hidden">Network ${index}</div>`
    ).join("")

    const categories = buildFeedCategories(
      { type: "Integration", topic: "Data Streams", name: "Added support to Data Streams", networks },
      [],
      null
    )

    expect(categories.some((category) => category.startsWith("network:"))).toBe(false)
  })

  it("still exposes networks and dates for prose-only deprecations", () => {
    const categories = buildFeedCategories(
      {
        type: "Deprecation",
        topic: "CCIP",
        name: "Deactivating CCIP support for select chains",
        networks: `<div fs-cmsfilter-field="network" class="hidden">Corn</div><div fs-cmsfilter-field="network" class="hidden">Core</div>`,
      },
      [],
      "2026-11-30"
    )

    expect(categories).toContain("network:Corn")
    expect(categories).toContain("network:Core")
    expect(categories).toContain("date:2026-11-30")
  })
})
