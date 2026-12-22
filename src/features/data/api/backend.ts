import EleventyFetch from "@11ty/eleventy-fetch"
import { readFileSync } from "node:fs"
import path from "node:path"
import { ChainMetadata, mergeWithMVRFeeds } from "./index.ts"
import { Chain, POR_MVR_FEEDS_URL } from "../chains.ts"

// Read a file without a separate existence check, so the read is a single
// operation. Returns null for a missing path or a directory (e.g. `.git`).
function readFileOrNull(filePath: string): string | null {
  try {
    return readFileSync(filePath, "utf8")
  } catch {
    return null
  }
}

// Return the root of the primary checkout. A linked git worktree only has a `.git`
// file pointing at the primary checkout's git dir, so its `commondir` resolves back
// to the primary `.git` directory and therefore its parent directory.
function getPrimaryCheckoutRoot(): string {
  const cwd = process.cwd()
  const dotGitContents = readFileOrNull(path.join(cwd, ".git"))
  if (dotGitContents === null) return cwd

  const gitDirMatch = dotGitContents.match(/^gitdir:\s*(.+)$/m)
  if (!gitDirMatch) return cwd

  const gitDir = path.resolve(cwd, gitDirMatch[1].trim())
  const commonDirContents = readFileOrNull(path.join(gitDir, "commondir"))
  const commonDir = commonDirContents ? path.resolve(gitDir, commonDirContents.trim()) : gitDir

  return path.dirname(commonDir)
}

// Share the eleventy-fetch response cache with the primary checkout so a fresh
// worktree does not re-download every reference data directory feed on first render.
// Set DOCS_FETCH_CACHE_DIR to override.
const FETCH_CACHE_DIR = process.env.DOCS_FETCH_CACHE_DIR || path.join(getPrimaryCheckoutRoot(), ".cache")

export const getServerSideChainMetadata = async (
  chains: Chain[],
  skipCache = false
): Promise<Record<string, ChainMetadata>> => {
  const cache = {}

  for (const chain of chains) {
    const requests = chain.networks.map((nw) =>
      nw?.rddUrl
        ? EleventyFetch(nw?.rddUrl, {
            duration: skipCache ? "0s" : "1d",
            type: "json",
            directory: FETCH_CACHE_DIR,
          })
            .then((metadata) => ({
              ...nw,
              metadata: metadata.filter(
                (meta) => meta.docs?.hidden !== true && (meta.proxyAddress || meta.transmissionsAccount || meta.feedId)
              ),
            }))
            .catch((error) => {
              console.warn(`[getServerSideChainMetadata] Failed to fetch ${nw.rddUrl}: ${error?.message ?? error}`)
              return { ...nw, metadata: [] }
            })
        : undefined
    )
    const networks = await Promise.all(requests)

    cache[chain.page] = { ...chain, networks }
  }

  try {
    const mvrFeeds = await EleventyFetch(POR_MVR_FEEDS_URL, {
      duration: skipCache ? "0s" : "1d",
      type: "json",
      directory: FETCH_CACHE_DIR,
    })

    if (mvrFeeds && Array.isArray(mvrFeeds)) {
      return await mergeWithMVRFeeds(cache, POR_MVR_FEEDS_URL)
    }
  } catch (error) {
    console.error("Error fetching MVR feeds during server-side rendering:", error)
  }

  return cache
}
