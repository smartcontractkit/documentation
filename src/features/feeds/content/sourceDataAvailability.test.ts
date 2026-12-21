import { SOURCE_AVAILABILITY_FEED_IDS, hasSourceAvailabilityTag } from "./sourceDataAvailability.ts"

describe("hasSourceAvailabilityTag", () => {
  it("matches affected feed IDs case-insensitively", () => {
    for (const feedId of SOURCE_AVAILABILITY_FEED_IDS) {
      expect(hasSourceAvailabilityTag(feedId)).toBe(true)
      expect(hasSourceAvailabilityTag(feedId.toUpperCase().replace("0X", "0x"))).toBe(true)
    }
  })

  it("does not match other feed IDs or empty values", () => {
    expect(hasSourceAvailabilityTag("0x00031350137f77072d2ea4661769b3bc536bf2fee4e6f98b81f44d0198e7f266")).toBe(false)
    expect(hasSourceAvailabilityTag(null)).toBe(false)
    expect(hasSourceAvailabilityTag(undefined)).toBe(false)
  })
})
