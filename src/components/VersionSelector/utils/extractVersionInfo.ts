/**
 * Utility to extract comprehensive version information from API reference paths
 * Eliminates code duplication between HeadSEO and VersionSelectorHead
 *
 * @example
 * // Standard API reference path
 * extractVersionInfo("ccip", "/ccip/api-reference/v1.6.0/client")
 *
 * @example
 * // VM-specific API reference path
 * extractVersionInfo("ccip", "/ccip/v1/evm/api-reference/v1.6.0/client")
 * extractVersionInfo("ccip", "/ccip/v1/svm/api-reference/v1.0.0/client")
 * extractVersionInfo("ccip", "/ccip/v1/aptos/api-reference/v1.0.0/client")
 *
 * @example
 * // Adding new VM types (just add to SUPPORTED_VM_TYPES)
 * // No code changes needed in HeadSEO or VersionSelectorHead
 */

import type { Collection } from "~/content.config.ts"
import {
  validateVersion,
  buildVersionUrl,
  getProductVersionConfig,
  getVersionReleaseDate,
  getSelectableVersions,
  getAvailableVersionsForPage,
  parseApiReferencePath,
  API_REFERENCE_VM_TYPES,
  API_REFERENCE_VM_TYPE_ALIASES,
} from "./versions.ts"
import type { VersionInfo } from "~/utils/structuredData.ts"

/**
 * Supported VM types for API reference paths
 * Add new VMs here as they become available
 */
export const SUPPORTED_VM_TYPES = API_REFERENCE_VM_TYPES

export type VMType = (typeof SUPPORTED_VM_TYPES)[number]

/**
 * VM type aliases for backward compatibility and alternative naming
 */
export const VM_TYPE_ALIASES: Record<string, VMType> = API_REFERENCE_VM_TYPE_ALIASES as Record<string, VMType>

/**
 * Utility functions for VM type management
 */
export const VMTypeUtils = {
  /**
   * Check if a string is a valid VM type
   */
  isValidVMType(vmType: string): vmType is VMType {
    return SUPPORTED_VM_TYPES.includes(vmType as VMType) || vmType in VM_TYPE_ALIASES
  },

  /**
   * Normalize VM type (apply aliases)
   */
  normalizeVMType(vmType: string): VMType | null {
    if (SUPPORTED_VM_TYPES.includes(vmType as VMType)) {
      return vmType as VMType
    }
    return VM_TYPE_ALIASES[vmType] || null
  },

  /**
   * Get display name for VM type
   */
  getDisplayName(vmType: VMType): string {
    const displayNames: Record<VMType, string> = {
      evm: "Ethereum Virtual Machine",
      svm: "Solana Virtual Machine",
      solana: "Solana Virtual Machine",
      aptos: "Aptos Move",
      sui: "Sui Move",
      ton: "TON Virtual Machine",
    }
    return displayNames[vmType] || vmType.toUpperCase()
  },
} as const

export interface ExtractedVersionInfo {
  // Basic version data
  validatedVersion: string
  isNotLatest: boolean
  isDeprecated: boolean
  releaseDate: string | undefined
  vmType: string | undefined

  // Version configuration
  versionConfig: {
    LATEST: string
    ALL: readonly string[]
    DEPRECATED?: readonly string[]
  }
  sortedVersions: string[]
  /** Subset of `sortedVersions` that actually documents the current page. */
  availableVersions: string[]
  /** Newest version that documents this page; the canonical target for SEO. */
  canonicalVersion: string

  // URL building
  basePath: string
  productConfig: {
    name: Collection
    basePath: string
  }
  canonicalUrl: string

  // For structuredData.ts integration
  toVersionInfo(): VersionInfo
}

/**
 * Extract all version information from a current path and product
 *
 * @param product - The product collection (ccip, data-feeds, etc.)
 * @param currentPath - Current page path
 * @returns Complete version information or null if not a versioned API reference
 */
export function extractVersionInfo(product: Collection, currentPath: string): ExtractedVersionInfo | null {
  const parsedPath = parseApiReferencePath(currentPath)
  const vmType = parsedPath?.vmType

  // Get version configuration
  const versionConfig = getProductVersionConfig(product, vmType)
  if (!versionConfig) return null

  // Only versions sharing this page's URL prefix are selectable (see getSelectableVersions), and
  // only those that actually document this page are offered (see PAGE_AVAILABILITY).
  const selectableVersions = getSelectableVersions(product, currentPath, vmType)
  const availableVersions = getAvailableVersionsForPage(product, currentPath, vmType)
  const pathVersion = parsedPath?.version ?? availableVersions[0]

  // The canonical target is the newest version that documents this page, which is not always
  // versionConfig.LATEST (the v1.x API references are their own set, and a page can be restricted
  // to a single version, e.g. mock-evm2evm-offramp exists only in v0.2.1).
  const canonicalVersion = availableVersions[0] ?? selectableVersions[0]

  // Version computations
  const validatedVersion = validateVersion(pathVersion, availableVersions)
  const isNotLatest = validatedVersion !== canonicalVersion
  const isDeprecated = versionConfig.DEPRECATED?.includes(validatedVersion) ?? false
  const releaseDate = getVersionReleaseDate(product, validatedVersion, vmType)

  // URL building configuration
  const basePath = `/${product}/api-reference`
  const productConfig = { name: product, basePath }
  const canonicalUrl = isNotLatest
    ? buildVersionUrl(productConfig, currentPath, validatedVersion, canonicalVersion).replace(/\/+$/, "")
    : currentPath

  return {
    validatedVersion,
    isNotLatest,
    isDeprecated,
    releaseDate,
    vmType,
    versionConfig,
    sortedVersions: selectableVersions,
    availableVersions,
    canonicalVersion,
    basePath,
    productConfig,
    canonicalUrl,

    // Convert to VersionInfo for structuredData.ts
    toVersionInfo(): VersionInfo {
      return {
        version: validatedVersion,
        releaseDate,
        isLatest: !isNotLatest,
        isDeprecated,
        availableVersions,
        vmType,
        canonicalUrl,
      }
    },
  }
}
