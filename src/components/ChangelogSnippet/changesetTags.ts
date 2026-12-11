/**
 * Cleans the hashtags that Chainlink Node changesets put in release notes (`#added`, `#bugfix`, `#internal`, ...).
 *
 * The tags are for the node repository's own tooling and appear anywhere in an entry: before it, after it, on a line
 * of their own, or as a verb mid-sentence ("#removed the X table"). On docs.chain.link they read as noise, so:
 *
 * - List items tagged `#internal`, and the "Minor bump to start next version" placeholder, are dropped. A heading
 *   left with no items is dropped too.
 * - `#breaking_change` becomes a "**Breaking change:**" label at the start of the item.
 * - Any other tag is removed. A past-tense tag used as a verb ("#removed the X") keeps its word ("Removed the X").
 *
 * Only this fixed vocabulary is matched, so PR references such as `#24222`, URL fragments, and code are untouched,
 * and changelogs that don't use these tags pass through unchanged.
 */

const TAG_WORDS = [
  "add",
  "added",
  "breaking_change",
  "bug",
  "bug_fix",
  "bugfix",
  "change",
  "changed",
  "db",
  "db_update",
  "feature",
  "fix",
  "fixed",
  "internal",
  "keystone",
  "nops",
  "refactor",
  "removed",
  "update",
  "updated",
  "wip",
]
// Tags that entries also use as the first word of the sentence ("#updated observation cache TTL").
const VERB_TAGS = new Set(["added", "changed", "fixed", "removed", "update", "updated"])
const BREAKING_LABEL = "**Breaking change:** "

// A tag is a `#word` not preceded by a word character, `#`, or `/` (so URL fragments like `CHANGELOG.md#added` are
// skipped), together with the horizontal whitespace after it. Case is ignored: some entries use `#Update`.
const TAG = new RegExp(`(?<![\\w#/])#(${TAG_WORDS.join("|")})(?![\\w-])[ \\t]*`, "gi")
const TAG_CHECK = new RegExp(TAG.source, "i")

// Code is masked before tags are matched, so a tag-like string inside code is never changed.
const FENCED_CODE = /^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm
const INLINE_CODE = /`[^`\n]+`/g
const MASK = /\uE000(\d+)\uE001/g
const MASK_START = "\uE000"

// The changesets prefix: "- [#24222](pr) [`f21a159`](commit) Thanks [@user](profile)! - ". Older entries have an
// empty commit link ("[](commit)"), and plain changelogs have only the list marker.
const ITEM_PREFIX = /^[-*+] (?:\[[^\]\n]*\]\([^)\n]*\) )*(?:Thanks \[@[^\]\n]+\]\([^)\n]*\)! )?- /
const LIST_MARKER = /^[-*+] /
const HEADING = /^(#{1,6}) /
const VERSION_BUMP = /^minor bump to start next version\.?$/i

type Block = { kind: "heading"; level: number; text: string } | { kind: "item" | "text"; text: string }

function toBlocks(markdown: string): Block[] {
  const blocks: Block[] = []
  for (const line of markdown.split("\n")) {
    const heading = HEADING.exec(line)
    const last = blocks[blocks.length - 1]
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: line })
    } else if (LIST_MARKER.test(line)) {
      blocks.push({ kind: "item", text: line })
    } else if (last && last.kind !== "heading" && (line.trim() === "" || /^[ \t]/.test(line))) {
      // Blank and indented lines continue the current item or paragraph.
      last.text += `\n${line}`
    } else if (last?.kind === "text" && line.trim() !== "") {
      last.text += `\n${line}`
    } else {
      blocks.push({ kind: "text", text: line })
    }
  }
  return blocks
}

const startsSentence = (before: string) => /(?:^|[.!?:][ \t]+|\n[ \t]*)$/.test(before)

/** Removes tags from one masked item or paragraph. Returns null when the item should not be published. */
function cleanBlock(text: string, isItem: boolean, unmask: (value: string) => string): string | null {
  const prefix = isItem ? (ITEM_PREFIX.exec(text)?.[0] ?? LIST_MARKER.exec(text)?.[0] ?? "") : ""
  const trailingBlank = /\n[ \t\n]*$/.exec(text)?.[0].replace(/[ \t]/g, "") ?? ""
  let body = text.slice(prefix.length, text.length - (/\n[ \t\n]*$/.exec(text)?.[0].length ?? 0))

  const tags = [...body.matchAll(TAG)].map((match) => match[1].toLowerCase())
  if (tags.length === 0) return VERSION_BUMP.test(unmask(body).trim()) && isItem ? null : text
  if (isItem && tags.includes("internal")) return null

  const leadingTag = TAG_CHECK.exec(body)?.index === 0
  body = body.replace(TAG, (match: string, tag: string, offset: number, whole: string) => {
    const next = whole[offset + match.length] ?? ""
    const name = tag.toLowerCase()
    if (VERB_TAGS.has(name) && (/[a-z]/.test(next) || next === MASK_START)) {
      const word = startsSentence(whole.slice(0, offset)) ? name[0].toUpperCase() + name.slice(1) : name
      return `${word}${match.slice(tag.length + 1)}`
    }
    return ""
  })

  body = body
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  // A removed leading tag can leave a lowercase first word ("#bugfix wrap errors"); keep code-like words as they are.
  if (leadingTag) body = body.replace(/^[a-z]+(?= )/, (word) => word[0].toUpperCase() + word.slice(1))
  if (tags.includes("breaking_change")) body = BREAKING_LABEL + body

  if (!body || (isItem && VERSION_BUMP.test(unmask(body).trim()))) return null
  return `${prefix}${body}${trailingBlank}`
}

export function cleanChangesetTags(markdown: string): string {
  const masked: string[] = []
  const mask = (value: string) => `${MASK_START}${masked.push(value) - 1}\uE001`
  const unmask = (value: string) => value.replace(MASK, (_, index: string) => masked[Number(index)])
  const source = markdown.replace(FENCED_CODE, mask).replace(INLINE_CODE, mask)
  // Changelogs without tags or the version-bump placeholder pass through unchanged.
  if (!TAG_CHECK.test(source) && !/minor bump to start next version/i.test(source)) return markdown.trim()

  const blocks = toBlocks(source).map((block) => {
    if (block.kind === "heading") return { block, dropped: false, removedItem: false }
    const text = cleanBlock(block.text, block.kind === "item", unmask)
    return { block: { ...block, text: text ?? "" }, dropped: text === null, removedItem: text === null }
  })

  // Drop a heading whose section lost items and has nothing else left. Walk backwards so an emptied subsection
  // counts as empty for its parent.
  for (let i = blocks.length - 1; i >= 0; i--) {
    const { block } = blocks[i]
    if (block.kind !== "heading") continue
    let end = i + 1
    while (end < blocks.length) {
      const next = blocks[end].block
      if (next.kind === "heading" && next.level <= block.level) break
      end++
    }
    const section = blocks.slice(i + 1, end)
    const lostItems = section.some((entry) => entry.removedItem)
    const empty = section.every((entry) => entry.dropped || entry.block.text.trim() === "")
    if (lostItems && empty) blocks[i] = { ...blocks[i], dropped: true, removedItem: true }
  }

  return unmask(
    blocks
      .filter((entry) => !entry.dropped)
      .map((entry) => entry.block.text)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  )
}
