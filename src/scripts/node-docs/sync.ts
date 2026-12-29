#!/usr/bin/env node
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { format, resolveConfig } from "prettier"
import { transformGeneratedMarkdown, type GeneratedDocumentKind } from "./transform.js"

export type GitHubRelease = {
  tag_name: string
  name: string | null
  body: string | null
  html_url: string
  published_at: string | null
  draft: boolean
  prerelease: boolean
}

export type SyncState = {
  lastProcessedRelease: string
}

type CliArgs = {
  tag?: string
  dryRun: boolean
}

const ROOT = process.cwd()
export const SOURCE_REPOSITORY = "smartcontractkit/chainlink"
export const SOURCE_PATHS: Readonly<Record<GeneratedDocumentKind, string>> = Object.freeze({
  config: "docs/CONFIG.md",
  secrets: "docs/SECRETS.md",
})
const CONTENT_DIR = path.resolve(ROOT, "src/content/chainlink-nodes")
const PATHS = {
  state: path.resolve(ROOT, "src/scripts/node-docs/state.json"),
  report: path.resolve(ROOT, "temp/node-docs-sync-report.md"),
}
const GENERATED_PAGES: Readonly<Record<GeneratedDocumentKind, string>> = {
  config: path.resolve(CONTENT_DIR, "v1/node-config.mdx"),
  secrets: path.resolve(CONTENT_DIR, "v1/secrets-config.mdx"),
}
const MAX_REPORTED_LINES = 20

const RELEASE_TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/
const RELEASE_DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/
const RELEASES_PER_PAGE = 100
const MAX_RELEASE_PAGES = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function assertExactKeys(value: Record<string, unknown>, expectedKeys: string[], label: string): void {
  const actual = Object.keys(value).sort()
  const expected = [...expectedKeys].sort()
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new Error(`${label} has unexpected keys: ${actual.join(", ")}`)
  }
}

export function parseSyncState(value: unknown): SyncState {
  if (!isRecord(value)) throw new Error("state.json must contain an object")
  assertExactKeys(value, ["lastProcessedRelease"], "state.json")

  if (typeof value.lastProcessedRelease !== "string") {
    throw new Error("state.json lastProcessedRelease must be a string")
  }
  parseVersion(value.lastProcessedRelease)

  return { lastProcessedRelease: value.lastProcessedRelease }
}

export function parseVersion(tag: string): [number, number, number] {
  const match = tag.match(RELEASE_TAG_PATTERN)
  if (!match) throw new Error(`Unsupported release tag: ${tag}`)
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function compareVersions(left: string, right: string): number {
  const leftParts = parseVersion(left)
  const rightParts = parseVersion(right)
  for (let index = 0; index < leftParts.length; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index]
  }
  return 0
}

function parseGitHubRelease(value: unknown): GitHubRelease {
  if (!isRecord(value)) throw new Error("GitHub returned a malformed release")
  const tagName = value.tag_name
  const name = value.name
  const body = value.body
  const htmlUrl = value.html_url
  const publishedAt = value.published_at
  const draft = value.draft
  const prerelease = value.prerelease
  if (
    typeof tagName !== "string" ||
    (typeof name !== "string" && name !== null) ||
    (typeof body !== "string" && body !== null) ||
    typeof htmlUrl !== "string" ||
    (typeof publishedAt !== "string" && publishedAt !== null) ||
    typeof draft !== "boolean" ||
    typeof prerelease !== "boolean"
  ) {
    throw new Error("GitHub returned a release with invalid fields")
  }
  return {
    tag_name: tagName,
    name,
    body,
    html_url: htmlUrl,
    published_at: publishedAt,
    draft,
    prerelease,
  }
}

export function releaseMetadata(release: GitHubRelease): { tag: string; date: string; url: string } {
  parseVersion(release.tag_name)
  if (!release.published_at) throw new Error(`Release ${release.tag_name} has no publication date`)
  const dateMatch = release.published_at.match(RELEASE_DATE_PATTERN)
  if (!dateMatch || Number.isNaN(Date.parse(release.published_at))) {
    throw new Error(`Release ${release.tag_name} has an invalid publication date`)
  }

  const expectedUrl = `https://github.com/${SOURCE_REPOSITORY}/releases/tag/${release.tag_name}`
  if (release.html_url !== expectedUrl) {
    throw new Error(`Unexpected release URL for ${release.tag_name}: ${release.html_url}`)
  }

  return { tag: release.tag_name, date: dateMatch[1], url: expectedUrl }
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { dryRun: false }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === "--tag") {
      args.tag = argv[index + 1]
      index += 1
    } else if (argument === "--dry-run") {
      args.dryRun = true
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }
  if (args.tag) parseVersion(args.tag)
  return args
}

async function githubRequest<T>(apiPath: string): Promise<T> {
  const url = new URL(apiPath, "https://api.github.com")
  if (url.origin !== "https://api.github.com" || !url.pathname.startsWith(`/repos/${SOURCE_REPOSITORY}/`)) {
    throw new Error(`Refusing unexpected GitHub API URL: ${url.toString()}`)
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "smartcontractkit-documentation-node-docs-sync",
    "X-GitHub-Api-Version": "2022-11-28",
  }
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`

  const response = await fetch(url, { headers })
  if (!response.ok) {
    const details = await response.text()
    throw new Error(`GitHub API request failed (${response.status}) for ${apiPath}: ${details.slice(0, 500)}`)
  }
  return (await response.json()) as T
}

async function listReleases(currentTag: string): Promise<GitHubRelease[]> {
  const releases: GitHubRelease[] = []
  let foundCurrent = false

  for (let page = 1; page <= MAX_RELEASE_PAGES; page += 1) {
    const response = await githubRequest<unknown>(
      `/repos/${SOURCE_REPOSITORY}/releases?per_page=${RELEASES_PER_PAGE}&page=${page}`
    )
    if (!Array.isArray(response)) throw new Error("GitHub returned a malformed release list")
    const batch = response.map(parseGitHubRelease)
    releases.push(...batch)
    foundCurrent ||= batch.some((release) => release.tag_name === currentTag)
    if (foundCurrent || batch.length < RELEASES_PER_PAGE) break
  }

  if (!foundCurrent) {
    throw new Error(
      `The last processed release ${currentTag} was not found after ${MAX_RELEASE_PAGES} GitHub API pages`
    )
  }
  return releases
}

async function fetchSource(kind: GeneratedDocumentKind, tag: string): Promise<string> {
  const sourcePath = SOURCE_PATHS[kind]
  const encodedPath = sourcePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
  const response = await githubRequest<unknown>(
    `/repos/${SOURCE_REPOSITORY}/contents/${encodedPath}?ref=${encodeURIComponent(tag)}`
  )
  if (
    !isRecord(response) ||
    response.type !== "file" ||
    response.path !== sourcePath ||
    response.encoding !== "base64" ||
    typeof response.content !== "string"
  ) {
    throw new Error(`Unexpected GitHub content response for ${sourcePath} at ${tag}`)
  }
  return Buffer.from(response.content.replace(/\n/g, ""), "base64").toString("utf8")
}

async function prettierFormat(content: string, filePath: string): Promise<string> {
  const config = (await resolveConfig(filePath)) ?? {}
  return format(content, { ...config, filepath: filePath })
}

async function generatePage(kind: GeneratedDocumentKind, tag: string): Promise<string> {
  const source = await fetchSource(kind, tag)
  return prettierFormat(transformGeneratedMarkdown(source, kind, tag).content, GENERATED_PAGES[kind])
}

async function listContentPages(): Promise<string[]> {
  const entries = await fs.readdir(CONTENT_DIR, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".mdx"))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

function isAllowedOutput(resolvedPath: string): boolean {
  return (
    resolvedPath === PATHS.state ||
    (resolvedPath.startsWith(`${CONTENT_DIR}${path.sep}`) && resolvedPath.endsWith(".mdx"))
  )
}

async function stageFile(filePath: string, content: string, dryRun: boolean, changedPaths: string[]): Promise<void> {
  const resolvedPath = path.resolve(filePath)
  if (!isAllowedOutput(resolvedPath)) {
    throw new Error(`Refusing to write outside the Node documentation allowlist: ${resolvedPath}`)
  }

  let current = ""
  try {
    current = await fs.readFile(resolvedPath, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  if (current === content) return
  changedPaths.push(path.relative(ROOT, resolvedPath))
  if (!dryRun) {
    await fs.mkdir(path.dirname(resolvedPath), { recursive: true })
    await fs.writeFile(resolvedPath, content, "utf8")
  }
}

/**
 * Moves references to the previously documented release to the target release. Any other version, such as the
 * legacy 1.x image in the TOML migration guide, is a deliberate pin: it is left alone and returned for the report.
 */
export function updateNodeVersion(
  content: string,
  currentTag: string,
  targetTag: string
): { content: string; imageReferences: number; pinnedVersions: string[] } {
  const currentVersion = currentTag.slice(1)
  const targetVersion = targetTag.slice(1)
  const pinnedVersions = new Set<string>()
  let imageReferences = 0

  const updated = content
    .replace(/smartcontract\/chainlink:(\d+\.\d+\.\d+)(?![\w.-])/g, (reference, version: string) => {
      if (version !== currentVersion && version !== targetVersion) {
        pinnedVersions.add(version)
        return reference
      }
      imageReferences += 1
      return `smartcontract/chainlink:${targetVersion}`
    })
    .replace(/\b([Vv]ersion )(\d+\.\d+\.\d+)\b/g, (reference, label: string, version: string) =>
      version === currentVersion ? `${label}${targetVersion}` : reference
    )

  return { content: updated, imageReferences, pinnedVersions: [...pinnedVersions] }
}

/** Meaningful lines of the published page that are absent from the generated page. */
function findExtraLines(published: string, generated: string): string[] {
  const remaining = new Map<string, number>()
  for (const line of generated.split("\n")) remaining.set(line, (remaining.get(line) ?? 0) + 1)

  return published.split("\n").filter((line) => {
    const count = remaining.get(line) ?? 0
    if (count > 0) remaining.set(line, count - 1)
    return count === 0 && !/^\s*(`{3,}\w*)?\s*$/.test(line)
  })
}

function manualReviewTags(releases: GitHubRelease[]): string[] {
  const signal = /\b(breaking|deprecat(?:e|ed|ion)|remov(?:e|ed|al)|postgres|database|migration|security)\b/i
  return releases.filter((release) => signal.test(release.body ?? "")).map((release) => releaseMetadata(release).tag)
}

/** Lines that the sync did not generate for the documented release and that the regenerated page would lose. */
export function findOverwrittenEdits(published: string, baseline: string, target: string): string[] {
  const lost = new Set(findExtraLines(published, target))
  return findExtraLines(published, baseline).filter((line) => lost.has(line))
}

type ManualEdit = { file: string; lines: string[] }

export function buildManualEditsSection(manualEdits: ManualEdit[], currentTag: string): string {
  if (manualEdits.length === 0) return "None detected."

  return manualEdits
    .map(({ file, lines }) => {
      const shown = lines.slice(0, MAX_REPORTED_LINES)
      // A fence longer than any run of backticks in the page content cannot be closed by that content.
      const longestRun = Math.max(0, ...shown.flatMap((line) => (line.match(/`+/g) ?? []).map((run) => run.length)))
      const fence = "`".repeat(Math.max(3, longestRun + 1))
      const hidden = lines.length - shown.length
      return [
        `**\`${file}\`** has ${lines.length} line(s) that this pull request removes and that the sync did not generate for ${currentTag}. They come from a manual edit or from a change to the sync itself:`,
        "",
        `${fence}text`,
        ...shown,
        fence,
        ...(hidden > 0 ? ["", `…and ${hidden} more line(s).`] : []),
      ].join("\n")
    })
    .join("\n\n")
}

function buildReport(options: {
  currentTag: string
  targetTag: string
  releases: GitHubRelease[]
  changedPaths: string[]
  manualEdits: ManualEdit[]
  pinnedReferences: string[]
  dryRun: boolean
}): string {
  const { currentTag, targetTag, releases, changedPaths, manualEdits, pinnedReferences, dryRun } = options
  const releaseLines = releases.length
    ? releases
        .map((release) => {
          const metadata = releaseMetadata(release)
          return `- [${metadata.tag}](${metadata.url}) — ${metadata.date}`
        })
        .join("\n")
    : "- No new stable releases"
  const changedLines = changedPaths.length ? changedPaths.map((file) => `- \`${file}\``).join("\n") : "- None"
  const pinnedLines = pinnedReferences.length ? pinnedReferences.map((entry) => `- ${entry}`).join("\n") : "- None"
  const reviewTags = manualReviewTags(releases)
  const reviewSignal = reviewTags.length
    ? `Release-note keywords requiring closer review were detected in: ${reviewTags.join(", ")}.`
    : "No breaking-change keywords were detected automatically. Manual review is still required."

  return `## Automated Chainlink Node documentation sync

Syncs the documentation from **${currentTag}** through **${targetTag}** using release-tagged sources from \`smartcontractkit/chainlink\`.

> [!IMPORTANT]
> CI does not start by itself on this pull request. Click **Approve workflows to run** at the bottom of the page, and again after each automated update.

### Releases included

${releaseLines}

### Files changed by the sync script

${changedLines}

### Manual edits overwritten

${buildManualEditsSection(manualEdits, currentTag)}

To keep a manual change on a generated page, add it to \`src/scripts/node-docs/overrides.ts\`.

### Docker image versions left unchanged

${pinnedLines}

### Required human review

- [ ] Approve the workflow runs, then confirm all required CI checks pass.
- [ ] Review every linked release note for changes to hand-written pages such as job types, tasks, requirements, and operational guides.
- [ ] Review removed, renamed, deprecated, and newly added configuration fields.
- [ ] Review the manual edits listed above.
- [ ] Preview the Node Config and Secrets Config pages.

${reviewSignal}

Release announcements on /changelog are published separately by \`update-product-changelogs.yml\`.

This workflow never merges the pull request automatically.${dryRun ? " This report was generated in dry-run mode." : ""}
`
}

async function writeGitHubOutputs(values: Record<string, string | boolean | number>): Promise<void> {
  if (!process.env.GITHUB_OUTPUT) return
  const output = Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("\n")
  await fs.appendFile(process.env.GITHUB_OUTPUT, `${output}\n`, "utf8")
}

export async function runSync(args: CliArgs): Promise<void> {
  const state = parseSyncState(JSON.parse(await fs.readFile(PATHS.state, "utf8")))

  const allReleases = await listReleases(state.lastProcessedRelease)
  const stableReleases = allReleases.filter(
    (release) => !release.draft && !release.prerelease && RELEASE_TAG_PATTERN.test(release.tag_name)
  )
  if (stableReleases.length === 0) throw new Error("GitHub returned no stable semantic releases")

  const latestTag = stableReleases.reduce(
    (latest, release) => (compareVersions(release.tag_name, latest) > 0 ? release.tag_name : latest),
    stableReleases[0].tag_name
  )
  const targetTag = args.tag ?? latestTag
  if (!stableReleases.some((release) => release.tag_name === targetTag))
    throw new Error(`Target release ${targetTag} was not found or is not a stable release`)
  if (compareVersions(targetTag, state.lastProcessedRelease) < 0) {
    throw new Error(`Target ${targetTag} is older than the last processed release ${state.lastProcessedRelease}`)
  }

  const includedReleases = stableReleases
    .filter(
      (release) =>
        compareVersions(release.tag_name, state.lastProcessedRelease) > 0 &&
        compareVersions(release.tag_name, targetTag) <= 0
    )
    .sort((left, right) => compareVersions(left.tag_name, right.tag_name))

  const changedPaths: string[] = []
  const manualEdits: ManualEdit[] = []

  // Always compare the pages with freshly generated output, so that manual edits and changes to the transform or
  // overrides are picked up even when the upstream sources did not change.
  for (const kind of ["config", "secrets"] as const) {
    const pagePath = GENERATED_PAGES[kind]
    const published = await fs.readFile(pagePath, "utf8")
    const target = await generatePage(kind, targetTag)
    const baseline =
      targetTag === state.lastProcessedRelease ? target : await generatePage(kind, state.lastProcessedRelease)

    const lines = findOverwrittenEdits(published, baseline, target)
    if (lines.length > 0) manualEdits.push({ file: path.relative(ROOT, pagePath), lines })
    await stageFile(pagePath, target, args.dryRun, changedPaths)
  }

  const generatedPaths = new Set(Object.values(GENERATED_PAGES))
  const pinnedReferences: string[] = []
  let imageReferences = 0
  for (const pagePath of await listContentPages()) {
    if (generatedPaths.has(pagePath)) continue
    const page = await fs.readFile(pagePath, "utf8")
    const updated = updateNodeVersion(page, state.lastProcessedRelease, targetTag)
    imageReferences += updated.imageReferences
    if (updated.pinnedVersions.length > 0) {
      pinnedReferences.push(`\`${path.relative(ROOT, pagePath)}\`: ${updated.pinnedVersions.join(", ")}`)
    }
    await stageFile(pagePath, updated.content, args.dryRun, changedPaths)
  }
  if (imageReferences === 0) throw new Error("No Chainlink Docker image reference to the documented release was found")

  const nextState: SyncState = { lastProcessedRelease: targetTag }
  const formattedState = await prettierFormat(`${JSON.stringify(nextState, null, 2)}\n`, PATHS.state)
  await stageFile(PATHS.state, formattedState, args.dryRun, changedPaths)

  const report = buildReport({
    currentTag: state.lastProcessedRelease,
    targetTag,
    releases: includedReleases,
    changedPaths,
    manualEdits,
    pinnedReferences,
    dryRun: args.dryRun,
  })
  await fs.mkdir(path.dirname(PATHS.report), { recursive: true })
  await fs.writeFile(PATHS.report, report, "utf8")

  await writeGitHubOutputs({
    changed: changedPaths.length > 0,
    target_tag: targetTag,
    report_path: path.relative(ROOT, PATHS.report),
  })

  console.log(`[node-docs] Current release: ${state.lastProcessedRelease}`)
  console.log(`[node-docs] Target release: ${targetTag}`)
  console.log(`[node-docs] Docker image references: ${imageReferences}`)
  console.log(`[node-docs] Pages with overwritten edits: ${manualEdits.length}`)
  console.log(`[node-docs] Changed files: ${changedPaths.length ? changedPaths.join(", ") : "none"}`)
  if (args.dryRun) console.log("[node-docs] Dry run: no repository files were written")
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSync(parseArgs(process.argv.slice(2))).catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
