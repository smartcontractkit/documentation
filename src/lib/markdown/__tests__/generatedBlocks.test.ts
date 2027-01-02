import { describe, expect, test } from "@jest/globals"
import {
  formatGeneratedBody,
  listGeneratedBlockIds,
  readGeneratedBlock,
  stripGeneratedBlocks,
  writeGeneratedBlock,
} from "@lib/markdown/generatedBlocks.js"

function page(...blocks: string[]): string {
  return ["---", 'title: "Page"', "---", "", "Hand-written intro.", "", ...blocks, "", "Hand-written outro.", ""].join(
    "\n"
  )
}

function block(id: string, body: string): string {
  return `{/* BEGIN GENERATED: ${id} */}\n\n${body}\n\n{/* END GENERATED: ${id} */}`
}

describe("reading blocks", () => {
  test("lists ids in document order", () => {
    expect(listGeneratedBlockIds(page(block("second", "b"), block("first", "a")))).toEqual(["second", "first"])
  })

  test("returns the trimmed body", () => {
    expect(readGeneratedBlock(page(block("t", "  body  ")), "t")).toBe("body")
  })

  test("returns undefined for an absent block", () => {
    expect(readGeneratedBlock(page(block("t", "body")), "other")).toBeUndefined()
  })

  test("reads an empty block as an empty string", () => {
    expect(readGeneratedBlock(page(block("t", "")), "t")).toBe("")
  })
})

describe("writing blocks", () => {
  test("replaces only the target body", () => {
    const mdx = page(block("keep", "old keep"), block("target", "old target"))
    const updated = writeGeneratedBlock(mdx, "target", "new target")
    expect(readGeneratedBlock(updated, "keep")).toBe("old keep")
    expect(readGeneratedBlock(updated, "target")).toBe("new target")
    expect(updated).toContain("Hand-written intro.")
    expect(updated).toContain("Hand-written outro.")
  })

  test("is idempotent", () => {
    const once = writeGeneratedBlock(page(block("t", "old")), "t", "body")
    expect(writeGeneratedBlock(once, "t", "body")).toBe(once)
  })

  test("throws when the block is absent", () => {
    expect(() => writeGeneratedBlock(page(block("t", "body")), "missing", "x")).toThrow(/Missing generated block/)
  })

  test("clears a block when the body is empty", () => {
    const updated = writeGeneratedBlock(page(block("t", "body")), "t", "   ")
    expect(readGeneratedBlock(updated, "t")).toBe("")
    expect(updated).toContain("{/* BEGIN GENERATED: t */}")
    expect(updated).toContain("{/* END GENERATED: t */}")
  })
})

describe("malformed markers", () => {
  test("rejects an END without a BEGIN", () => {
    expect(() => listGeneratedBlockIds("{/* END GENERATED: t */}")).toThrow(/no matching BEGIN/)
  })

  test("rejects an unclosed BEGIN", () => {
    expect(() => listGeneratedBlockIds("{/* BEGIN GENERATED: t */}")).toThrow(/no END marker/)
  })

  test("rejects mismatched ids", () => {
    const mdx = "{/* BEGIN GENERATED: a */}\n{/* END GENERATED: b */}"
    expect(() => listGeneratedBlockIds(mdx)).toThrow(/closes block "a"/)
  })

  test("rejects a duplicate id", () => {
    const mdx = page(block("t", "one"), block("t", "two"))
    expect(() => listGeneratedBlockIds(mdx)).toThrow(/appears more than once/)
  })

  test("rejects nested blocks", () => {
    const mdx =
      "{/* BEGIN GENERATED: a */}\n{/* BEGIN GENERATED: b */}\n{/* END GENERATED: b */}\n{/* END GENERATED: a */}"
    expect(() => listGeneratedBlockIds(mdx)).toThrow(/starts inside block "a"/)
  })
})

describe("stripping blocks", () => {
  test("removes markers and bodies but keeps prose", () => {
    const stripped = stripGeneratedBlocks(page(block("a", "generated"), block("b", "more")))
    expect(stripped).not.toContain("GENERATED")
    expect(stripped).not.toContain("generated")
    expect(stripped).toContain("Hand-written intro.")
    expect(stripped).toContain("Hand-written outro.")
  })

  test("leaves a page without blocks unchanged", () => {
    const mdx = page()
    expect(stripGeneratedBlocks(mdx)).toBe(mdx)
  })
})

describe("formatting bodies", () => {
  test("formats a table so Prettier will not rewrite it later", async () => {
    const formatted = await formatGeneratedBody("| a | b |\n| --- | --- |\n| 1 | 2 |")
    expect(formatted).toBe("| a   | b   |\n| --- | --- |\n| 1   | 2   |")
  })

  test("leaves a code fence byte-identical", async () => {
    const fence = "```shell\nnpx skills add x --skill y -g\n```"
    expect(await formatGeneratedBody(fence)).toBe(fence)
  })

  test("returns an empty string for blank input", async () => {
    expect(await formatGeneratedBody("   \n ")).toBe("")
  })

  test("formats JSX the way an .mdx page will be formatted", async () => {
    // Prettier collapses JSX differently for .md and .mdx; the .mdx form is the fixed point.
    expect(await formatGeneratedBody('<Aside type="caution">\nSome text\n</Aside>')).toBe(
      '<Aside type="caution">Some text</Aside>'
    )
  })
})
