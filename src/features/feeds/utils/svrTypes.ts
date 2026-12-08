/** Label used for feeds backed by the SVR 2.0 generation. */
export const SVR_2_LABEL = "SVR 2.0"

/** Fallback label used when the RDD does not provide `svrDisplayLabel`. */
export const DEFAULT_SVR_LABEL = "SVR"

/** RDD paths for SVR 2.0 feeds end in `-v2-svr` (for example `link-usd-v2-svr`). */
const SVR_2_PATH_SUFFIX = /-v2-svr$/i

/** SVR 2.0 feed names carry a `(v2-svr)` or `(svr-fallback)` marker. */
const SVR_2_NAME_MARKER = /\((?:v2-svr|svr-fallback)\)/i

/** Every SVR feed path ends in `-svr`, including `-svr` and `-shared-svr` variants. */
const SVR_PATH_SUFFIX = /-svr$/i

/** Internal RDD name markers that are not shown to users. */
const SVR_NAME_SUFFIX = /\s*\((?:v2-svr|svr-fallback)\)\s*$/i

/**
 * True for SVR 2.0 feeds. The RDD names these
 * feeds `<pair>-v2-svr` and may also expose `(v2-svr)` / `(svr-fallback)` in the
 * display name. They do not necessarily carry a `secondaryProxyAddress`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isSvr2Feed(metadata: any): boolean {
  if (!metadata) return false
  if (SVR_2_PATH_SUFFIX.test(metadata.path ?? "")) return true
  return SVR_2_NAME_MARKER.test(metadata.name ?? "")
}

/**
 * True for any SVR feed. Detection cannot rely on `secondaryProxyAddress`:
 * SVR 2.0 cutovers remove that field from the RDD-generated config while the
 * feed stays an SVR feed.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isSvrFeed(metadata: any): boolean {
  if (!metadata) return false
  return (
    isSvr2Feed(metadata) ||
    !!metadata.svrDisplayLabel ||
    !!metadata.secondaryProxyAddress ||
    SVR_PATH_SUFFIX.test(metadata.path ?? "")
  )
}

/** Returns the SVR variant label for a feed, or `null` if it is not an SVR feed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getSvrType(metadata: any): string | null {
  if (!isSvrFeed(metadata)) return null
  // SVR 2.0 feeds are always labeled as such.
  if (isSvr2Feed(metadata)) return SVR_2_LABEL
  return metadata.svrDisplayLabel || DEFAULT_SVR_LABEL
}

/** True for SVR types that are still in beta (currently SVR 2.0). */
export function isBetaSvrType(label: string | null | undefined): boolean {
  return label === SVR_2_LABEL
}

/** Returns the distinct SVR variant labels present on a network, sorted. */
export function getSvrTypesOnNetwork(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  network: any
): string[] {
  const labels = new Set<string>()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  network?.metadata?.forEach((feed: any) => {
    const label = getSvrType(feed)
    if (label) labels.add(label)
  })
  return [...labels].sort()
}

/** Docs anchor for an SVR variant label; unknown labels fall back to the overview. */
export function getSvrTypeDocLink(label: string): string {
  switch (label) {
    case "Aave SVR":
      return "/data-feeds/svr-feeds#aave-svr-feeds"
    case "Shared SVR":
      return "/data-feeds/svr-feeds#svr-shared"
    default:
      return "/data-feeds/svr-feeds"
  }
}

/** User-facing feed name with internal markers such as `(v2-svr)` removed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getSvrDisplayName(metadata: any): string {
  const name = metadata?.name ?? ""
  return name.replace(SVR_NAME_SUFFIX, "").trim() || name
}

/** Badge/chip label for an SVR type. Beta variants are marked inline. */
export function getSvrBadgeLabel(label: string): string {
  return isBetaSvrType(label) ? `${label} (Beta)` : label
}
