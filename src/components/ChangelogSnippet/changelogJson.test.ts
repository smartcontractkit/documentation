import bundledChangelog from "../../../public/changelog.json" with { type: "json" }
import { mapChangelogData, slugForEntry, validateChangelogData } from "./changelogJson.ts"
import type { ChangelogJsonData } from "./changelogJson.ts"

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
  it("dedupes entries and infers deprecation types from titles", () => {
    const items = mapChangelogData(data)

    expect(items).toHaveLength(1)
    expect(items[0].type).toBe("Deprecation")
    expect(items[0].topic).toBe("Data Feeds")
    expect(items[0].slug).toBeTruthy()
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

  it("keeps mapped slugs unique", () => {
    const items = mapChangelogData(bundledChangelog as ChangelogJsonData)

    expect(items.length).toBeGreaterThan(0)
    expect(new Set(items.map((item) => item.slug)).size).toBe(items.length)
  })
})
