import { describe, expect, it } from "@jest/globals"
import { existsSync, readFileSync } from "fs"
import { join } from "path"
import { toContentEntryId } from "~/lib/ccip/contentPathMapping.js"
import { ccipRedirects } from "./ccip.js"

const ROOT = process.cwd()

const normalize = (path: string) => `/${path.replace(/^\/+/, "").replace(/\/+$/, "")}`

const redirectsJsonSources: string[] = JSON.parse(
  readFileSync(join(ROOT, "src/features/redirects/redirects.json"), "utf8")
).redirects.map((r: { source: string }) => normalize(r.source))

const entries = Object.entries(ccipRedirects)
const sources = new Set(entries.map(([source]) => source))
const allSources = new Set([...sources, ...redirectsJsonSources])

/** True when a CCIP content file is served at this URL path. */
const isCcipContentPage = (path: string) => {
  const entryId = toContentEntryId(path.replace(/^\/ccip\/?/, ""))
  return ["", "/index"].some((suffix) =>
    [".mdx", ".md"].some((ext) => existsSync(join(ROOT, "src/content/ccip", `${entryId}${suffix}${ext}`)))
  )
}

describe("CCIP redirects", () => {
  it("uses normalized sources: leading slash, no trailing slash, no /index", () => {
    for (const source of sources) {
      expect(source).toBe(normalize(source))
      expect(source.endsWith("/index")).toBe(false)
    }
  })

  it("has no redirect chains: no destination is itself a redirect source", () => {
    const chained = entries
      .map(([source, { destination }]) => [source, normalize(destination.split(/[?#]/)[0])])
      .filter(([, destination]) => !destination.startsWith("/https:") && allSources.has(destination))
    expect(chained).toEqual([])
  })

  it("does not shadow a real page: no source is a CCIP content page", () => {
    const shadowing = [...sources].filter(isCcipContentPage)
    expect(shadowing).toEqual([])
  })

  it("keeps CCIP sources out of redirects.json (meta-refresh pages)", () => {
    const leftovers = redirectsJsonSources.filter((source) => source === "/ccip" || source.startsWith("/ccip/"))
    expect(leftovers).toEqual([])
  })

  it("sends CCIP Tools redirects to canonical landing pages", () => {
    for (const [, { destination }] of entries) {
      if (destination.startsWith("https://docs.chain.link/ccip/tools")) {
        expect(["", "api/", "sdk/", "cli/"].map((p) => `https://docs.chain.link/ccip/tools/${p}`)).toContain(
          destination
        )
      }
    }
  })
})
