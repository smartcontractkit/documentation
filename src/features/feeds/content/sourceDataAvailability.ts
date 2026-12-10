export const SOURCE_AVAILABILITY_FEED_IDS: ReadonlySet<string> = new Set([
  "0x00035c9310fe33d312e347dcbf4e5ad90f5c04c4c5906e91fe78b53b82116d1b",
  "0x0003ef42b4d20a19409a187c39670a6f5be7ce17fc78c290d25eb45bbf769d37",
  "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
])

export const SOURCE_AVAILABILITY_HREF =
  "/data-streams/concepts/crypto-top-of-book-and-mark-price#behavior-when-source-data-is-delayed-or-unavailable"

export const SOURCE_AVAILABILITY_LABEL = "Data availability"

export function hasSourceAvailabilityTag(feedId?: string | null): boolean {
  return Boolean(feedId && SOURCE_AVAILABILITY_FEED_IDS.has(feedId.toLowerCase()))
}
