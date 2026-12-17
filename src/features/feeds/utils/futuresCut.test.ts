import { describe, expect, it } from "@jest/globals"
import { getFuturesCut, getFuturesCutLabel, isFuturesCutFilterValue, matchesFuturesCutFilter } from "./futuresCut.ts"

const futuresFeed = (docs: Record<string, unknown>) => ({
  contractType: "verifier",
  name: "NY USOIL/USD-Streams-FuturesPrice-mainnet-production",
  docs: { feedType: "Futures", schema: "v14", ...docs },
})

describe("getFuturesCutLabel", () => {
  it("labels the front feed when the base asset has no cut suffix", () => {
    expect(getFuturesCutLabel(futuresFeed({ baseAsset: "NY-USOIL", baseAssetEntityId: "future-USOIL" }))).toBe("Front")
  })

  it("labels the second feed when the base asset carries a 2 suffix", () => {
    expect(getFuturesCutLabel(futuresFeed({ baseAsset: "NY USOIL 2", baseAssetEntityId: "future-USOIL2" }))).toBe(
      "Second"
    )
  })

  it("labels a third feed when the base asset carries a 3 suffix", () => {
    expect(getFuturesCutLabel(futuresFeed({ baseAsset: "NY USOIL 3", baseAssetEntityId: "future-USOIL3" }))).toBe(
      "Third"
    )
  })

  it("ignores the -2- in the UK Oil front feed path", () => {
    expect(
      getFuturesCutLabel({
        contractType: "verifier",
        name: "NY-UKOIL/USD-Streams-FuturesPrice-2-mainnet-production",
        path: "ny-ukoil-usd-streams-futuresprice-2-mainnet-production",
        docs: {
          feedType: "Futures",
          schema: "v14",
          baseAsset: "NY-UKOIL",
          baseAssetEntityId: "future-USUKOIL",
        },
      })
    ).toBe("Front")
  })

  it("prefers an explicit docs.feedCut when the metadata publishes one", () => {
    expect(getFuturesCutLabel(futuresFeed({ feedCut: "second", baseAsset: "NY US OIL" }))).toBe("Second")
    expect(getFuturesCutLabel(futuresFeed({ feedCut: "Front Feed", baseAsset: "NY USOIL 2" }))).toBe("Front")
    expect(getFuturesCutLabel(futuresFeed({ feedCut: "second_feed", baseAsset: "NY US OIL" }))).toBe("Second")
  })

  it("falls back to the asset name when the base asset fields are missing", () => {
    expect(getFuturesCutLabel({ assetName: "NY USOIL 2 / USD", docs: {} })).toBe("Second")
    expect(getFuturesCutLabel({ assetName: "NY US OIL", docs: {} })).toBe("Front")
  })

  it("falls back to Front when there are no naming hints", () => {
    expect(getFuturesCutLabel(futuresFeed({}))).toBe("Front")
  })
})

describe("futures cut filter", () => {
  it("ignores the third value until third feeds exist", () => {
    expect(isFuturesCutFilterValue("third")).toBe(false)
    expect(isFuturesCutFilterValue("second")).toBe(true)
  })

  it("never filters non-futures streams", () => {
    const equities = { docs: { feedType: "Equities", baseAsset: "AAPL" }, feedType: "Equities" }
    expect(matchesFuturesCutFilter(equities, "second")).toBe(true)
  })

  it("matches all rows for the all filter", () => {
    expect(matchesFuturesCutFilter(futuresFeed({ baseAsset: "NY USOIL 2" }), "all")).toBe(true)
    expect(matchesFuturesCutFilter(futuresFeed({ baseAsset: "NY-USOIL" }), undefined)).toBe(true)
  })

  it("matches only the requested cut", () => {
    expect(matchesFuturesCutFilter(futuresFeed({ baseAsset: "NY USOIL 2" }), "second")).toBe(true)
    expect(matchesFuturesCutFilter(futuresFeed({ baseAsset: "NY USOIL 2" }), "front")).toBe(false)
    expect(matchesFuturesCutFilter(futuresFeed({ baseAsset: "NY-USOIL" }), "front")).toBe(true)
  })

  it("exposes a normalized cut for callers that need more than a label", () => {
    expect(getFuturesCut(futuresFeed({ baseAsset: "NY USOIL 2" }))).toBe("second")
    expect(getFuturesCut(futuresFeed({ feedCut: "third", baseAsset: "NY USOIL 2" }))).toBe("third")
  })
})
