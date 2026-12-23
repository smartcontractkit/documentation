import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect, it } from "@jest/globals"
import {
  buildMarkdownArtifact,
  normalizeMarkdownPath,
  transformPageBodyToMarkdown,
} from "@lib/markdown/buildMarkdownArtifact.js"
import { extractFrontmatter } from "@lib/markdown/utils.js"
import { StreamsNetworksData } from "../../../features/feeds/data/StreamsNetworksData.js"

import { renderSunsetNotice } from "../sunset.js"

const CONTENT_ROOT = path.resolve("src/content")

async function sourceMarkdown(requestPath: string): Promise<{ transformMode: string; markdown: string }> {
  const candidates = [
    path.resolve(CONTENT_ROOT, `${requestPath}.mdx`),
    path.resolve(CONTENT_ROOT, requestPath, "index.mdx"),
  ]
  let sourcePath: string | undefined
  for (const candidate of candidates) {
    try {
      await fs.access(candidate)
      sourcePath = candidate
      break
    } catch {
      // Try the next content path.
    }
  }
  if (!sourcePath) throw new Error(`missing content file for ${requestPath}`)

  const raw = await fs.readFile(sourcePath, "utf8")
  const { body } = extractFrontmatter(raw)
  return transformPageBodyToMarkdown(body, sourcePath, { siteBase: "https://docs.chain.link" })
}

function expectedLegalNotice(version: string): string {
  return `Continued use of VRF ${version} is at your own risk. Use of the Chainlink Network is subject to the [Chainlink Foundation Terms of Service](https://chain.link/terms), which provides important information and disclosures.`
}

const shutdownDates: Record<string, string> = {
  v1: "November 18, 2026",
  v2: "November 30, 2026",
}

describe("buildMarkdownArtifact", () => {
  it.each([
    ["v1", "vrf/v1/api-reference"],
    ["v1", "vrf/v1/best-practices"],
    ["v1", "vrf/v1/examples/get-a-random-number"],
    ["v1", "vrf/v1/introduction"],
    ["v1", "vrf/v1/security"],
    ["v1", "vrf/v1/supported-networks"],
    ["v2", "vrf/v2/best-practices"],
    ["v2", "vrf/v2/direct-funding"],
    ["v2", "vrf/v2/direct-funding/examples/get-a-random-number"],
    ["v2", "vrf/v2/direct-funding/examples/test-locally"],
    ["v2", "vrf/v2/direct-funding/supported-networks"],
    ["v2", "vrf/v2/estimating-costs"],
    ["v2", "vrf/v2/getting-started"],
    ["v2", "vrf/v2/security"],
    ["v2", "vrf/v2/subscription"],
    ["v2", "vrf/v2/subscription/examples/get-a-random-number"],
    ["v2", "vrf/v2/subscription/examples/programmatic-subscription"],
    ["v2", "vrf/v2/subscription/examples/test-locally"],
    ["v2", "vrf/v2/subscription/supported-networks"],
    ["v2", "vrf/v2/subscription/ui"],
  ])("preserves the %s deprecation warning and migration link on %s", async (version, requestPath) => {
    await expect(buildMarkdownArtifact(requestPath)).resolves.toMatchObject({ transformMode: "replacement" })

    const transformed = await sourceMarkdown(requestPath)
    const markdown = transformed.markdown
    const normalized = markdown
      .split("\n")
      .map((line) => line.replace(/^>\s?/, ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()

    expect(transformed.transformMode).toBe("normal")
    expect(
      markdown.split(`**DANGER: Chainlink VRF ${version} shuts down on ${shutdownDates[version]}**`).length - 1
    ).toBe(1)
    expect(
      markdown.split(
        `VRF ${version} was deprecated on November 29, 2024 and will be permanently shut down on ${shutdownDates[version]}.`
      ).length - 1
    ).toBe(1)
    expect(markdown).toContain(`](/vrf/v2-5/migration-from-${version})`)
    expect(markdown).not.toContain("replaces and enhances VRF v1")
    expect(normalized.split(expectedLegalNotice(version)).length - 1).toBe(1)

    if (version === "v2") {
      expect(normalized).toContain("A 48-hour brownout is scheduled for October 28-30, 2026")
      expect(normalized).toContain(
        "The migration guide includes VRF v2.5 code examples for both subscription and direct funding and explains the differences between VRF v2.5 and VRF v2."
      )
    }
  })

  it.each(["v1", "v2"])("preserves the %s deprecation warning on the migration guide", async (version) => {
    const artifact = await buildMarkdownArtifact(`vrf/v2-5/migration-from-${version}`)
    const markdown = artifact?.markdown ?? ""
    const normalized = markdown
      .split("\n")
      .map((line) => line.replace(/^>\s?/, ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()

    expect(artifact?.transformMode).toBe("normal")
    expect(markdown).toContain(`Chainlink VRF ${version} shuts down on ${shutdownDates[version]}`)
    expect(
      markdown.match(
        new RegExp(
          `VRF ${version} was deprecated on November 29, 2024 and will be permanently shut down on ${shutdownDates[version]}\\.`,
          "g"
        )
      )
    ).toHaveLength(1)
    expect(normalized).toContain(
      `Complete this guide to migrate your application to Chainlink VRF v2.5 before ${shutdownDates[version]} to avoid service disruption.`
    )
    expect(normalized.split(expectedLegalNotice(version)).length - 1).toBe(1)
  })

  it.each([
    ["vrf/v2/getting-started", "](/vrf/v2-5/getting-started)"],
    ["vrf/v2/best-practices", "](/vrf/v2-5/best-practices)"],
    ["vrf/v2/estimating-costs", "](/vrf/v2-5/billing)"],
    ["vrf/v2/subscription/examples/get-a-random-number", "](/vrf/v2-5/subscription/get-a-random-number)"],
    ["vrf/v2/subscription/examples/test-locally", "](/vrf/v2-5/subscription/test-locally)"],
    ["vrf/v2/subscription/supported-networks", "](/vrf/v2-5/supported-networks)"],
    ["vrf/v2/direct-funding/supported-networks", "](/vrf/v2-5/supported-networks)"],
  ])("preserves the V2.5 contextual link on %s", async (requestPath, expectedLink) => {
    await expect(buildMarkdownArtifact(requestPath)).resolves.toMatchObject({ transformMode: "replacement" })

    const transformed = await sourceMarkdown(requestPath)

    expect(transformed.transformMode).toBe("normal")
    expect(transformed.markdown).toContain(expectedLink)
  })

  it.each(["vrf/v2/subscription", "vrf/v2/subscription/examples/get-a-random-number"])(
    "preserves the Subscription Manager limits on %s",
    async (requestPath) => {
      await expect(buildMarkdownArtifact(requestPath)).resolves.toMatchObject({ transformMode: "replacement" })

      const transformed = await sourceMarkdown(requestPath)
      const markdown = transformed.markdown

      expect(transformed.transformMode).toBe("normal")
      expect(markdown).toContain("You can no longer create new VRF v2 subscriptions in the Subscription Manager.")
      expect(markdown).toContain("](/vrf/v2/subscription/examples/programmatic-subscription)")
      expect(markdown).toContain("](/vrf/v2/subscription/ui/#pending)")
      expect(markdown).toContain("](/vrf/v2/subscription/ui/#failed-requests)")
    }
  )

  it.each([
    ["cre/getting-started/cli-installation", "normal"],
    ["cre-templates", "special"],
    ["cre/reference/sdk/evm-client", "selector"],
    ["data-streams/getting-started", "redirect"],
  ])("classifies %s as %s", async (requestPath, routeKind) => {
    const artifact = await buildMarkdownArtifact(requestPath)

    expect(artifact).not.toBeNull()
    expect(artifact?.requestPath).toBe(normalizeMarkdownPath(requestPath))
    expect(artifact?.routeKind).toBe(routeKind)
  })

  it.each([
    "any-api",
    "chainlink-functions",
    "chainlink-functions/getting-started",
    "chainlink-automation/overview/supported-networks",
    "quickstarts/time-based-upkeep",
    "quickstarts/functions-demo-app",
    "any-api/introduction",
    "chainlink-nodes/job-specs/multi-word-job",
    "chainlink-nodes/external-initiators/external-initiators-introduction",
    "vrf/v1",
    "vrf/v1/introduction",
    "vrf/v2/subscription",
    "vrf/v2/subscription/ui",
    "quickstarts/chainlink-demo-app",
    "quickstarts/vrf-enabled-lootbox-pack",
  ])("replaces deprecated content at %s with a notice", async (requestPath) => {
    const artifact = await buildMarkdownArtifact(requestPath)
    expect(artifact?.transformMode).toBe("replacement")
    expect(artifact?.markdown).toContain("— Deprecated")
    expect(artifact?.markdown).toContain("Do not use the deprecated product's APIs")
    expect(artifact?.markdown).not.toContain("```")
    expect(artifact?.markdown).not.toContain("import ")
  })

  it("keeps current products and rejects unknown deprecated pages", async () => {
    await expect(buildMarkdownArtifact("chainlink-functions/nonexistent-page")).resolves.toBeNull()
    await expect(buildMarkdownArtifact("vrf/v2/nonexistent-page")).resolves.toBeNull()
    await expect(buildMarkdownArtifact("quickstarts/vrf-mystery-box")).resolves.toMatchObject({
      transformMode: "normal",
    })
    await expect(buildMarkdownArtifact("vrf/v2-5/getting-started")).resolves.toMatchObject({ transformMode: "normal" })
  })

  it("rejects path escapes", async () => {
    expect(normalizeMarkdownPath("../outside")).toBeNull()
    await expect(buildMarkdownArtifact("../outside")).resolves.toBeNull()
  })

  it("trims long leading and trailing slash runs", () => {
    const slashes = "/".repeat(100_000)

    expect(normalizeMarkdownPath(`${slashes}cre/getting-started${slashes}`)).toBe("cre/getting-started")
  })

  it("accepts an existing extensionless production request path", async () => {
    await expect(buildMarkdownArtifact("cre/getting-started/cli-installation")).resolves.toMatchObject({
      requestPath: "cre/getting-started/cli-installation",
      routeKind: "normal",
    })
  })

  it.each([".md", ".md.md", ".mdx"])("rejects a leftover %s extension", async (extension) => {
    await expect(buildMarkdownArtifact(`cre/getting-started/cli-installation${extension}`)).resolves.toBeNull()
  })

  it.each([
    "cre/getting-started/cli-installation",
    "cre/getting-started/cli-installation/macos-linux",
    "cre/getting-started/cli-installation/windows",
  ])("projects the ordered operating system selector for %s", async (requestPath) => {
    const artifact = await buildMarkdownArtifact(requestPath)
    const markdown = artifact?.markdown ?? ""
    const macosLinux = "[macOS / Linux](/cre/getting-started/cli-installation/macos-linux)"
    const windows = "[Windows](/cre/getting-started/cli-installation/windows)"

    expect(markdown).toContain("## Select your operating system")
    expect(markdown).toContain(macosLinux)
    expect(markdown).toContain(windows)
    expect(markdown.indexOf(macosLinux)).toBeLessThan(markdown.indexOf(windows))
  })

  it.each([
    {
      lang: "typescript",
      hasTypeScript: true,
      hasGo: false,
      hasTitles: false,
    },
    {
      lang: "GO",
      hasTypeScript: false,
      hasGo: true,
      hasTitles: false,
    },
    {
      lang: "python",
      hasTypeScript: true,
      hasGo: true,
      hasTitles: true,
    },
    {
      lang: undefined,
      hasTypeScript: true,
      hasGo: true,
      hasTitles: true,
    },
  ])(
    "applies public lang=$lang selection without losing unknown or absent language branches",
    async ({ lang, hasTypeScript, hasGo, hasTitles }) => {
      const artifact = await buildMarkdownArtifact("cre/guides/workflow/secrets", lang === undefined ? {} : { lang })
      const markdown = artifact?.markdown ?? ""

      expect(markdown.includes('const secret = runtime.getSecret({ id: "API_KEY" }).result()')).toBe(hasTypeScript)
      expect(markdown.includes('secret, err := runtime.GetSecret(&pb.SecretRequest{Id: "API_KEY"}).Await()')).toBe(
        hasGo
      )
      expect(markdown.includes("### Retrieving Secrets (TypeScript)")).toBe(hasTitles)
      expect(markdown.includes("### Retrieving Secrets (Go)")).toBe(hasTitles)
    }
  )

  it("exports the ACE network values without decorative images or copy buttons", async () => {
    const artifact = await buildMarkdownArtifact("ace/supported-networks")
    const markdown = artifact?.markdown ?? ""

    expect(artifact?.transformMode).toBe("normal")
    expect(markdown.match(/^\| .+ \| `\d+`\s+\| `\d+`\s+\|$/gm)).toHaveLength(10)
    expect(markdown).toMatch(/## Mainnet networks\n\n\| Network\s+\| Chain ID\s+\| Chain Selector/)
    expect(markdown).toMatch(/\| Base Mainnet\s+\| `8453`\s+\| `15971525489660198786`\s+\|/)
    expect(markdown).toMatch(/## Testnet networks\n\n\| Network\s+\| Chain ID\s+\| Chain Selector/)
    expect(markdown).toMatch(/\| Ethereum Sepolia\s+\| `11155111`\s+\| `16015286601757825753`\s+\|/)
    expect(markdown).not.toMatch(/\/assets\/chains\/|CopyText|copy-iconbutton/)
  })

  it("exports all Streams verifier deployments and their network-specific details", async () => {
    const artifact = await buildMarkdownArtifact("data-streams/supported-networks")
    const markdown = artifact?.markdown ?? ""

    expect(artifact?.transformMode).toBe("normal")
    expect(markdown).toContain("## Streams Verifier Network Addresses")
    expect(markdown.match(/^\| .+? \| (?:Mainnet|Testnet)\s+\|/gm)).toHaveLength(
      StreamsNetworksData.flatMap(({ mainnet, testnet }) => [mainnet, testnet].filter(Boolean)).length
    )
    expect(markdown).toMatch(
      /\| 0G Aristotle \(Mainnet\)\s+\| Mainnet\s+\| \[`0x673Dd1aA4Dafe735135d00058042D6ee3e85eF81`\]/
    )
    expect(markdown).toMatch(
      /\| Solana Devnet\s+\| Testnet\s+\| \[`Gt9S41PtjR58CbG9JhJ3J6vxesqrNAswbWYbLNTMZA3c`\].+\[`2k3DsgwBoqrnvXKVvd7jX7aptNxdcRBdcd5HkYsGgbrb`\]/
    )
    expect(markdown).toContain("[See Canton integration guide](/data-streams/canton-integration)")
    expect(markdown).toContain("Uses a party-specific VerifierConfig Contract ID issued by Chainlink.")
    expect(markdown).toContain("## Streams Trade implementation (Onchain Lookup)")
  })

  it("keeps the Streams verifier table in the Stellar tutorial scoped to Stellar", async () => {
    const artifact = await buildMarkdownArtifact("data-streams/tutorials/stellar-onchain-report-verification")
    const markdown = artifact?.markdown ?? ""

    expect(markdown.match(/^\| .+? \| (?:Mainnet|Testnet)\s+\|/gm)).toHaveLength(2)
    expect(markdown).toMatch(/\| Stellar Mainnet\s+\| Mainnet\s+\|/)
    expect(markdown).toMatch(/\| Stellar Testnet\s+\| Testnet\s+\|/)
  })

  it("projects FeedPage as an official API placeholder on the price feed addresses page", async () => {
    const artifact = await buildMarkdownArtifact("data-feeds/price-feeds/addresses")

    expect(artifact?.markdown).toContain(
      "Live values such as feed contract addresses are not inlined here. Wait for the official API to obtain current data."
    )
    expect(artifact?.markdown).not.toContain("reference-data-directory")
  })
})

describe("transformPageBodyToMarkdown", () => {
  it("retains titled branches when a recognized target has no matching component key", async () => {
    const result = await transformPageBodyToMarkdown(
      `<CodeHighlightBlockMulti
  languages={{
    go: { code: "package main", title: "Go only" },
  }}
/>`,
      "/virtual/language-fallback.mdx",
      { targetLanguage: "typescript" }
    )

    expect(result.transformMode).toBe("normal")
    expect(result.markdown).toBe(`### Go only

\`\`\`go
package main
\`\`\`
`)
  })

  it("reports the normal transform branch", async () => {
    const result = await transformPageBodyToMarkdown("# Kept", "/virtual/normal.mdx")

    expect(result.transformMode).toBe("normal")
    expect(result.markdown).toContain("# Kept")
  })

  it("reports the sanitized retry branch", async () => {
    const body = `export async function load() {
  return @
}

# Kept`
    const result = await transformPageBodyToMarkdown(body, "/virtual/sanitized.mdx")

    expect(result.transformMode).toBe("sanitized")
    expect(result.markdown).toContain("# Kept")
    expect(result.markdown).not.toContain("return @")
  })

  it("reports the fallback branch", async () => {
    const body = `# Kept

{`
    const result = await transformPageBodyToMarkdown(body, "/virtual/fallback.mdx")

    expect(result).toEqual({
      transformMode: "fallback",
      markdown: body,
    })
  })

  it("strips component tags in the fallback branch", async () => {
    const result = await transformPageBodyToMarkdown(
      `<Wrapper data-label="a = b"><Callout />Visible</Wrapper>
{`,
      "/virtual/fallback-components.mdx"
    )

    expect(result).toEqual({
      transformMode: "fallback",
      markdown: `Visible
{`,
    })
  })

  it("preserves a long unterminated repeated component prefix in the fallback branch", async () => {
    const body = `${"<A".repeat(10_000)}
{`
    const result = await transformPageBodyToMarkdown(body, "/virtual/fallback-malformed-components.mdx")

    expect(result).toEqual({
      transformMode: "fallback",
      markdown: body,
    })
  })

  it("renders the deprecating feeds page through the normal FeedPage projection", async () => {
    const artifact = await buildMarkdownArtifact("data-feeds/deprecating-feeds")

    expect(artifact?.transformMode).toBe("normal")
    expect(artifact?.markdown).toContain("Automate deprecation notifications")
    expect(artifact?.markdown).toContain("The smart contract ecosystem is constantly evolving.")
    expect(artifact?.markdown).toContain("[data-feeds-user-notifications channel](https://discord.gg/Dqy5N9UbsR)")
    expect(artifact?.markdown).toContain("Live values such as feed contract addresses are not inlined here.")
  })
})

describe("product-scoped platform docs", () => {
  it("includes every product table when there is no product context", async () => {
    const artifact = await buildMarkdownArtifact("chainlink-platform/rbac")

    expect(artifact?.markdown).toContain("Chainlink Platform roles control access")
    expect(artifact?.markdown).toContain("CRE roles control access")
    expect(artifact?.markdown).toContain("Data Streams has a single role")
    expect(artifact?.markdown).toContain("Create API keys with scoped permissions")
  })

  it("filters the CRE view to shared and CRE content", async () => {
    const artifact = await buildMarkdownArtifact("chainlink-platform/rbac", { productContext: "cre" })

    expect(artifact?.markdown).toContain("Chainlink Platform roles control access")
    expect(artifact?.markdown).toContain("CRE roles control access")
    expect(artifact?.markdown).not.toContain("Data Streams has a single role")
    expect(artifact?.markdown).toContain("Create API keys with scoped permissions")
  })

  it("filters the Data Streams view and drops CRE-only API key links", async () => {
    const artifact = await buildMarkdownArtifact("chainlink-platform/rbac", { productContext: "dataStreams" })

    expect(artifact?.markdown).toContain("Chainlink Platform roles control access")
    expect(artifact?.markdown).toContain("Data Streams has a single role")
    expect(artifact?.markdown).not.toContain("CRE roles control access")
    expect(artifact?.markdown).not.toContain("Create API keys with scoped permissions")
  })

  it("only includes the strict CRE CLI next step in the CRE view", async () => {
    const unfiltered = await buildMarkdownArtifact("chainlink-platform/creating-an-account")
    const cre = await buildMarkdownArtifact("chainlink-platform/creating-an-account", { productContext: "cre" })
    const dataStreams = await buildMarkdownArtifact("chainlink-platform/creating-an-account", {
      productContext: "dataStreams",
    })

    expect(unfiltered?.markdown).not.toContain("Log in to the CLI")
    expect(cre?.markdown).toContain("Log in to the CLI")
    expect(dataStreams?.markdown).not.toContain("Log in to the CLI")
  })
})
