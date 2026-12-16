/**
 * Single source of truth for the futures contract cut (front / second / third).
 *
 * The RDD does not publish a cut field today, so the cut is derived from the
 * base asset naming data ops uses ("NY USOIL 2" / `future-USOIL2` = second).
 * If the RDD ever adds an explicit field, only this module needs to change.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FeedMetadata = any

/** Futures report cuts in roll order. */
export type FuturesCut = "front" | "second" | "third"

/** Filter value for the futures table (includes "all"). */
export type FuturesCutFilterValue = "all" | FuturesCut

const CUT_LABELS: Record<FuturesCut, string> = {
  front: "Front",
  second: "Second",
  third: "Third",
}

const CUT_TITLES: Record<FuturesCut, string> = {
  front: "Tracks the nearest unexpired eligible contract",
  second: "Tracks the next eligible contract after the front contract",
  third: "Tracks the eligible contract after the second contract",
}

/** Keys an explicit cut value may use once the RDD publishes one. */
const EXPLICIT_CUT_VALUES: Record<string, FuturesCut> = {
  front: "front",
  first: "front",
  "1": "front",
  second: "second",
  "2": "second",
  third: "third",
  "3": "third",
}

export function isFuturesCutFilterValue(value: unknown): value is FuturesCutFilterValue {
  return value === "all" || value === "front" || value === "second" || value === "third"
}

/**
 * Resolve the cut for a futures feed. Prefers `docs.feedCut` if the feed
 * metadata provides one, otherwise falls back to the asset naming suffix.
 */
export function getFuturesCut(metadata: FeedMetadata): FuturesCut {
  const explicit = typeof metadata?.docs?.feedCut === "string" ? metadata.docs.feedCut.toLowerCase() : ""
  if (EXPLICIT_CUT_VALUES[explicit]) return EXPLICIT_CUT_VALUES[explicit]

  for (const candidate of [metadata?.docs?.baseAssetEntityId, metadata?.docs?.baseAsset, metadata?.assetName]) {
    if (typeof candidate !== "string" || !candidate) continue
    const normalized = candidate.toUpperCase().replace(/[^A-Z0-9]/g, "")
    if (normalized.endsWith("3")) return "third"
    if (normalized.endsWith("2")) return "second"
    return "front"
  }

  return "front"
}

export function getFuturesCutLabel(metadata: FeedMetadata): string {
  return CUT_LABELS[getFuturesCut(metadata)]
}

export function getFuturesCutTitle(metadata: FeedMetadata): string {
  return CUT_TITLES[getFuturesCut(metadata)]
}

export function matchesFuturesCutFilter(metadata: FeedMetadata, filter: FuturesCutFilterValue | undefined): boolean {
  if (!filter || filter === "all") return true
  return getFuturesCut(metadata) === filter
}
