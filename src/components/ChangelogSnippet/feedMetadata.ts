export interface FeedListItem {
  pair: string
  session: string | null
  network: string | null
}

const CCT_TITLE = "Cross-chain token (CCT) standard: Added support for new tokens"

// Titles that repeat across entries and need their list items surfaced for feed consumers.
const GENERIC_TITLE_PREFIXES = [
  "Added support to Data Feeds",
  "Added support to Data Streams",
  "Added support to SmartData",
  "Feeds scheduled for deprecation",
  "Streams scheduled for deprecation",
]

const MONTHS: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
}

const DATE_EXPR = "(\\d{4}-\\d{2}-\\d{2}|[A-Za-z]+\\.? \\d{1,2}(?:st|nd|rd|th)?,? \\d{4})"

const DATE_PATTERNS = [
  // Prefer explicit shutdown, sunset, termination, and end-of-support dates.
  new RegExp(
    `\\b(?:shut ?down|sunset|terminat(?:e|es|ing|ion)|end of support|support ends)[^.]*?\\b(?:on|by)(?:\\s+or\\s+shortly\\s+after)?\\s+${DATE_EXPR}`,
    "i"
  ),
  new RegExp(`\\bremove[^.]*?\\bby\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\b(?:stop(?:ped|ping)?|cease(?:d)?)[^.]*?\\bon\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\bscheduled for deprecation on\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\bdeactivating support[^.]*?\\bon\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\b(?:will be |is |are )?deprecated on\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\bno longer supported[^.]*?\\bon\\s+${DATE_EXPR}`, "i"),
  new RegExp(`\\bdeprecated as of\\s+${DATE_EXPR}`, "i"),
]

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
}

// Decode in a single pass so an encoded entity like `&amp;lt;` becomes `&lt;`
// instead of being unescaped twice into `<`.
const decodeEntities = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    const normalized = body.toLowerCase()

    if (normalized.startsWith("#x")) {
      const codePoint = Number.parseInt(normalized.slice(2), 16)
      return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity
    }

    if (normalized.startsWith("#")) {
      const codePoint = Number.parseInt(normalized.slice(1), 10)
      return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity
    }

    return NAMED_ENTITIES[normalized] ?? entity
  })

const toText = (html: string) =>
  decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim()

const toIsoDate = (value: string): string | null => {
  // Dates arrive as ISO from the data automation, or as prose from hand-written entries.
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const proseMatch = value.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)

  const year = isoMatch ? Number(isoMatch[1]) : proseMatch ? Number(proseMatch[3]) : NaN
  const month = isoMatch ? Number(isoMatch[2]) : proseMatch ? (MONTHS[proseMatch[1].toLowerCase()] ?? NaN) : NaN
  const day = isoMatch ? Number(isoMatch[3]) : proseMatch ? Number(proseMatch[2]) : NaN
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null

  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/**
 * Extracts the list items from a description produced by `toFeedDescription`.
 */
export function extractListItems(descriptionHtml: string): FeedListItem[] {
  return [...descriptionHtml.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((match) => {
    const inner = match[1]
    const linkMatch = inner.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i)
    const linkText = toText(linkMatch?.[1] ?? inner)
    const sessionMatch = linkText.match(/^(.*) \(((?:Regular|Extended|Overnight) Hours)\)$/)
    const pair = (sessionMatch?.[1] ?? linkText).trim()
    const session = sessionMatch?.[2] ?? null

    const fullText = toText(inner)
    const networkText = linkMatch ? fullText.slice(linkText.length).trim() : ""
    const network = networkText.replace(/^\((.*)\)$/, "$1").trim() || null

    return { pair, session, network }
  })
}

/**
 * Gives generic changelog titles enough detail for feed readers and programmatic consumers.
 */
export function toFeedTitle(name: string, items: FeedListItem[]): string {
  if (items.length === 0) return name

  const isGeneric =
    name === CCT_TITLE || GENERIC_TITLE_PREFIXES.some((prefix) => name === prefix || name.startsWith(`${prefix}:`))
  if (!isGeneric) return name

  // Collapse multiple sessions of the same pair, but keep per-network feed entries distinct.
  const groups = new Map<string, { pair: string; session: string | null; network: string | null; count: number }>()
  for (const item of items) {
    const key = item.session ? item.pair : `${item.pair}|${item.network ?? ""}`
    const existing = groups.get(key)
    if (existing) existing.count += 1
    else groups.set(key, { ...item, count: 1 })
  }

  const labels = [...groups.values()].map(({ pair, session, network, count }) => {
    if (session && count > 1) return `${pair} (${count} sessions)`
    if (session) return `${pair} (${session})`
    if (network) return `${pair} (${network})`
    return pair
  })

  const shown = labels.slice(0, 3).join(", ")
  const more = labels.length > 3 ? ` +${labels.length - 3} more` : ""

  if (name === CCT_TITLE) return `Cross-chain token (CCT) standard: ${shown}${more}`
  return `${name}: ${shown}${more}`
}

/**
 * Extracts affected network names from the changelog `networks` HTML field.
 */
export function extractNetworks(html: string): string[] {
  if (!html?.trim()) return []

  const matches = [...html.matchAll(/<div[^>]*fs-cmsfilter-field=["']network["'][^>]*>([^<]*)<\/div>/gi)]
    .map((match) => decodeEntities(match[1]).trim())
    .filter(Boolean)

  if (matches.length > 0) return [...new Set(matches)]

  const altMatches = [...html.matchAll(/<img\b[^>]*>/gi)]
    .filter(([tag]) => /\bdata-network=/.test(tag))
    .map(([tag]) => tag.match(/\balt=["']([^"']*)["']/i)?.[1] ?? "")
    .map((value) => decodeEntities(value).trim())
    .filter(Boolean)

  return [...new Set(altMatches)]
}

/**
 * Extracts a deprecation or sunset date from the changelog description as an ISO date.
 */
export function extractDeprecationDate(html: string): string | null {
  if (!html?.trim()) return null

  const text = toText(html)
  for (const pattern of DATE_PATTERNS) {
    const match = text.match(pattern)
    if (!match) continue
    const iso = toIsoDate(match[1])
    if (iso) return iso
  }

  return null
}

const CHANGE_TYPES: Record<string, string> = {
  Integration: "addition",
  Feature: "addition",
  Deprecation: "deprecation",
  Release: "release",
  Update: "release",
}

interface FeedCategorySource {
  type?: string
  topic?: string
  name: string
  networks?: string
}

/**
 * Builds machine-readable RSS categories for additions and deprecations.
 *
 * Raw type/topic values are kept for existing consumers, and prefixed categories
 * (`change:`, `type:`, `topic:`, `feed:`, `stream:`, `token:`, `network:`, `date:`) let
 * programmatic consumers filter without parsing the description HTML.
 */
export function buildFeedCategories(
  log: FeedCategorySource,
  items: FeedListItem[],
  deprecationDate: string | null
): string[] {
  const categories = new Set<string>()

  if (log.type) {
    categories.add(log.type)
    categories.add(`type:${log.type}`)
    const changeType = CHANGE_TYPES[log.type]
    if (changeType) categories.add(`change:${changeType}`)
  }
  if (log.topic) {
    categories.add(log.topic)
    categories.add(`topic:${log.topic}`)
  }

  // "All supported networks" entries list dozens of chains. Keep network categories
  // focused on entries that target a bounded set, so the feed stays usable.
  const networks = extractNetworks(log.networks ?? "")
  if (networks.length <= 20) {
    for (const network of networks) categories.add(`network:${network}`)
  }
  if (deprecationDate) categories.add(`date:${deprecationDate}`)

  const isCctTokenUpdate = log.topic === "CCIP" && log.name === CCT_TITLE
  for (const item of items) {
    // Pair and network are joined in one category so consumers can tell which feed on
    // which chain is affected when the same pair is deprecated across several networks.
    const label = item.network ? `${item.pair} (${item.network})` : item.pair
    if (log.topic === "Data Feeds") categories.add(`feed:${label}`)
    else if (log.topic === "Data Streams") categories.add(`stream:${label}`)
    else if (log.topic === "SmartData") categories.add(`smartdata:${label}`)
    else if (isCctTokenUpdate) categories.add(`token:${item.pair}`)
  }

  return [...categories]
}
