import { describe, expect, it } from "@jest/globals"
import { existsSync, readFileSync, readdirSync } from "fs"
import { join, relative } from "path"
import { getBundledChangelogItems } from "~/components/ChangelogSnippet/changelogJson.js"
import { toContentEntryId } from "~/lib/ccip/contentPathMapping.js"
import { MARKDOWN_REDIRECTS } from "~/lib/markdown/buildMarkdownArtifact.js"
import { MARKDOWN_REDIRECT_TARGETS } from "~/scripts/check-markdown-fidelity.js"
import { REDIRECTS } from "./redirects.js"

const ROOT = process.cwd()

const normalize = (path: string) => `/${path.replace(/^\/+/, "").replace(/\/+$/, "")}`
const isCcip = (path: string) => path === "/ccip" || path.startsWith("/ccip/")

const entries = Object.entries(REDIRECTS)
const sources = new Set(entries.map(([source]) => source))

/** CCIP Tools are served by a separate app: these absolute URLs, with their trailing slash, are canonical. */
const CCIP_TOOLS_PAGES = ["", "api/", "sdk/", "cli/"].map((page) => `https://docs.chain.link/ccip/tools/${page}`)

/** True for an absolute URL on the docs site itself. A prefix check would also accept https://docs.chain.link.example.com. */
const isDocsUrl = (destination: string) =>
  URL.canParse(destination) && new URL(destination).origin === "https://docs.chain.link"

/**
 * Section entry points that pages link to on purpose: the header navigation (whose hrefs also tell which section a
 * page belongs to), the menu's "View all resources", and the CCIP Directory. Each has a static folder holding its
 * subpages, so links to it pass linkcheck.
 */
const LINKED_ON_PURPOSE = new Set([
  "/ccip/directory",
  "/chainlink-platform",
  "/getting-started",
  "/quickstarts",
  "/resources",
])

/** vercel.json redirects, with their source turned into a regular expression (":name*", ":name+", ":name"). */
const vercelRedirects = (
  JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")).redirects as { source: string; destination: string }[]
).map((redirect) => ({
  ...redirect,
  pattern: new RegExp(
    `^${redirect.source
      .replace(/[\\.]/g, "\\$&")
      .replace(/\/:\w+\*/g, "(?:/.*)?")
      .replace(/\/:\w+\+/g, "/.+")
      .replace(/:\w+/g, "[^/]+")}$`
  ),
}))
const vercelRedirectFor = (path: string) => vercelRedirects.find(({ pattern }) => pattern.test(path))

/** Lowercased URL paths of every non-CCIP content file and page file, and of every changelog entry. */
const servedPaths = (() => {
  const paths = new Set<string>()
  const walk = (dir: string, base: string, exts: RegExp) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path, base, exts)
      else if (exts.test(entry.name) && !entry.name.includes("[")) {
        const url = normalize(
          relative(base, path)
            .replace(exts, "")
            .replace(/(^|\/)index$/, "")
        )
        if (!isCcip(url)) paths.add(url.toLowerCase())
      }
    }
  }
  walk(join(ROOT, "src/content"), join(ROOT, "src/content"), /\.mdx?$/)
  walk(join(ROOT, "src/pages"), join(ROOT, "src/pages"), /\.(astro|mdx?|ts)$/)
  // src/pages/changelog/[...id].astro serves one page per entry, at the entry's slug.
  for (const { slug } of getBundledChangelogItems()) paths.add(`/changelog/${slug}`.toLowerCase())
  return paths
})()

/** True when a CCIP content file is served at this URL path (CCIP content is versioned, see contentPathMapping). */
const isCcipContentPage = (path: string) => {
  const entryId = toContentEntryId(path.replace(/^\/ccip\/?/, ""))
  return ["", "/index"].some((suffix) =>
    [".mdx", ".md"].some((ext) => existsSync(join(ROOT, "src/content/ccip", `${entryId}${suffix}${ext}`)))
  )
}

describe("Site redirects", () => {
  it("uses normalized sources: leading slash, no trailing slash, no /index", () => {
    for (const source of sources) {
      expect(source).toBe(normalize(source))
      expect(source.endsWith("/index")).toBe(false)
      // A source with a non-ASCII character becomes a route that never matches the percent-encoded request path.
      expect(source).toMatch(/^[\x21-\x7e]+$/)
    }
  })

  it("lists each source once in redirects.ts (with duplicate keys, the last one wins silently)", () => {
    const keys = [
      ...readFileSync(join(ROOT, "src/config/redirects/redirects.ts"), "utf8").matchAll(/^\s*"(\/[^"]*)":/gm),
    ]
    const seen = new Set<string>()
    const duplicates = keys.map(([, key]) => key).filter((key) => seen.has(key) || !seen.add(key))
    expect(duplicates).toEqual([])
    expect(keys.length).toBe(sources.size)
  })

  it("has no redirect chains: no destination is a redirect source, here or in vercel.json", () => {
    const chained = entries
      .filter(([, destination]) => destination.startsWith("/"))
      .map(([source, destination]) => [source, normalize(destination.split(/[?#]/)[0])])
      .filter(([, destination]) => sources.has(destination) || vercelRedirectFor(destination))
    expect(chained).toEqual([])
  })

  it("does not shadow a real page: no source is a content or page file, case-insensitively", () => {
    const shadowing = [...sources].filter((source) =>
      isCcip(source) ? isCcipContentPage(source) : servedPaths.has(source.toLowerCase())
    )
    expect(shadowing).toEqual([])
  })

  it("uses site paths as destinations, except the canonical CCIP Tools URLs", () => {
    const absolute = entries.filter(
      ([, destination]) => isDocsUrl(destination) && !CCIP_TOOLS_PAGES.includes(destination)
    )
    expect(absolute).toEqual([])
    // A destination without a leading slash resolves against the source's folder.
    expect(entries.filter(([, destination]) => !/^(\/|https:\/\/)/.test(destination))).toEqual([])
  })

  it("points every site destination at a page that exists", () => {
    // Built from data, not from one source file.
    const DYNAMIC_DESTINATIONS = new Set(["/ccip/directory/mainnet", "/ccip/directory/testnet"])
    const hasSourceFile = (path: string) =>
      isCcip(path) ? isCcipContentPage(path) : servedPaths.has(path.toLowerCase())
    // A CRE page without language suffix is generated from its -ts and -go files.
    const isCreLanguagePage = (path: string) =>
      path.startsWith("/cre/") && hasSourceFile(`${path}-ts`) && hasSourceFile(`${path}-go`)

    const missing = entries
      .filter(([, destination]) => destination.startsWith("/"))
      .map(([, destination]) => normalize(destination.split(/[?#]/)[0]))
      .filter((path) => !DYNAMIC_DESTINATIONS.has(path) && !hasSourceFile(path) && !isCreLanguagePage(path))
    expect([...new Set(missing)]).toEqual([])
  })

  it("keeps the moved-page markdown tables in step with the 301s", () => {
    expect(MARKDOWN_REDIRECT_TARGETS).toEqual(MARKDOWN_REDIRECTS)
    const disagreeing = Object.entries(MARKDOWN_REDIRECTS).filter(
      ([source, destination]) => REDIRECTS[`/${source}`] !== `/${destination}`
    )
    expect(disagreeing).toEqual([])
  })

  it("keeps in vercel.json only patterns that fire: leading slash, a parameter, no source listed here", () => {
    // Without a leading slash, a vercel.json redirect never matches. Page-to-page redirects go in redirects.ts.
    expect(vercelRedirects.filter(({ source }) => !source.startsWith("/") || !source.includes(":"))).toEqual([])
    expect([...sources].filter((source) => vercelRedirectFor(source))).toEqual([])
  })

  it("has no internal links to a redirect source (they have no static file, so linkcheck fails)", () => {
    // Any key or attribute such as href="/x", link: "/x" or path={"/x"}, frontmatter whatsnext "Label": "/x", markdown
    // ](/x), absolute https://docs.chain.link/x (also bare, autolinked), sidebar url: "x" and landing ["Label", "x"],
    // slash optional in the last two. The landing label must be capitalized, so string arrays such as
    // ["evm", "solana"] are not taken for links.
    const linkPattern =
      /(?:(?:[\w-]+\s*[:=]\s*\{?["'`]|["'`]:\s*["'`]|\]\(|https:\/\/docs\.chain\.link)(\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)|\burl:\s*["'`]\/?([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)|\[\s*["'`][A-Z][^"'`]*["'`],\s*["'`]\/?([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)(?=\/?["'`]\s*\]))\/?(?=[#?"'`)\s\]\\]|$)/g
    // Generated files, tests, redirect tables and productContext.ts (CSS selectors, not links) are skipped, and so
    // are READMEs outside src/pages, which are not served. node-docs/overrides.ts holds the legacy links to replace in
    // the upstream node docs; the pages generated from it are still checked.
    const skip =
      /(llms[^/]*\.txt$|\.test\.tsx?$|\.snap$|\/config\/redirects\/|\/generated\/|\/productContext\.ts$|\/node-docs\/overrides\.ts$)/
    const isUnservedReadme = (path: string) =>
      /README\.md$/.test(path) && !relative(ROOT, path).startsWith("src/pages/")

    const files: string[] = []
    const walk = (dir: string, exts: RegExp) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) walk(path, exts)
        else if (exts.test(entry.name) && !skip.test(path) && !isUnservedReadme(path)) files.push(path)
      }
    }
    walk(join(ROOT, "src"), /\.(mdx?|astro|tsx?|json)$/)
    // Sample contracts are shown on pages and copied into readers' projects.
    walk(join(ROOT, "public/samples"), /\.sol$/)
    files.push(join(ROOT, "public/changelog.json"))

    const offenders: string[] = []
    for (const file of files) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, index) => {
          for (const match of line.matchAll(linkPattern)) {
            // A trailing "_" closes markdown emphasis around a bare URL.
            const path = normalize((match[1] ?? match[2] ?? match[3]).replace(/_+$/, ""))
            if (sources.has(path) && !LINKED_ON_PURPOSE.has(path)) {
              offenders.push(`${relative(ROOT, file)}:${index + 1} ${path} -> ${REDIRECTS[path]}`)
            }
          }
        })
    }
    expect(offenders).toEqual([])
  })
})
