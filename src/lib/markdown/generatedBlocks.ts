/**
 * Marker-delimited generated regions inside MDX pages.
 *
 * A page owns its prose; a script owns only the text between a matching pair of
 * markers, so generated content can sit inside a hand-written page without the
 * script rewriting the whole file:
 *
 *   {/* BEGIN GENERATED: feed-addresses *\/}
 *   ...generated...
 *   {/* END GENERATED: feed-addresses *\/}
 *
 * This module is source-agnostic: it takes a body string and knows nothing about
 * where that string came from (a repository, an API call, a local file). Fetching
 * and rendering stay with the caller.
 *
 * Node-only. It imports Prettier, so do not import it from client components or
 * add it to the `@lib` barrel.
 */
import prettier from "prettier"

const MARKER_RE = /\{\/\* (BEGIN|END) GENERATED: ([\w-]+) \*\/\}/g

type BlockSpan = { id: string; start: number; end: number; bodyStart: number; bodyEnd: number }

function marker(id: string, kind: "BEGIN" | "END"): string {
  return `{/* ${kind} GENERATED: ${id} */}`
}

/**
 * Locate every generated block, in document order.
 *
 * Throws on malformed markers rather than guessing: a duplicate id, an END with
 * no BEGIN, an unclosed BEGIN, or a nested block. Silent recovery would leave a
 * stray marker in published prose.
 */
function scanBlocks(mdx: string): BlockSpan[] {
  const spans: BlockSpan[] = []
  let open: { id: string; start: number; bodyStart: number } | undefined

  for (const match of mdx.matchAll(MARKER_RE)) {
    const kind = match[1]
    const id = match[2]
    const index = match.index ?? 0

    if (kind === "BEGIN") {
      if (open) throw new Error(`Generated block "${id}" starts inside block "${open.id}"`)
      open = { id, start: index, bodyStart: index + match[0].length }
      continue
    }

    if (!open) throw new Error(`END marker for generated block "${id}" has no matching BEGIN`)
    if (open.id !== id) throw new Error(`END marker for "${id}" closes block "${open.id}"`)
    spans.push({ id, start: open.start, end: index + match[0].length, bodyStart: open.bodyStart, bodyEnd: index })
    open = undefined
  }

  if (open) throw new Error(`Generated block "${open.id}" has no END marker`)

  const seen = new Set<string>()
  for (const span of spans) {
    if (seen.has(span.id)) throw new Error(`Generated block "${span.id}" appears more than once`)
    seen.add(span.id)
  }
  return spans
}

/** Ids of every generated block on the page, in document order. */
export function listGeneratedBlockIds(mdx: string): string[] {
  return scanBlocks(mdx).map((span) => span.id)
}

/** Body of one generated block, or undefined when the page has no such block. */
export function readGeneratedBlock(mdx: string, id: string): string | undefined {
  const span = scanBlocks(mdx).find((candidate) => candidate.id === id)
  return span ? mdx.slice(span.bodyStart, span.bodyEnd).trim() : undefined
}

/**
 * Replace one generated block's body, leaving the rest of the page untouched.
 * Throws when the block is absent, so a renamed or deleted marker fails loudly
 * instead of silently appending content somewhere unexpected.
 */
export function writeGeneratedBlock(mdx: string, id: string, body: string): string {
  const span = scanBlocks(mdx).find((candidate) => candidate.id === id)
  if (!span) throw new Error(`Missing generated block "${id}"`)

  const trimmed = body.trim()
  const replacement = trimmed ? `${marker(id, "BEGIN")}\n\n${trimmed}\n\n` : `${marker(id, "BEGIN")}\n\n`
  return `${mdx.slice(0, span.start)}${replacement}${mdx.slice(span.bodyEnd)}`
}

/**
 * Remove every generated block, markers included.
 *
 * Use this before scanning prose for links, headings, or other structure: a
 * generated region is not hand-written content, and treating it as such makes
 * checks report on text no editor can fix.
 */
export function stripGeneratedBlocks(mdx: string): string {
  let result = ""
  let cursor = 0
  for (const span of scanBlocks(mdx)) {
    result += mdx.slice(cursor, span.start)
    cursor = span.end
  }
  return result + mdx.slice(cursor)
}

/**
 * Format a body the way Prettier formats the page, so the committed block is a
 * fixed point.
 *
 * `lint-staged` runs `prettier --write` on every `.mdx`, so an unformatted body
 * (a table, for example) would be rewritten on the next commit and the next
 * check would fail. Formatting here keeps the script's output and Prettier's
 * output identical.
 *
 * The `.mdx` filepath matters: Prettier formats JSX differently for `.md` and
 * `.mdx`, and a body formatted as `.md` is rewritten when the page is `.mdx`.
 */
export async function formatGeneratedBody(body: string): Promise<string> {
  const trimmed = body.trim()
  if (!trimmed) return ""
  return (await prettier.format(trimmed, { filepath: "generated.mdx" })).trim()
}
