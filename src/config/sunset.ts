/**
 * Sunset pages stay reachable at their old URLs.
 * Site menus and search leave them out. Markdown output contains deprecation notices only.
 * Functions and Automation pages still show the left sidebar from SIDEBAR_WITH_SUNSET_PRODUCTS.
 * VRF v1 and VRF v2 pages still show the legacy left sidebar, including the v2.5 migration links.
 * Pages send noindex. They stayed in the sitemap for several weeks so crawlers could recrawl and see noindex.
 * They are now dropped from the sitemap. Their Markdown variant is still served, as the deprecation notice.
 *
 * Also hidden: Any API, the seven direct-request job specs, and external initiators.
 * OCR job docs stay. Keeper jobs stay and carry the Automation sunset note.
 *
 * `vrf/v2` must not match `vrf/v2-5`. The check is an exact root or a `root/` prefix.
 */

/** Sunset pages left the sitemap once crawlers had read noindex (sunset in Oct 2026, dropped Dec 2026). */
export const SUNSET_PAGES_STAY_IN_SITEMAP = false

export const SUNSET_DOC_ROOTS = ["any-api", "chainlink-automation", "chainlink-functions", "vrf/v1", "vrf/v2"] as const

/**
 * `status` repeats the dates from the HTML callouts in src/features/. Update both together.
 * Pages without a `replacement` (node features) say what to do instead in `status`.
 */
type SunsetReplacement = {
  name: string
  replacement?: string
  status?: string
  docsPath: string
  docsLabel: string
  indexPath?: string
  additionalReplacements?: {
    name: string
    docsPath: string
    docsLabel: string
    indexPath?: string
  }[]
}

const CRE_REPLACEMENT = {
  replacement: "Chainlink Runtime Environment (CRE)",
  docsPath: "cre",
  docsLabel: "Chainlink Runtime Environment (CRE) documentation",
  indexPath: "cre/llms.txt",
}

const NODE_JOB_TYPES = { docsPath: "chainlink-nodes/oracle-jobs/all-jobs", docsLabel: "Chainlink node job types" }

export const SUNSET_REPLACEMENTS: Record<(typeof SUNSET_DOC_ROOTS)[number], SunsetReplacement> = {
  "any-api": { name: "Any API", ...CRE_REPLACEMENT },
  "chainlink-automation": {
    name: "Chainlink Automation",
    ...CRE_REPLACEMENT,
    status:
      "Automation v1.x was deprecated on June 30, 2026, Automation v2.1 was deprecated on July 31, 2026, and testnets were deprecated on June 24, 2026. Migrate existing upkeeps to CRE.",
    docsPath: "cre/reference/cla-migration-ts",
    docsLabel: "Automation to CRE migration guide (TypeScript)",
    additionalReplacements: [
      {
        name: "Automation to CRE migration guide (Go)",
        docsPath: "cre/reference/cla-migration-go",
        docsLabel: "Automation to CRE migration guide (Go)",
      },
    ],
  },
  "chainlink-functions": {
    name: "Chainlink Functions",
    ...CRE_REPLACEMENT,
    status:
      "Chainlink Functions was deprecated on June 30, 2026 for mainnets and June 15, 2026 for testnets. Migrate existing subscriptions to CRE.",
    docsPath: "cre/reference/clf-migration-ts",
    docsLabel: "Functions to CRE migration guide (TypeScript)",
    additionalReplacements: [
      {
        name: "Functions to CRE migration guide (Go)",
        docsPath: "cre/reference/clf-migration-go",
        docsLabel: "Functions to CRE migration guide (Go)",
      },
    ],
  },
  "vrf/v1": {
    name: "Chainlink VRF v1",
    replacement: "Chainlink VRF v2.5",
    status:
      "VRF v1 was deprecated on November 29, 2024 and shut down on November 30, 2026. It no longer fulfills randomness requests. Migrate existing contracts to VRF v2.5.",
    docsPath: "vrf/v2-5/migration-from-v1",
    docsLabel: "VRF v1 to v2.5 migration guide",
    indexPath: "vrf/llms.txt",
  },
  "vrf/v2": {
    name: "Chainlink VRF v2",
    replacement: "Chainlink VRF v2.5",
    status:
      "VRF v2 was deprecated on November 29, 2024 and shut down on November 30, 2026. It no longer fulfills randomness requests. Migrate existing contracts to VRF v2.5.",
    docsPath: "vrf/v2-5/migration-from-v2",
    docsLabel: "VRF v2 to v2.5 migration guide",
    indexPath: "vrf/llms.txt",
  },
}

/** Uses the same sunset scope as menus/search; replacement metadata never marks a new page deprecated. */
export function getSunsetReplacement(pathname: string): SunsetReplacement | null {
  const clean = normalizeDocsPath(pathname)
  if (!isSunsetDocsPath(clean)) return null
  const root = SUNSET_DOC_ROOTS.find((root) => clean === root || clean.startsWith(`${root}/`))
  if (root) return SUNSET_REPLACEMENTS[root]
  if (clean === "quickstarts/giveaway" || clean === "quickstarts/vrf-subscription-monitor") {
    return {
      name: "This VRF v2 and Automation example",
      ...CRE_REPLACEMENT,
      additionalReplacements: [
        {
          name: "Chainlink VRF v2.5",
          docsPath: "vrf/v2-5",
          docsLabel: "Chainlink VRF v2.5 documentation",
          indexPath: "vrf/llms.txt",
        },
      ],
    }
  }
  if (clean === "quickstarts/chainlink-demo-app" || clean === "quickstarts/vrf-enabled-lootbox-pack") {
    return { ...SUNSET_REPLACEMENTS["vrf/v2"], name: "This VRF v2 example" }
  }
  // Node operators have no CRE equivalent: CRE is for workflow developers, not a node job type.
  if (SUNSET_PATH_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`))) {
    return {
      name: "The external initiators feature",
      status: "External initiators no longer start job runs. The node has no replacement job type for them.",
      ...NODE_JOB_TYPES,
    }
  }
  if (SUNSET_EXACT_PATH_SET.has(clean)) {
    return {
      name: "The directrequest job type",
      status: "The node no longer starts directrequest jobs. It has no replacement job type for them.",
      ...NODE_JOB_TYPES,
    }
  }
  return { name: "This legacy documentation", ...CRE_REPLACEMENT }
}

export const SUNSET_SIDEBAR_SECTIONS = ["automation", "chainlinkFunctions"] as const

/** Subtrees inside a product that stays in the menu. */
export const SUNSET_PATH_PREFIXES = ["chainlink-nodes/external-initiators"] as const

/** Individual pages. The rest of chainlink-nodes stays indexed, including OCR jobs. */
export const SUNSET_EXACT_PATHS = [
  "chainlink-nodes/job-specs/direct-request-existing-job",
  "chainlink-nodes/job-specs/direct-request-get-bool",
  "chainlink-nodes/job-specs/direct-request-get-bytes",
  "chainlink-nodes/job-specs/direct-request-get-int256",
  "chainlink-nodes/job-specs/direct-request-get-string",
  "chainlink-nodes/job-specs/direct-request-get-uint256",
  "chainlink-nodes/job-specs/multi-word-job",
] as const

/**
 * Quickstarts hidden with Functions or Automation, plus two archived VRF v2 samples.
 * The demo app and lootbox still call VRF v2. Their subscription steps stay on v2.
 */
export const SUNSET_QUICKSTART_SLUGS = [
  "automated-portfolio-manager",
  "automation-station",
  "batch-reveal",
  "chainlink-demo-app",
  "dynamic-metadata",
  "eth-balance-monitor",
  "functions-demo-app",
  "giveaway",
  "time-based-upkeep",
  "vrf-enabled-lootbox-pack",
  "vrf-subscription-monitor",
] as const

const SUNSET_SIDEBAR_SECTION_SET = new Set<string>(SUNSET_SIDEBAR_SECTIONS)
const SUNSET_EXACT_PATH_SET = new Set<string>(SUNSET_EXACT_PATHS)

export function normalizeDocsPath(pathname: string): string {
  const withoutHash = pathname.split("#")[0] ?? ""
  const withoutQuery = withoutHash.split("?")[0] ?? ""
  let clean = withoutQuery.trim()

  if (/^https?:\/\//i.test(clean)) {
    try {
      clean = new URL(clean).pathname
    } catch {
      return ""
    }
  }

  return clean.replace(/^\/+/, "").replace(/\/+$/, "")
}

export function isSunsetDocsPath(pathname: string): boolean {
  const clean = normalizeDocsPath(pathname)
  if (!clean) return false

  if (SUNSET_DOC_ROOTS.some((root) => clean === root || clean.startsWith(`${root}/`))) {
    return true
  }

  if (SUNSET_PATH_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`))) {
    return true
  }

  if (SUNSET_EXACT_PATH_SET.has(clean)) return true

  return SUNSET_QUICKSTART_SLUGS.some((slug) => clean === `quickstarts/${slug}`)
}

export function isSunsetSidebarSection(section: string): boolean {
  return SUNSET_SIDEBAR_SECTION_SET.has(section)
}

export function isSunsetContentFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/")

  if (SUNSET_DOC_ROOTS.some((root) => normalized.includes(`/src/content/${root}/`))) {
    return true
  }

  if (SUNSET_PATH_PREFIXES.some((prefix) => normalized.includes(`/src/content/${prefix}/`))) {
    return true
  }

  if (SUNSET_EXACT_PATHS.some((docsPath) => normalized.endsWith(`/src/content/${docsPath}.mdx`))) {
    return true
  }

  return SUNSET_QUICKSTART_SLUGS.some((slug) => normalized.endsWith(`/src/content/quickstarts/${slug}.mdx`))
}
