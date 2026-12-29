import { describe, expect, test } from "@jest/globals"
import {
  buildManualEditsSection,
  compareVersions,
  findOverwrittenEdits,
  parseSyncState,
  releaseMetadata,
  SOURCE_PATHS,
  SOURCE_REPOSITORY,
  updateNodeVersion,
  type GitHubRelease,
} from "./sync.js"
import { transformGeneratedMarkdown } from "./transform.js"

const CONFIG_MARKER = "[//]: # (Documentation generated from docs/*.toml - DO NOT EDIT.)"
const SECRETS_MARKER = "[//]: # (Documentation generated from docs/secrets.toml - DO NOT EDIT.)"

function release(tag: string, date: string): GitHubRelease {
  return {
    tag_name: tag,
    name: tag,
    body: null,
    html_url: `https://github.com/smartcontractkit/chainlink/releases/tag/${tag}`,
    published_at: `${date}T12:00:00Z`,
    draft: false,
    prerelease: false,
  }
}

describe("node docs upstream transformations", () => {
  test("converts generated config Markdown into safe publishable MDX", () => {
    const source = `${CONFIG_MARKER}

## Example
\`\`\`toml
RootDir = '~/.chainlink'
\`\`\`

### RootDir
:warning: **ADVANCED**: Keep the default.
RedirectURL will always be <NODE_BASE_URL>/signin.

<details><summary><strong>Ethereum Mainnet (1)</strong></summary><p>\`\`\`toml
ChainID = '1'
\`\`\`
</p></details>

FlagsContractAddress can point to a [Flags contract](../contracts/src/v0.8/Flags.sol).
HTTPPort is used for the API and the [CLI](/docs/configuration-variables/#cli-client).
`

    const result = transformGeneratedMarkdown(source, "config", "v2.67.0")

    expect(result.stats).toEqual({ detailsBlocks: 1, warningBlocks: 1 })
    expect(result.content).toContain("smartcontractkit/chainlink@v2.67.0")
    expect(result.content).toContain('<Aside type="caution">**ADVANCED**: Keep the default.</Aside>')
    expect(result.content).toContain("### Ethereum Mainnet (1)")
    expect(result.content).toContain("&lt;NODE_BASE_URL&gt;/signin")
    expect(result.content).toContain(
      "[Flags contract](https://github.com/smartcontractkit/chainlink-evm/blob/develop/contracts/src/v0.8/l2ep/Flags.sol)"
    )
    expect(result.content).toContain("[CLI](/chainlink-nodes/configuring-nodes)")
    expect(result.content).not.toContain("<details>")
    expect(result.content).not.toContain(":warning:")
  })

  test("applies the reviewed secrets overrides and repairs the generated TOML fence", () => {
    const source = `${SECRETS_MARKER}

## Example
\`\`\`toml
[Database]
URL = "postgresql://example"
\`\`\`

### URL
URL is the PostgreSQL URI to connect to your database. Chainlink nodes require Postgres versions >= 11. See
[Running a Chainlink Node](https://docs.chain.link/docs/running-a-chainlink-node/#set-the-remote-database_url-config) for an example.

## CRE.LocalSecretOverrides
\`\`\`toml
[CRE.LocalSecretOverrides]
\`\`\`
LocalSecretOverrides maps workflow owner to (secret id -> secret value) map.
When non-empty, overrides are used as fallback when Vault calls fail.

"0000000000000000000000000000000000000000" = { "my-secret-id" = "my-plaintext-value" } # Example
`

    const result = transformGeneratedMarkdown(source, "secrets", "v2.67.0")

    expect(result.content).toContain("Postgres versions >= 15")
    expect(result.content).toContain(
      "[Running a Chainlink Node](/chainlink-nodes/v1/running-a-chainlink-node#configure-your-node)"
    )
    expect(result.content).toContain(`[CRE.LocalSecretOverrides]
"0000000000000000000000000000000000000000" = { "my-secret-id" = "my-plaintext-value" } # Example
\`\`\``)
  })

  test("fails closed when an unknown PostgreSQL minimum appears", () => {
    const source = `${SECRETS_MARKER}

## Example
\`\`\`toml
[Database]
URL = "postgresql://example"
\`\`\`

Chainlink nodes require Postgres versions >= 16. See
[Running a Chainlink Node](https://docs.chain.link/docs/running-a-chainlink-node/#set-the-remote-database_url-config) for an example.

## CRE.LocalSecretOverrides
\`\`\`toml
[CRE.LocalSecretOverrides]
\`\`\`
LocalSecretOverrides maps workflow owner to (secret id -> secret value) map.
When non-empty, overrides are used as fallback when Vault calls fail.

"0000000000000000000000000000000000000000" = { "my-secret-id" = "my-plaintext-value" } # Example
`

    expect(() => transformGeneratedMarkdown(source, "secrets", "v2.67.0")).toThrow("Unexpected PostgreSQL minimum 16")
  })

  test("encodes MDX metacharacters while preserving inline code", () => {
    const source = `${CONFIG_MARKER}

## Example

Text uses <NODE_BASE_URL>, {unsafe}, and \\{already-prefixed}.
Inline code stays safe: \`<script>{literal}</script>\`.

FlagsContractAddress can point to a [Flags contract](../contracts/src/v0.8/Flags.sol).
HTTPPort is used for the API and the [CLI](/docs/configuration-variables/#cli-client).
`

    const result = transformGeneratedMarkdown(source, "config", "v2.67.0")

    expect(result.content).toContain("&lt;NODE_BASE_URL&gt;, &#123;unsafe&#125;")
    expect(result.content).toContain("\\&#123;already-prefixed&#125;")
    expect(result.content).toContain("`<script>{literal}</script>`")
  })

  test("rejects unexpected raw HTML outside code spans", () => {
    const source = `${CONFIG_MARKER}

## Example

<script>{danger}</script>

FlagsContractAddress can point to a [Flags contract](../contracts/src/v0.8/Flags.sol).
HTTPPort is used for the API and the [CLI](/docs/configuration-variables/#cli-client).
`

    expect(() => transformGeneratedMarkdown(source, "config", "v2.67.0")).toThrow("Unexpected raw HTML or MDX")
  })

  test("rejects malformed or injected details headings", () => {
    const source = `${CONFIG_MARKER}

## Example

<details><summary><strong>Ethereum</strong><script>alert(1)</script></summary><p>Details</p></details>

FlagsContractAddress can point to a [Flags contract](../contracts/src/v0.8/Flags.sol).
HTTPPort is used for the API and the [CLI](/docs/configuration-variables/#cli-client).
`

    expect(() => transformGeneratedMarkdown(source, "config", "v2.67.0")).toThrow(
      "details block with an invalid heading"
    )
  })
})

describe("node release handling", () => {
  test("compares semantic versions numerically", () => {
    expect(compareVersions("v2.67.0", "v2.66.0")).toBeGreaterThan(0)
    expect(compareVersions("v2.100.0", "v2.99.9")).toBeGreaterThan(0)
    expect(compareVersions("v3.0.0", "v2.100.0")).toBeGreaterThan(0)
    expect(compareVersions("v2.66.0", "v2.66.0")).toBe(0)
  })

  test("rejects unexpected release URLs and malformed publication dates", () => {
    expect(() =>
      releaseMetadata({
        ...release("v2.67.0", "2026-10-05"),
        html_url: "https://example.com/v2.67.0",
      })
    ).toThrow("Unexpected release URL")

    expect(() =>
      releaseMetadata({
        ...release("v2.67.0", "2026-10-05"),
        published_at: "not-a-date",
      })
    ).toThrow("invalid publication date")
  })
})

describe("sync trust boundary", () => {
  const validState = { lastProcessedRelease: "v2.66.0" }

  test("uses immutable upstream repository and source paths", () => {
    expect(SOURCE_REPOSITORY).toBe("smartcontractkit/chainlink")
    expect(SOURCE_PATHS).toEqual({ config: "docs/CONFIG.md", secrets: "docs/SECRETS.md" })
    expect(Object.isFrozen(SOURCE_PATHS)).toBe(true)
  })

  test("accepts only the minimal state schema", () => {
    expect(parseSyncState(validState)).toEqual(validState)
    expect(() => parseSyncState({ ...validState, sourceRepository: "attacker/repository" })).toThrow("unexpected keys")
    expect(() => parseSyncState({ lastProcessedRelease: "develop" })).toThrow("Unsupported release tag")
  })
})

describe("node version references", () => {
  test("updates every reference to the documented release", () => {
    const page = [
      "For version 2.66.0:",
      "docker pull smartcontract/chainlink:2.66.0",
      "docker run smartcontract/chainlink:2.66.0 node start",
    ].join("\n")

    const result = updateNodeVersion(page, "v2.66.0", "v2.67.0")

    expect(result.imageReferences).toBe(2)
    expect(result.pinnedVersions).toEqual([])
    expect(result.content).not.toContain("2.66.0")
    expect(result.content).toContain("For version 2.67.0:")
    expect(updateNodeVersion(result.content, "v2.67.0", "v2.67.0").content).toBe(result.content)
  })

  test("leaves and reports deliberate pins", () => {
    const page = "smartcontract/chainlink:1.13.0, smartcontract/chainlink:2.66.0-beta, use version `2.0.0` or later"

    expect(updateNodeVersion(page, "v2.66.0", "v2.67.0")).toEqual({
      content: page,
      imageReferences: 0,
      pinnedVersions: ["1.13.0"],
    })
  })
})

describe("manual edit detection", () => {
  test("reports manual lines that the regenerated page loses", () => {
    expect(findOverwrittenEdits("a\nedited\n\n```toml\n```\nb", "a\noriginal\nb", "a\noriginal\nb\nnew")).toEqual([
      "edited",
    ])
  })

  test("ignores upstream removals and manual lines that the target release also contains", () => {
    expect(findOverwrittenEdits("a\nremoved upstream", "a\nremoved upstream", "a")).toEqual([])
    expect(findOverwrittenEdits("a\nbackported", "a", "a\nbackported")).toEqual([])
  })

  test("keeps page content inside the report fence and caps its length", () => {
    const section = buildManualEditsSection(
      [{ file: "page.mdx", lines: ["```toml", ...Array.from({ length: 24 }, (_, index) => `line ${index}`)] }],
      "v2.66.0"
    )

    expect(section).toContain("````text\n```toml")
    expect(section).toContain("…and 5 more line(s).")
    expect(buildManualEditsSection([], "v2.66.0")).toBe("None detected.")
  })
})
