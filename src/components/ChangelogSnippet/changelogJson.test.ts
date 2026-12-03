import bundledChangelog from "../../../public/changelog.json" with { type: "json" }
import {
  buildChangelogItems,
  getBundledChangelogItems,
  getBundledProductChangelogData,
  getLatestChangelogItem,
  mapChangelogData,
  mapProductChangelogData,
  slugForEntry,
  validateChangelogData,
  validateProductChangelogData,
} from "./changelogJson.ts"
import type {
  ChangelogJsonData,
  ChangelogProduct,
  ProductChangelogData,
  ProductChangelogEntry,
} from "./changelogJson.ts"

const networks = {
  base: { displayName: "Base", iconUrl: "https://example.com/base.svg" },
  polygon: { displayName: "Polygon", iconUrl: "https://example.com/polygon.svg" },
}

const data: ChangelogJsonData = {
  networks,
  data: [
    {
      category: "integration",
      date: "2026-10-28",
      description: "The following Data Feeds are scheduled for deprecation on November 5th, 2026:",
      title: "Feeds scheduled for deprecation",
      topic: "Data Feeds",
      relatedNetworks: ["base", "polygon"],
      relatedTokens: [
        {
          baseAsset: "STG",
          quoteAsset: "USD",
          url: "https://docs.chain.link/data-feeds/deprecating-feeds?network=base&search=STG",
          iconUrl: "https://example.com/stg.webp",
        },
        {
          baseAsset: "XPT",
          quoteAsset: "USD",
          url: "https://docs.chain.link/data-feeds/deprecating-feeds?network=polygon&search=XPT",
        },
      ],
    },
    {
      category: "integration",
      date: "2026-10-28",
      description: "Duplicate",
      title: "Feeds scheduled for deprecation",
      topic: "Data Feeds",
    },
  ],
}

describe("mapChangelogData", () => {
  it("infers deprecation types from titles", () => {
    const items = mapChangelogData(data)

    expect(items[0].type).toBe("Deprecation")
    expect(items[0].topic).toBe("Data Feeds")
    expect(items[0].slug).toBeTruthy()
  })

  it("drops exact duplicates but keeps distinct entries that share a title and date", () => {
    const items = mapChangelogData({ networks, data: [...data.data, data.data[0]] })

    expect(items).toHaveLength(2)
    expect(items[0].slug).toBe(slugForEntry(data.data[0]))
    expect(items[1].slug).not.toBe(items[0].slug)
    expect(items[1]["text-description"]).toContain("Duplicate")
  })

  it("renders token entries with network labels", () => {
    const item = mapChangelogData(data)[0]
    const description = item["text-description"]

    expect(description).toContain("STG / USD")
    expect(description).toContain(">Base<")
    expect(description).toContain("XPT / USD")
    expect(description).toContain(">Polygon<")
  })

  it("renders network chips and filter values", () => {
    const item = mapChangelogData(data)[0]

    expect(item.networks).toContain('fs-cmsfilter-field="network"')
    expect(item.networks).toContain("Base")
    expect(item.networks).toContain("Polygon")
  })

  it("adds session labels from stream URLs exactly once", () => {
    const item = mapChangelogData({
      networks,
      data: [
        {
          category: "integration",
          date: "2026-11-08",
          description: "New Data Streams available:",
          title: "Added support to Data Streams",
          topic: "Data Streams",
          relatedTokens: [
            {
              baseAsset: "CBRS",
              quoteAsset: "USD",
              url: "https://data.chain.link/streams/cbrs-usd-regularhoursequityprice-streams",
            },
          ],
        },
      ],
    })[0]

    expect(item["text-description"]).toContain("CBRS / USD (Regular Hours)")
    expect(item["text-description"]).not.toContain("(Regular Hours) (Regular Hours)")
  })
})

describe("slugForEntry", () => {
  it("preserves a known live slug", () => {
    expect(slugForEntry({ title: "Deactivating CCIP support for select chains", date: "2026-11-17" })).toBe(
      "deactivating-ccip-support-for-select-chains-27e89"
    )
  })

  it("generates a deterministic slug for a new entry", () => {
    const entry = { title: "Brand new thing", date: "2026-12-02" }

    expect(slugForEntry(entry)).toBe(slugForEntry(entry))
    expect(slugForEntry(entry)).toMatch(/^brand-new-thing-[0-9a-f]{5}$/)
  })
})

describe("validateChangelogData", () => {
  it("accepts the bundled changelog JSON", () => {
    expect(validateChangelogData(bundledChangelog as ChangelogJsonData)).toEqual([])
  })

  it("reports malformed entries instead of rendering them blank", () => {
    const malformed: ChangelogJsonData = {
      networks: {},
      data: [
        {
          category: "mystery",
          date: "not-a-date",
          description: "x",
          title: "Bad entry",
          topic: "Data Streams",
        },
      ],
    }
    const errors = validateChangelogData(malformed).join("\n")

    expect(errors).toContain("invalid date")
    expect(errors).toContain("unknown category")
    expect(() => mapChangelogData(malformed)).toThrow(/Invalid changelog data/)
  })

  it("keeps mapped slugs unique across documentation and product entries", () => {
    const items = getBundledChangelogItems()

    expect(items.length).toBeGreaterThan(0)
    expect(new Set(items.map((item) => item.slug)).size).toBe(items.length)
  })

  it("accepts the bundled product manifest and feeds", () => {
    expect(validateProductChangelogData(getBundledProductChangelogData())).toEqual([])
  })
})

describe("mapProductChangelogData", () => {
  const product: ChangelogProduct = {
    id: "widget-cli",
    name: "Widget CLI",
    repository: "smartcontractkit/widget-cli",
    topic: "CRE",
    since: "2026-10-01",
  }

  const entry = (overrides: Partial<ProductChangelogEntry>): ProductChangelogEntry => ({
    id: `widget-cli:${overrides.version ?? "1.0.0"}`,
    category: "release",
    date: "2026-11-01",
    description: "### Added\n\n- A thing",
    title: overrides.version ?? "1.0.0",
    topic: "Ignored",
    product: "widget-cli",
    productName: "Widget CLI",
    repository: "smartcontractkit/widget-cli",
    version: "1.0.0",
    sourceUrl: "https://github.com/smartcontractkit/widget-cli/blob/main/CHANGELOG.md#100",
    unreleased: false,
    ...overrides,
  })

  const map = (entries: ProductChangelogEntry[], overrides: Partial<ProductChangelogData> = {}) =>
    mapProductChangelogData({ products: [product], entries, releases: [], ...overrides })

  it("names, slugs, and links a dated release using the manifest", () => {
    const [item] = map([entry({ version: "1.2.0", title: "1.2.0" })])

    expect(item.name).toBe("Widget CLI v1.2.0")
    expect(item.slug).toBe("widget-cli-v1-2-0")
    expect(item.topic).toBe("CRE")
    expect(item.type).toBe("Release")
    expect(item["text-description"]).toContain("<h3>Added</h3>")
    expect(item["text-description"]).toContain(
      'href="https://github.com/smartcontractkit/widget-cli/blob/main/CHANGELOG.md#100"'
    )
  })

  it("keeps a release title and never infers a deprecation from it", () => {
    const [item] = map([entry({ version: "1.3.0", title: "Remove legacy flags" })])

    expect(item.name).toBe("Widget CLI v1.3.0: Remove legacy flags")
    expect(item.type).toBe("Release")
  })

  it("skips unreleased sections and sections before the cutover", () => {
    const items = map([
      entry({ version: "2.0.0", date: null, unreleased: true }),
      entry({ version: "0.9.0", date: "2026-09-30" }),
      entry({ version: "1.0.0", date: "2026-10-01" }),
    ])

    expect(items.map((item) => item.slug)).toEqual(["widget-cli-v1-0-0"])
  })

  it("dates undated sections from the matching GitHub Release, and skips them without one", () => {
    const items = map([entry({ version: "1.4.0", date: null }), entry({ version: "1.5.0", date: null })], {
      releases: [{ product: "widget-cli", tagName: "v1.4.0", publishedAt: "2026-11-20T23:30:00Z" }],
    })

    expect(items).toHaveLength(1)
    expect(items[0]["date-of-release"]).toBe("2026-11-20")
  })

  it("drops entries for products removed from the manifest", () => {
    expect(map([entry({ product: "retired" })])).toEqual([])
  })

  it("omits the GitHub link for internal repositories", () => {
    const [item] = mapProductChangelogData({
      products: [{ ...product, visibility: "internal" }],
      entries: [entry({})],
      releases: [],
    })

    expect(item["text-description"]).not.toContain("github.com")
  })

  it("cleans changeset tags and keeps a card for an internal-only release", () => {
    const [tagged, internalOnly] = map([
      entry({
        version: "1.2.0",
        description: "### Patch Changes\n\n- #bugfix Fix a thing\n\n- #internal Test cleanup",
      }),
      entry({ version: "1.1.0", description: "### Patch Changes\n\n- #internal Test cleanup" }),
    ])

    expect(tagged["text-description"]).toContain("<li>Fix a thing</li>")
    expect(tagged["text-description"]).not.toMatch(/#bugfix|#internal|Test cleanup/)
    expect(internalOnly["text-description"]).toContain("This release contains internal changes only.")
    expect(internalOnly["text-description"]).not.toContain("<h3>")
  })

  it("rejects an invalid cutover date", () => {
    expect(() =>
      mapProductChangelogData({ products: [{ ...product, since: "soon" }], entries: [], releases: [] })
    ).toThrow(/invalid since/)
  })
})

describe("buildChangelogItems", () => {
  it("merges documentation and product items newest first", () => {
    const items = buildChangelogItems(data, {
      products: [
        {
          id: "widget-cli",
          name: "Widget CLI",
          repository: "smartcontractkit/widget-cli",
          topic: "CRE",
          since: "2026-01-01",
        },
      ],
      entries: [
        {
          id: "widget-cli:1.0.0",
          category: "release",
          date: "2026-10-29",
          description: "Notes",
          title: "1.0.0",
          topic: "CRE",
          product: "widget-cli",
          productName: "Widget CLI",
          repository: "smartcontractkit/widget-cli",
          version: "1.0.0",
          sourceUrl: "https://github.com/smartcontractkit/widget-cli/blob/main/CHANGELOG.md#100",
          unreleased: false,
        },
      ],
      releases: [],
    })

    expect(items.map((item) => item["date-of-release"])).toEqual(["2026-10-29", "2026-10-28", "2026-10-28"])
    expect(items[0].name).toBe("Widget CLI v1.0.0")
  })
})

describe("getLatestChangelogItem", () => {
  it("matches kebab-case topics to display topics", () => {
    expect(getLatestChangelogItem("data-feeds")?.topic).toBe("Data Feeds")
    expect(getLatestChangelogItem("smart-data")?.topic).toBe("SmartData")
    expect(getLatestChangelogItem("ccip")?.topic).toBe("CCIP")
    expect(getLatestChangelogItem("no-such-topic")).toBeUndefined()
  })
})
