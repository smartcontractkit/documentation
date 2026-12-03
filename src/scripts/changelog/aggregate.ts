import { randomUUID } from "node:crypto"
import { appendFile, mkdir, open, readFile, rename, unlink } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")
const TIMEOUT_MS = 20_000
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024
const USER_AGENT = "chainlink-documentation-changelog-aggregator/1.0"
const GITHUB_API_VERSION = "2026-03-10"
const SOURCE_ORGANIZATION = "smartcontractkit"
const PRODUCT_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const REPOSITORY_NAME_RE = /^[A-Za-z0-9_.-]{1,100}$/
const TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|([+-])(\d{2}):(\d{2}))$/

type JsonObject = Record<string, unknown>

type ChangelogSource = {
  repository: string
  ref: string
  changelogPath: string
}

// "public" sources are read with the optional public-only SOURCE_GITHUB_TOKEN.
// "internal" sources are an explicit per-product opt-in and are read only with
// INTERNAL_SOURCE_GITHUB_TOKEN; the two tokens are never interchanged.
type SourceVisibility = "public" | "internal"

type Product = ChangelogSource & {
  id: string
  name: string
  topic: string
  // First date shown on docs.chain.link. The aggregate keeps every section;
  // the site publishes only entries dated on or after this cutover, so the
  // product's automated entries take over from hand-written notices without
  // overlapping them.
  since: string
  visibility: SourceVisibility
}

type Manifest = {
  products: Product[]
}

type ProductChangelogEntry = {
  id: string
  category: "release"
  date: string | null
  description: string
  title: string
  topic: string
  product: string
  productName: string
  repository: string
  version: string
  sourceUrl: string
  unreleased: boolean
}

type ReleaseEntry = {
  id: string
  product: string
  productName: string
  repository: string
  tagName: string
  name: string
  publishedAt: string
  url: string
  prerelease: boolean
  body: string
}

// public/changelog.json stays documentation-owned and hand- or bot-edited. The
// aggregator only writes the product feeds, which the site merges at build time.
type OutputName = "product-changelogs.json" | "release-notes.json"
type Outputs = {
  "product-changelogs.json": ProductChangelogEntry[]
  "release-notes.json": ReleaseEntry[]
}
type RenderedOutputs = Record<OutputName, string>
type RuntimeOptions = {
  root?: string
  fetch?: typeof globalThis.fetch
  env?: Record<string, string | undefined>
}

const SOURCE_TOKEN_ENV: Record<SourceVisibility, string> = {
  public: "SOURCE_GITHUB_TOKEN",
  internal: "INTERNAL_SOURCE_GITHUB_TOKEN",
}

class BuildError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "BuildError"
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function errorCode(error: unknown): string | undefined {
  return isObject(error) && typeof error.code === "string" ? error.code : undefined
}

function decodeUtf8(content: Uint8Array, label: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(content)
  } catch {
    throw new BuildError(`${label}: expected UTF-8 content`)
  }
}

async function readText(path: string, label: string): Promise<string> {
  try {
    return decodeUtf8(await readFile(path), label)
  } catch (error) {
    if (error instanceof BuildError) {
      throw error
    }
    if (errorCode(error) === "ENOENT") {
      throw new BuildError(`${label}: file not found: ${path}`)
    }
    throw new BuildError(`${label}: ${errorMessage(error)}`)
  }
}

function parseJson(text: string, label: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    let location = ""
    if (error instanceof SyntaxError) {
      const lineColumn = /line (\d+) column (\d+)/i.exec(error.message)
      const position = /position (\d+)/i.exec(error.message)
      if (lineColumn) {
        location = ` at line ${lineColumn[1]}, column ${lineColumn[2]}`
      } else if (position) {
        const offset = Number(position[1])
        const before = text.slice(0, offset)
        const line = before.split("\n").length
        const lastNewline = before.lastIndexOf("\n")
        location = ` at line ${line}, column ${offset - lastNewline}`
      }
    }
    throw new BuildError(`${label}: invalid JSON${location}`)
  }
}

function requiredText(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    throw new BuildError(`${label}: expected a nonempty string without surrounding whitespace`)
  }
  return value
}

function validateExactFields(
  value: JsonObject,
  required: readonly string[],
  optional: readonly string[],
  label: string
): void {
  const fields = Object.keys(value)
  const missing = required.filter((field) => !Object.hasOwn(value, field)).sort()
  const unknown = fields.filter((field) => !required.includes(field) && !optional.includes(field)).sort()
  if (missing.length > 0) {
    throw new BuildError(`${label}: missing fields: ${missing.join(", ")}`)
  }
  if (unknown.length > 0) {
    throw new BuildError(`${label}: unknown fields: ${unknown.join(", ")}`)
  }
}

function validateProductId(value: unknown, label: string): string {
  const productId = requiredText(value, label)
  if (!PRODUCT_ID_RE.test(productId)) {
    throw new BuildError(`${label}: expected a lowercase slug`)
  }
  return productId
}

function validateRepository(value: unknown, label: string): string {
  const repository = requiredText(value, label)
  const parts = repository.split("/")
  if (
    parts.length !== 2 ||
    parts[0] !== SOURCE_ORGANIZATION ||
    !REPOSITORY_NAME_RE.test(parts[1]) ||
    parts[1] === "." ||
    parts[1] === ".."
  ) {
    throw new BuildError(`${label}: expected ${SOURCE_ORGANIZATION}/name`)
  }
  return repository
}

function validateRef(value: unknown, label: string): string {
  const ref = requiredText(value, label)
  const parts = ref.split("/")
  let invalidCharacter = false
  let refLength = 0
  for (const character of ref) {
    refLength += 1
    const codePoint = character.codePointAt(0) ?? 0
    if (
      codePoint < 32 ||
      codePoint === 127 ||
      character === " " ||
      character === "~" ||
      character === "^" ||
      character === ":" ||
      character === "?" ||
      character === "*" ||
      character === "[" ||
      character === "\\"
    ) {
      invalidCharacter = true
      break
    }
  }
  if (
    ref === "@" ||
    refLength > 255 ||
    invalidCharacter ||
    ref.includes("..") ||
    ref.includes("@{") ||
    parts.some(
      (part) => part.length === 0 || part.startsWith(".") || part.endsWith(".") || part.toLowerCase().endsWith(".lock")
    )
  ) {
    throw new BuildError(`${label}: invalid Git ref`)
  }
  return ref
}

function validateChangelogPath(value: unknown, label: string): string {
  const path = requiredText(value, label)
  const parts = path.split("/")
  if (
    path.startsWith("/") ||
    path.includes("\\") ||
    path.includes("//") ||
    path.endsWith("/") ||
    parts.some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new BuildError(`${label}: expected a normalized relative path`)
  }
  return path
}

async function loadManifest(options: RuntimeOptions = {}): Promise<Manifest> {
  const manifest = parseJson(
    await readText(resolve(options.root ?? REPOSITORY_ROOT, "src/data/changelog-products.json"), "manifest"),
    "manifest"
  )
  if (!isObject(manifest)) {
    throw new BuildError("manifest: expected an object")
  }
  validateExactFields(manifest, ["products"], [], "manifest")

  const products = manifest.products
  if (!Array.isArray(products) || products.length === 0) {
    throw new BuildError("manifest products: expected a nonempty array")
  }

  const validated: Product[] = []
  const productIds = new Set<string>()
  const requiredFields = ["id", "name", "repository", "ref", "changelogPath", "topic", "since"]
  for (const [index, product] of products.entries()) {
    const label = `manifest product ${index + 1}`
    if (!isObject(product)) {
      throw new BuildError(`${label}: expected an object`)
    }
    validateExactFields(product, requiredFields, ["visibility"], label)

    const productId = validateProductId(product.id, `${label} id`)
    if (productIds.has(productId)) {
      throw new BuildError(`manifest: duplicate product id '${productId}'`)
    }
    productIds.add(productId)

    validated.push({
      id: productId,
      name: requiredText(product.name, `${label} name`),
      repository: validateRepository(product.repository, `${label} repository`),
      ref: validateRef(product.ref, `${label} ref`),
      changelogPath: validateChangelogPath(product.changelogPath, `${label} changelogPath`),
      topic: requiredText(product.topic, `${label} topic`),
      since: parseIsoDate(product.since, `${label} since`),
      visibility: validateVisibility(product, `${label} visibility`),
    })
  }
  return { products: validated }
}

function validateVisibility(product: JsonObject, label: string): SourceVisibility {
  if (!Object.hasOwn(product, "visibility")) {
    return "public"
  }
  // Only the non-default value is accepted, so the field always marks an
  // explicit internal opt-in rather than restating the default.
  if (product.visibility !== "internal") {
    throw new BuildError(`${label}: expected 'internal' when present`)
  }
  return "internal"
}

function sourceToken(product: Product, options: RuntimeOptions = {}): string | undefined {
  const env = options.env ?? process.env
  const token = env[SOURCE_TOKEN_ENV[product.visibility]]
  return token === undefined || token === "" ? undefined : token
}

function assertSourceTokens(manifest: Manifest, options: RuntimeOptions = {}): void {
  const missing = manifest.products
    .filter((product) => product.visibility === "internal" && sourceToken(product, options) === undefined)
    .map((product) => product.id)
  if (missing.length > 0) {
    throw new BuildError(`${SOURCE_TOKEN_ENV.internal} is required for internal products: ${missing.join(", ")}`)
  }
}

function assertGithubUrl(value: string, expectedHost: string, label: string): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new BuildError(`${label}: invalid URL`)
  }
  if (url.protocol !== "https:" || url.hostname !== expectedHost) {
    throw new BuildError(`${label}: refused non-GitHub URL`)
  }
  return url
}

function requestTimedOut(error: unknown, signal: AbortSignal): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || (error.name === "AbortError" && signal.aborted))
}

async function requestBytes(
  url: string,
  headers: Record<string, string>,
  label: string,
  expectedHost: string,
  allowNotFound = false,
  options: RuntimeOptions = {}
): Promise<{ content: Uint8Array; headers: Headers; status: number }> {
  assertGithubUrl(url, expectedHost, label)
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let response: Response
  try {
    response = await (options.fetch ?? globalThis.fetch)(url, {
      headers,
      redirect: "follow",
      signal,
    })
  } catch (error) {
    if (requestTimedOut(error, signal)) {
      throw new BuildError(`${label}: request timed out`)
    }
    throw new BuildError(`${label}: network error: ${errorMessage(error)}`)
  }

  assertGithubUrl(response.url, expectedHost, label)
  if (response.status === 404 && allowNotFound) {
    await response.body?.cancel().catch(() => undefined)
    return {
      content: new Uint8Array(),
      headers: response.headers,
      status: response.status,
    }
  }
  if (!response.ok) {
    throw new BuildError(`${label}: HTTP ${response.status}`)
  }
  const declaredLength = response.headers.get("content-length")
  if (declaredLength !== null && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined)
    throw new BuildError(`${label}: response exceeds ${MAX_RESPONSE_BYTES} bytes`)
  }
  if (response.body === null) {
    return {
      content: new Uint8Array(),
      headers: response.headers,
      status: response.status,
    }
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (total + value.byteLength > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined)
        throw new BuildError(`${label}: response exceeds ${MAX_RESPONSE_BYTES} bytes`)
      }
      chunks.push(value)
      total += value.byteLength
    }
  } catch (error) {
    if (error instanceof BuildError) {
      throw error
    }
    if (requestTimedOut(error, signal)) {
      throw new BuildError(`${label}: request timed out`)
    }
    throw new BuildError(`${label}: network error: ${errorMessage(error)}`)
  } finally {
    reader.releaseLock()
  }

  const content = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    content.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { content, headers: response.headers, status: response.status }
}

function githubHeaders(accept: string, token: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  return headers
}

function encodedComponent(value: string, label: string): string {
  try {
    return encodeURIComponent(value).replace(
      /[!'()*]/g,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    )
  } catch {
    throw new BuildError(`${label}: invalid Unicode text`)
  }
}

function encodedPath(path: string, label: string): string {
  return path
    .split("/")
    .map((part) => encodedComponent(part, label))
    .join("/")
}

function encodedRef(ref: string, label: string): string {
  return ref
    .split("/")
    .map((part) => encodedComponent(part, label))
    .join("/")
}

async function assertRepositoryVisibility(
  product: Product,
  label: string,
  options: RuntimeOptions = {}
): Promise<void> {
  const url = `https://api.github.com/repos/${product.repository}`
  const { content } = await requestBytes(
    url,
    githubHeaders("application/vnd.github+json", sourceToken(product, options)),
    label,
    "api.github.com",
    false,
    options
  )
  const metadata = parseJson(decodeUtf8(content, label), label)
  if (!isObject(metadata) || typeof metadata.visibility !== "string") {
    throw new BuildError(`${label}: expected repository metadata with a string visibility`)
  }
  // The actual visibility must match the declared one exactly: an undeclared
  // internal or private repository fails, and so does a repository declared
  // internal that is now public (it should drop the opt-in and the token).
  if (metadata.visibility !== product.visibility) {
    throw new BuildError(
      `${label}: repository visibility '${metadata.visibility}' does not match configured visibility '${product.visibility}'`
    )
  }
}

async function loadChangelog(
  source: Product,
  label: string,
  optional?: false,
  options?: RuntimeOptions
): Promise<string>
async function loadChangelog(
  source: Product,
  label: string,
  optional: true,
  options?: RuntimeOptions
): Promise<string | null>
async function loadChangelog(
  source: Product,
  label: string,
  optional = false,
  options: RuntimeOptions = {}
): Promise<string | null> {
  const url =
    `https://api.github.com/repos/${source.repository}/contents/` +
    `${encodedPath(source.changelogPath, `${label} path`)}?ref=${encodedComponent(source.ref, `${label} ref`)}`
  const { content, status } = await requestBytes(
    url,
    githubHeaders("application/vnd.github.raw+json", sourceToken(source, options)),
    label,
    "api.github.com",
    optional,
    options
  )
  return status === 404 ? null : decodeUtf8(content, label)
}

async function loadReleases(product: Product, options: RuntimeOptions = {}): Promise<unknown[]> {
  const label = `${product.id} releases`
  const headers = githubHeaders("application/vnd.github+json", sourceToken(product, options))
  const releases: unknown[] = []
  let page = 1
  while (true) {
    const pageLabel = `${label} page ${page}`
    const url = `https://api.github.com/repos/${product.repository}/releases?per_page=100&page=${page}`
    const result = await requestBytes(url, headers, pageLabel, "api.github.com", false, options)
    const pageReleases = parseJson(decodeUtf8(result.content, pageLabel), pageLabel)
    if (!Array.isArray(pageReleases)) {
      throw new BuildError(`${pageLabel}: expected a JSON array`)
    }
    releases.push(...pageReleases)
    if (!result.headers.get("link")?.includes('rel="next"')) {
      return releases
    }
    page += 1
  }
}

function calendarDate(year: number, month: number, day: number): Date | null {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }
  const parsed = new Date(0)
  parsed.setUTCHours(0, 0, 0, 0)
  parsed.setUTCFullYear(year, month - 1, day)
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return null
  }
  return parsed
}

function parseIsoDate(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new BuildError(`${label}: expected YYYY-MM-DD`)
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) {
    throw new BuildError(`${label}: expected YYYY-MM-DD`)
  }
  if (calendarDate(Number(match[1]), Number(match[2]), Number(match[3])) === null) {
    throw new BuildError(`${label}: invalid calendar date '${value}'`)
  }
  return value
}

function parseTimestamp(value: unknown, label: string): bigint {
  if (typeof value !== "string") {
    throw new BuildError(`${label}: expected an RFC 3339 timestamp with timezone`)
  }
  const match = TIMESTAMP_RE.exec(value)
  if (!match) {
    throw new BuildError(`${label}: expected an RFC 3339 timestamp with timezone`)
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const offsetHour = match[8] === "Z" ? 0 : Number(match[10])
  const offsetMinute = match[8] === "Z" ? 0 : Number(match[11])
  const date = calendarDate(year, month, day)
  if (date === null || hour > 23 || minute > 59 || second > 59 || offsetHour > 23 || offsetMinute > 59) {
    throw new BuildError(`${label}: invalid timestamp '${value}'`)
  }

  date.setUTCHours(hour, minute, second, 0)
  const offsetDirection = match[9] === "-" ? -1 : 1
  const offsetSeconds = match[8] === "Z" ? 0 : offsetDirection * (offsetHour * 60 + offsetMinute) * 60
  const epochSeconds = BigInt(date.getTime() / 1_000 - offsetSeconds)
  const microseconds = BigInt((match[7] ?? "").padEnd(6, "0").slice(0, 6) || "0")
  return epochSeconds * 1_000_000n + microseconds
}

function isAsciiDigit(character: string): boolean {
  return character >= "0" && character <= "9"
}

function isSemverNumber(value: string): boolean {
  if (value.length === 0 || (value.length > 1 && value.startsWith("0"))) {
    return false
  }
  for (const character of value) {
    if (!isAsciiDigit(character)) {
      return false
    }
  }
  return true
}

function hasValidSemverIdentifiers(value: string, rejectLeadingZeroes: boolean): boolean {
  if (value.length === 0) {
    return false
  }
  for (const identifier of value.split(".")) {
    if (identifier.length === 0) {
      return false
    }
    let numeric = true
    for (const character of identifier) {
      if (isAsciiDigit(character)) {
        continue
      }
      numeric = false
      if (!((character >= "A" && character <= "Z") || (character >= "a" && character <= "z")) && character !== "-") {
        return false
      }
    }
    if (rejectLeadingZeroes && numeric && identifier.length > 1 && identifier.startsWith("0")) {
      return false
    }
  }
  return true
}

function isSemver(value: string): boolean {
  const version = value.startsWith("v") ? value.slice(1) : value
  const buildSeparator = version.indexOf("+")
  if (buildSeparator !== version.lastIndexOf("+")) {
    return false
  }

  const coreAndPrerelease = buildSeparator === -1 ? version : version.slice(0, buildSeparator)
  const build = buildSeparator === -1 ? null : version.slice(buildSeparator + 1)
  if (build !== null && !hasValidSemverIdentifiers(build, false)) {
    return false
  }

  const prereleaseSeparator = coreAndPrerelease.indexOf("-")
  const core = prereleaseSeparator === -1 ? coreAndPrerelease : coreAndPrerelease.slice(0, prereleaseSeparator)
  const prerelease = prereleaseSeparator === -1 ? null : coreAndPrerelease.slice(prereleaseSeparator + 1)
  if (prerelease !== null && !hasValidSemverIdentifiers(prerelease, true)) {
    return false
  }

  const numbers = core.split(".")
  return numbers.length === 3 && numbers.every(isSemverNumber)
}

type ChangelogHeading = {
  bracketed: boolean
  version: string
  suffix: string
}

type ChangelogSection = ChangelogHeading & {
  heading: string
  start: number
  length: number
}

function parseChangelogHeading(heading: string): ChangelogHeading | null {
  if (heading.startsWith("[")) {
    const versionEnd = heading.indexOf("]")
    if (versionEnd <= 1) {
      return null
    }
    let suffix = heading.slice(versionEnd + 1)
    if (suffix.startsWith("(")) {
      const linkEnd = suffix.indexOf(")")
      if (linkEnd === -1) {
        return null
      }
      suffix = suffix.slice(linkEnd + 1)
    }
    return { bracketed: true, version: heading.slice(1, versionEnd), suffix }
  }

  const bareHeading = heading.startsWith("## ") ? heading.slice(3) : heading
  const suffixStart = bareHeading.indexOf(" ")
  const version = suffixStart === -1 ? bareHeading : bareHeading.slice(0, suffixStart)
  if (!isSemver(version)) {
    return null
  }
  return {
    bracketed: false,
    version,
    suffix: suffixStart === -1 ? "" : bareHeading.slice(suffixStart),
  }
}

function collectChangelogSections(markdown: string, label: string): ChangelogSection[] {
  const sections: ChangelogSection[] = []
  let start = 0
  for (const line of markdown.split("\n")) {
    if (line.startsWith("## ")) {
      const heading = line.slice(3)
      const parsed = parseChangelogHeading(heading)
      if (parsed) {
        sections.push({ ...parsed, heading, start, length: line.length })
      } else if (heading !== "Changed") {
        throw new BuildError(`${label}: unsupported changelog section '${heading}'`)
      }
    }
    start += line.length + 1
  }
  if (sections.length === 0) {
    throw new BuildError(`${label}: no supported changelog sections found`)
  }
  return sections
}

function sectionMetadata(
  section: ChangelogSection,
  label: string
): { date: string | null; title: string; unreleased: boolean } {
  let date: string | null = null
  let title = section.version
  let unreleased = section.bracketed && section.version.toLowerCase() === "unreleased"

  if (section.suffix === " - UNRELEASED") {
    unreleased = true
  } else if (section.suffix.startsWith(" - ")) {
    const datedSuffix = section.suffix.slice(3)
    const titleSeparator = datedSuffix.indexOf(" - ")
    date = titleSeparator === -1 ? datedSuffix : datedSuffix.slice(0, titleSeparator)
    parseIsoDate(date, `${label} date`)
    if (titleSeparator !== -1) {
      title = datedSuffix.slice(titleSeparator + 3).trim()
      if (title.length === 0) {
        throw new BuildError(`${label}: release title must not be blank`)
      }
    }
  } else if (section.suffix.startsWith(" (") && section.suffix.endsWith(")")) {
    date = section.suffix.slice(2, -1)
    parseIsoDate(date, `${label} date`)
  } else if (section.suffix.length > 0) {
    throw new BuildError(`${label}: expected a date or UNRELEASED suffix`)
  }

  if (section.bracketed && !unreleased && date === null) {
    throw new BuildError(`${label}: released sections require a date`)
  }
  return { date, title, unreleased }
}

function githubAnchor(heading: string): string {
  let anchor = ""
  for (const character of heading.toLowerCase()) {
    if (
      (character >= "A" && character <= "Z") ||
      (character >= "a" && character <= "z") ||
      isAsciiDigit(character) ||
      character === "_" ||
      character === "-" ||
      character === " "
    ) {
      anchor += character === " " ? "-" : character
    }
  }
  return anchor
}

export function parseChangelog(
  product: Product,
  source: string,
  label = `${product.id} changelog`
): ProductChangelogEntry[] {
  const markdown = source.replaceAll("\r\n", "\n").replaceAll("\r", "\n")
  const sections = collectChangelogSections(markdown, label)
  const blobUrl =
    `https://github.com/${product.repository}/blob/${encodedRef(product.ref, `${label} ref`)}/` +
    encodedPath(product.changelogPath, `${label} path`)
  const entries: ProductChangelogEntry[] = []
  const versions = new Map<string, ProductChangelogEntry>()
  const anchors = new Map<string, number>()
  for (const [index, section] of sections.entries()) {
    const sectionLabel = `${label} section '${section.version}'`
    if (section.version !== section.version.trim()) {
      throw new BuildError(`${sectionLabel}: invalid version`)
    }

    const metadata = sectionMetadata(section, sectionLabel)
    const bodyStart = section.start + section.length
    const bodyEnd = index + 1 < sections.length ? sections[index + 1].start : markdown.length
    const description = markdown.slice(bodyStart, bodyEnd).trim()
    if (description.length === 0) {
      continue
    }

    const existing = versions.get(section.version)
    if (existing) {
      if (
        existing.date !== metadata.date ||
        existing.title !== metadata.title ||
        existing.unreleased !== metadata.unreleased
      ) {
        throw new BuildError(`${label}: duplicate version '${section.version}' has conflicting metadata`)
      }
      existing.description += `\n\n${description}`
      continue
    }

    const anchorBase = githubAnchor(section.heading)
    if (anchorBase.length === 0) {
      throw new BuildError(`${sectionLabel}: heading cannot form a source anchor`)
    }
    const anchorIndex = anchors.get(anchorBase) ?? 0
    anchors.set(anchorBase, anchorIndex + 1)
    const anchor = anchorIndex === 0 ? anchorBase : `${anchorBase}-${anchorIndex}`
    const entry: ProductChangelogEntry = {
      id: `${product.id}:${section.version}`,
      category: "release",
      date: metadata.date,
      description,
      title: metadata.title,
      topic: product.topic,
      product: product.id,
      productName: product.name,
      repository: product.repository,
      version: section.version,
      sourceUrl: `${blobUrl}#${anchor}`,
      unreleased: metadata.unreleased,
    }
    entries.push(entry)
    versions.set(section.version, entry)
  }
  return entries
}

function validateReleaseUrl(value: unknown, repository: string, label: string): string {
  const url = requiredText(value, label)
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new BuildError(`${label}: invalid URL`)
  }
  const expectedPrefix = `/${repository}/releases/`.toLowerCase()
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "github.com" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    (parsed.port !== "" && parsed.port !== "443") ||
    !parsed.pathname.toLowerCase().startsWith(expectedPrefix)
  ) {
    throw new BuildError(`${label}: expected an HTTPS GitHub release URL for ${repository}`)
  }
  return url
}

export function parseReleases(product: Product, releases: unknown[]): ReleaseEntry[] {
  const label = `${product.id} releases`
  const entries: ReleaseEntry[] = []
  const tags = new Set<string>()
  for (const [index, release] of releases.entries()) {
    const itemLabel = `${label} item ${index + 1}`
    if (!isObject(release)) {
      throw new BuildError(`${itemLabel}: expected an object`)
    }
    const draft = release.draft
    if (typeof draft !== "boolean") {
      throw new BuildError(`${itemLabel} draft: expected a boolean`)
    }
    if (draft) {
      continue
    }

    const tag = requiredText(release.tag_name, `${itemLabel} tag_name`)
    if (tags.has(tag)) {
      throw new BuildError(`${label}: duplicate tag '${tag}'`)
    }
    tags.add(tag)

    const publishedAt = release.published_at as string
    parseTimestamp(publishedAt, `${itemLabel} published_at`)
    const url = validateReleaseUrl(release.html_url, product.repository, `${itemLabel} html_url`)
    const prerelease = release.prerelease
    if (typeof prerelease !== "boolean") {
      throw new BuildError(`${itemLabel} prerelease: expected a boolean`)
    }
    const releaseName = release.name
    let name: string
    if (releaseName === null || releaseName === undefined || releaseName === "") {
      name = tag
    } else if (typeof releaseName === "string") {
      name = releaseName
    } else {
      throw new BuildError(`${itemLabel} name: expected a string or null`)
    }
    const releaseBody = release.body
    let body: string
    if (releaseBody === null || releaseBody === undefined) {
      body = ""
    } else if (typeof releaseBody === "string") {
      body = releaseBody
    } else {
      throw new BuildError(`${itemLabel} body: expected Markdown text or null`)
    }

    entries.push({
      id: `${product.id}:${tag}`,
      product: product.id,
      productName: product.name,
      repository: product.repository,
      tagName: tag,
      name,
      publishedAt,
      url,
      prerelease,
      body,
    })
  }
  return entries
}

function ensureUniqueIds(entries: ReadonlyArray<{ id: string }>, label: string): void {
  const seen = new Set<string>()
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      throw new BuildError(`${label}: duplicate qualified id '${entry.id}'`)
    }
    seen.add(entry.id)
  }
}

function compareText(left: string, right: string): number {
  let leftIndex = 0
  let rightIndex = 0
  while (leftIndex < left.length && rightIndex < right.length) {
    const leftPoint = left.codePointAt(leftIndex) ?? 0
    const rightPoint = right.codePointAt(rightIndex) ?? 0
    if (leftPoint !== rightPoint) {
      return leftPoint < rightPoint ? -1 : 1
    }
    leftIndex += leftPoint > 0xffff ? 2 : 1
    rightIndex += rightPoint > 0xffff ? 2 : 1
  }
  return leftIndex === left.length ? (rightIndex === right.length ? 0 : -1) : 1
}

export type SourceFailure = { product: string; message: string }
export type BuildResult = { outputs: Outputs; failures: SourceFailure[] }

type ProductEntries = {
  changelog: ProductChangelogEntry[]
  releases: ReleaseEntry[]
}

async function collectProduct(product: Product, options: RuntimeOptions = {}): Promise<ProductEntries> {
  if (product.visibility === "internal" && sourceToken(product, options) === undefined) {
    throw new BuildError(`${product.id} repository: ${SOURCE_TOKEN_ENV.internal} is not set`)
  }
  await assertRepositoryVisibility(product, `${product.id} repository`, options)
  const changelog = await loadChangelog(product, `${product.id} changelog`, true, options)
  const changelogEntries = changelog === null ? [] : parseChangelog(product, changelog)
  // Releases are fetched only after the changelog parses, so a product is
  // collected completely or not at all.
  const releases = parseReleases(product, await loadReleases(product, options))
  return { changelog: changelogEntries, releases }
}

async function readPublishedJson(path: string, label: string): Promise<unknown> {
  let content: Uint8Array
  try {
    content = await readFile(path)
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return null
    }
    throw new BuildError(`${label}: ${errorMessage(error)}`)
  }
  return parseJson(decodeUtf8(content, label), label)
}

// The currently published entries for a product, from the checked-in feeds.
// A product that cannot be collected keeps these, so a transient or access
// failure does not unpublish it from the bot pull request.
async function loadPublishedEntries(root: string): Promise<(productId: string) => ProductEntries> {
  const changelog = await readPublishedJson(
    resolve(root, "public/product-changelogs.json"),
    "public/product-changelogs.json"
  )
  const releases = await readPublishedJson(resolve(root, "public/release-notes.json"), "public/release-notes.json")
  const changelogData = changelog ?? []
  if (!Array.isArray(changelogData)) {
    throw new BuildError("public/product-changelogs.json: expected a JSON array")
  }
  const releaseData = releases ?? []
  if (!Array.isArray(releaseData)) {
    throw new BuildError("public/release-notes.json: expected a JSON array")
  }
  const forProduct = (entries: unknown[], productId: string): unknown[] =>
    entries.filter((entry) => isObject(entry) && entry.product === productId)
  return (productId) => ({
    changelog: forProduct(changelogData, productId) as ProductChangelogEntry[],
    releases: forProduct(releaseData, productId) as ReleaseEntry[],
  })
}

// Strict build: any source failure stops the build. Used by --check and tests.
export async function buildOutputs(options: RuntimeOptions = {}): Promise<Outputs> {
  return (await assembleOutputs(options, false)).outputs
}

// Tolerant build: a product that cannot be collected (no access, network or
// HTTP error, malformed changelog or releases) is reported and keeps its
// previously published entries, while every other product is refreshed.
export async function buildAvailableOutputs(options: RuntimeOptions = {}): Promise<BuildResult> {
  return assembleOutputs(options, true)
}

async function assembleOutputs(options: RuntimeOptions, tolerateSourceFailures: boolean): Promise<BuildResult> {
  const root = options.root ?? REPOSITORY_ROOT
  const manifest = await loadManifest(options)
  if (!tolerateSourceFailures) {
    assertSourceTokens(manifest, options)
  }
  const productChangelogEntries: ProductChangelogEntry[] = []
  const releaseEntries: ReleaseEntry[] = []
  const failures: SourceFailure[] = []
  let published: ((productId: string) => ProductEntries) | undefined
  for (const product of manifest.products) {
    let entries: ProductEntries
    try {
      entries = await collectProduct(product, options)
    } catch (error) {
      if (!tolerateSourceFailures || !(error instanceof BuildError)) {
        throw error
      }
      failures.push({ product: product.id, message: error.message })
      published ??= await loadPublishedEntries(root)
      entries = published(product.id)
    }
    productChangelogEntries.push(...entries.changelog)
    releaseEntries.push(...entries.releases)
  }

  ensureUniqueIds(productChangelogEntries, "product changelog")
  ensureUniqueIds(releaseEntries, "release notes")
  const changelogEntries = productChangelogEntries
  changelogEntries.sort((left, right) => {
    if (left.unreleased !== right.unreleased) {
      return left.unreleased ? -1 : 1
    }
    if (left.unreleased && right.unreleased) {
      return compareText(left.product, right.product) || compareText(left.version, right.version)
    }
    if (left.date === null || right.date === null) {
      if (left.date !== right.date) {
        return left.date === null ? 1 : -1
      }
      // Stable sorting preserves source order for undated versions within a product.
      return compareText(left.product, right.product)
    }

    return (
      compareText(right.date, left.date) ||
      compareText(left.product, right.product) ||
      compareText(left.version, right.version)
    )
  })
  releaseEntries.sort((left, right) => {
    const leftTimestamp = parseTimestamp(left.publishedAt, left.id)
    const rightTimestamp = parseTimestamp(right.publishedAt, right.id)
    if (leftTimestamp !== rightTimestamp) {
      return leftTimestamp > rightTimestamp ? -1 : 1
    }
    return compareText(left.product, right.product) || compareText(left.tagName, right.tagName)
  })
  return {
    outputs: {
      "product-changelogs.json": changelogEntries,
      "release-notes.json": releaseEntries,
    },
    failures,
  }
}

export function renderOutputs(outputs: Outputs): RenderedOutputs {
  return {
    "product-changelogs.json": `${JSON.stringify(outputs["product-changelogs.json"], null, 2)}\n`,
    "release-notes.json": `${JSON.stringify(outputs["release-notes.json"], null, 2)}\n`,
  }
}

async function checkOutputs(rendered: RenderedOutputs, options: RuntimeOptions = {}): Promise<void> {
  const publicDir = resolve(options.root ?? REPOSITORY_ROOT, "public")
  const failures: string[] = []
  for (const [name, expected] of Object.entries(rendered) as Array<[OutputName, string]>) {
    const path = resolve(publicDir, name)
    let actual: string
    try {
      actual = decodeUtf8(await readFile(path), name)
    } catch (error) {
      failures.push(`${errorCode(error) === "ENOENT" ? "missing" : "unreadable"} public/${name}`)
      continue
    }
    if (actual !== expected) {
      failures.push(`stale public/${name}`)
    }
  }
  if (failures.length > 0) {
    throw new BuildError(`--check failed: ${failures.join("; ")}`)
  }
}

async function writeOutputs(rendered: RenderedOutputs, options: RuntimeOptions = {}): Promise<void> {
  const publicDir = resolve(options.root ?? REPOSITORY_ROOT, "public")
  const staged: Array<{ temporaryPath: string; destination: string }> = []
  try {
    await mkdir(publicDir, { recursive: true })
    for (const [name, content] of Object.entries(rendered) as Array<[OutputName, string]>) {
      const temporaryPath = resolve(publicDir, `.${name}.${process.pid}.${randomUUID()}`)
      const destination = resolve(publicDir, name)
      const handle = await open(temporaryPath, "wx", 0o600)
      staged.push({ temporaryPath, destination })
      try {
        await handle.writeFile(content, { encoding: "utf8" })
        await handle.sync()
        await handle.chmod(0o644)
      } finally {
        await handle.close()
      }
    }
    for (const { temporaryPath, destination } of staged) {
      await rename(temporaryPath, destination)
    }
  } catch (error) {
    throw new BuildError(`outputs: ${errorMessage(error)}`)
  } finally {
    await Promise.all(
      staged.map(async ({ temporaryPath }) => {
        try {
          await unlink(temporaryPath)
        } catch (error) {
          if (errorCode(error) !== "ENOENT") {
            throw error
          }
        }
      })
    )
  }
}

type CliArguments =
  { mode: "aggregate"; check: boolean } | { mode: "validate-changelog"; path: string; productId: string }

function parseArguments(argv: string[]): CliArguments {
  if (argv.length === 0) {
    return { mode: "aggregate", check: false }
  }
  if (argv.length === 1 && argv[0] === "--check") {
    return { mode: "aggregate", check: true }
  }
  if (argv.length === 3 && argv[0] === "--validate-changelog") {
    return {
      mode: "validate-changelog",
      path: requiredText(argv[1], "--validate-changelog path"),
      productId: validateProductId(argv[2], "--validate-changelog product-id"),
    }
  }
  throw new BuildError("arguments: expected no arguments, '--check', or '--validate-changelog <path> <product-id>'")
}

// Escapes data for a GitHub Actions workflow command.
function workflowCommandData(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")
}

async function reportSourceFailures(
  failures: SourceFailure[],
  env: Record<string, string | undefined> = process.env
): Promise<void> {
  for (const failure of failures) {
    const message = `${failure.product} not refreshed; keeping its previously published entries. ${failure.message}`
    if (env.GITHUB_ACTIONS === "true") {
      console.log(`::warning title=Changelog source skipped::${workflowCommandData(message)}`)
    } else {
      console.warn(`warning: ${message}`)
    }
  }
  if (env.GITHUB_OUTPUT) {
    // Product IDs are validated as lowercase kebab-case, so this is one line.
    await appendFile(env.GITHUB_OUTPUT, `skipped-products=${failures.map((failure) => failure.product).join(", ")}\n`)
  }
}

// Returns the products that were skipped. Only a normal aggregate run skips
// products; --check stays strict because it cannot prove a skipped source fresh.
export async function run(argv: string[], options: RuntimeOptions = {}): Promise<SourceFailure[]> {
  const args = parseArguments(argv)
  if (args.mode === "validate-changelog") {
    const label = `${args.productId} changelog (${args.path})`
    const product: Product = {
      id: args.productId,
      name: args.productId,
      repository: "smartcontractkit/documentation",
      ref: "main",
      changelogPath: "CHANGELOG.md",
      topic: args.productId,
      since: "1970-01-01",
      visibility: "public",
    }
    parseChangelog(product, await readText(resolve(process.cwd(), args.path), label), label)
    return []
  }

  if (args.check) {
    await checkOutputs(renderOutputs(await buildOutputs(options)), options)
    return []
  }
  const { outputs, failures } = await buildAvailableOutputs(options)
  await writeOutputs(renderOutputs(outputs), options)
  return failures
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await reportSourceFailures(await run(process.argv.slice(2)))
  } catch (error) {
    console.error(`error: ${error instanceof BuildError ? error.message : errorMessage(error)}`)
    process.exitCode = 1
  }
}
