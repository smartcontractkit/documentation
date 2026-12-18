import { describe, expect, it } from "@jest/globals"
import { renderSunsetNotice } from "../sunset.js"
import { buildMarkdownArtifact } from "../buildMarkdownArtifact.js"
import { GET as getPageMarkdown } from "../../../pages/api/page-markdown.js"
import {
  SUNSET_DOC_ROOTS,
  SUNSET_EXACT_PATHS,
  SUNSET_PATH_PREFIXES,
  SUNSET_QUICKSTART_SLUGS,
} from "../../../config/sunset.js"

describe("deprecation notices", () => {
  it.each(["chainlink-functions/getting-started", "any-api/introduction", "vrf/v2/subscription"])(
    "returns only the notice through the page Markdown API for %s",
    async (docsPath) => {
      const response = await getPageMarkdown({
        request: new Request(`https://docs.chain.link/api/page-markdown?path=/${docsPath}&lang=go`),
      } as never)
      expect(response.status).toBe(200)
      const markdown = await response.text()
      expect(markdown).toContain("— Deprecated")
      expect(markdown).toContain(`Source: https://docs.chain.link/${docsPath}`)
    }
  )

  it.each([
    ...SUNSET_DOC_ROOTS,
    ...SUNSET_EXACT_PATHS,
    ...SUNSET_PATH_PREFIXES,
    ...SUNSET_QUICKSTART_SLUGS.map((slug) => `quickstarts/${slug}`),
  ])("provides replacement instructions for every sunset path: %s", (docsPath) => {
    expect(renderSunsetNotice(docsPath)).toContain("is deprecated.")
    expect(renderSunsetNotice(docsPath)).toContain("Do not use the deprecated product's APIs")
  })

  it.each([
    ["any-api", "cre"],
    ["chainlink-functions", "cre/reference/clf-migration-ts"],
    ["chainlink-automation", "cre/reference/cla-migration-ts"],
  ])("directs %s to CRE", async (docsPath, guidePath) => {
    const notice = renderSunsetNotice(docsPath)
    expect(notice).toContain("Use Chainlink Runtime Environment (CRE) instead.")
    expect(notice).toContain(`(https://docs.chain.link/${guidePath}.md)`)
    expect(notice).toContain("(https://docs.chain.link/cre/llms.txt)")
    expect(await buildMarkdownArtifact(guidePath)).not.toBeNull()
  })

  it.each([
    ["chainlink-functions", "cre/reference/clf-migration-go"],
    ["chainlink-automation", "cre/reference/cla-migration-go"],
  ])("links %s directly to the Go migration guide", async (docsPath, guidePath) => {
    const notice = renderSunsetNotice(docsPath)
    expect(notice).toContain(`(https://docs.chain.link/${guidePath}.md)`)
    expect(await buildMarkdownArtifact(guidePath)).not.toBeNull()
  })

  it.each(["quickstarts/giveaway", "quickstarts/vrf-subscription-monitor"])(
    "points mixed VRF and Automation quickstart %s to both replacements",
    (docsPath) => {
      const notice = renderSunsetNotice(docsPath)
      expect(notice).toContain("Chainlink Runtime Environment (CRE)")
      expect(notice).toContain("Chainlink VRF v2.5")
    }
  )

  it.each([
    ["chainlink-functions", "June 30, 2026"],
    ["chainlink-automation", "July 31, 2026"],
    ["vrf/v1", "shut down on November 30, 2026"],
    ["vrf/v2", "shut down on November 30, 2026"],
  ])("states the deprecation dates for %s", (docsPath, date) => {
    expect(renderSunsetNotice(docsPath)).toContain(date)
  })

  it.each([
    ["chainlink-nodes/external-initiators/external-initiators-introduction", "The external initiators feature"],
    ["chainlink-nodes/job-specs/multi-word-job", "The directrequest job type"],
  ])("does not send node operators to CRE: %s", async (docsPath, name) => {
    const notice = renderSunsetNotice(docsPath)
    expect(notice).toContain(`# ${name} — Deprecated`)
    expect(notice).toContain("no replacement job type")
    expect(notice).toContain("(https://docs.chain.link/chainlink-nodes/oracle-jobs/all-jobs.md)")
    expect(notice).not.toContain("CRE")
    expect(notice).not.toContain("For new development")
    expect(await buildMarkdownArtifact("chainlink-nodes/oracle-jobs/all-jobs")).not.toBeNull()
  })

  it.each(["v1", "v2"])("directs VRF %s to its v2.5 migration guide", async (version) => {
    const notice = renderSunsetNotice(`/vrf/${version}/subscription?lang=go#example`)
    expect(notice).toContain("Use Chainlink VRF v2.5 instead.")
    expect(notice).toContain(`(https://docs.chain.link/vrf/v2-5/migration-from-${version}.md)`)
    expect(notice).not.toContain("/cre")
    expect(await buildMarkdownArtifact(`vrf/v2-5/migration-from-${version}`)).not.toBeNull()
  })

  it.each(["cre", "vrf/v2-5/getting-started", "any-api-extra", "chainlink-nodes/oracle-jobs/jobs"])(
    "does not replace current documentation: %s",
    (docsPath) => expect(renderSunsetNotice(docsPath)).toBeNull()
  )
})
