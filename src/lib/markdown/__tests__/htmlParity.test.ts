/**
 * Content that the HTML page renders and the markdown variant must carry too: component props held in
 * `export const` data, layout-rendered sections, and component copy that used to be dropped.
 */

import { describe, expect, it } from "@jest/globals"
import { buildMarkdownArtifact } from "@lib/markdown/buildMarkdownArtifact.js"
import { transformMarkdown } from "@lib/markdown/transformMarkdown.js"
import { extractFrontmatter } from "@lib/markdown/utils.js"
import { apiVersionBannerLines } from "@lib/markdown/versionBanner.js"
import { VERSIONS } from "@config/versions/index.js"

describe("landing page components", () => {
  const landing = `export const getStarted = [
  {
    name: "Build",
    links: [{ title: "Quick Start", description: "Deploy your first contract.", link: "/x/quick-start" }],
  },
  { name: "Operate", links: [{ title: "Monitor", description: "Watch it run.", link: "/x/monitor" }] },
]
export const concepts = [{ title: "Architecture", description: "How the pieces fit.", link: "/x/architecture" }]
export const tools = [
  { image: "/a.svg", imageAlt: "", label: "CLI", link: "/x/cli", description: "Command-line tooling." },
  { image: "/b.svg", imageAlt: "", label: "SDK", description: "Client library.", comingSoon: true },
]

<LayoutHero title="Build with X" description="X does things." buttons={[{ label: "Overview", link: "/x/overview" }]} />

<OverviewWrapper>
  <TabGrid header="Get Started" client:visible tabs={getStarted} />
  <TabGrid header="Key Concepts" client:visible tabs={[{ name: "Concepts", links: concepts }]} />
  <ToolsUtilitiesGrid title="Tools" links={tools} />
</OverviewWrapper>`

  it("projects the hero, every tab of each grid, and tool cards from export const data", async () => {
    const result = await transformMarkdown(landing, "/fake/content/x/index.mdx")

    expect(result).toContain("## Build with X\n\nX does things.\n\n- [Overview](/x/overview)")
    expect(result).toContain(
      "## Get Started\n\n### Build\n\n- [Quick Start](/x/quick-start): Deploy your first contract."
    )
    expect(result).toContain("### Operate\n\n- [Monitor](/x/monitor): Watch it run.")
    // A single-tab grid gets no tab subheading.
    expect(result).toContain("## Key Concepts\n\n- [Architecture](/x/architecture): How the pieces fit.")
    expect(result).toContain("- [CLI](/x/cli): Command-line tooling.")
    expect(result).toContain("- **SDK**: Client library. (Coming soon)")
    expect(result).not.toContain("getStarted")
  })

  it("renders the real product landing pages with their card copy", async () => {
    for (const [page, expected] of [
      ["ace", "Deploy a PolicyEngine, integrate your contract, and attach your first policies."],
      ["data-feeds", "## Changelog"],
      ["ccip/v2", "## Starter Kits and Utilities"],
    ] as const) {
      const artifact = await buildMarkdownArtifact(page)
      expect(artifact?.markdown).toContain(expected)
    }
  })

  it("shows the CCIP version note only on the v1 landing page", async () => {
    const note = "Some sections on this page are documented only in the latest CCIP docs (v 2)"
    expect((await buildMarkdownArtifact("ccip/v1"))?.markdown).toContain(note)
    expect((await buildMarkdownArtifact("ccip/v2"))?.markdown).not.toContain(note)
  })
})

describe("static values in MDX expressions", () => {
  it("resolves export const values and VERSIONS imported from the versions config", async () => {
    const result = await transformMarkdown(
      `import { VERSIONS } from "~/config/versions"

export const CLI_VERSION = VERSIONS["cre-cli"].LATEST

The recommended version is **{CLI_VERSION}**. Run <code>cre version {CLI_VERSION}</code>.`,
      "/fake/page.mdx"
    )

    expect(result).toContain(`The recommended version is **${VERSIONS["cre-cli"].LATEST}**.`)
    expect(result).toContain(`\`cre version ${VERSIONS["cre-cli"].LATEST}\``)
  })

  it("still drops identifiers it cannot resolve", async () => {
    const result = await transformMarkdown(`Value: {unknownValue}.`, "/fake/page.mdx")
    expect(result.trim()).toBe("Value: .")
  })
})

describe("inline HTML and small components", () => {
  it("keeps <em>, <i>, and <center> content and projects flow-level CopyText", async () => {
    const result = await transformMarkdown(
      `<Aside type="note" title="Bucket">
  Rate limiters use a <em>token bucket</em> and an <i>allowance</i>.
</Aside>

<center>
  Centered text.
</center>

<CopyText text="uname -m" code />`,
      "/fake/page.mdx"
    )

    expect(result).toContain("*token bucket*")
    expect(result).toContain("*allowance*")
    expect(result).toContain("Centered text.")
    expect(result).toContain("`uname -m`")
  })

  it("uses the PageTabs default header description", async () => {
    const result = await transformMarkdown(`<PageTabs pages={[{ name: "Foundry", url: "/a" }]} />`, "/fake/page.mdx")
    expect(result).toContain(
      "## Guide Versions\n\nThis guide is available in multiple versions. Choose the one that matches your needs."
    )
  })

  it("keeps inline code in DocCard descriptions", async () => {
    const result = await transformMarkdown(
      `<DocCards>
  <DocCard title="Permissions" href="/p">
    Required roles (owner or \`rateLimitAdmin\`), and the scope of
    admin authority.
  </DocCard>
</DocCards>`,
      "/fake/page.mdx"
    )

    expect(result).toContain(
      "[Permissions](/p): Required roles (owner or `rateLimitAdmin`), and the scope of admin authority."
    )
  })

  it("projects the static copy of data-driven feed and stream pages", async () => {
    const smartData = await transformMarkdown(`<FeedPage dataFeedType="smartdata" />`, "/fake/page.mdx")
    expect(smartData).toContain("Before using feeds, review the risk considerations and disclaimer below.")
    expect(smartData).toContain("Risks for Proof of Reserve feeds using the wallet address manager")

    const streams = await transformMarkdown(`<FeedPage dataFeedType="streamsRwa" />`, "/fake/page.mdx")
    expect(streams).toContain("To learn how to use Data Streams, see the [Fetch and decode reports]")

    const deprecatingStreams = await transformMarkdown(`<StreamsPage ecosystem="deprecating" />`, "/fake/page.mdx")
    expect(deprecatingStreams).toContain("Data Streams feeds without publicly known active users may be scheduled")

    const tiers = await transformMarkdown(`<MarketPricingRiskTiers product="streams" />`, "/fake/page.mdx")
    expect(tiers).toContain("## Data Stream Categories")
    expect(tiers).toContain("### 🟢 Low Market Pricing Risk Streams")
  })

  it("lists report schemas, keeping a deprecated schema only on its own page", async () => {
    const v8 = (await buildMarkdownArtifact("data-streams/reference/report-schema-v8"))?.markdown ?? ""
    expect(v8).toContain("## Available Report Schemas\n\nChoose the schema version you want to explore.")
    expect(v8).toContain("- [RWA Standard (v8)](/data-streams/reference/report-schema-v8)")
    expect(v8).not.toContain("[RWA (v4)]")

    const v4 = (await buildMarkdownArtifact("data-streams/reference/report-schema-v4"))?.markdown ?? ""
    expect(v4).toContain("- [RWA (v4)](/data-streams/reference/report-schema-v4)")
  })
})

describe("layout-rendered sections", () => {
  it("parses whatsnext in flow and block style", () => {
    const flow = extractFrontmatter(`---
title: "A"
whatsnext: { "API Reference": "/x/api", "Say \\"hi\\"": "/x/hi" }
---
Body`)
    expect(flow.whatsNext).toEqual([
      ["API Reference", "/x/api"],
      ['Say "hi"', "/x/hi"],
    ])

    const block = extractFrontmatter(`---
title: "B"
whatsnext:
  {
    "First": "/x/first",
    "Second": "/x/second",
  }
metadata:
  description: "Not a link"
---
Body`)
    expect(block.whatsNext).toEqual([
      ["First", "/x/first"],
      ["Second", "/x/second"],
    ])
  })

  it("appends What's next to the page markdown", async () => {
    const markdown = (await buildMarkdownArtifact("data-streams/billing"))?.markdown ?? ""
    // The section is last, and every line after its heading is a link item. Checked line by
    // line rather than with one repeated-group regex, which can backtrack exponentially.
    const [, section] = markdown.trimEnd().split("\n## What's next\n\n")
    const items = (section ?? "").split("\n")
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) expect(item).toMatch(/^- \[[^\]\n]+\]\([^)\n]+\)$/)
    expect(markdown).toContain(
      "- [Learn about Data Streams rate limits and fair use policy](/data-streams/rate-limits)"
    )
  })

  it("adds the API version banner to versioned API reference pages", () => {
    const latest = VERSIONS["chainlink-local"].LATEST
    expect(apiVersionBannerLines(`chainlink-local/api-reference/${latest}/link-token`)).toEqual([
      `> **API Version:** ${latest} (latest)`,
      "",
    ])
    expect(apiVersionBannerLines("chainlink-local/api-reference/v0.2.4/link-token")).toEqual([
      "> **API Version:** v0.2.4",
      `> Not using latest version (${latest}). Latest: [${latest}](/chainlink-local/api-reference/${latest}/link-token).`,
      "",
    ])
    expect(apiVersionBannerLines("data-feeds/price-feeds")).toEqual([])
  })

  it("leads CRE template pages with their description and lists templates on the hub", async () => {
    const template = (await buildMarkdownArtifact("cre-templates/kv-store"))?.markdown ?? ""
    expect(template).toContain(
      "\n\nA minimal example that reads a value from an AWS S3 object, increments it, and writes it back using SigV4-signed HTTP requests.\n"
    )

    const hub = (await buildMarkdownArtifact("cre-templates"))?.markdown ?? ""
    expect(hub).toContain("## All templates")
    expect(hub).toContain("- [Key-Value Store (AWS S3)](/cre-templates/kv-store): A minimal example")
  })
})
