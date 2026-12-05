import { cleanChangesetTags } from "./changesetTags.ts"

// Changesets prefix as written by the Chainlink Node repository.
const item = (pr: number, text: string) =>
  `- [#${pr}](https://github.com/smartcontractkit/chainlink/pull/${pr}) [\`abc1234\`](https://github.com/smartcontractkit/chainlink/commit/abc1234) - ${text}`
const prefix = (pr: number) => item(pr, "")

describe("cleanChangesetTags", () => {
  it("removes leading and trailing tags but keeps PR references", () => {
    const out = cleanChangesetTags(
      [
        item(1, "#changed Consensus-queue launches only from the registry."),
        "",
        item(2, "Unregister triggers. #bugfix"),
      ].join("\n")
    )

    expect(out).toBe(
      [`${prefix(1)}Consensus-queue launches only from the registry.`, "", `${prefix(2)}Unregister triggers.`].join(
        "\n"
      )
    )
  })

  it("keeps a past-tense tag's word when it reads as a verb", () => {
    expect(cleanChangesetTags(item(1, "#added `Telemetry.MetricExportBatchSize` config"))).toBe(
      `${prefix(1)}Added \`Telemetry.MetricExportBatchSize\` config`
    )
    expect(cleanChangesetTags(item(1, "#added Add the flag. #removed the `[X]` table entirely"))).toBe(
      `${prefix(1)}Add the flag. Removed the \`[X]\` table entirely`
    )
    expect(cleanChangesetTags(item(1, "#updated observation cache TTL"))).toBe(
      `${prefix(1)}Updated observation cache TTL`
    )
  })

  it("capitalizes a plain word left at the start, but not an identifier", () => {
    expect(cleanChangesetTags(item(1, "#bugfix wrap duplicate-key Import errors"))).toBe(
      `${prefix(1)}Wrap duplicate-key Import errors`
    )
    expect(cleanChangesetTags(item(1, "#nops llo_datasource gauge"))).toBe(`${prefix(1)}llo_datasource gauge`)
  })

  it("removes a tag on its own line and one that starts a merged second change", () => {
    const out = cleanChangesetTags(
      [item(1, "Bump libocr."), "", "  #updated", "", item(2, "#added First change."), "  #fixed Fixed a race."].join(
        "\n"
      )
    )

    expect(out).toBe([`${prefix(1)}Bump libocr.`, "", `${prefix(2)}First change.`, "  Fixed a race."].join("\n"))
  })

  it("labels breaking changes", () => {
    expect(
      cleanChangesetTags(item(1, "Remove VRF v2 support. Migrate to VRF v2 Plus. #removed #breaking_change"))
    ).toBe(`${prefix(1)}**Breaking change:** Remove VRF v2 support. Migrate to VRF v2 Plus.`)
  })

  it("drops internal items and version bumps, and headings they leave empty", () => {
    const out = cleanChangesetTags(
      [
        "### Minor Changes",
        "",
        item(1, "Minor bump to start next version"),
        "",
        item(2, "#internal #bugfix Fix flaky test"),
        "",
        "### Patch Changes",
        "",
        item(3, "#internal Export ring.LocateShard"),
        "",
        item(4, "#bugfix Restore VRF retry backoff"),
      ].join("\n")
    )

    expect(out).toBe(["### Patch Changes", "", `${prefix(4)}Restore VRF retry backoff`].join("\n"))
  })

  it("returns an empty string when every item is internal", () => {
    expect(cleanChangesetTags(["### Patch Changes", "", item(1, "#internal Test cleanup")].join("\n"))).toBe("")
  })

  it("ignores case", () => {
    expect(cleanChangesetTags(item(1, "#Update chain selector"))).toBe(`${prefix(1)}Update chain selector`)
    expect(cleanChangesetTags(item(1, "#BUGFIX Restore backoff"))).toBe(`${prefix(1)}Restore backoff`)
  })

  it("leaves code, URL fragments, and unknown hashtags alone", () => {
    const text = [
      item(1, "#added `#internal` stays in code. See [docs](https://example.com/CHANGELOG.md#added) and #hashtag."),
      "",
      "```toml",
      "# #internal comment",
      "```",
    ].join("\n")

    expect(cleanChangesetTags(text)).toBe(
      [
        `${prefix(1)}Added \`#internal\` stays in code. See [docs](https://example.com/CHANGELOG.md#added) and #hashtag.`,
        "",
        "```toml",
        "# #internal comment",
        "```",
      ].join("\n")
    )
  })

  it("passes changelogs without tags through unchanged", () => {
    const text = "### Features\n\n* **indexer:** keep the worker state\n\n\n### Bug Fixes\n\n* fix a thing\n"
    expect(cleanChangesetTags(text)).toBe(text.trim())
  })
})
