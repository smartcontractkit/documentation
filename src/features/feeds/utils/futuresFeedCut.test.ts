import { jest } from "@jest/globals"

// feedMetadata pulls in the Supabase-backed category helpers; stub the client
// so the futures cut helper can be tested without import.meta.env.
jest.unstable_mockModule("../../../db/supabase.ts", () => ({
  getSupabaseClient: () => null,
  supabase: {},
}))

const { getFuturesFeedCutLabel } = await import("./feedMetadata.ts")

const futuresFeed = (docs: Record<string, unknown>) => ({
  contractType: "verifier",
  name: "NY USOIL/USD-Streams-FuturesPrice-mainnet-production",
  docs: { feedType: "Futures", schema: "v14", ...docs },
})

describe("getFuturesFeedCutLabel", () => {
  it("labels the front feed when the base asset has no cut suffix", () => {
    expect(getFuturesFeedCutLabel(futuresFeed({ baseAsset: "NY-USOIL", baseAssetEntityId: "future-USOIL" }))).toBe(
      "Front"
    )
  })

  it("labels the second feed when the base asset carries a 2 suffix", () => {
    expect(getFuturesFeedCutLabel(futuresFeed({ baseAsset: "NY USOIL 2", baseAssetEntityId: "future-USOIL2" }))).toBe(
      "Second"
    )
  })

  it("labels a third feed when the base asset carries a 3 suffix", () => {
    expect(getFuturesFeedCutLabel(futuresFeed({ baseAsset: "NY USOIL 3", baseAssetEntityId: "future-USOIL3" }))).toBe(
      "Third"
    )
  })

  it("ignores the -2- in the UK Oil front feed path", () => {
    expect(
      getFuturesFeedCutLabel({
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

  it("prefers an explicit docs.feedCut when the RDD publishes one", () => {
    expect(getFuturesFeedCutLabel(futuresFeed({ feedCut: "second", baseAsset: "NY US OIL" }))).toBe("Second")
  })

  it("falls back to Front when there are no naming hints", () => {
    expect(getFuturesFeedCutLabel(futuresFeed({}))).toBe("Front")
  })
})
