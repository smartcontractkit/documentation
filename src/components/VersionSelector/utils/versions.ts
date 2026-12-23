import semver from "semver"
import type { ProductConfig } from "../types/index.ts"
import type { Collection } from "~/content.config.ts"
import { VERSIONS } from "@config/versions/index.ts"
import { isPageAvailableInVersion } from "@config/versions/page-availability.ts"

/**
 * Chain-family segments that may sit between the product and `api-reference`.
 * Add new VMs here as they gain API reference docs.
 */
export const API_REFERENCE_VM_TYPES = ["evm", "svm", "solana", "aptos", "sui", "ton"] as const

/** Alternative VM names mapped to the canonical name used by version configs. */
export const API_REFERENCE_VM_TYPE_ALIASES: Record<string, string> = {
  solana: "svm",
}

export interface ApiReferencePath {
  /** Product collection, e.g. "ccip". */
  product: string
  /** Version-directory segment before the VM type, e.g. "v1" in /ccip/v1/evm/api-reference/... */
  urlPrefix?: string
  /** Canonical chain family, e.g. "evm". */
  vmType?: string
  /** API version segment, e.g. "v1.6.1". */
  version?: string
  /** Page slug after the version, e.g. "client". Undefined for the version index. */
  page?: string
}

/**
 * Matches every API reference URL shape this site serves:
 *   /{product}/api-reference/{version}/{page}                  (e.g. chainlink-local)
 *   /{product}/{vm}/api-reference/{version}/{page}             (e.g. /ccip/evm/api-reference/v2.0.0/overview)
 *   /{product}/{urlPrefix}/{vm}/api-reference/{version}/{page} (e.g. /ccip/v1/evm/api-reference/v1.6.1/client)
 * The version and page are optional so hub/index pages still parse.
 */
const API_REFERENCE_PATH_RE = new RegExp(
  `^/(?<product>[^/]+)` +
    `(?:/(?<urlPrefix>v\\d+))?` +
    `/(?:(?<vmType>${API_REFERENCE_VM_TYPES.join("|")})/)?` +
    `api-reference` +
    `(?:/(?<version>v\\d+\\.\\d+\\.\\d+)(?:/(?<page>.*?))?)?/?$`
)

/**
 * Parses an API reference URL into its parts.
 *
 * @param path - URL pathname
 * @returns Parsed parts, or null when the path is not an API reference page
 *
 * @example
 * parseApiReferencePath("/ccip/v1/evm/api-reference/v1.6.1/client")
 * // { product: "ccip", urlPrefix: "v1", vmType: "evm", version: "v1.6.1", page: "client" }
 */
export function parseApiReferencePath(path: string): ApiReferencePath | null {
  const groups = path.match(API_REFERENCE_PATH_RE)?.groups
  if (!groups) return null

  const { product, urlPrefix, vmType, version, page } = groups
  return {
    product,
    urlPrefix: urlPrefix || undefined,
    vmType: vmType ? (API_REFERENCE_VM_TYPE_ALIASES[vmType] ?? vmType) : undefined,
    version: version || undefined,
    page: page || undefined,
  }
}

/**
 * Rebuilds an API reference URL from parsed parts, preserving the product, version-directory
 * prefix, chain family and page slug.
 *
 * @example
 * buildApiReferencePath({ product: "ccip", urlPrefix: "v1", vmType: "evm", version: "v1.6.0", page: "client" })
 * // "/ccip/v1/evm/api-reference/v1.6.0/client"
 */
export function buildApiReferencePath(parsed: ApiReferencePath & { version: string }): string {
  const segments = [parsed.product]
  if (parsed.urlPrefix) segments.push(parsed.urlPrefix)
  if (parsed.vmType) segments.push(parsed.vmType)
  segments.push("api-reference", parsed.version)
  if (parsed.page) segments.push(parsed.page)
  return `/${segments.join("/")}`
}

/**
 * Sorts version strings in descending order (newest first).
 * Uses semver comparison if versions are valid semver, falls back to string comparison.
 *
 * @param versions - Array of version strings to sort
 * @returns Sorted array with newest versions first
 *
 * @example
 * sortVersions(["v1.5.1", "v1.5.0"]) // returns ["v1.5.1", "v1.5.0"]
 */
export const sortVersions = <T extends string>(versions: ReadonlyArray<T> | T[]): T[] => {
  return [...versions].sort((a, b) => {
    if (semver.valid(a) && semver.valid(b)) {
      return semver.rcompare(a, b)
    }
    return b.localeCompare(a)
  })
}

/**
 * Checks if a version is marked as deprecated.
 *
 * @param version - Version to check
 * @param deprecatedVersions - Optional array of deprecated versions
 * @returns True if version is in deprecated list, false otherwise
 */
export const isDeprecated = <T extends string>(version: T, deprecatedVersions?: ReadonlyArray<T> | T[]): boolean => {
  if (!deprecatedVersions) return false
  return deprecatedVersions.includes(version)
}

/**
 * Gets the display label for a version, appending "(Latest)" if it's the latest version.
 *
 * @param version - Version string
 * @param isLatest - Whether this is the latest version
 * @returns Formatted version label
 *
 * @example
 * getVersionLabel("v1.5.1", true) // returns "v1.5.1 (Latest)"
 */
export const getVersionLabel = <T extends string>(version: T, isLatest: boolean): string => {
  return isLatest ? `${version} (Latest)` : version
}

/**
 * Validates that a version exists in the available versions list.
 * Falls back to first available version if invalid.
 *
 * @param version - Version to validate
 * @param availableVersions - List of valid versions
 * @returns Valid version string
 */
export const validateVersion = <T extends string>(
  version: T | undefined,
  availableVersions: ReadonlyArray<T> | T[]
): T => {
  if (!version || !availableVersions.includes(version)) {
    console.warn(`Invalid version ${version}. Falling back to first available version.`)
    return availableVersions[0]
  }
  return version
}

/**
 * Builds a URL for a different version while maintaining the current path structure.
 *
 * The target version's URL prefix comes from the product's version config, so switching between
 * versions that live under different docs-version prefixes (e.g. `/ccip/v1/...`) stays correct.
 *
 * @param product - Product configuration
 * @param currentPath - Current URL path
 * @param currentVersion - Current version string
 * @param newVersion - Target version to build URL for
 * @returns Complete URL path for the new version
 *
 * @example
 * // Current: /ccip/v1/evm/api-reference/v1.5.0/client
 * // Returns: /ccip/v1/evm/api-reference/v1.5.1/client
 */
export const buildVersionUrl = (
  product: ProductConfig,
  currentPath: string,
  currentVersion: string,
  newVersion: string
): string => {
  const parsed = parseApiReferencePath(currentPath)

  // Fall back to the legacy basePath replacement for paths this parser does not recognise.
  if (!parsed || parsed.product !== product.name) {
    const escapedVersion = currentVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const versionPattern = new RegExp(`${product.basePath}/${escapedVersion}(/.*)?$`)
    const pathAfterVersion = currentPath.match(versionPattern)?.[1] || ""
    return `${product.basePath}/${newVersion}${pathAfterVersion}`
  }

  return buildApiReferencePath({
    ...parsed,
    urlPrefix: resolveVersionUrlPrefix(product.name, newVersion, parsed.vmType, parsed.urlPrefix),
    version: newVersion,
  })
}

/**
 * URL path segment that precedes the chain family for a version, e.g. "v1" in
 * `/ccip/v1/evm/api-reference/v1.6.1/client`. Empty string for versions served at the
 * canonical URL, e.g. `/ccip/evm/api-reference/v2.0.0/overview`.
 *
 * @param product - Product identifier
 * @param version - API version string
 * @param vmType - Optional chain family for products with VM-specific version configs
 */
export function getVersionUrlPrefix(product: Collection, version: string, vmType?: string): string {
  const config = getProductVersionConfig(product, vmType)
  return config?.URL_PREFIXES?.[version] ?? ""
}

/**
 * Prefix to use when linking to `version` from a page currently under `currentPrefix`.
 *
 * A version with an explicit `URL_PREFIXES` entry always wins (including the empty string for
 * canonical versions). A version with no entry — e.g. one published on disk but deliberately left
 * out of `ALL` — inherits the current page's prefix, so it can never silently lose its
 * docs-version segment and produce a 404.
 */
function resolveVersionUrlPrefix(
  product: Collection,
  version: string,
  vmType: string | undefined,
  currentPrefix: string | undefined
): string {
  const explicit = getProductVersionConfig(product, vmType)?.URL_PREFIXES?.[version]
  return explicit ?? currentPrefix ?? ""
}

/**
 * Versions the API version selector may offer for the page at `currentPath`.
 *
 * Only versions sharing the current URL prefix are returned: switching between them keeps the
 * reader inside the same docs version. Crossing docs versions (e.g. `/ccip/...` ↔ `/ccip/v1/...`)
 * is the CCIP version toggle's job, because those trees have different page sets and slugs.
 *
 * @param product - Product identifier
 * @param currentPath - Current URL path
 * @param vmType - Optional chain family; derived from `currentPath` when omitted
 * @returns Sorted versions (newest first) that share the current URL prefix
 */
export function getSelectableVersions(product: Collection, currentPath: string, vmType?: string): string[] {
  const parsed = parseApiReferencePath(currentPath)
  const resolvedVmType = vmType ?? parsed?.vmType

  const config = getProductVersionConfig(product, resolvedVmType)
  if (!config) return []

  const currentPrefix = parsed?.urlPrefix ?? ""
  const selectable = config.ALL.filter(
    (version) => getVersionUrlPrefix(product, version, resolvedVmType) === currentPrefix
  )

  return sortVersions(selectable)
}

/**
 * Versions the selector may offer for the page at `currentPath`, narrowed to those that actually
 * document it (see `PAGE_AVAILABILITY`). The version in the URL is always kept, so a stale
 * availability entry can never hide the page the reader is on.
 *
 * @param product - Product identifier
 * @param currentPath - Current URL path
 * @param vmType - Optional chain family; derived from `currentPath` when omitted
 * @returns Sorted versions (newest first) that share the URL prefix and document this page
 */
export function getAvailableVersionsForPage(product: Collection, currentPath: string, vmType?: string): string[] {
  const parsed = parseApiReferencePath(currentPath)
  const versions = getSelectableVersions(product, currentPath, vmType).filter((version) =>
    isPageAvailableInVersion(product, parsed?.page, version)
  )

  const currentVersion = parsed?.version
  if (currentVersion && !versions.includes(currentVersion)) {
    versions.push(currentVersion)
    return sortVersions(versions)
  }

  return versions
}

/**
 * Detects if a path is an API reference page and extracts product information.
 * Also determines if the page is under a versioned directory.
 *
 * @param path - URL path to analyze
 * @returns Object containing:
 *  - isApiReference: Whether this is an API reference page
 *  - product: Product identifier if found and has version config
 *  - isVersioned: Whether this page is under a version directory
 *
 * @example
 * // Returns { isApiReference: true, product: "ccip", isVersioned: true }
 * detectApiReference("/XXX/api-reference/v1.5.1/client")
 *
 * // Also handles extended paths:
 * detectApiReference("/ccip/v1/evm/api-reference/v1.5.1/client")
 * detectApiReference("/ccip/evm/api-reference/v2.0.0/overview")
 */
export const detectApiReference = (
  path: string
): { isApiReference: boolean; product?: Collection; isVersioned: boolean } => {
  const parsed = parseApiReferencePath(path)
  if (!parsed) return { isApiReference: false, isVersioned: false }

  const product = parsed.product as Collection
  const hasVersions = getProductVersionConfig(product, parsed.vmType)

  return {
    isApiReference: true,
    product: hasVersions ? product : undefined,
    isVersioned: !!parsed.version,
  }
}

/**
 * Gets the version configuration for a specific product.
 *
 * @param product - The product identifier
 * @param vmType - Optional VM type (evm, svm) for products that have VM-specific versions
 * @returns Version configuration if product has versioned docs, undefined otherwise
 *
 * @example
 * const config = getProductVersionConfig("ccip", "svm")
 * if (config) {
 *   console.log(config.LATEST) // "v1.6.0"
 * }
 */
export function getProductVersionConfig(product: Collection, vmType?: string | undefined) {
  const productConfig = VERSIONS[product]
  if (!productConfig) return undefined

  // If VM type specified and product has VM-specific configs, return that config
  if (vmType && "evm" in productConfig && "svm" in productConfig) {
    return productConfig[vmType as keyof typeof productConfig] || productConfig
  }

  // Otherwise return the product config
  return productConfig
}

/**
 * Gets the release date for a specific version of a product.
 *
 * @param product - The product identifier
 * @param version - The version string (e.g., "v1.5.1")
 * @param vmType - Optional VM type (evm, svm) for products that have VM-specific versions
 * @returns ISO date string of the release date if found, undefined otherwise
 *
 * @example
 * const releaseDate = getVersionReleaseDate("ccip", "v1.6.0", "svm")
 * // Returns: "2024-05-15T00:00:00Z"
 */
export function getVersionReleaseDate(
  product: Collection,
  version: string,
  vmType?: string | undefined
): string | undefined {
  const productConfig = getProductVersionConfig(product, vmType)
  return productConfig?.RELEASE_DATES[version]
}

/**
 * Checks if a product has versioned API documentation.
 *
 * @param product - The product identifier
 * @returns True if the product has versioned docs, false otherwise
 *
 * @example
 * if (hasVersionedDocs("ccip")) {
 *   // Handle versioned docs
 * }
 */
export function hasVersionedDocs(product: Collection): boolean {
  return !!VERSIONS[product]
}
