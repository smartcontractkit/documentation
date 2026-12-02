import { marked } from "marked"
import bundledChangelog from "../../../public/changelog.json" with { type: "json" }
import slugMap from "../../data/changelogSlugs.json" with { type: "json" }
import type { ChangelogItem } from "./types.ts"

const CHANGELOG_JSON_URL = "https://raw.githubusercontent.com/smartcontractkit/documentation/main/public/changelog.json"
const CACHE_TTL_MS = 60_000

interface NetworkInfo {
  displayName: string
  iconUrl: string
}

interface TokenInfo {
  assetName?: string
  baseAsset?: string
  quoteAsset?: string
  network?: string
  url?: string
  iconUrl?: string
}

export interface NewNetworkInfo {
  displayName: string
  network: string
  url: string
}

export interface ChangelogJsonEntry {
  category: string
  date: string
  description: string
  title: string
  topic: string
  relatedNetworks?: string[]
  relatedTokens?: Array<string | TokenInfo>
  newNetworks?: NewNetworkInfo[]
}

export interface ChangelogJsonData {
  networks: Record<string, NetworkInfo>
  data: ChangelogJsonEntry[]
}

const TYPE_MAP: Record<string, string> = {
  integration: "Integration",
  release: "Release",
  deprecation: "Deprecation",
  update: "Update",
  feature: "Feature",
}

const DEPRECATION_TITLE_PATTERN = /\b(deprecat|deactivat|sunset|shut ?down|no longer supported|remov(?:e|ed|ing|al))/i

const SESSION_PATTERNS = [
  [/regular[\s_-]?hours/i, "Regular Hours"],
  [/extended[\s_-]?hours/i, "Extended Hours"],
  [/overnight[\s_-]?hours/i, "Overnight Hours"],
] as const

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

const hash = (value: string, length = 5) => {
  let valueHash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    valueHash ^= value.charCodeAt(i)
    valueHash = Math.imul(valueHash, 0x01000193)
  }
  return (valueHash >>> 0).toString(16).padStart(8, "0").slice(0, length)
}

const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")

const slugKey = (entry: Pick<ChangelogJsonEntry, "title" | "date">) => `${entry.title}|${entry.date}`

/** Existing Algolia slugs, recovered once from the live changelog, so old URLs keep working. */
export function slugForEntry(entry: Pick<ChangelogJsonEntry, "title" | "date">): string {
  return (slugMap as Record<string, string>)[slugKey(entry)] ?? `${slugify(entry.title)}-${hash(slugKey(entry))}`
}

const capitalize = (value: string) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value)

const sessionLabel = (url: string) => SESSION_PATTERNS.find(([pattern]) => pattern.test(url))?.[1] ?? null

const pairLabel = (token: string | TokenInfo): string => {
  if (typeof token === "string") return token
  const base = token.baseAsset || token.assetName || ""
  const quote = token.quoteAsset ? ` / ${token.quoteAsset}` : ""
  return `${base}${quote}`.trim()
}

const networkFromUrl = (url: string, networks: Record<string, NetworkInfo>): string | null => {
  const feedMatch = url.match(/data\.chain\.link\/feeds\/([^/]+)\//i)
  if (feedMatch) return networks[feedMatch[1]]?.displayName ?? feedMatch[1]

  const queryMatch = url.match(/[?&]network=([^&\s]+)/i)
  if (!queryMatch) return null
  const networkKey = decodeURIComponent(queryMatch[1])
  return networks[networkKey]?.displayName ?? networkKey
}

const tokenEntryHtml = (token: string | TokenInfo, networks: Record<string, NetworkInfo>): string => {
  const pair = pairLabel(token)
  if (!pair) return ""

  const url = typeof token === "string" ? "" : (token.url ?? "")
  const iconUrl = typeof token === "string" ? "" : (token.iconUrl ?? "")
  const session = sessionLabel(url)
  const label = session ? `${pair} (${session})` : pair
  const network = networkFromUrl(url, networks) ?? ""
  const link = url ? `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>` : escapeHtml(label)
  const image = iconUrl
    ? `<img src="${escapeHtml(iconUrl)}" data-token="${escapeHtml(iconUrl)}" alt="" class="log-item__data-entry-img" />`
    : ""
  const networkHtml = network ? `<div class="log-item__data-entry-info2">${escapeHtml(network)}</div>` : ""

  return `<div class="log-item__data-entry"><div class="log-item__data-entry-images">${image}</div><div class="log-item__data-entry-info">${link}</div>${networkHtml}</div>`
}

const newNetworkEntryHtml = (network: NewNetworkInfo): string =>
  `<div class="log-item__data-entry"><div class="log-item__data-entry-info"><a href="${escapeHtml(network.url)}">${escapeHtml(network.displayName)}</a></div></div>`

const buildDescriptionHtml = (entry: ChangelogJsonEntry, networks: Record<string, NetworkInfo>): string => {
  const parts: string[] = []
  let description = entry.description?.trim() ?? ""

  // Avoid repeating the token names inline when the linked entry list follows.
  if (entry.relatedTokens?.length) {
    description = description.replace(/^Newly supported tokens:\s*.+$/im, "Newly supported tokens:")
  }

  if (description) parts.push(marked.parse(description, { async: false }))

  const tokenEntries = (entry.relatedTokens ?? []).map((token) => tokenEntryHtml(token, networks)).filter(Boolean)
  if (tokenEntries.length) parts.push(tokenEntries.join(""))

  const newNetworkEntries = (entry.newNetworks ?? []).map(newNetworkEntryHtml)
  if (newNetworkEntries.length) parts.push(newNetworkEntries.join(""))

  return parts.join("\n")
}

const buildNetworksHtml = (entry: ChangelogJsonEntry, networks: Record<string, NetworkInfo>): string => {
  const items = new Map<string, { displayName: string; iconUrl?: string }>()

  for (const key of entry.relatedNetworks ?? []) {
    const info = networks[key]
    const displayName = info?.displayName ?? key
    items.set(displayName, { displayName, iconUrl: info?.iconUrl })
  }
  for (const network of entry.newNetworks ?? []) {
    items.set(network.displayName, {
      displayName: network.displayName,
      iconUrl: networks[network.network]?.iconUrl,
    })
  }

  if (items.size === 0) return ""

  const all = [...items.values()]
  const visible = all.slice(0, 4)
  const hidden = all.slice(4)
  const icons = visible
    .map(({ displayName, iconUrl }) =>
      iconUrl
        ? `<img src="${escapeHtml(iconUrl)}" alt="${escapeHtml(displayName)}" class="log-item__img-chain" data-network="${escapeHtml(iconUrl)}">`
        : ""
    )
    .join("")
  const more = hidden.length > 0 ? `<div class="log-item__more-chains"><div>+${hidden.length}</div></div>` : ""
  const filters = all
    .map(({ displayName }) => `<div fs-cmsfilter-field="network" class="hidden">${escapeHtml(displayName)}</div>`)
    .join("")

  return `<div class="log-item__list-chains">${icons}${more}${filters}</div>`
}

export function toChangelogItem(entry: ChangelogJsonEntry, networks: Record<string, NetworkInfo>): ChangelogItem {
  const id = hash(`${entry.title}|${entry.date}`, 12)

  return {
    createdOn: entry.date,
    "date-of-release": entry.date,
    hash: id,
    id,
    lastPublished: entry.date,
    lastUpdated: entry.date,
    name: entry.title,
    networks: buildNetworksHtml(entry, networks),
    slug: slugForEntry(entry),
    "text-description": buildDescriptionHtml(entry, networks),
    topic: entry.topic,
    type:
      entry.category?.toLowerCase() === "deprecation" || DEPRECATION_TITLE_PATTERN.test(entry.title)
        ? "Deprecation"
        : (TYPE_MAP[entry.category?.toLowerCase()] ?? capitalize(entry.category)),
    objectID: id,
  }
}

function dedupeEntries(data: ChangelogJsonData): ChangelogJsonEntry[] {
  const seen = new Set<string>()

  return data.data
    .filter((entry) => {
      const key = slugKey(entry)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

export function mapChangelogData(data: ChangelogJsonData): ChangelogItem[] {
  return dedupeEntries(data).map((entry) => toChangelogItem(entry, data.networks))
}

export function getBundledChangelogItems(): ChangelogItem[] {
  return mapChangelogData(bundledChangelog as ChangelogJsonData)
}

let dataCache: { expiresAt: number; data: ChangelogJsonData } | null = null

async function fetchLatestChangelogData(): Promise<ChangelogJsonData> {
  const response = await fetch(CHANGELOG_JSON_URL, { headers: { Accept: "application/json" } })
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`)
  return (await response.json()) as ChangelogJsonData
}

async function getChangelogData(): Promise<ChangelogJsonData> {
  const now = Date.now()
  if (dataCache && dataCache.expiresAt > now) return dataCache.data

  let data: ChangelogJsonData
  try {
    data = await fetchLatestChangelogData()
  } catch (error) {
    console.error("Failed to fetch the latest changelog JSON; using the bundled copy", error)
    data = bundledChangelog as ChangelogJsonData
  }

  dataCache = { expiresAt: now + CACHE_TTL_MS, data }
  return data
}

/** Maps only the latest entries, keeping on-demand routes small and fast. */
export async function getLatestChangelogItems(limit: number): Promise<ChangelogItem[]> {
  const data = await getChangelogData()
  return dedupeEntries(data)
    .slice(0, limit)
    .map((entry) => toChangelogItem(entry, data.networks))
}

/** Maps only the matching entry, so detail pages do not process the full archive. */
export async function getChangelogItemBySlug(slug: string): Promise<ChangelogItem | undefined> {
  const data = await getChangelogData()
  const entry = dedupeEntries(data).find((candidate) => slugForEntry(candidate) === slug)
  return entry ? toChangelogItem(entry, data.networks) : undefined
}
