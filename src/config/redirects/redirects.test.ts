import { describe, expect, it } from "@jest/globals"
import { existsSync, readFileSync, readdirSync } from "fs"
import { join, relative } from "path"
import { toContentEntryId } from "~/lib/ccip/contentPathMapping.js"
import { REDIRECTS } from "./redirects.js"

const ROOT = process.cwd()

const normalize = (path: string) => `/${path.replace(/^\/+/, "").replace(/\/+$/, "")}`
const isCcip = (path: string) => path === "/ccip" || path.startsWith("/ccip/")

const entries = Object.entries(REDIRECTS)
const sources = new Set(entries.map(([source]) => source))

/** CCIP Tools are served by a separate app: these absolute URLs, with their trailing slash, are canonical. */
const CCIP_TOOLS_PAGES = ["", "api/", "sdk/", "cli/"].map((page) => `https://docs.chain.link/ccip/tools/${page}`)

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
      .replace(/[.]/g, "\\.")
      .replace(/\/:\w+\*/g, "(?:/.*)?")
      .replace(/\/:\w+\+/g, "/.+")
      .replace(/:\w+/g, "[^/]+")}$`
  ),
}))
const vercelRedirectFor = (path: string) => vercelRedirects.find(({ pattern }) => pattern.test(path))

/** Lowercased URL paths of every non-CCIP content file and page file. */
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
      ([, destination]) => destination.startsWith("https://docs.chain.link") && !CCIP_TOOLS_PAGES.includes(destination)
    )
    expect(absolute).toEqual([])
  })

  it("keeps in vercel.json only patterns that fire: leading slash, a parameter, no source listed here", () => {
    // Without a leading slash, a vercel.json redirect never matches. Page-to-page redirects go in redirects.ts.
    expect(vercelRedirects.filter(({ source }) => !source.startsWith("/") || !source.includes(":"))).toEqual([])
    expect([...sources].filter((source) => vercelRedirectFor(source))).toEqual([])
  })

  it("has no internal links to a redirect source (they have no static file, so linkcheck fails)", () => {
    // href="/x", href: "/x", frontmatter whatsnext "Label": "/x", markdown ](/x), absolute https://docs.chain.link/x (also bare,
    // autolinked), sidebar url: "x" and landing ["Label", "x"], slash optional in the last two. The landing label
    // must be capitalized, so string arrays such as ["evm", "solana"] are not taken for links.
    const linkPattern =
      /(?:(?:href=\{?["'`]|\bhref:\s*["'`]|["'`]:\s*["'`]|\]\(|https:\/\/docs\.chain\.link)(\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)|\burl:\s*["'`]\/?([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)|\[\s*["'`][A-Z][^"'`]*["'`],\s*["'`]\/?([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)(?=\/?["'`]\s*\]))\/?(?=[#?"'`)\s\]\\]|$)/g
    // Generated files, tests, redirect tables, component READMEs (not served), and productContext.ts (CSS selectors,
    // not links) are skipped.
    const skip =
      /(llms[^/]*\.txt$|\.test\.tsx?$|\.snap$|\/config\/redirects\/|\/generated\/|README\.md$|\/productContext\.ts$)/
    const exts = /\.(mdx?|astro|tsx?|json)$/

    const files: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) walk(path)
        else if (exts.test(entry.name) && !skip.test(path)) files.push(path)
      }
    }
    walk(join(ROOT, "src"))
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
