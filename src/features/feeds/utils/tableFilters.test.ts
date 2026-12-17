import { jest } from "@jest/globals"

// tableFilters pulls in the Supabase-backed category helpers; stub the client
// so the row pipeline can be tested without import.meta.env.
jest.unstable_mockModule("../../../db/supabase.ts", () => ({
  getSupabaseClient: () => null,
  supabase: {},
}))

const { filterFeedTableRows } = await import("./tableFilters.ts")

const futuresStream = (feedId: string, baseAsset: string, baseAssetEntityId: string) => ({
  contractType: "verifier",
  feedId,
  name: `${baseAsset}/USD-Streams-FuturesPrice-mainnet-production`,
  assetName: baseAsset,
  docs: {
    feedType: "Futures",
    schema: "v14",
    baseAsset,
    baseAssetEntityId,
  },
})

const equitiesStream = {
  contractType: "verifier",
  feedId: "0x000e000000000000000000000000000000000000000000000000000000000001",
  name: "AAPL/USD-Streams-EquityPrice-mainnet-production",
  assetName: "AAPL",
  docs: {
    feedType: "Equities",
    schema: "v11",
    baseAsset: "AAPL",
  },
}

const network = {
  name: "Arbitrum Mainnet",
  metadata: [
    futuresStream("0x000e000000000000000000000000000000000000000000000000000000000002", "NY-USOIL", "future-USOIL"),
    futuresStream("0x000e000000000000000000000000000000000000000000000000000000000003", "NY USOIL 2", "future-USOIL2"),
    equitiesStream,
  ],
}

const baseParams = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  network: network as any,
  batchedCategoryData: new Map(),
  dataFeedType: "streamsRwa",
  ecosystem: "",
  selectedFeedCategories: [],
  searchValue: "",
  searchVariant: "mainnet" as const,
}

describe("filterFeedTableRows with a futures cut filter", () => {
  it("keeps only second-cut futures rows and leaves other stream types alone", () => {
    const rows = filterFeedTableRows({ ...baseParams, futuresCutFilter: "second" })
    expect(rows.map((row) => row.name)).toEqual([
      "AAPL/USD-Streams-EquityPrice-mainnet-production",
      "NY USOIL 2/USD-Streams-FuturesPrice-mainnet-production",
    ])
  })

  it("applies the front filter to front futures rows only", () => {
    const rows = filterFeedTableRows({ ...baseParams, futuresCutFilter: "front" })
    expect(rows.map((row) => row.name)).toEqual([
      "AAPL/USD-Streams-EquityPrice-mainnet-production",
      "NY-USOIL/USD-Streams-FuturesPrice-mainnet-production",
    ])
  })

  it("returns every row when no cut filter is set", () => {
    expect(filterFeedTableRows(baseParams)).toHaveLength(3)
  })
})
