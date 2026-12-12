import fs from "node:fs"
import path from "node:path"
import { parse } from "yaml"
import type { ChainType } from "../../types.ts"
import { SELECTOR_CONFIG_PATHS } from "./paths.ts"

export interface ChainSelectorCatalogEntry {
  name: string
  selector: string
  chainId: string
  chainType: ChainType
  networkType: string
}

/**
 * Every chain selector in the synced chain-selectors registry files, sorted by selector name.
 * Reads the YAML with fs so the page, its Markdown projection and Node scripts share one source.
 */
export function getChainSelectorCatalog(): ChainSelectorCatalogEntry[] {
  return (Object.entries(SELECTOR_CONFIG_PATHS) as [ChainType, string][])
    .flatMap(([chainType, file]) => {
      const config = parse(fs.readFileSync(path.resolve(file), "utf-8")) as {
        selectors?: Record<string, { name: string; selector: string; network_type?: string }>
      } | null
      // A few upstream entries have a selector but no name; they cannot be looked up by name, so skip them.
      return Object.entries(config?.selectors ?? {})
        .filter(([, entry]) => entry?.name)
        .map(([chainId, entry]) => ({
          name: entry.name,
          selector: String(entry.selector),
          chainId,
          chainType,
          networkType: entry.network_type ?? "",
        }))
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
