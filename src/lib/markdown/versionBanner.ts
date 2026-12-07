import fs from "node:fs"
import path from "node:path"
import type { Collection } from "~/content.config.ts"
import {
  detectApiReference,
  getProductVersionConfig,
  validateVersion,
} from "../../components/VersionSelector/utils/versions.js"

/**
 * The markdown counterpart of the API version banner that DocsLayout renders through
 * VersionSelector on versioned API reference pages, for example:
 *
 *   > **API Version:** v0.2.4
 *   > Not using latest version (v0.3.1). Latest: [v0.3.1](/chainlink-local/api-reference/v0.3.1/link-token).
 *
 * Without it, an agent reading an old version's markdown has no signal that a newer API exists.
 * Mirrors the same path detection, so pages that get no banner in HTML get none here.
 */
export function apiVersionBannerLines(pagePath: string): string[] {
  const currentPath = `/${pagePath.replace(/^\/+/, "")}`
  const { isApiReference, product, isVersioned } = detectApiReference(currentPath)
  if (!isApiReference || !product || !isVersioned) return []

  const standardMatch = currentPath.match(new RegExp(`/${product}/api-reference/(v[^/]+)`))
  const extendedMatch = currentPath.match(new RegExp(`/${product}/api-reference/(evm|svm|aptos|ton)/(v[^/]+)`))
  const vmType = extendedMatch?.[1]
  const config = getProductVersionConfig(product as Collection, vmType)
  if (!config) return []

  const pathVersion = extendedMatch?.[2] || standardMatch?.[1] || config.LATEST
  const version = validateVersion(pathVersion, config.ALL)
  if (version === config.LATEST) return [`> **API Version:** ${version} (latest)`, ""]

  const basePath = vmType ? `/${product}/api-reference/${vmType}` : `/${product}/api-reference`
  const latestIndex = `${basePath}/${config.LATEST}`
  const samePageInLatest = currentPath.replace(`${basePath}/${pathVersion}`, latestIndex)
  const latestUrl = contentExists(samePageInLatest) ? samePageInLatest : latestIndex
  return [
    `> **API Version:** ${version}`,
    `> Not using latest version (${config.LATEST}). Latest: [${config.LATEST}](${latestUrl}).`,
    "",
  ]
}

function contentExists(urlPath: string): boolean {
  const base = path.resolve("src/content", urlPath.replace(/^\/+/, ""))
  return [`${base}.mdx`, `${base}.md`, path.join(base, "index.mdx"), path.join(base, "index.md")].some((candidate) =>
    fs.existsSync(candidate)
  )
}
