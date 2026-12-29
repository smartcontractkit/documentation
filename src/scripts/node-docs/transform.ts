import { applyConfigOverrides, applySecretsOverrides, repairSecretsSource } from "./overrides.js"

export type GeneratedDocumentKind = "config" | "secrets"

export type TransformStats = {
  detailsBlocks: number
  warningBlocks: number
}

export type TransformResult = {
  content: string
  stats: TransformStats
}

const SOURCE_MARKERS: Record<GeneratedDocumentKind, string> = {
  config: "[//]: # (Documentation generated from docs/*.toml - DO NOT EDIT.)",
  secrets: "[//]: # (Documentation generated from docs/secrets.toml - DO NOT EDIT.)",
}

const MDX_ENTITIES: Record<string, string> = {
  "{": "&#123;",
  "}": "&#125;",
}

function encodeMdxText(text: string): string {
  let encoded = ""

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === "<") {
      const closingIndex = text.indexOf(">", index + 1)
      const placeholder = closingIndex === -1 ? "" : text.slice(index, closingIndex + 1)
      if (!/^<[A-Z][A-Z0-9_]*>$/.test(placeholder)) {
        throw new Error(`Unexpected raw HTML or MDX in generated text: ${text}`)
      }
      encoded += `&lt;${placeholder.slice(1, -1)}&gt;`
      index = closingIndex
      continue
    }

    encoded += MDX_ENTITIES[character] ?? character
  }

  return encoded
}

function escapeMdxText(line: string): string {
  let cursor = 0
  let escaped = ""

  while (cursor < line.length) {
    const openingIndex = line.indexOf("`", cursor)
    if (openingIndex === -1) return escaped + encodeMdxText(line.slice(cursor))

    let delimiterLength = 1
    while (line[openingIndex + delimiterLength] === "`") delimiterLength += 1
    const delimiter = "`".repeat(delimiterLength)
    const closingIndex = line.indexOf(delimiter, openingIndex + delimiterLength)

    if (closingIndex === -1) return escaped + encodeMdxText(line.slice(cursor))

    escaped += encodeMdxText(line.slice(cursor, openingIndex))
    escaped += line.slice(openingIndex, closingIndex + delimiterLength)
    cursor = closingIndex + delimiterLength
  }

  return escaped
}

function parseDetailsHeading(summary: string): string {
  const trimmed = summary.trim()
  const strongMatch = trimmed.match(/^<strong>([^<>{}\r\n]+)<\/strong>$/)
  const plainMatch = trimmed.match(/^([^<>{}\r\n]+)$/)
  const heading = (strongMatch?.[1] ?? plainMatch?.[1] ?? "").trim()
  if (!heading) throw new Error("Encountered a details block with an invalid heading")
  return heading
}

function documentHeader(kind: GeneratedDocumentKind, tag: string): string {
  const title = kind === "config" ? "Node Config (TOML)" : "Secrets Config (TOML)"
  const generatedFrom = kind === "config" ? "docs/*.toml" : "docs/secrets.toml"
  const importLine = kind === "config" ? 'import { Aside } from "@components"\n\n' : ""
  const description =
    kind === "config"
      ? "This document describes the TOML format for configuration."
      : "This document describes the TOML format for secrets.\n\nEach secret has an alternative corresponding environment variable."
  const relatedPage =
    kind === "config"
      ? "See also: [Secrets Config](/chainlink-nodes/v1/secrets-config)"
      : "See also: [Node Config](/chainlink-nodes/v1/node-config)"

  return `---
section: nodeOperator
date: Last Modified
title: "${title}"
---

${importLine}[//]: # "Documentation generated from ${generatedFrom} in smartcontractkit/chainlink@${tag} - DO NOT EDIT."

${description}

${relatedPage}

`
}

export function transformGeneratedMarkdown(
  rawSource: string,
  kind: GeneratedDocumentKind,
  tag: string
): TransformResult {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`Invalid release tag: ${tag}`)

  let source = rawSource.replace(/\r\n/g, "\n")
  const expectedMarker = SOURCE_MARKERS[kind]
  if (!source.startsWith(expectedMarker)) {
    throw new Error(`Unexpected ${kind} source marker`)
  }

  if (kind === "secrets") source = repairSecretsSource(source)

  const exampleIndex = source.indexOf("\n## Example")
  if (exampleIndex === -1) throw new Error(`Missing Example section in ${kind} source`)

  let body = source.slice(exampleIndex + 1)
  let detailsBlocks = 0
  body = body.replace(
    /<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g,
    (_match, summary: string, detailsBody: string) => {
      detailsBlocks += 1
      const heading = parseDetailsHeading(summary)
      return `### ${heading}\n\n${detailsBody.trim()}\n`
    }
  )

  if (body.includes("<details>") || body.includes("</details>")) {
    throw new Error("An unconverted details block remains in the generated document")
  }

  let inFence = false
  let warningBlocks = 0
  const transformedLines: string[] = []

  for (const line of body.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence
      transformedLines.push(line)
      continue
    }

    if (inFence) {
      transformedLines.push(line)
      continue
    }

    const warning = line.match(/^:warning:\s*(.*)$/)
    if (warning) {
      warningBlocks += 1
      transformedLines.push("", `<Aside type="caution">${escapeMdxText(warning[1])}</Aside>`, "")
      continue
    }

    transformedLines.push(escapeMdxText(line))
  }

  if (inFence) throw new Error(`Unbalanced Markdown fence in ${kind} source`)

  body = transformedLines.join("\n").replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
  body = kind === "config" ? applyConfigOverrides(body) : applySecretsOverrides(body)

  if (/^:warning:/m.test(body)) throw new Error("An unconverted warning remains in the generated document")

  return {
    content: `${documentHeader(kind, tag)}${body}`,
    stats: { detailsBlocks, warningBlocks },
  }
}
