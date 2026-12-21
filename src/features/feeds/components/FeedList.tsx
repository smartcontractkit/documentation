/** @jsxImportSource preact */
import { useEffect, useState, useRef, useMemo } from "preact/hooks"
import { MainnetTable, TestnetTable, StreamsNetworkAddressesTable, StreamsTHead, StreamsTr } from "./Tables.tsx"
import feedList from "./FeedList.module.css"
import tableStyles from "./Tables.module.css"
import { clsx } from "~/lib/clsx/clsx.ts"
import { Chain, CHAINS, ALL_CHAINS, ChainNetwork } from "~/features/data/chains.ts"
import { useGetChainMetadata } from "./useGetChainMetadata.ts"
import { ChainMetadata } from "~/features/data/api/index.ts"
import useQueryString from "~/hooks/useQueryString.ts"
import { ComponentChildren, RefObject } from "preact"
import SectionWrapper from "~/components/SectionWrapper/SectionWrapper.tsx"
import button from "~/lib/designSystemButton.ts"
import { updateTableOfContents } from "~/components/TableOfContents/tocStore.ts"
import { ChainSelector } from "~/components/ChainSelector/ChainSelector.tsx"
import {
  chainHasVisibleFeeds,
  isFeedVisible,
  networkHasVisibleFeeds,
  type ExtendedHoursCategory,
} from "../utils/feedVisibility.ts"
import { chainHasSvrFeeds, getSvrTypesOnNetwork, getSvrTypeDocLink, SVR_2_LABEL } from "../utils/svrDetection.ts"
import { getAtlasContracts } from "../utils/atlasContracts.ts"
import { SVR2_CONTRACTS } from "../utils/svr2Contracts.ts"
import { AddressCell } from "./AtlasContractsTable.tsx"
import {
  filterChainsByFeedTypeTag,
  networkMatchesFeedTypeTag,
  shouldFilterSelectableChainsByVisibleFeeds,
  shouldRenderNetworkSection,
} from "../utils/chainFilters.ts"
import {
  getFeedAssetType,
  is24x5StreamFeed,
  is247USEquitiesStream,
  isApacEquitiesStreamFeed,
  isFuturesStreamFeed,
  matchesIndexStreamFilter,
  mergeStreamEnvironmentAvailability,
  type IndexStreamRegion,
} from "../utils/feedMetadata.ts"
import { getAddrPerPage, SMART_DATA_CATEGORY_OPTIONS } from "../constants.ts"
import {
  type DataFeedType,
  type MarketHoursFilterValue,
  type SchemaFilterValue,
  type StreamsRwaFeedTypeValue,
  type TradingHoursFilterValue,
  type TwentyFourSevenFilterValue,
  type TwentyFourSevenProduct,
  getFeedTypeFlags,
} from "../types.ts"
import { updateUrlClean } from "./urlStateHelpers.ts"
import { isFuturesCutFilterValue, type FuturesCutFilterValue } from "../utils/futuresCut.ts"

export type { DataFeedType } from "../types.ts"

type FilterOption<T extends string> = {
  label: string
  value: T
}

interface FilterDropdownProps<T extends string> {
  label: string
  options: FilterOption<T>[]
  value: T
  onSelect: (value: T) => void
  isOpen: boolean
  onToggle: (isOpen: boolean) => void
  onClose: () => void
  groupId: string
}

const schemaFilterOptions: FilterOption<SchemaFilterValue>[] = [
  { label: "All", value: "all" },
  { label: "RWA Standard (v8)", value: "v8" },
  { label: "RWA Advanced (v11)", value: "v11" },
  { label: "Futures (v14)", value: "v14" },
]

const cryptoSchemaFilterOptions: FilterOption<SchemaFilterValue>[] = [
  { label: "All", value: "all" },
  { label: "Crypto Standard (v2)", value: "v2" },
  { label: "Crypto Advanced (v3)", value: "v3" },
  { label: "Crypto Advanced DEX (v3)", value: "v3-dex" },
]

const feedTypeFilterOptions: FilterOption<StreamsRwaFeedTypeValue>[] = [
  { label: "All", value: "all" },
  { label: "Datalink Streams", value: "datalink" },
  { label: "Equity Streams", value: "equities" },
  { label: "Forex Streams", value: "forex" },
  { label: "Futures Streams", value: "futures" },
]

const futuresCutFilterOptions: FilterOption<FuturesCutFilterValue>[] = [
  { label: "All", value: "all" },
  { label: "Front feed", value: "front" },
  { label: "Second feed", value: "second" },
]

const marketHoursFilterOptions: FilterOption<MarketHoursFilterValue>[] = [
  { label: "All", value: "all" },
  { label: "24/5", value: "24x5" },
  { label: "24/7", value: "24x7" },
]

const twentyFourSevenFilterOptions: FilterOption<TwentyFourSevenFilterValue>[] = [
  { label: "All 24/7 Streams", value: "all" },
  { label: "24/7 TWAP", value: "twap" },
  { label: "24/7 Perpetual Markets", value: "perps" },
]

const tradingHoursFilterOptions: FilterOption<TradingHoursFilterValue>[] = [
  { label: "All Time Segments", value: "all" },
  { label: "Regular Hours", value: "regular" },
  { label: "Extended Hours", value: "extended" },
  { label: "Overnight Hours", value: "overnight" },
]

const isSchemaFilterValue = (value: unknown): value is SchemaFilterValue =>
  value === "all" ||
  value === "v2" ||
  value === "v3" ||
  value === "v3-dex" ||
  value === "v8" ||
  value === "v11" ||
  value === "v14"
const isStreamsRwaFeedTypeValue = (value: unknown): value is StreamsRwaFeedTypeValue =>
  value === "all" || value === "datalink" || value === "equities" || value === "forex" || value === "futures"
const isTradingHoursFilterValue = (value: unknown): value is TradingHoursFilterValue =>
  value === "all" || value === "regular" || value === "extended" || value === "overnight"
const isMarketHoursFilterValue = (value: unknown): value is MarketHoursFilterValue =>
  value === "all" || value === "24x5" || value === "24x7"
const isTwentyFourSevenFilterValue = (value: unknown): value is TwentyFourSevenFilterValue =>
  value === "all" || value === "twap" || value === "perps"

const FilterDropdown = <T extends string>({
  label,
  options,
  value,
  onSelect,
  isOpen,
  onToggle,
  onClose,
  groupId,
}: FilterDropdownProps<T>) => {
  const selectedOption = options.find((option) => option.value === value)
  const isDefault = value === options[0]?.value
  const summaryLabel = isDefault ? label : (selectedOption?.label ?? label)

  return (
    <details
      class={feedList.filterDropdown_details}
      data-hasvalue={isDefault ? "false" : "true"}
      open={isOpen}
      onToggle={(event) => onToggle(event.currentTarget.open)}
    >
      <summary class="text-200" title={summaryLabel}>
        {summaryLabel}
      </summary>
      {isOpen && (
        <nav>
          <ul>
            {options.map((option) => {
              const isSelected = value === option.value
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(option.value)
                      onClose()
                    }}
                    style="user-select: none;"
                  >
                    <input type="radio" name={groupId} checked={isSelected} readOnly style="cursor:pointer;" />
                    <span style="user-select: none;">{option.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </details>
  )
}

/** Renders a section heading unless the page already provides one. */
const FeedSection = ({
  title,
  id,
  embedded,
  children,
}: {
  title: string
  id: string
  embedded: boolean
  children: ComponentChildren
}) => {
  if (embedded) return <>{children}</>

  return (
    <SectionWrapper title={title} depth={2} idOverride={id}>
      {children}
    </SectionWrapper>
  )
}

export const FeedList = ({
  initialNetwork,
  dataFeedType = "default",
  ecosystem = "",
  initialCache,
  allowNetworkTableExpansion = false,
  defaultNetworkTableExpanded = false,
  embedded = false,
  force24x5Only = false,
  force24x7Only = false,
  force247Product,
  force247TokenizedEquity = false,
  forceRegularHoursOnly = false,
  forceApacEquitiesOnly = false,
  forceFuturesOnly = false,
  forceIndicesOnly = false,
  forceIndexRegion,
  forceStreamCategoryFilter,
  tokenizedEquityProvider,
  forceExtendedHoursCategory,
  lockedNetwork,
  feedIds,
}: {
  initialNetwork: string
  dataFeedType: DataFeedType
  ecosystem?: string
  initialCache?: Record<string, ChainMetadata>
  allowNetworkTableExpansion?: boolean
  defaultNetworkTableExpanded?: boolean
  /** Use when the page provides its own section headings around multiple tables. Hides the internal heading, TOC entry, and verifier address block. */
  embedded?: boolean
  force24x5Only?: boolean
  /** Locks the table to 24/7 US Equities streams (v11 fast/slow price). */
  force24x7Only?: boolean
  /** Narrows a forced 24/7 table to one product line. */
  force247Product?: TwentyFourSevenProduct
  /** Locks the table to 24/7 Tokenized Equity Data Feeds. */
  force247TokenizedEquity?: boolean
  /** Locks the table to tokenized equity feeds that publish during regular US trading hours only. */
  forceRegularHoursOnly?: boolean
  forceApacEquitiesOnly?: boolean
  forceFuturesOnly?: boolean
  /** Locks the table to index streams (RDD `docs.assetSubClass` "Index"). */
  forceIndicesOnly?: boolean
  /** Narrows a forced index table to one region. */
  forceIndexRegion?: IndexStreamRegion
  forceStreamCategoryFilter?: StreamsRwaFeedTypeValue
  tokenizedEquityProvider?: string
  forceExtendedHoursCategory?: ExtendedHoursCategory
  /** When set, restricts the network selector to a single chain (e.g. "stellar") and hides the selector. */
  lockedNetwork?: string
  /** Limits the table to these feed IDs. */
  feedIds?: string[]
}) => {
  const feedTypeFlags = getFeedTypeFlags(dataFeedType)
  const { isStreams, isSmartData, isRates, isUSGovernmentMacroeconomicData, isSvr, isSvr2 } = feedTypeFlags
  const isDeprecating = ecosystem === "deprecating"
  const chains = isDeprecating && isStreams ? ALL_CHAINS : CHAINS

  // Get network from URL parameters or fall back to initialNetwork
  const getNetworkFromURL = () => {
    if (typeof window === "undefined") return initialNetwork
    const params = new URLSearchParams(window.location.search)
    const networkParam = params.get("network")
    return networkParam || initialNetwork
  }

  // Get network type from URL parameters (detect testnet from testnetSearch, testnetPage, or explicit networkType)
  const getNetworkTypeFromURL = (): "mainnet" | "testnet" => {
    if (typeof window === "undefined") return "mainnet"
    const params = new URLSearchParams(window.location.search)

    // Check explicit networkType parameter first
    const networkType = params.get("networkType")
    if (networkType === "testnet") {
      return "testnet"
    }

    // If there's testnetSearch or testnetPage > 1, user is viewing testnet
    const testnetSearch = params.get("testnetSearch")
    const testnetPage = params.get("testnetPage")

    if (testnetSearch || (testnetPage && testnetPage !== "1")) {
      return "testnet"
    }

    return "mainnet"
  }

  // Initialize state with the URL value
  const [currentNetwork, setCurrentNetwork] = useState(getNetworkFromURL())

  // Sync with URL when it changes externally (browser back/forward)
  useEffect(() => {
    if (!isStreams && typeof window !== "undefined") {
      const handleUrlChange = () => {
        const networkFromURL = getNetworkFromURL()
        if (networkFromURL !== currentNetwork) {
          setCurrentNetwork(networkFromURL)
        }
      }

      // Listen for popstate events (back/forward navigation)
      window.addEventListener("popstate", handleUrlChange)

      // Also check immediately in case URL was changed externally
      handleUrlChange()

      return () => {
        window.removeEventListener("popstate", handleUrlChange)
      }
    }
  }, [currentNetwork, isStreams])

  // Sync with URL when it changes externally (browser back/forward)
  useEffect(() => {
    // Only run this effect on the client side after mount
    if (typeof window !== "undefined") {
      const latestNetworkFromURL = getNetworkFromURL()
      if (latestNetworkFromURL !== currentNetwork) {
        setCurrentNetwork(latestNetworkFromURL)
      }
    }
  }, []) // Run only once on mount

  // Additional sync for when window loads (fallback)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const handleLoad = () => {
        const networkFromURL = getNetworkFromURL()
        if (networkFromURL !== currentNetwork) {
          setCurrentNetwork(networkFromURL)
        }
      }

      // If window is already loaded, run immediately
      if (document.readyState === "complete") {
        handleLoad()
      } else {
        window.addEventListener("load", handleLoad)
        return () => window.removeEventListener("load", handleLoad)
      }
    }
  }, [])

  // Track the selected network type (mainnet/testnet)
  const [selectedNetworkType, setSelectedNetworkType] = useState<"mainnet" | "testnet">(getNetworkTypeFromURL())

  // Sync network type with URL when it changes externally (browser back/forward)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const handleNetworkTypeUrlChange = () => {
        const networkTypeFromURL = getNetworkTypeFromURL()
        setSelectedNetworkType((current) => (networkTypeFromURL === current ? current : networkTypeFromURL))
      }

      // Listen for popstate events (back/forward navigation)
      window.addEventListener("popstate", handleNetworkTypeUrlChange)
      window.addEventListener("pageshow", handleNetworkTypeUrlChange)

      // Also check immediately in case URL was changed externally
      handleNetworkTypeUrlChange()

      return () => {
        window.removeEventListener("popstate", handleNetworkTypeUrlChange)
        window.removeEventListener("pageshow", handleNetworkTypeUrlChange)
      }
    }
  }, [])

  // Track hydration state
  const [isHydrated, setIsHydrated] = useState(false)

  useEffect(() => {
    setIsHydrated(true)
  }, [])

  // Regular query string states
  const [searchValue, setSearchValue] = useQueryString("search")
  const [testnetSearchValue, setTestnetSearchValue] = useQueryString("testnetSearch")
  const [selectedFeedCategoriesRaw, setSelectedFeedCategories] = useQueryString("categories")
  // Ensure categories is always an array
  const selectedFeedCategories = Array.isArray(selectedFeedCategoriesRaw)
    ? selectedFeedCategoriesRaw
    : selectedFeedCategoriesRaw
      ? [selectedFeedCategoriesRaw]
      : []
  const [currentPage, setCurrentPage] = useQueryString("page")

  // Initialize all other states
  const [showCategoriesDropdown, setShowCategoriesDropdown] = useState<boolean>(false)
  const [streamCategoryFilterParam, setStreamCategoryFilterParam] = useQueryString("feedType")
  const streamCategoryFilter: StreamsRwaFeedTypeValue =
    forceStreamCategoryFilter ??
    (typeof streamCategoryFilterParam === "string" && isStreamsRwaFeedTypeValue(streamCategoryFilterParam)
      ? streamCategoryFilterParam
      : "all")
  const setStreamCategoryFilter = (next: StreamsRwaFeedTypeValue) => {
    setStreamCategoryFilterParam(next === "all" ? [] : next)
  }
  const [testnetStreamCategoryFilterParam, setTestnetStreamCategoryFilterParam] = useQueryString("testnetFeedType")
  const testnetStreamCategoryFilter: StreamsRwaFeedTypeValue =
    forceStreamCategoryFilter ??
    (typeof testnetStreamCategoryFilterParam === "string" && isStreamsRwaFeedTypeValue(testnetStreamCategoryFilterParam)
      ? testnetStreamCategoryFilterParam
      : "all")
  const setTestnetStreamCategoryFilter = (next: StreamsRwaFeedTypeValue) => {
    setTestnetStreamCategoryFilterParam(next === "all" ? [] : next)
  }

  const [futuresCutFilterParam, setFuturesCutFilterParam] = useQueryString("cut")
  const futuresCutFilter: FuturesCutFilterValue = isFuturesCutFilterValue(futuresCutFilterParam)
    ? futuresCutFilterParam
    : "all"
  const setFuturesCutFilter = (next: FuturesCutFilterValue) => {
    setFuturesCutFilterParam(next === "all" ? [] : next)
  }
  const [testnetCutFilterParam, setTestnetCutFilterParam] = useQueryString("testnetCut")
  const testnetCutFilter: FuturesCutFilterValue = isFuturesCutFilterValue(testnetCutFilterParam)
    ? testnetCutFilterParam
    : "all"
  const setTestnetCutFilter = (next: FuturesCutFilterValue) => {
    setTestnetCutFilterParam(next === "all" ? [] : next)
  }
  const isMainnetFuturesView = Boolean(forceFuturesOnly) || streamCategoryFilter === "futures"
  const isTestnetFuturesView = Boolean(forceFuturesOnly) || testnetStreamCategoryFilter === "futures"

  // Checkbox states backed by URL params
  const [showDetailsParam, setShowDetailsParam] = useQueryString("showDetails")
  const showExtraDetails = showDetailsParam === "true"
  const setShowExtraDetails = (value: boolean) => {
    setShowDetailsParam(value ? "true" : "")
    updateUrlClean({ showDetails: value || undefined })
  }

  const [showSvrParam, setShowSvrParam] = useQueryString("showSvr")
  // When dataFeedType is "svr" or "svr2", always show only SVR feeds (locked)
  const showOnlySVR = isSvr || isSvr2 ? true : showSvrParam === "true"
  const setShowOnlySVR = (value: boolean) => {
    if (isSvr || isSvr2) return // locked
    setShowSvrParam(value ? "true" : "")
    updateUrlClean({ showSvr: value || undefined })
    if (value) paginate(1)
  }

  // MVR and DEX filters are not in URL (too specialized)
  const [showOnlyMVRFeeds, setShowOnlyMVRFeeds] = useState(false)
  const [showOnlyMVRFeedsTestnet, setShowOnlyMVRFeedsTestnet] = useState(false)
  const [showOnlyDEXFeeds, setShowOnlyDEXFeeds] = useState(false)
  const [showOnlyDEXFeedsTestnet, setShowOnlyDEXFeedsTestnet] = useState(false)
  // SVR type filters (only used when dataFeedType === "svr")
  const [svrTypeFilters, setSvrTypeFilters] = useState<Set<string>>(new Set())
  const [showOnlyDatalinkFeeds, setShowOnlyDatalinkFeeds] = useState(false)
  const [showOnlyDatalinkFeedsTestnet, setShowOnlyDatalinkFeedsTestnet] = useState(false)
  // `show24x5` is the legacy URL param kept for existing links; new selections use `marketHours`.
  const [show24x5FeedsParam, setShow24x5FeedsParam] = useQueryString("show24x5")
  const [marketHoursFilterParam, setMarketHoursFilterParam] = useQueryString("marketHours")
  const marketHoursFilter: MarketHoursFilterValue = force24x5Only
    ? "24x5"
    : force24x7Only
      ? "24x7"
      : isMarketHoursFilterValue(marketHoursFilterParam)
        ? marketHoursFilterParam
        : show24x5FeedsParam === "true"
          ? "24x5"
          : "all"
  const show24x5Feeds = marketHoursFilter === "24x5"
  const show247Streams = marketHoursFilter === "24x7"
  // The generic 24/7 filter covers TWAP and Perpetual Markets streams. The US
  // Equities family is a separate v11 product and is opted into only by the
  // dedicated 24/7 page.
  const show247USEquities = force24x7Only
  const showApacEquitiesFeeds = forceApacEquitiesOnly
  const showFuturesFeeds = forceFuturesOnly
  const showIndexStreams = forceIndicesOnly

  const [twentyFourSevenFilterParam, setTwentyFourSevenFilterParam] = useQueryString("247Category")
  const twentyFourSevenFilter: TwentyFourSevenFilterValue =
    typeof twentyFourSevenFilterParam === "string" && isTwentyFourSevenFilterValue(twentyFourSevenFilterParam)
      ? twentyFourSevenFilterParam
      : "all"
  const setTwentyFourSevenFilter = (next: TwentyFourSevenFilterValue) => {
    setTwentyFourSevenFilterParam(next === "all" ? [] : next)
  }

  const [tradingHoursFilterParam, setTradingHoursFilterParam] = useQueryString("tradingHours")
  const tradingHoursFilter =
    typeof tradingHoursFilterParam === "string" && isTradingHoursFilterValue(tradingHoursFilterParam)
      ? tradingHoursFilterParam
      : "all"
  const setTradingHoursFilter = (next: TradingHoursFilterValue) => {
    setTradingHoursFilterParam(next === "all" ? [] : next)
  }

  const [rwaSchemaFilterParam, setRwaSchemaFilterParam] = useQueryString("schema")
  const rwaSchemaFilter =
    typeof rwaSchemaFilterParam === "string" && isSchemaFilterValue(rwaSchemaFilterParam) ? rwaSchemaFilterParam : "all"
  const setRwaSchemaFilter = (next: SchemaFilterValue) => {
    setRwaSchemaFilterParam(next === "all" ? [] : next)
  }

  const setMarketHoursFilter = (next: MarketHoursFilterValue) => {
    if (force24x5Only || force24x7Only) return
    setMarketHoursFilterParam(next === "all" ? [] : next)
    setShow24x5FeedsParam([])
    if (next !== "24x5") setTradingHoursFilter("all")
    if (next !== "24x7") setTwentyFourSevenFilter("all")
    if (next !== "all") {
      // The schema/category dropdowns are hidden while a market-hours filter is
      // active, so reset them instead of leaving a filter that can empty the table
      // with no visible control to undo it.
      if (!forceStreamCategoryFilter) setStreamCategoryFilter("all")
      setRwaSchemaFilter("all")
    }
  }
  const [cryptoSchemaFilterParam, setCryptoSchemaFilterParam] = useQueryString("cryptoSchema")
  const cryptoSchemaFilter =
    typeof cryptoSchemaFilterParam === "string" && isSchemaFilterValue(cryptoSchemaFilterParam)
      ? cryptoSchemaFilterParam
      : "all"
  const setCryptoSchemaFilter = (next: SchemaFilterValue) => {
    setCryptoSchemaFilterParam(next === "all" ? [] : next)
  }
  const [testnetRwaSchemaFilterParam, setTestnetRwaSchemaFilterParam] = useQueryString("testnetSchema")
  const testnetRwaSchemaFilter =
    typeof testnetRwaSchemaFilterParam === "string" && isSchemaFilterValue(testnetRwaSchemaFilterParam)
      ? testnetRwaSchemaFilterParam
      : "all"
  const setTestnetRwaSchemaFilter = (next: SchemaFilterValue) => {
    setTestnetRwaSchemaFilterParam(next === "all" ? [] : next)
  }
  const [testnetCryptoSchemaFilterParam, setTestnetCryptoSchemaFilterParam] = useQueryString("testnetCryptoSchema")
  const testnetCryptoSchemaFilter =
    typeof testnetCryptoSchemaFilterParam === "string" && isSchemaFilterValue(testnetCryptoSchemaFilterParam)
      ? testnetCryptoSchemaFilterParam
      : "all"
  const setTestnetCryptoSchemaFilter = (next: SchemaFilterValue) => {
    setTestnetCryptoSchemaFilterParam(next === "all" ? [] : next)
  }
  // `testnetShow24x5` is the legacy URL param kept for existing links.
  const [show24x5FeedsTestnetParam, setShow24x5FeedsTestnetParam] = useQueryString("testnetShow24x5")
  const [testnetMarketHoursFilterParam, setTestnetMarketHoursFilterParam] = useQueryString("testnetMarketHours")
  const testnetMarketHoursFilter: MarketHoursFilterValue = force24x5Only
    ? "24x5"
    : force24x7Only
      ? "24x7"
      : isMarketHoursFilterValue(testnetMarketHoursFilterParam)
        ? testnetMarketHoursFilterParam
        : show24x5FeedsTestnetParam === "true"
          ? "24x5"
          : "all"
  const show24x5FeedsTestnet = testnetMarketHoursFilter === "24x5"
  const show247StreamsTestnet = testnetMarketHoursFilter === "24x7"
  const show247USEquitiesTestnet = force24x7Only
  const showApacEquitiesFeedsTestnet = forceApacEquitiesOnly
  const showFuturesFeedsTestnet = forceFuturesOnly
  const showIndexStreamsTestnet = forceIndicesOnly

  const [testnetTwentyFourSevenFilterParam, setTestnetTwentyFourSevenFilterParam] = useQueryString("testnet247Category")
  const testnetTwentyFourSevenFilter: TwentyFourSevenFilterValue =
    typeof testnetTwentyFourSevenFilterParam === "string" &&
    isTwentyFourSevenFilterValue(testnetTwentyFourSevenFilterParam)
      ? testnetTwentyFourSevenFilterParam
      : "all"
  const setTestnetTwentyFourSevenFilter = (next: TwentyFourSevenFilterValue) => {
    setTestnetTwentyFourSevenFilterParam(next === "all" ? [] : next)
  }

  const [testnetTradingHoursFilterParam, setTestnetTradingHoursFilterParam] = useQueryString("testnetTradingHours")
  const testnetTradingHoursFilter =
    typeof testnetTradingHoursFilterParam === "string" && isTradingHoursFilterValue(testnetTradingHoursFilterParam)
      ? testnetTradingHoursFilterParam
      : "all"
  const setTestnetTradingHoursFilter = (next: TradingHoursFilterValue) => {
    setTestnetTradingHoursFilterParam(next === "all" ? [] : next)
  }

  const setTestnetMarketHoursFilter = (next: MarketHoursFilterValue) => {
    if (force24x5Only || force24x7Only) return
    setTestnetMarketHoursFilterParam(next === "all" ? [] : next)
    setShow24x5FeedsTestnetParam([])
    if (next !== "24x5") setTestnetTradingHoursFilter("all")
    if (next !== "24x7") setTestnetTwentyFourSevenFilter("all")
    if (next !== "all") {
      // The schema/category dropdowns are hidden while a market-hours filter is
      // active, so reset them instead of leaving a filter that can empty the table
      // with no visible control to undo it.
      if (!forceStreamCategoryFilter) setTestnetStreamCategoryFilter("all")
      setTestnetRwaSchemaFilter("all")
    }
  }
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null)
  const handleDropdownToggle = (dropdownId: string, isOpen: boolean) => {
    setOpenDropdownId((current) => {
      if (isOpen) {
        return dropdownId
      }
      return current === dropdownId ? null : current
    })
  }
  const closeAllDropdowns = () => setOpenDropdownId(null)
  const paginate = (pageNumber) => {
    const pageStr = String(pageNumber)
    setCurrentPage(pageStr)
    updateUrlClean({ page: pageNumber === 1 ? undefined : pageNumber })
  }
  const addrPerPage = getAddrPerPage(ecosystem, isStreams)
  const currentPageNum = Number(currentPage) || 1
  const lastAddr = currentPageNum * addrPerPage
  const firstAddr = lastAddr - addrPerPage

  // Pagination for testnet table
  const [testnetCurrentPage, setTestnetCurrentPage] = useQueryString("testnetPage")
  const testnetPaginate = (pageNumber) => {
    const pageStr = String(pageNumber)
    setTestnetCurrentPage(pageStr)
    updateUrlClean({ testnetPage: pageNumber === 1 ? undefined : pageNumber })
  }
  const testnetAddrPerPage = getAddrPerPage(ecosystem, isStreams)
  const testnetPageNum = Number(testnetCurrentPage) || 1
  const testnetLastAddr = testnetPageNum * testnetAddrPerPage
  const testnetFirstAddr = testnetLastAddr - testnetAddrPerPage

  const smartDataTypes = [...SMART_DATA_CATEGORY_OPTIONS]
  const [streamsChain] = useState(initialNetwork)
  const activeChain = isStreams ? streamsChain : currentNetwork

  const filteredChainsByTag = useMemo(() => filterChainsByFeedTypeTag(chains, dataFeedType), [chains, dataFeedType])

  const requestedChain = useMemo(() => {
    const requestedNetwork =
      activeChain || (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("network") : null)

    return filteredChainsByTag.find((c) => c.page === requestedNetwork) || filteredChainsByTag[0] || chains[0]
  }, [activeChain, filteredChainsByTag, chains])

  const chainMetadata = useGetChainMetadata(
    requestedChain,
    initialCache && initialCache[requestedChain.page],
    initialCache
  )
  const metadataCache = chainMetadata.cache ?? initialCache

  const selectableChains = useMemo(() => {
    if (isStreams || !metadataCache) return filteredChainsByTag

    if (!shouldFilterSelectableChainsByVisibleFeeds(dataFeedType, ecosystem)) {
      return filteredChainsByTag
    }

    return filteredChainsByTag.filter((chain) =>
      chainHasVisibleFeeds((metadataCache as Record<string, any>)[chain.page], dataFeedType, ecosystem, {
        tokenizedEquityProvider,
        feedIds,
        extendedHoursCategory: forceExtendedHoursCategory,
        show247TokenizedEquity: force247TokenizedEquity,
        showRegularHoursOnly: forceRegularHoursOnly,
      })
    )
  }, [
    filteredChainsByTag,
    metadataCache,
    isStreams,
    dataFeedType,
    ecosystem,
    tokenizedEquityProvider,
    forceExtendedHoursCategory,
    force247TokenizedEquity,
    forceRegularHoursOnly,
  ])

  // When lockedNetwork is set, restrict the selectable chains to that single chain.
  const lockedChains = useMemo(() => {
    if (!lockedNetwork) return null
    return filteredChainsByTag.filter((chain) => chain.page === lockedNetwork)
  }, [filteredChainsByTag, lockedNetwork])

  const availableChainsForSelection =
    lockedChains || (selectableChains.length > 0 ? selectableChains : filteredChainsByTag)

  // Find the selected chain from available chains (filtered by dataFeedType)
  const selectedChain = useMemo(() => {
    if (activeChain) {
      const foundChain = availableChainsForSelection.find((c) => c.page === activeChain)
      if (foundChain) return foundChain
    }

    if (typeof window !== "undefined") {
      const networkParam = new URLSearchParams(window.location.search).get("network")
      const foundFromUrl = availableChainsForSelection.find((c) => c.page === networkParam)
      if (foundFromUrl) return foundFromUrl
    }

    return availableChainsForSelection[0] || chains[0]
  }, [activeChain, availableChainsForSelection, chains])

  const selectedChainProcessedData =
    (metadataCache as Record<string, any> | undefined)?.[selectedChain.page] ?? chainMetadata.processedData

  const processedData = useMemo(() => {
    if (!feedIds?.length || !selectedChainProcessedData?.networks) return selectedChainProcessedData

    const allowed = new Set(feedIds.map((feedId) => feedId.toLowerCase()))

    return {
      ...selectedChainProcessedData,
      networks: selectedChainProcessedData.networks.map((network: ChainNetwork) => ({
        ...network,
        metadata: network.metadata?.filter(
          (feed: ChainMetadata) => feed.feedId && allowed.has(feed.feedId.toLowerCase())
        ),
      })),
    }
  }, [selectedChainProcessedData, feedIds])

  const currentChainMetadata = {
    ...chainMetadata,
    processedData,
  }

  const chainHasSvr = useMemo(() => {
    if (isStreams || isSmartData || isUSGovernmentMacroeconomicData) return false
    if (!currentChainMetadata.processedData) return false

    return chainHasSvrFeeds(currentChainMetadata.processedData, dataFeedType, ecosystem, {
      tokenizedEquityProvider,
      feedIds,
      extendedHoursCategory: forceExtendedHoursCategory,
    })
  }, [
    currentChainMetadata.processedData,
    isStreams,
    isSmartData,
    isUSGovernmentMacroeconomicData,
    dataFeedType,
    ecosystem,
    tokenizedEquityProvider,
    forceExtendedHoursCategory,
    force247TokenizedEquity,
    forceRegularHoursOnly,
  ])

  const svrTypesOnNetwork = useMemo(() => {
    if (!isSvr || !currentChainMetadata.processedData) return []
    const labels = new Set<string>()
    currentChainMetadata.processedData.networks?.forEach((network) => {
      getSvrTypesOnNetwork(network).forEach((label) => labels.add(label))
    })
    // SVR 2.0 feeds are excluded from the Atlas/Ethereum tables, so don't offer a chip for them.
    return [...labels].sort().filter((label) => label !== SVR_2_LABEL)
  }, [isSvr, currentChainMetadata.processedData])

  const atlasContracts = useMemo(
    () => (isSvr ? getAtlasContracts(selectedChain.page) : null),
    [isSvr, selectedChain.page]
  )

  const svr2Contracts = useMemo(
    () => (isSvr2 ? SVR2_CONTRACTS[selectedChain.page] : null),
    [isSvr2, selectedChain.page]
  )

  useEffect(() => {
    if (!chainHasSvr && showOnlySVR) {
      setShowOnlySVR(false)
    }
  }, [chainHasSvr, showOnlySVR])

  const availableAssetTypes = useMemo(() => {
    if (isStreams || isSmartData) return []

    const visibilityOptions = {
      tokenizedEquityProvider,
      feedIds,
      streamCategoryFilter: isStreams ? forceStreamCategoryFilter : undefined,
      extendedHoursCategory: forceExtendedHoursCategory,
      show247TokenizedEquity: force247TokenizedEquity,
      showRegularHoursOnly: forceRegularHoursOnly,
    }

    const types = new Set<string>()

    currentChainMetadata.processedData?.networks?.forEach((network) => {
      if (network.networkType !== selectedNetworkType) return

      network.metadata?.forEach((feed) => {
        if (!isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions)) return

        const assetType = getFeedAssetType(feed)
        if (assetType) types.add(assetType)
      })
    })

    return [...types].sort((a, b) => a.localeCompare(b)).map((assetType) => ({ key: assetType, name: assetType }))
  }, [
    currentChainMetadata.processedData,
    selectedNetworkType,
    dataFeedType,
    ecosystem,
    tokenizedEquityProvider,
    isStreams,
    isSmartData,
    forceStreamCategoryFilter,
    forceExtendedHoursCategory,
  ])

  useEffect(() => {
    if (isStreams || isSmartData || availableAssetTypes.length === 0) return

    const validKeys = new Set(availableAssetTypes.map((option) => option.key))
    const current = Array.isArray(selectedFeedCategories)
      ? selectedFeedCategories
      : selectedFeedCategories
        ? [selectedFeedCategories]
        : []
    const filtered = current.filter((category) => validKeys.has(category))

    if (filtered.length !== current.length) {
      setSelectedFeedCategories(filtered.length > 0 ? filtered : [])
    }
  }, [availableAssetTypes, selectedChain.page, selectedNetworkType, isStreams, isSmartData])

  const wrapperRef = useRef(null)

  // scroll handler
  useEffect(() => {
    if (!currentChainMetadata.loading && currentChainMetadata.processedData) {
      if (typeof window === "undefined") return

      // Get the anchor from URL if present
      const hash = window.location.hash.substring(1) // Remove the # character

      // Force a delay to ensure DOM elements are rendered before updating
      setTimeout(() => {
        let hasUpdatedAnyId = false

        // Find all section elements that need their IDs updated
        currentChainMetadata.processedData?.networks.forEach((network) => {
          const sectionId = network.name.toLowerCase().replace(/\s+/g, "-")
          const existingSection = document.getElementById(sectionId)

          // If section exists with correct ID, no need to update
          if (existingSection) return

          // Find section with network name title and update its ID
          document.querySelectorAll("h3").forEach((heading) => {
            if (heading.textContent === network.name) {
              const section = heading.closest("section")
              if (section) {
                const oldId = section.id
                section.id = sectionId
                heading.id = sectionId
                hasUpdatedAnyId = true

                // Update anchor links inside the heading
                const anchor = heading.querySelector("a")
                if (anchor) {
                  anchor.href = `#${sectionId}`
                }

                // If we're updating the ID that matches our hash, we need to scroll to it
                if (hash && (hash === oldId || hash === sectionId)) {
                  setTimeout(() => section.scrollIntoView({ behavior: "auto" }), 100)
                }
              }
            }
          })
        })

        // Also update testnet section if it exists
        if (currentChainMetadata.processedData?.testnetNetwork) {
          const testnetId =
            currentChainMetadata.processedData.testnetNetwork.name.toLowerCase().replace(/\s+/g, "-") || "testnet-feeds"
          document.querySelectorAll("h2").forEach((heading) => {
            if (heading.textContent === "Testnet Feeds" || heading.textContent?.includes("Testnet")) {
              const section = heading.closest("section")
              if (section) {
                const oldId = section.id
                section.id = testnetId
                heading.id = testnetId
                hasUpdatedAnyId = true

                // Update anchor links inside the heading
                const anchor = heading.querySelector("a")
                if (anchor) {
                  anchor.href = `#${testnetId}`
                }

                // If we're updating the ID that matches our hash, we need to scroll to it
                if (hash && (hash === oldId || hash === testnetId)) {
                  setTimeout(() => section.scrollIntoView({ behavior: "auto" }), 100)
                }
              }
            }
          })
        }

        // If we have a hash but haven't scrolled yet, try to find the element with that ID
        if (hash && hasUpdatedAnyId) {
          const targetElement = document.getElementById(hash)
          if (targetElement) {
            setTimeout(() => targetElement.scrollIntoView({ behavior: "auto" }), 100)
          }
        } else if (hash) {
          // Basic fallback if we didnt update any IDs but still have a hash
          const targetElement = document.getElementById(hash)
          if (targetElement) {
            setTimeout(() => targetElement.scrollIntoView({ behavior: "auto" }), 200)
          }
        }

        // Update TOC links if we made any ID changes
        if (hasUpdatedAnyId) {
          // Find the TOC container and update its links
          const tocLinks = document.querySelectorAll(".toc-item a")
          tocLinks.forEach((link) => {
            const href = link.getAttribute("href")
            if (href) {
              const currentHash = href.split("#")[1]
              if (currentHash) {
                // Try to find element with this ID
                const targetHeading = document.getElementById(currentHash)
                if (targetHeading) {
                  // Update the TOC link to point to the correct ID
                  const updatedHref = window.location.pathname + window.location.search + "#" + currentHash
                  link.setAttribute("href", updatedHref)
                }
              }
            }
          })

          // Trigger a TOC update
          updateTableOfContents()
        }
      }, 300)
    }
  }, [currentChainMetadata.loading, currentChainMetadata.processedData, currentNetwork])

  // Network selection handler
  function handleNetworkSelect(chain: Chain) {
    closeAllDropdowns()
    if (!isStreams) {
      setCurrentNetwork(chain.page)
      // Clear all filters and pagination when switching networks
      setSearchValue("")
      setTestnetSearchValue("")
      setSelectedFeedCategories([])
      setCurrentPage("")
      setTestnetCurrentPage("")
      setShowOnlyMVRFeeds(false)
      setShowOnlyMVRFeedsTestnet(false)
      // Update URL with just the network (and networkType if not mainnet)
      const params = new URLSearchParams(window.location.search)
      const networkType = params.get("networkType")
      updateUrlClean({
        network: chain.page,
        networkType: networkType === "testnet" ? "testnet" : undefined,
        search: undefined,
        testnetSearch: undefined,
        page: undefined,
        testnetPage: undefined,
      })
    }
  }

  // Network type change handler for testnet/mainnet switching
  function handleNetworkTypeChange(networkType: "mainnet" | "testnet") {
    closeAllDropdowns()
    setSelectedNetworkType(networkType)

    // Reset filters and pagination when switching network types
    setSearchValue("")
    setTestnetSearchValue("")
    setSelectedFeedCategories([])
    setCurrentPage("")
    setTestnetCurrentPage("")
    setShowOnlyMVRFeeds(false)
    setShowOnlyMVRFeedsTestnet(false)
    setFuturesCutFilter("all")
    setTestnetCutFilter("all")

    // Update URL with clean params
    const params = new URLSearchParams(window.location.search)
    const network = params.get("network")
    updateUrlClean({
      network: network || undefined,
      networkType: networkType === "testnet" ? "testnet" : undefined,
      search: undefined,
      testnetSearch: undefined,
      page: undefined,
      testnetPage: undefined,
    })
  }

  const handleCategorySelection = (category) => {
    paginate(1)
    if (typeof selectedFeedCategories === "string" && selectedFeedCategories !== category) {
      setSelectedFeedCategories([selectedFeedCategories, category])
    } else if (typeof selectedFeedCategories === "string" && selectedFeedCategories === category) {
      setSelectedFeedCategories([])
    }
    if (Array.isArray(selectedFeedCategories) && selectedFeedCategories.includes(category)) {
      setSelectedFeedCategories(selectedFeedCategories.filter((item) => item !== category))
    } else if (Array.isArray(selectedFeedCategories)) {
      setSelectedFeedCategories([...selectedFeedCategories, category])
    }
  }

  useEffect(() => {
    // Clean up empty search params
    if (searchValue === "") {
      updateUrlClean({ search: undefined })
    }
    if (testnetSearchValue === "") {
      updateUrlClean({ testnetSearch: undefined })
    }
  }, [searchValue, testnetSearchValue])

  const useOutsideAlerter = (ref: RefObject<HTMLDivElement>) => {
    useEffect(() => {
      function handleClickOutside(event: MouseEvent) {
        if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) {
          setShowCategoriesDropdown(false)
        }
      }
      document.addEventListener("mousedown", handleClickOutside)
      return () => {
        document.removeEventListener("mousedown", handleClickOutside)
      }
    }, [ref])
  }

  useOutsideAlerter(wrapperRef)
  let netCount = 0

  // Available network types for current feed type
  const availableNetworkTypes = useMemo(() => {
    if (!currentChainMetadata.processedData?.networks) return { mainnet: false, testnet: false }

    const networkTypes = { mainnet: false, testnet: false }

    // Filter networks by feed type
    const filteredNetworks = currentChainMetadata.processedData.networks
      .filter((network) => networkMatchesFeedTypeTag(network, dataFeedType))
      .filter((network) => {
        // Ensure the network has at least one visible feed for the current dataFeedType
        const visibilityOptions = {
          tokenizedEquityProvider,
          feedIds,
          streamCategoryFilter: isStreams ? forceStreamCategoryFilter : undefined,
          extendedHoursCategory: forceExtendedHoursCategory,
          show247USEquities: isStreams && force24x7Only,
          show247TokenizedEquity: force247TokenizedEquity,
          showRegularHoursOnly: forceRegularHoursOnly,
        }

        if (isStreams && force24x5Only) {
          return (
            network.metadata?.some(
              (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && is24x5StreamFeed(feed)
            ) ?? false
          )
        }

        if (isStreams && force24x7Only) {
          return (
            network.metadata?.some(
              (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && is247USEquitiesStream(feed)
            ) ?? false
          )
        }

        if (isStreams && forceApacEquitiesOnly) {
          return (
            network.metadata?.some(
              (feed) =>
                isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && isApacEquitiesStreamFeed(feed)
            ) ?? false
          )
        }

        if (isStreams && forceFuturesOnly) {
          return (
            network.metadata?.some(
              (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && isFuturesStreamFeed(feed)
            ) ?? false
          )
        }

        if (isStreams && forceIndicesOnly) {
          return (
            network.metadata?.some(
              (feed) =>
                isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) &&
                matchesIndexStreamFilter(feed, true, forceIndexRegion)
            ) ?? false
          )
        }

        return networkHasVisibleFeeds(network, dataFeedType, ecosystem, visibilityOptions)
      })

    // Check available network types
    filteredNetworks.forEach((network) => {
      if (network.networkType === "mainnet") {
        networkTypes.mainnet = true
      } else if (network.networkType === "testnet") {
        networkTypes.testnet = true
      }
    })

    if (dataFeedType === "streamsSvr2") return networkTypes
    return isStreams && !feedIds?.length ? mergeStreamEnvironmentAvailability(networkTypes) : networkTypes
  }, [
    currentChainMetadata.processedData?.networks,
    isStreams,
    isSmartData,
    isRates,
    isUSGovernmentMacroeconomicData,
    dataFeedType,
    ecosystem,
    tokenizedEquityProvider,
    forceStreamCategoryFilter,
    force24x5Only,
    force24x7Only,
    force247TokenizedEquity,
    forceRegularHoursOnly,
    forceApacEquitiesOnly,
    forceFuturesOnly,
    forceIndicesOnly,
    forceIndexRegion,
    forceExtendedHoursCategory,
    feedIds,
  ])

  // Auto-switch network type if current selection isn't available
  useEffect(() => {
    if (!currentChainMetadata.loading && currentChainMetadata.processedData) {
      const { mainnet, testnet } = availableNetworkTypes

      if (selectedNetworkType === "mainnet" && !mainnet && testnet) {
        setSelectedNetworkType("testnet")

        // Update URL parameters to reflect the auto-switch
        if (typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search)
          params.set("networkType", "testnet")
          if (!params.get("testnetPage")) {
            params.set("testnetPage", "1")
          }
          params.delete("testnetSearch") // Clear any previous testnet search
          const newUrl = window.location.pathname + "?" + params.toString()
          window.history.replaceState({ path: newUrl }, "", newUrl)
        }
      } else if (selectedNetworkType === "testnet" && !testnet && mainnet) {
        setSelectedNetworkType("mainnet")

        // Update URL parameters to reflect the auto-switch
        if (typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search)
          params.delete("networkType")
          params.delete("testnetSearch")
          const newUrl = window.location.pathname + "?" + params.toString()
          window.history.replaceState({ path: newUrl }, "", newUrl)
        }
      }
    }
  }, [
    currentChainMetadata.loading,
    currentChainMetadata.processedData,
    availableNetworkTypes,
    selectedNetworkType,
    dataFeedType,
    ecosystem,
  ])

  const renderNetworkTypeSwitcher = (
    availableTypes = availableNetworkTypes,
    ariaLabel = "Select stream network type"
  ) => {
    if (!isHydrated) return null
    if (!availableTypes.mainnet && !availableTypes.testnet) return null
    if (feedIds?.length && !(availableTypes.mainnet && availableTypes.testnet)) return null

    return (
      <div className={feedList.streamNetworkSelector}>
        <span className={feedList.streamNetworkSelectorLabel}>Environment</span>
        <div className={feedList.streamNetworkToggleGroup} role="group" aria-label={ariaLabel}>
          <button
            type="button"
            className={clsx(
              feedList.streamNetworkToggle,
              selectedNetworkType === "mainnet" && feedList.streamNetworkToggleActive,
              !availableTypes.mainnet && feedList.streamNetworkToggleDisabled
            )}
            onClick={() => {
              if (availableTypes.mainnet) {
                handleNetworkTypeChange("mainnet")
              }
            }}
            disabled={!availableTypes.mainnet}
            aria-pressed={selectedNetworkType === "mainnet"}
            title={!availableTypes.mainnet ? `${selectedChain.label} streams are not available on mainnet` : undefined}
          >
            Mainnet
          </button>
          <button
            type="button"
            className={clsx(
              feedList.streamNetworkToggle,
              selectedNetworkType === "testnet" && feedList.streamNetworkToggleActive,
              !availableTypes.testnet && feedList.streamNetworkToggleDisabled
            )}
            onClick={() => {
              if (availableTypes.testnet) {
                handleNetworkTypeChange("testnet")
              }
            }}
            disabled={!availableTypes.testnet}
            aria-pressed={selectedNetworkType === "testnet"}
            title={!availableTypes.testnet ? `${selectedChain.label} streams are not available on testnet` : undefined}
          >
            Testnet
          </button>
        </div>
      </div>
    )
  }

  const forced24x7Label =
    force247Product === "twap"
      ? "24/7 TWAP Streams"
      : force247Product === "perps"
        ? "24/7 Perpetual Markets Streams"
        : force247Product === "lending"
          ? "24/7 Lending Streams"
          : "24/7 US Equities Streams"

  const forcedCategoryLabel = forceIndicesOnly
    ? "Index Streams"
    : forceApacEquitiesOnly
      ? "APAC Equities Streams"
      : force24x7Only
        ? forced24x7Label
        : forceFuturesOnly
          ? "Futures Streams"
          : forceStreamCategoryFilter === "datalink"
            ? "DataLink Streams"
            : forceStreamCategoryFilter === "equities"
              ? "Equity Streams"
              : forceStreamCategoryFilter === "forex"
                ? "Forex Streams"
                : forceStreamCategoryFilter === "futures"
                  ? "Futures Streams"
                  : null

  const streamsMainnetSectionTitle = forcedCategoryLabel
    ? `Mainnet ${forcedCategoryLabel}`
    : dataFeedType === "streamsCrypto"
      ? "Mainnet Crypto Streams"
      : dataFeedType === "streamsNav"
        ? "Mainnet SmartData Streams"
        : dataFeedType === "streamsExRate"
          ? "Mainnet Exchange Rate Streams"
          : dataFeedType === "streamsBacked"
            ? "Mainnet Tokenized Asset Streams"
            : "Mainnet RWA Streams"
  const streamsTestnetSectionTitle = forcedCategoryLabel
    ? `Testnet ${forcedCategoryLabel}`
    : dataFeedType === "streamsCrypto"
      ? "Testnet Crypto Streams"
      : dataFeedType === "streamsNav"
        ? "Testnet SmartData Streams"
        : dataFeedType === "streamsExRate"
          ? "Testnet Exchange Rate Streams"
          : dataFeedType === "streamsBacked"
            ? "Testnet Tokenized Asset Streams"
            : "Testnet RWA Streams"

  // Initialize search input fields with URL parameter values
  useEffect(() => {
    // mainnet
    if (searchValue) {
      const searchInputElement = document.getElementById("search") as HTMLInputElement
      if (searchInputElement) {
        searchInputElement.value = typeof searchValue === "string" ? searchValue : ""
      }
    }

    // testnet
    if (testnetSearchValue) {
      const testnetInputElement = document.getElementById("testnetSearch") as HTMLInputElement
      if (testnetInputElement) {
        testnetInputElement.value = typeof testnetSearchValue === "string" ? testnetSearchValue : ""
      }
    }
  }, [searchValue, testnetSearchValue, currentChainMetadata.loading])

  if (
    dataFeedType === "streamsCrypto" ||
    dataFeedType === "streamsSvr2" ||
    dataFeedType === "streamsRwa" ||
    dataFeedType === "streamsNav" ||
    dataFeedType === "streamsExRate" ||
    dataFeedType === "streamsBacked"
  ) {
    // For deprecating streams, show two separate tables: mainnet and testnet
    if (isDeprecating) {
      const mainnetDeprecatingStreams: any[] = []
      const testnetDeprecatingStreams: any[] = []

      if (initialCache) {
        Object.values(initialCache).forEach((chainData: any) => {
          // Only check Arbitrum chains for streams
          if (chainData.page === "arbitrum") {
            chainData.networks?.forEach((network: any) => {
              network.metadata?.forEach((item: any) => {
                // Only include items that are actual streams (have verifier contract type and feedId)
                // and have a shutdown date
                if (item.contractType === "verifier" && item.feedId && item.docs?.shutdownDate) {
                  const streamWithNetwork = {
                    ...item,
                    networkName: network.name,
                  }
                  if (network.networkType === "mainnet") {
                    mainnetDeprecatingStreams.push(streamWithNetwork)
                  } else if (network.networkType === "testnet") {
                    testnetDeprecatingStreams.push(streamWithNetwork)
                  }
                }
              })
            })
          }
        })
      }

      // Sort alphabetically by asset name or product name
      const sortStreams = (streams: any[]) => {
        return streams.sort((a, b) => {
          const nameA = (a.assetName || a.docs?.clicProductName || "").toUpperCase()
          const nameB = (b.assetName || b.docs?.clicProductName || "").toUpperCase()
          return nameA.localeCompare(nameB)
        })
      }

      sortStreams(mainnetDeprecatingStreams)
      sortStreams(testnetDeprecatingStreams)

      // Apply search filter for mainnet
      const filteredMainnetStreams = mainnetDeprecatingStreams.filter((stream) => {
        if (!searchValue || typeof searchValue !== "string") return true
        const searchLower = searchValue.toLowerCase()
        return (
          stream.feedId?.toLowerCase().includes(searchLower) ||
          stream.assetName?.toLowerCase().includes(searchLower) ||
          stream.feedType?.toLowerCase().includes(searchLower) ||
          stream.networkName?.toLowerCase().includes(searchLower) ||
          stream.docs?.clicProductName?.toLowerCase().includes(searchLower)
        )
      })

      // Apply search filter for testnet
      const filteredTestnetStreams = testnetDeprecatingStreams.filter((stream) => {
        if (!testnetSearchValue || typeof testnetSearchValue !== "string") return true
        const searchLower = testnetSearchValue.toLowerCase()
        return (
          stream.feedId?.toLowerCase().includes(searchLower) ||
          stream.assetName?.toLowerCase().includes(searchLower) ||
          stream.feedType?.toLowerCase().includes(searchLower) ||
          stream.networkName?.toLowerCase().includes(searchLower) ||
          stream.docs?.clicProductName?.toLowerCase().includes(searchLower)
        )
      })

      // Calculate mainnet pagination
      const paginatedMainnetStreams = filteredMainnetStreams.slice(firstAddr, lastAddr)

      // Calculate testnet pagination
      const paginatedTestnetStreams = filteredTestnetStreams.slice(testnetFirstAddr, testnetLastAddr)

      return (
        <>
          {currentChainMetadata.loading && !currentChainMetadata.processedData && !initialCache && <p>Loading...</p>}
          {currentChainMetadata.error && <p>There was an error loading the streams...</p>}

          <SectionWrapper title="Mainnet Deprecating Streams" depth={2}>
            <div className={feedList.tableFilters}>
              <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                <input
                  id="search"
                  class={feedList.filterDropdown_searchInput}
                  placeholder="Search feeds"
                  aria-label="Search feeds"
                  value={typeof searchValue === "string" ? searchValue : ""}
                  onInput={(event) => {
                    setSearchValue((event.target as HTMLInputElement).value)
                    setCurrentPage("1")
                  }}
                />
              </form>
            </div>
            {filteredMainnetStreams.length > 0 ? (
              <>
                <div className={feedList.tableWrapper}>
                  <table className={clsx(tableStyles.table)}>
                    <StreamsTHead />
                    <tbody>
                      {paginatedMainnetStreams.map((stream, index) => (
                        <StreamsTr key={`${stream.feedId}-${index}`} metadata={stream} isMainnet={true} />
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredMainnetStreams.length > addrPerPage && (
                  <div className={tableStyles.pagination} role="navigation" aria-label="Table pagination">
                    <button
                      className={button.secondary}
                      disabled={currentPageNum === 1}
                      onClick={() => paginate(currentPageNum - 1)}
                    >
                      Prev
                    </button>
                    <p aria-live="polite">
                      {firstAddr + 1}-
                      {lastAddr > filteredMainnetStreams.length ? filteredMainnetStreams.length : lastAddr} of{" "}
                      {filteredMainnetStreams.length}
                    </p>
                    <button
                      className={button.secondary}
                      disabled={lastAddr >= filteredMainnetStreams.length}
                      onClick={() => paginate(currentPageNum + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p>No mainnet deprecating streams found.</p>
            )}
          </SectionWrapper>

          <SectionWrapper title="Testnet Deprecating Streams" depth={2}>
            <div className={feedList.tableFilters}>
              <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                <input
                  id="testnetSearch"
                  class={feedList.filterDropdown_searchInput}
                  placeholder="Search feeds"
                  aria-label="Search feeds"
                  value={typeof testnetSearchValue === "string" ? testnetSearchValue : ""}
                  onInput={(event) => {
                    setTestnetSearchValue((event.target as HTMLInputElement).value)
                    setTestnetCurrentPage("1")
                  }}
                />
              </form>
            </div>
            {filteredTestnetStreams.length > 0 ? (
              <>
                <div className={feedList.tableWrapper}>
                  <table className={clsx(tableStyles.table)}>
                    <StreamsTHead showRiskColumn={false} />
                    <tbody>
                      {paginatedTestnetStreams.map((stream, index) => (
                        <StreamsTr key={`${stream.feedId}-${index}`} metadata={stream} isMainnet={false} />
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredTestnetStreams.length > testnetAddrPerPage && (
                  <div className={tableStyles.pagination} role="navigation" aria-label="Table pagination">
                    <button
                      className={button.secondary}
                      disabled={testnetPageNum === 1}
                      onClick={() => testnetPaginate(testnetPageNum - 1)}
                    >
                      Prev
                    </button>
                    <p aria-live="polite">
                      {testnetFirstAddr + 1}-
                      {testnetLastAddr > filteredTestnetStreams.length
                        ? filteredTestnetStreams.length
                        : testnetLastAddr}{" "}
                      of {filteredTestnetStreams.length}
                    </p>
                    <button
                      className={button.secondary}
                      disabled={testnetLastAddr >= filteredTestnetStreams.length}
                      onClick={() => testnetPaginate(testnetPageNum + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p>No testnet deprecating streams found.</p>
            )}
          </SectionWrapper>
        </>
      )
    }

    // Regular streams view (non-deprecating)
    const mainnetFeeds: ChainNetwork[] = []
    const testnetFeeds: ChainNetwork[] = []
    const streamHasVisibleFeeds = (network: ChainNetwork) => {
      const visibilityOptions = {
        tokenizedEquityProvider,
        feedIds,
        streamCategoryFilter: forceStreamCategoryFilter,
        extendedHoursCategory: forceExtendedHoursCategory,
        show247USEquities: force24x7Only,
        show247TokenizedEquity: force247TokenizedEquity,
        showRegularHoursOnly: forceRegularHoursOnly,
      }

      if (force24x5Only) {
        return (
          network.metadata?.some(
            (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && is24x5StreamFeed(feed)
          ) ?? false
        )
      }

      if (force24x7Only) {
        return (
          network.metadata?.some(
            (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && is247USEquitiesStream(feed)
          ) ?? false
        )
      }

      if (forceApacEquitiesOnly) {
        return (
          network.metadata?.some(
            (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && isApacEquitiesStreamFeed(feed)
          ) ?? false
        )
      }

      if (forceFuturesOnly) {
        return (
          network.metadata?.some(
            (feed) => isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) && isFuturesStreamFeed(feed)
          ) ?? false
        )
      }

      if (forceIndicesOnly) {
        return (
          network.metadata?.some(
            (feed) =>
              isFeedVisible(feed, dataFeedType, ecosystem, visibilityOptions) &&
              matchesIndexStreamFilter(feed, true, forceIndexRegion)
          ) ?? false
        )
      }

      return networkHasVisibleFeeds(network, dataFeedType, ecosystem, visibilityOptions)
    }

    currentChainMetadata.processedData?.networks.forEach((network) => {
      if (network.tags?.includes("streams") && streamHasVisibleFeeds(network)) {
        if (network.networkType === "mainnet") {
          mainnetFeeds.push(network)
        } else if (network.networkType === "testnet") {
          testnetFeeds.push(network)
        }
      }
    })

    return (
      <>
        {dataFeedType !== "streamsSvr2" && renderNetworkTypeSwitcher(availableNetworkTypes)}

        {!isDeprecating && !embedded && (
          <>
            {allowNetworkTableExpansion ? (
              <div style={{ marginBottom: "var(--space-2x)" }}>
                <StreamsNetworkAddressesTable
                  allowExpansion={allowNetworkTableExpansion}
                  defaultExpanded={defaultNetworkTableExpanded}
                  networkType={selectedNetworkType}
                  onNetworkTypeChange={handleNetworkTypeChange}
                />
              </div>
            ) : (
              <SectionWrapper title="Streams Verifier Network Addresses" depth={2}>
                <StreamsNetworkAddressesTable
                  allowExpansion={allowNetworkTableExpansion}
                  defaultExpanded={defaultNetworkTableExpanded}
                  networkType={selectedNetworkType}
                  onNetworkTypeChange={handleNetworkTypeChange}
                />
              </SectionWrapper>
            )}
          </>
        )}

        {selectedNetworkType === "mainnet" && (
          <FeedSection
            title={streamsMainnetSectionTitle}
            id={streamsMainnetSectionTitle.toLowerCase().replace(/\s+/g, "-")}
            embedded={embedded}
          >
            <div className={feedList.tableFilters}>
              <div className={feedList.filterControls}>
                {dataFeedType === "streamsCrypto" && (
                  <>
                    <FilterDropdown
                      isOpen={openDropdownId === "main-crypto-schema"}
                      onToggle={(isOpen) => handleDropdownToggle("main-crypto-schema", isOpen)}
                      onClose={closeAllDropdowns}
                      label="Filter schema"
                      options={cryptoSchemaFilterOptions}
                      value={cryptoSchemaFilter}
                      groupId="crypto-schema-main"
                      onSelect={(next) => {
                        setCryptoSchemaFilter(next)
                        setCurrentPage("1")
                      }}
                    />
                    <div className={feedList.checkboxContainer}>
                      <label className={feedList.detailsLabel}>
                        <input
                          type="checkbox"
                          className={feedList.feedCheckbox}
                          checked={showOnlyDatalinkFeeds}
                          onChange={() => {
                            closeAllDropdowns()
                            setShowOnlyDatalinkFeeds((old) => !old)
                            setCurrentPage("1")
                          }}
                        />
                        Show Datalink streams
                      </label>
                    </div>
                  </>
                )}
                {dataFeedType === "streamsRwa" && isMainnetFuturesView && (
                  <FilterDropdown
                    isOpen={openDropdownId === "main-futures-cut"}
                    onToggle={(isOpen) => handleDropdownToggle("main-futures-cut", isOpen)}
                    onClose={closeAllDropdowns}
                    label="Filter cut"
                    options={futuresCutFilterOptions}
                    value={futuresCutFilter}
                    groupId="futures-cut-main"
                    onSelect={(next) => {
                      setFuturesCutFilter(next)
                      setCurrentPage("1")
                    }}
                  />
                )}
                {dataFeedType === "streamsRwa" && (
                  <>
                    {!force24x5Only &&
                      !force24x7Only &&
                      !forceApacEquitiesOnly &&
                      !forceFuturesOnly &&
                      !forceIndicesOnly &&
                      !forceStreamCategoryFilter && (
                        <FilterDropdown
                          isOpen={openDropdownId === "main-market-hours"}
                          onToggle={(isOpen) => handleDropdownToggle("main-market-hours", isOpen)}
                          onClose={closeAllDropdowns}
                          label="Filter market hours"
                          options={marketHoursFilterOptions}
                          value={marketHoursFilter}
                          groupId="market-hours-main"
                          onSelect={(next) => {
                            setMarketHoursFilter(next)
                            setCurrentPage("1")
                          }}
                        />
                      )}
                    {marketHoursFilter === "all" &&
                      !forceStreamCategoryFilter &&
                      !force24x7Only &&
                      !forceApacEquitiesOnly &&
                      !forceFuturesOnly &&
                      !forceIndicesOnly && (
                        <>
                          <FilterDropdown
                            isOpen={openDropdownId === "main-schema"}
                            onToggle={(isOpen) => handleDropdownToggle("main-schema", isOpen)}
                            onClose={closeAllDropdowns}
                            label="Filter schema"
                            options={schemaFilterOptions}
                            value={rwaSchemaFilter}
                            groupId="schema-main"
                            onSelect={(next) => {
                              setRwaSchemaFilter(next)
                              setCurrentPage("1")
                            }}
                          />
                          <FilterDropdown
                            isOpen={openDropdownId === "main-feed-type"}
                            onToggle={(isOpen) => handleDropdownToggle("main-feed-type", isOpen)}
                            onClose={closeAllDropdowns}
                            label="Filter category"
                            options={feedTypeFilterOptions}
                            value={streamCategoryFilter}
                            groupId="feed-type-main"
                            onSelect={(next) => {
                              setStreamCategoryFilter(next)
                              setCurrentPage("1")
                            }}
                          />
                        </>
                      )}
                    {show24x5Feeds && (
                      <FilterDropdown
                        isOpen={openDropdownId === "main-trading-hours"}
                        onToggle={(isOpen) => handleDropdownToggle("main-trading-hours", isOpen)}
                        onClose={closeAllDropdowns}
                        label="Time segment"
                        options={tradingHoursFilterOptions}
                        value={tradingHoursFilter}
                        groupId="trading-hours-main"
                        onSelect={(next) => {
                          setTradingHoursFilter(next)
                          setCurrentPage("1")
                        }}
                      />
                    )}
                    {show247Streams && !force24x7Only && (
                      <FilterDropdown
                        isOpen={openDropdownId === "main-247-category"}
                        onToggle={(isOpen) => handleDropdownToggle("main-247-category", isOpen)}
                        onClose={closeAllDropdowns}
                        label="Filter 24/7 product"
                        options={twentyFourSevenFilterOptions}
                        value={twentyFourSevenFilter}
                        groupId="247-category-main"
                        onSelect={(next) => {
                          setTwentyFourSevenFilter(next)
                          setCurrentPage("1")
                        }}
                      />
                    )}
                    {(searchValue ||
                      rwaSchemaFilter !== "all" ||
                      cryptoSchemaFilter !== "all" ||
                      (!forceStreamCategoryFilter && streamCategoryFilter !== "all") ||
                      futuresCutFilter !== "all" ||
                      marketHoursFilter !== "all") && (
                      <button
                        type="button"
                        className={clsx(button.secondary, feedList.clearFilterBtn)}
                        onClick={() => {
                          closeAllDropdowns()
                          setSearchValue("")
                          setRwaSchemaFilter("all")
                          setCryptoSchemaFilter("all")
                          if (!forceStreamCategoryFilter) setStreamCategoryFilter("all")
                          setMarketHoursFilter("all")
                          setTradingHoursFilter("all")
                          setTwentyFourSevenFilter("all")
                          setFuturesCutFilter("all")
                          setCurrentPage("1")
                          const inputElement = document.getElementById("search") as HTMLInputElement
                          if (inputElement) {
                            inputElement.value = ""
                          }
                        }}
                        aria-label="Clear all filters"
                      >
                        Clear filter
                      </button>
                    )}
                  </>
                )}
              </div>
              <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                <input
                  id="search"
                  class={feedList.filterDropdown_searchInput}
                  placeholder="Search feeds"
                  aria-label="Search feeds"
                  onFocus={closeAllDropdowns}
                  onInput={(event) => {
                    closeAllDropdowns()
                    setSearchValue((event.target as HTMLInputElement).value)
                    setCurrentPage("1")
                  }}
                />
              </form>
            </div>
            {currentChainMetadata.loading || !currentChainMetadata.processedData ? (
              <p style="font-style: italic;">Loading...</p>
            ) : mainnetFeeds.length > 0 ? (
              mainnetFeeds.map((network) => (
                <MainnetTable
                  selectedFeedCategories={
                    Array.isArray(selectedFeedCategories)
                      ? selectedFeedCategories
                      : selectedFeedCategories
                        ? [selectedFeedCategories]
                        : []
                  }
                  network={network}
                  showExtraDetails={showExtraDetails}
                  showOnlySVR={showOnlySVR}
                  showOnlyMVRFeeds={showOnlyMVRFeeds}
                  showOnlyDEXFeeds={showOnlyDEXFeeds}
                  showOnlyDatalinkFeeds={showOnlyDatalinkFeeds}
                  rwaSchemaFilter={rwaSchemaFilter}
                  cryptoSchemaFilter={cryptoSchemaFilter}
                  streamCategoryFilter={streamCategoryFilter}
                  futuresCutFilter={isMainnetFuturesView ? futuresCutFilter : undefined}
                  show24x5Feeds={show24x5Feeds}
                  show247Streams={show247Streams}
                  show247USEquities={show247USEquities}
                  twentyFourSevenFilter={twentyFourSevenFilter}
                  twentyFourSevenProduct={force247Product}
                  showApacEquitiesFeeds={showApacEquitiesFeeds}
                  showFuturesFeeds={showFuturesFeeds}
                  showIndexStreams={showIndexStreams}
                  indexRegion={forceIndexRegion}
                  tradingHoursFilter={tradingHoursFilter}
                  dataFeedType={dataFeedType}
                  ecosystem={ecosystem}
                  lastAddr={lastAddr}
                  firstAddr={firstAddr}
                  addrPerPage={addrPerPage}
                  currentPage={currentPageNum}
                  paginate={paginate}
                  searchValue={typeof searchValue === "string" ? searchValue : ""}
                  tokenizedEquityProvider={tokenizedEquityProvider}
                  forceExtendedHoursCategory={forceExtendedHoursCategory}
                  feedIds={feedIds}
                  isSvr={isSvr || isSvr2}
                  svrTypeFilters={svrTypeFilters}
                />
              ))
            ) : (
              <p>No Mainnet feeds available.</p>
            )}
          </FeedSection>
        )}

        {selectedNetworkType === "testnet" && (
          <FeedSection
            title={streamsTestnetSectionTitle}
            id={streamsTestnetSectionTitle.toLowerCase().replace(/\s+/g, "-")}
            embedded={embedded}
          >
            <div className={feedList.tableFilters}>
              <div className={feedList.filterControls}>
                {dataFeedType === "streamsCrypto" && (
                  <>
                    <FilterDropdown
                      isOpen={openDropdownId === "test-crypto-schema"}
                      onToggle={(isOpen) => handleDropdownToggle("test-crypto-schema", isOpen)}
                      onClose={closeAllDropdowns}
                      label="Filter schema"
                      options={cryptoSchemaFilterOptions}
                      value={testnetCryptoSchemaFilter}
                      groupId="crypto-schema-testnet"
                      onSelect={(next) => {
                        setTestnetCryptoSchemaFilter(next)
                        setTestnetCurrentPage("1")
                      }}
                    />
                    <div className={feedList.checkboxContainer}>
                      <label className={feedList.detailsLabel}>
                        <input
                          type="checkbox"
                          className={feedList.feedCheckbox}
                          checked={showOnlyDatalinkFeedsTestnet}
                          onChange={() => {
                            closeAllDropdowns()
                            setShowOnlyDatalinkFeedsTestnet((old) => !old)
                            setTestnetCurrentPage("1")
                          }}
                        />
                        Show Datalink streams
                      </label>
                    </div>
                  </>
                )}
                {dataFeedType === "streamsRwa" && isTestnetFuturesView && (
                  <FilterDropdown
                    isOpen={openDropdownId === "test-futures-cut"}
                    onToggle={(isOpen) => handleDropdownToggle("test-futures-cut", isOpen)}
                    onClose={closeAllDropdowns}
                    label="Filter cut"
                    options={futuresCutFilterOptions}
                    value={testnetCutFilter}
                    groupId="futures-cut-testnet"
                    onSelect={(next) => {
                      setTestnetCutFilter(next)
                      setTestnetCurrentPage("1")
                    }}
                  />
                )}
                {dataFeedType === "streamsRwa" && (
                  <>
                    {!force24x5Only &&
                      !force24x7Only &&
                      !forceApacEquitiesOnly &&
                      !forceFuturesOnly &&
                      !forceIndicesOnly &&
                      !forceStreamCategoryFilter && (
                        <FilterDropdown
                          isOpen={openDropdownId === "test-market-hours"}
                          onToggle={(isOpen) => handleDropdownToggle("test-market-hours", isOpen)}
                          onClose={closeAllDropdowns}
                          label="Filter market hours"
                          options={marketHoursFilterOptions}
                          value={testnetMarketHoursFilter}
                          groupId="market-hours-testnet"
                          onSelect={(next) => {
                            setTestnetMarketHoursFilter(next)
                            setTestnetCurrentPage("1")
                          }}
                        />
                      )}
                    {testnetMarketHoursFilter === "all" &&
                      !forceStreamCategoryFilter &&
                      !force24x7Only &&
                      !forceApacEquitiesOnly &&
                      !forceFuturesOnly &&
                      !forceIndicesOnly && (
                        <>
                          <FilterDropdown
                            isOpen={openDropdownId === "test-schema"}
                            onToggle={(isOpen) => handleDropdownToggle("test-schema", isOpen)}
                            onClose={closeAllDropdowns}
                            label="Filter schema"
                            options={schemaFilterOptions}
                            value={testnetRwaSchemaFilter}
                            groupId="schema-testnet"
                            onSelect={(next) => {
                              setTestnetRwaSchemaFilter(next)
                              setTestnetCurrentPage("1")
                            }}
                          />
                          <FilterDropdown
                            isOpen={openDropdownId === "test-feed-type"}
                            onToggle={(isOpen) => handleDropdownToggle("test-feed-type", isOpen)}
                            onClose={closeAllDropdowns}
                            label="Filter category"
                            options={feedTypeFilterOptions}
                            value={testnetStreamCategoryFilter}
                            groupId="feed-type-testnet"
                            onSelect={(next) => {
                              setTestnetStreamCategoryFilter(next)
                              setTestnetCurrentPage("1")
                            }}
                          />
                        </>
                      )}
                    {show24x5FeedsTestnet && (
                      <FilterDropdown
                        isOpen={openDropdownId === "test-trading-hours"}
                        onToggle={(isOpen) => handleDropdownToggle("test-trading-hours", isOpen)}
                        onClose={closeAllDropdowns}
                        label="Time segment"
                        options={tradingHoursFilterOptions}
                        value={testnetTradingHoursFilter}
                        groupId="trading-hours-testnet"
                        onSelect={(next) => {
                          setTestnetTradingHoursFilter(next)
                          setTestnetCurrentPage("1")
                        }}
                      />
                    )}
                    {show247StreamsTestnet && !force24x7Only && (
                      <FilterDropdown
                        isOpen={openDropdownId === "test-247-category"}
                        onToggle={(isOpen) => handleDropdownToggle("test-247-category", isOpen)}
                        onClose={closeAllDropdowns}
                        label="Filter 24/7 product"
                        options={twentyFourSevenFilterOptions}
                        value={testnetTwentyFourSevenFilter}
                        groupId="247-category-testnet"
                        onSelect={(next) => {
                          setTestnetTwentyFourSevenFilter(next)
                          setTestnetCurrentPage("1")
                        }}
                      />
                    )}
                    {(testnetSearchValue ||
                      testnetRwaSchemaFilter !== "all" ||
                      testnetCryptoSchemaFilter !== "all" ||
                      (!forceStreamCategoryFilter && testnetStreamCategoryFilter !== "all") ||
                      testnetCutFilter !== "all" ||
                      testnetMarketHoursFilter !== "all") && (
                      <button
                        type="button"
                        className={clsx(button.secondary, feedList.clearFilterBtn)}
                        onClick={() => {
                          closeAllDropdowns()
                          setTestnetSearchValue("")
                          setTestnetRwaSchemaFilter("all")
                          setTestnetCryptoSchemaFilter("all")
                          if (!forceStreamCategoryFilter) setTestnetStreamCategoryFilter("all")
                          setTestnetMarketHoursFilter("all")
                          setTestnetTradingHoursFilter("all")
                          setTestnetTwentyFourSevenFilter("all")
                          setTestnetCutFilter("all")
                          setTestnetCurrentPage("1")
                          const inputElement = document.getElementById("testnetSearch") as HTMLInputElement
                          if (inputElement) {
                            inputElement.value = ""
                          }
                        }}
                        aria-label="Clear all filters"
                      >
                        Clear filter
                      </button>
                    )}
                  </>
                )}
              </div>
              <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                <input
                  id="testnetSearch"
                  class={feedList.filterDropdown_searchInput}
                  placeholder="Search feeds"
                  aria-label="Search feeds"
                  onFocus={closeAllDropdowns}
                  onInput={(event) => {
                    closeAllDropdowns()
                    setTestnetSearchValue((event.target as HTMLInputElement).value)
                    setTestnetCurrentPage("1")
                  }}
                />
              </form>
            </div>
            {currentChainMetadata.loading || !currentChainMetadata.processedData ? (
              <p style="font-style: italic;">Loading...</p>
            ) : testnetFeeds.length > 0 ? (
              testnetFeeds.map((network) => (
                <TestnetTable
                  key={network.name}
                  network={network}
                  showExtraDetails={showExtraDetails}
                  dataFeedType={dataFeedType}
                  ecosystem={ecosystem}
                  selectedFeedCategories={
                    Array.isArray(selectedFeedCategories)
                      ? selectedFeedCategories
                      : selectedFeedCategories
                        ? [selectedFeedCategories]
                        : []
                  }
                  showOnlyMVRFeeds={showOnlyMVRFeedsTestnet}
                  showOnlyDEXFeeds={showOnlyDEXFeedsTestnet}
                  showOnlyDatalinkFeeds={showOnlyDatalinkFeedsTestnet}
                  rwaSchemaFilter={testnetRwaSchemaFilter}
                  cryptoSchemaFilter={testnetCryptoSchemaFilter}
                  streamCategoryFilter={testnetStreamCategoryFilter}
                  futuresCutFilter={isTestnetFuturesView ? testnetCutFilter : undefined}
                  show24x5Feeds={show24x5FeedsTestnet}
                  show247Streams={show247StreamsTestnet}
                  show247USEquities={show247USEquitiesTestnet}
                  twentyFourSevenFilter={testnetTwentyFourSevenFilter}
                  twentyFourSevenProduct={force247Product}
                  showApacEquitiesFeeds={showApacEquitiesFeedsTestnet}
                  showFuturesFeeds={showFuturesFeedsTestnet}
                  showIndexStreams={showIndexStreamsTestnet}
                  indexRegion={forceIndexRegion}
                  tradingHoursFilter={testnetTradingHoursFilter}
                  firstAddr={testnetFirstAddr}
                  lastAddr={testnetLastAddr}
                  addrPerPage={testnetAddrPerPage}
                  currentPage={testnetPageNum}
                  paginate={testnetPaginate}
                  searchValue={typeof testnetSearchValue === "string" ? testnetSearchValue : ""}
                  tokenizedEquityProvider={tokenizedEquityProvider}
                  forceExtendedHoursCategory={forceExtendedHoursCategory}
                />
              ))
            ) : (
              <p>No Testnet feeds available.</p>
            )}
          </FeedSection>
        )}
      </>
    )
  }

  return (
    <SectionWrapper title="Networks" depth={2} updateTOC={false}>
      {selectableChains.length > 0 && (
        <div
          className={feedList.clChainnavProduct}
          style={{
            marginBottom: "var(--space-4x)",
            justifyContent: "flex-start",
            flexWrap: "nowrap",
          }}
        >
          {isHydrated && (
            <ChainSelector
              key={`chain-selector-${selectedChain.page}`} // Force re-render when chain changes
              chains={selectableChains}
              selectedChain={selectedChain}
              onChainSelect={handleNetworkSelect}
              onNetworkTypeChange={handleNetworkTypeChange}
              dataFeedType={dataFeedType}
              availableNetworkTypes={availableNetworkTypes}
              selectedNetworkType={selectedNetworkType}
              disabled={!!lockedNetwork}
            />
          )}
        </div>
      )}

      {currentChainMetadata.error && <p>There was an error loading the feeds...</p>}

      {currentChainMetadata.loading && !currentChainMetadata.processedData && <p>Loading...</p>}

      {(() => {
        // Handle regular network processing
        return currentChainMetadata.processedData?.networks
          ?.filter((network: ChainNetwork) => {
            const hasVisibleFeeds = networkHasVisibleFeeds(network, dataFeedType, ecosystem, {
              tokenizedEquityProvider,
              feedIds,
              show247TokenizedEquity: force247TokenizedEquity,
              showRegularHoursOnly: forceRegularHoursOnly,
            })

            if (isDeprecating && hasVisibleFeeds && network.networkType === selectedNetworkType) {
              netCount++
            }

            return shouldRenderNetworkSection(
              network,
              dataFeedType,
              selectedNetworkType,
              isDeprecating,
              hasVisibleFeeds
            )
          })
          .map((network: ChainNetwork) => {
            return (
              <>
                <SectionWrapper
                  title={network.name}
                  depth={3}
                  key={network.name}
                  idOverride={network.name.toLowerCase().replace(/\s+/g, "-")}
                >
                  {network.networkType === "mainnet" ? (
                    <>
                      {!isStreams && selectedChain.l2SequencerFeed && (
                        <p>
                          {network.name} is an L2 network. As a best practice, use the L2 sequencer feed to verify the
                          status of the sequencer when running applications on L2 networks. See the{" "}
                          <a href="/data-feeds/l2-sequencer-feeds">L2 Sequencer Uptime Feeds</a> page for examples.
                        </p>
                      )}
                      {isSvr2 && svr2Contracts && (
                        <>
                          <p>Searchers interact with these SVR 2.0 contracts on {network.name}:</p>
                          {svr2Contracts.published ? (
                            <table className={tableStyles.table} style={{ marginBottom: "1rem" }}>
                              <thead>
                                <tr>
                                  <th>Contract</th>
                                  <th>Address</th>
                                </tr>
                              </thead>
                              <tbody>
                                {svr2Contracts.contracts.map((row) => (
                                  <tr key={row.label}>
                                    <td>{row.label}</td>
                                    <td>
                                      <AddressCell address={row.address} explorerUrl={svr2Contracts.explorerUrl} />
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p>SVR 2.0 contracts on {network.name} are not published yet.</p>
                          )}
                        </>
                      )}
                      {isSvr && atlasContracts && (
                        <>
                          <p>
                            Searchers bond native tokens to the <strong>Atlas</strong> contract and query the{" "}
                            <strong>DappControl</strong> contract for auction parameters such as the solver gas limit.
                          </p>
                          <table className={tableStyles.table} style={{ marginBottom: "1rem" }}>
                            <thead>
                              <tr>
                                <th>Contract</th>
                                <th>Address</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td>Atlas (v1.6.4)</td>
                                <td>
                                  <AddressCell address={atlasContracts.atlas} explorerUrl={network.explorerUrl} />
                                </td>
                              </tr>
                              <tr>
                                <td>DappControl</td>
                                <td>
                                  <AddressCell address={atlasContracts.dappControl} explorerUrl={network.explorerUrl} />
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </>
                      )}
                      {network.name === "Aptos Mainnet" && (
                        <>
                          <p>
                            Chainlink Data Feeds on Aptos provides data through a single price feed contract that
                            handles multiple data feeds. You interact with this contract by passing the specific feed
                            ID(s) for the data you need. For more details, refer to the{" "}
                            <a href="/data-feeds/aptos/">Using Data Feeds on Aptos</a> guide.
                          </p>
                          <ul>
                            <li>
                              ChainlinkDataFeeds package address on Aptos Mainnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://explorer.aptoslabs.com/object/0x3f985798ce4975f430ef5c75776ff98a77b9f9d0fb38184d225adc9c1cc6b79b/modules/packages/ChainlinkDataFeeds?network=mainnet"
                                target="_blank"
                              >
                                0x3f985798ce4975f430ef5c75776ff98a77b9f9d0fb38184d225adc9c1cc6b79b
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="0x3f985798ce4975f430ef5c75776ff98a77b9f9d0fb38184d225adc9c1cc6b79b"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                            <li>
                              ChainlinkPlatform package address on Aptos Mainnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://explorer.aptoslabs.com/object/0x9976bb288ed9177b542d568fa1ac386819dc99141630e582315804840f41928a/modules/packages/ChainlinkPlatform?network=mainnet"
                                target="_blank"
                              >
                                0x9976bb288ed9177b542d568fa1ac386819dc99141630e582315804840f41928a
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="0x9976bb288ed9177b542d568fa1ac386819dc99141630e582315804840f41928a"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                          </ul>
                        </>
                      )}
                      {network.name === "Stellar Mainnet" && (
                        <>
                          <p>
                            Unlike EVM chains, Stellar uses a single proxy contract for all feeds. Instead of a per-feed
                            contract address, you select a feed by its <strong>feed ID</strong> (data_id) shown below.
                            See the <a href="/data-feeds/stellar/">Using Data Feeds on Stellar</a> guide to learn how to
                            read these feeds.
                          </p>
                          <ul>
                            <li>
                              Data Feeds proxy contract on Stellar Mainnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://stellar.expert/explorer/pubnet/contract/CDQBHEUGLDHMSUHG4IH33RJBUTMNCZOT4JIAQR4WZFRDZW6DR6S32ZLZ"
                                target="_blank"
                              >
                                CDQBHEUGLDHMSUHG4IH33RJBUTMNCZOT4JIAQR4WZFRDZW6DR6S32ZLZ
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="CDQBHEUGLDHMSUHG4IH33RJBUTMNCZOT4JIAQR4WZFRDZW6DR6S32ZLZ"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                          </ul>
                        </>
                      )}
                      <div className={feedList.tableFilters}>
                        <div className={feedList.filterControls}>
                          {!isStreams && !isSmartData && !isSvr && !isSvr2 && availableAssetTypes.length > 1 && (
                            <details class={feedList.filterDropdown_details}>
                              <summary class="text-200" onClick={() => setShowCategoriesDropdown((prev) => !prev)}>
                                Asset Type
                              </summary>
                              <nav ref={wrapperRef} style={!showCategoriesDropdown ? { display: "none" } : {}}>
                                <ul>
                                  {availableAssetTypes.map((category) => (
                                    <li>
                                      <button onClick={() => handleCategorySelection(category.key)}>
                                        <input
                                          type="checkbox"
                                          checked={selectedFeedCategories?.includes(category.key)}
                                          readonly
                                          style="cursor:pointer;"
                                        />
                                        <span> {category.name}</span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              </nav>
                            </details>
                          )}
                          {isSmartData && (
                            <details class={feedList.filterDropdown_details}>
                              <summary class="text-200" onClick={() => setShowCategoriesDropdown((prev) => !prev)}>
                                SmartData Type
                              </summary>
                              <nav ref={wrapperRef} style={!showCategoriesDropdown ? { display: "none" } : {}}>
                                <ul>
                                  {smartDataTypes.map((category) => (
                                    <li>
                                      <button onClick={() => handleCategorySelection(category.key)}>
                                        <input
                                          type="checkbox"
                                          checked={selectedFeedCategories?.includes(category.key)}
                                          readonly
                                          style="cursor:pointer;"
                                        />
                                        <span> {category.name}</span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              </nav>
                            </details>
                          )}
                          {!isStreams && (
                            <label className={feedList.detailsLabel}>
                              <input
                                type="checkbox"
                                className={feedList.feedCheckbox}
                                checked={showExtraDetails}
                                onChange={() => setShowExtraDetails(!showExtraDetails)}
                              />
                              More Details
                            </label>
                          )}
                          {!isStreams && isSmartData && (
                            <label className={feedList.detailsLabel}>
                              <input
                                type="checkbox"
                                className={feedList.feedCheckbox}
                                checked={showOnlyMVRFeeds}
                                onChange={() => {
                                  setShowOnlyMVRFeeds((old) => !old)
                                  setCurrentPage("1")
                                }}
                              />
                              Show Multiple-Variable Response (MVR) feeds
                            </label>
                          )}
                          {!isStreams &&
                            !isSmartData &&
                            !isUSGovernmentMacroeconomicData &&
                            chainHasSvr &&
                            !isSvr &&
                            !isSvr2 && (
                              <span className={feedList.filterCheckboxGroup}>
                                <label className={feedList.detailsLabel}>
                                  <input
                                    type="checkbox"
                                    className={feedList.feedCheckbox}
                                    checked={showOnlySVR}
                                    onChange={() => setShowOnlySVR(!showOnlySVR)}
                                  />
                                  Show Only SVR Feeds
                                </label>
                                <a
                                  href="/data-feeds/svr-feeds"
                                  className={feedList.filterHelpLink}
                                  title="Smart Value Recapture (SVR) feeds help protocols recapture value from oracle-related liquidations. Click to learn more."
                                  aria-label="Learn about SVR feeds"
                                >
                                  ?
                                </a>
                              </span>
                            )}
                          {isSvr &&
                            svrTypesOnNetwork.map((svrType) => (
                              <span key={svrType} className={feedList.filterCheckboxGroup}>
                                <label className={feedList.detailsLabel}>
                                  <input
                                    type="checkbox"
                                    className={feedList.feedCheckbox}
                                    checked={!svrTypeFilters.has(svrType)}
                                    onChange={() => {
                                      setSvrTypeFilters((prev) => {
                                        const next = new Set(prev)
                                        if (next.has(svrType)) next.delete(svrType)
                                        else next.add(svrType)
                                        return next
                                      })
                                      setCurrentPage("1")
                                    }}
                                  />
                                  {svrType}
                                </label>
                                <a
                                  href={getSvrTypeDocLink(svrType)}
                                  className={feedList.filterHelpLink}
                                  title={`Learn about ${svrType} feeds`}
                                  aria-label={`Learn about ${svrType} feeds`}
                                >
                                  ?
                                </a>
                              </span>
                            ))}
                        </div>
                        <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                          <input
                            id="search"
                            class={feedList.filterDropdown_searchInput}
                            placeholder="Search feeds"
                            aria-label="Search feeds"
                            onFocus={closeAllDropdowns}
                            onInput={(event) => {
                              closeAllDropdowns()
                              setSearchValue((event.target as HTMLInputElement).value)
                              setCurrentPage("1")
                            }}
                          />
                          {searchValue && (
                            <button
                              type="button"
                              className={clsx(button.secondary, feedList.clearFilterBtn)}
                              onClick={() => {
                                closeAllDropdowns()
                                setSearchValue("")
                                setCurrentPage("1")
                                const inputElement = document.getElementById("search") as HTMLInputElement
                                if (inputElement) {
                                  inputElement.value = ""
                                }
                              }}
                              aria-label="Clear search filter"
                            >
                              Clear filter
                            </button>
                          )}
                        </form>
                      </div>
                      <MainnetTable
                        selectedFeedCategories={
                          Array.isArray(selectedFeedCategories)
                            ? selectedFeedCategories
                            : selectedFeedCategories
                              ? [selectedFeedCategories]
                              : []
                        }
                        network={network}
                        showExtraDetails={showExtraDetails}
                        showOnlySVR={showOnlySVR}
                        showOnlyMVRFeeds={showOnlyMVRFeeds}
                        showOnlyDEXFeeds={false}
                        dataFeedType={dataFeedType}
                        ecosystem={ecosystem}
                        lastAddr={lastAddr}
                        firstAddr={firstAddr}
                        addrPerPage={addrPerPage}
                        currentPage={currentPageNum}
                        paginate={paginate}
                        searchValue={typeof searchValue === "string" ? searchValue : ""}
                        tokenizedEquityProvider={tokenizedEquityProvider}
                        forceExtendedHoursCategory={forceExtendedHoursCategory}
                        feedIds={feedIds}
                        show247TokenizedEquity={force247TokenizedEquity}
                        showRegularHoursOnly={forceRegularHoursOnly}
                        isSvr={isSvr || isSvr2}
                        svrTypeFilters={svrTypeFilters}
                      />
                    </>
                  ) : (
                    <>
                      {network.name === "Aptos Testnet" && (
                        <>
                          <ul>
                            <li>
                              ChainlinkDataFeeds package address on Aptos Testnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://explorer.aptoslabs.com/object/0xf1099f135ddddad1c065203431be328a408b0ca452ada70374ce26bd2b32fdd3/modules/packages/ChainlinkDataFeeds?network=testnet"
                                target="_blank"
                              >
                                0xf1099f135ddddad1c065203431be328a408b0ca452ada70374ce26bd2b32fdd3
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="0xf1099f135ddddad1c065203431be328a408b0ca452ada70374ce26bd2b32fdd3"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                            <li>
                              ChainlinkPlatform package address on Aptos Testnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://explorer.aptoslabs.com/object/0x516e771e1b4a903afe74c27d057c65849ecc1383782f6642d7ff21425f4f9c99/modules/packages/ChainlinkPlatform?network=testnet"
                                target="_blank"
                              >
                                0x516e771e1b4a903afe74c27d057c65849ecc1383782f6642d7ff21425f4f9c99
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="0x516e771e1b4a903afe74c27d057c65849ecc1383782f6642d7ff21425f4f9c99"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                          </ul>
                        </>
                      )}
                      {network.name === "Stellar Testnet" && (
                        <>
                          <p>
                            Unlike EVM chains, Stellar uses a single proxy contract for all feeds. Instead of a per-feed
                            contract address, you select a feed by its <strong>feed ID</strong> (data_id) shown below.
                            See the <a href="/data-feeds/stellar/">Using Data Feeds on Stellar</a> guide to learn how to
                            read these feeds.
                          </p>
                          <ul>
                            <li>
                              Data Feeds proxy contract on Stellar Testnet:{" "}
                              <a
                                className={tableStyles.addressLink}
                                href="https://stellar.expert/explorer/testnet/contract/CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4"
                                target="_blank"
                              >
                                CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
                              </a>
                              <button
                                className={clsx(tableStyles.copyBtn, "copy-iconbutton")}
                                style={{ height: "16px", width: "16px", marginLeft: "5px" }}
                                data-clipboard-text="CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4"
                              >
                                <img src="/assets/icons/copyIcon.svg" alt="copy to clipboard" />
                              </button>
                            </li>
                          </ul>
                        </>
                      )}
                      {!isStreams && (
                        <div className={feedList.tableFilters}>
                          <div className={feedList.filterControls}>
                            {isSmartData && (
                              <details class={feedList.filterDropdown_details}>
                                <summary class="text-200" onClick={() => setShowCategoriesDropdown((prev) => !prev)}>
                                  SmartData Type
                                </summary>
                                <nav ref={wrapperRef} style={!showCategoriesDropdown ? { display: "none" } : {}}>
                                  <ul>
                                    {smartDataTypes.map((category) => (
                                      <li>
                                        <button onClick={() => handleCategorySelection(category.key)}>
                                          <input
                                            type="checkbox"
                                            checked={selectedFeedCategories?.includes(category.key)}
                                            readonly
                                            style="cursor:pointer;"
                                          />
                                          <span> {category.name}</span>
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                </nav>
                              </details>
                            )}
                            <label className={feedList.detailsLabel}>
                              <input
                                type="checkbox"
                                className={feedList.feedCheckbox}
                                checked={showExtraDetails}
                                onChange={() => setShowExtraDetails(!showExtraDetails)}
                              />
                              More Details
                            </label>
                            {!isStreams && isSmartData && (
                              <label className={feedList.detailsLabel}>
                                <input
                                  type="checkbox"
                                  className={feedList.feedCheckbox}
                                  checked={showOnlyMVRFeedsTestnet}
                                  onChange={() => {
                                    setShowOnlyMVRFeedsTestnet((old) => !old)
                                    setTestnetCurrentPage("1")
                                  }}
                                />
                                Show Multiple-Variable Response (MVR) feeds
                              </label>
                            )}
                          </div>
                          <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                            <input
                              id="testnetSearch"
                              class={feedList.filterDropdown_searchInput}
                              placeholder="Search feeds"
                              aria-label="Search feeds"
                              onInput={(event) => {
                                setTestnetSearchValue((event.target as HTMLInputElement).value)
                                setTestnetCurrentPage("1")
                              }}
                            />
                            {testnetSearchValue && (
                              <button
                                type="button"
                                className={clsx(button.secondary, feedList.clearFilterBtn)}
                                onClick={() => {
                                  setTestnetSearchValue("")
                                  setTestnetCurrentPage("1")
                                  const inputElement = document.getElementById("testnetSearch") as HTMLInputElement
                                  if (inputElement) {
                                    inputElement.value = ""
                                  }
                                }}
                                aria-label="Clear search filter"
                              >
                                Clear filter
                              </button>
                            )}
                          </form>
                        </div>
                      )}
                      {isStreams && (
                        <div className={feedList.tableFilters}>
                          <form class={clsx(feedList.tableSearch, feedList.filterDropdown_search)}>
                            <input
                              id="testnetSearch"
                              class={feedList.filterDropdown_searchInput}
                              placeholder="Search feeds"
                              aria-label="Search feeds"
                              onInput={(event) => {
                                setTestnetSearchValue((event.target as HTMLInputElement).value)
                                setTestnetCurrentPage("1")
                              }}
                            />
                            {testnetSearchValue && (
                              <button
                                type="button"
                                className={clsx(button.secondary, feedList.clearFilterBtn)}
                                onClick={() => {
                                  setTestnetSearchValue("")
                                  setTestnetCurrentPage("1")
                                  const inputElement = document.getElementById("testnetSearch") as HTMLInputElement
                                  if (inputElement) {
                                    inputElement.value = ""
                                  }
                                }}
                                aria-label="Clear search filter"
                              >
                                Clear filter
                              </button>
                            )}
                          </form>
                        </div>
                      )}
                      <TestnetTable
                        network={network}
                        showExtraDetails={showExtraDetails}
                        dataFeedType={dataFeedType}
                        ecosystem={ecosystem}
                        selectedFeedCategories={
                          Array.isArray(selectedFeedCategories)
                            ? selectedFeedCategories
                            : selectedFeedCategories
                              ? [selectedFeedCategories]
                              : []
                        }
                        showOnlyMVRFeeds={showOnlyMVRFeedsTestnet}
                        firstAddr={testnetFirstAddr}
                        lastAddr={testnetLastAddr}
                        addrPerPage={testnetAddrPerPage}
                        currentPage={testnetPageNum}
                        paginate={testnetPaginate}
                        searchValue={typeof testnetSearchValue === "string" ? testnetSearchValue : ""}
                        tokenizedEquityProvider={tokenizedEquityProvider}
                        forceExtendedHoursCategory={forceExtendedHoursCategory}
                        show247TokenizedEquity={force247TokenizedEquity}
                        showRegularHoursOnly={forceRegularHoursOnly}
                      />
                    </>
                  )}
                </SectionWrapper>
              </>
            )
          })
      })()}
      {isDeprecating && netCount === 0 && (
        <div>
          <strong>No data feeds are scheduled for deprecation at this time.</strong>
        </div>
      )}
    </SectionWrapper>
  )
}
