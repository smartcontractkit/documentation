// Base type for version configuration
export interface VersionConfig {
  LATEST: string
  ALL: readonly string[]
  DEPRECATED?: readonly string[]
  RELEASE_DATES: {
    [version: string]: string // ISO date strings
  }
  /**
   * URL path segment that sits before the chain family for each version, e.g. "v1" in
   * `/ccip/v1/evm/api-reference/v1.6.1/client`. Omit (or use "") for versions served at the
   * canonical URL, e.g. `/ccip/evm/api-reference/v2.0.0/overview`.
   *
   * Versions sharing a prefix form one selectable set: the API version selector only offers
   * versions from the set the current URL belongs to, so switching never crosses a docs-version
   * boundary (that is the CCIP version toggle's job).
   */
  URL_PREFIXES?: {
    [version: string]: string
  }
}

// Add VM-specific version configuration type
export interface VMVersionConfig {
  evm: VersionConfig
  svm: VersionConfig
  aptos: VersionConfig
  ton: VersionConfig
}

// Registry of all product versions
export const VERSIONS = {
  // CCIP Versions
  ccip: {
    // Split versions by VM type
    evm: {
      LATEST: "v2.0.0",
      ALL: [/* "v1.6.3", "v1.6.2", */ "v2.0.0", "v1.6.1", "v1.6.0", "v1.5.1", "v1.5.0"] as const,
      RELEASE_DATES: {
        // "v1.6.3": "2025-11-05T00:00:00Z", // 5 November 2025
        // "v1.6.2": "2025-10-06T00:00:00Z", // 6 October 2025
        "v2.0.0": "2026-09-28T00:00:00Z", // 28 September 2026
        "v1.6.1": "2025-09-08T00:00:00Z", // 8 September 2025
        "v1.6.0": "2025-05-19T00:00:00Z", // 19 May 2025
        "v1.5.0": "2023-10-04T00:00:00Z", // 4 October 2023
        "v1.5.1": "2023-12-04T00:00:00Z", // 4 December 2023
      },
      // v2.0.0 is served at the canonical /ccip/evm/api-reference/... URL; the v1.x API
      // references live under the /ccip/v1/... docs version.
      //
      // v1.6.2 and v1.6.3 are published but deliberately absent from ALL (their sidebar entries
      // are commented out), so they are not offered in the selector. They still need a prefix:
      // their pages build and are linked from the version alternates.
      URL_PREFIXES: {
        "v2.0.0": "",
        "v1.6.3": "v1",
        "v1.6.2": "v1",
        "v1.6.1": "v1",
        "v1.6.0": "v1",
        "v1.5.1": "v1",
        "v1.5.0": "v1",
      },
    },
    svm: {
      LATEST: "v1.6.0",
      ALL: ["v1.6.0"] as const,
      RELEASE_DATES: {
        "v1.6.0": "2025-05-19T00:00:00Z", // 19 May 2025
      },
      URL_PREFIXES: {
        "v1.6.0": "v1",
      },
    },
    aptos: {
      LATEST: "v1.6.0",
      ALL: ["v1.6.0"] as const,
      RELEASE_DATES: {
        "v1.6.0": "2025-06-30T00:00:00Z", // 30 June 2025
      },
      URL_PREFIXES: {
        "v1.6.0": "v1",
      },
    },
    ton: {
      LATEST: "v1.6.0",
      ALL: ["v1.6.0"] as const,
      RELEASE_DATES: {
        "v1.6.0": "2026-04-07T00:00:00Z", // 7 April 2026
      },
      URL_PREFIXES: {
        "v1.6.0": "v1",
      },
    },
    // Default for backward compatibility
    get LATEST() {
      return this.evm.LATEST
    },
    get ALL() {
      return this.evm.ALL
    },
    get RELEASE_DATES() {
      return this.evm.RELEASE_DATES
    },
  },
  // Chainlink Local Versions
  "chainlink-local": {
    LATEST: "v0.3.1",
    ALL: [
      "v0.3.1",
      "v0.3.0",
      "v0.2.9",
      "v0.2.8",
      "v0.2.7",
      "v0.2.6",
      "v0.2.5",
      "v0.2.4",
      "v0.2.3",
      "v0.2.2",
      "v0.2.1",
    ] as const,
    RELEASE_DATES: {
      "v0.2.1": "2024-07-05T00:00:00Z", // 5 July 2024
      "v0.2.2": "2024-10-15T00:00:00Z", // 15 October 2024
      "v0.2.3": "2024-11-30T00:00:00Z", // 30 November 2024
      "v0.2.4": "2025-03-25T00:00:00Z", // 25 March 2025
      "v0.2.5": "2025-06-10T00:00:00Z", // 10 June 2025
      "v0.2.6": "2025-09-19T00:00:00Z", // 19 September 2025
      "v0.2.7": "2025-11-09T00:00:00Z", // 9 November 2025
      "v0.2.8": "2026-05-05T00:00:00Z", // 5 May 2026
      "v0.2.9": "2026-05-19T00:00:00Z", // 19 May 2026
      "v0.3.0": "2026-10-05T00:00:00Z", // 5 October 2026
      "v0.3.1": "2026-10-07T00:00:00Z", // 7 October 2026
    },
  },
  // CRE CLI Versions — update LATEST here for each new release
  "cre-cli": {
    LATEST: "v1.43.0",
    ALL: [
      "v1.43.0",
      "v1.42.0",
      "v1.41.0",
      "v1.40.0",
      "v1.39.0",
      "v1.38.0",
      "v1.37.0",
      "v1.36.0",
      "v1.35.0",
      "v1.34.0",
      "v1.33.0",
      "v1.32.0",
      "v1.31.0",
      "v1.30.0",
      "v1.29.0",
      "v1.28.0",
      "v1.27.0",
      "v1.26.0",
      "v1.25.0",
      "v1.24.0",
      "v1.23.0",
      "v1.22.0",
      "v1.21.0",
      "v1.20.0",
      "v1.19.0",
      "v1.18.0",
      "v1.17.0",
      "v1.16.0",
      "v1.15.0",
      "v1.14.0",
      "v1.13.0",
      "v1.12.0",
      "v1.11.0",
      "v1.10.0",
      "v1.9.0",
      "v1.8.0",
    ] as const,
    RELEASE_DATES: {
      "v1.43.0": "2026-12-11T00:00:00Z",
      "v1.42.0": "2026-11-27T00:00:00Z",
      "v1.41.0": "2026-11-19T00:00:00Z",
      "v1.40.0": "2026-11-12T00:00:00Z",
      "v1.39.0": "2026-10-21T00:00:00Z",
      "v1.38.0": "2026-10-08T00:00:00Z",
      "v1.37.0": "2026-10-05T00:00:00Z",
      "v1.36.0": "2026-10-01T00:00:00Z",
      "v1.35.0": "2026-09-18T00:00:00Z",
      "v1.34.0": "2026-09-17T00:00:00Z",
      "v1.33.0": "2026-09-10T00:00:00Z",
      "v1.32.0": "2026-09-03T00:00:00Z",
      "v1.31.0": "2026-08-27T00:00:00Z",
      "v1.30.0": "2026-08-13T00:00:00Z",
      "v1.29.0": "2026-08-07T00:00:00Z",
      "v1.28.0": "2026-07-30T00:00:00Z",
      "v1.27.0": "2026-07-23T00:00:00Z",
      "v1.26.0": "2026-07-16T00:00:00Z",
      "v1.25.0": "2026-07-14T00:00:00Z",
      "v1.24.0": "2026-07-09T00:00:00Z",
      "v1.23.0": "2026-07-02T00:00:00Z",
      "v1.22.0": "2026-06-25T00:00:00Z",
      "v1.21.0": "2026-06-18T00:00:00Z",
      "v1.20.0": "2026-06-12T00:00:00Z",
      "v1.19.0": "2026-06-11T00:00:00Z",
      "v1.18.0": "2026-06-04T00:00:00Z",
      "v1.17.0": "2026-05-28T00:00:00Z",
      "v1.16.0": "2026-05-22T00:00:00Z",
      "v1.15.0": "2026-05-14T00:00:00Z",
      "v1.14.0": "2026-05-08T00:00:00Z",
      "v1.13.0": "2026-04-30T00:00:00Z",
      "v1.12.0": "2026-04-23T00:00:00Z",
      "v1.11.0": "2026-04-16T00:00:00Z",
      "v1.10.0": "2026-04-10T00:00:00Z",
      "v1.9.0": "2026-04-02T00:00:00Z",
      "v1.8.0": "2026-03-26T00:00:00Z",
    },
  },
  // Add new products here following the same pattern
  // example: {
  //   LATEST: "v1.0.0",
  //   ALL: ["v1.0.0", "v0.9.0"] as const,
  //   RELEASE_DATES: {
  //     "v1.0.0": "2023-12-01T00:00:00Z",
  //     "v0.9.0": "2023-11-01T00:00:00Z"
  //   }
  // }
} as const

// Type helpers
export type ProductVersions = {
  [key: string]: VersionConfig | VMVersionConfig
}
