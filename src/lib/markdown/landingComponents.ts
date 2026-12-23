/**
 * Markdown projections for the product landing-page components (LayoutHero, TabGrid,
 * ChainAwareTabGrid, ToolsUtilitiesGrid, ChangelogSnippet, LandingVersionNote).
 *
 * Landing pages keep almost all of their copy in `export const` arrays that are passed to these
 * components as props, so without a projection their markdown variant is a title and nothing else.
 */

import { parseFragment } from "parse5"
import type { Literal, Node, Parent } from "unist"
import { getLatestChangelogItem } from "../../components/ChangelogSnippet/changelogJson.js"

type StaticValue = null | boolean | number | string | StaticValue[] | { [key: string]: StaticValue }
type StaticRecord = { [key: string]: StaticValue }

const text = (value: string): Literal => ({ type: "text", value }) as Literal
const strong = (value: string): Parent => ({ type: "strong", children: [text(value)] }) as Parent
const link = (label: string, url: string): Parent => ({ type: "link", url, children: [text(label)] }) as Parent
const paragraph = (children: Node[]): Parent => ({ type: "paragraph", children }) as Parent
const heading = (depth: number, value: string): Parent =>
  ({ type: "heading", depth, children: [text(value)] }) as Parent
const list = (items: Node[][]): Parent =>
  ({
    type: "list",
    ordered: false,
    spread: false,
    children: items.map((children) => ({ type: "listItem", spread: false, children: [paragraph(children)] })),
  }) as Parent

const isRecord = (value: StaticValue | undefined): value is StaticRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const str = (record: StaticRecord, key: string): string | undefined =>
  typeof record[key] === "string" ? (record[key] as string) : undefined
const records = (value: StaticValue | undefined): StaticRecord[] => (Array.isArray(value) ? value.filter(isRecord) : [])

/** "[Title](link): description", or the bare title and description when there is no link. */
function cardItem(title: string | undefined, url: string | undefined, description: string | undefined): Node[] | null {
  if (!title) return null
  const label = url ? link(title, url) : strong(title)
  return description ? [label, text(`: ${description}`)] : [label]
}

/** LayoutHero: the hero heading, its description, and its buttons as links. */
export function projectLayoutHero(props: StaticRecord): Node[] {
  const nodes: Node[] = []
  const title = str(props, "title")
  const description = str(props, "description")
  if (title) nodes.push(heading(2, title))
  if (description) nodes.push(paragraph([text(description)]))
  const buttons = records(props.buttons)
    .map((button) => cardItem(str(button, "label"), str(button, "link"), undefined))
    .filter((item): item is Node[] => item !== null)
  if (buttons.length > 0) nodes.push(list(buttons))
  return nodes
}

/**
 * TabGrid and ChainAwareTabGrid. HTML shows one tab at a time; markdown lists every tab, each
 * under its own subheading when there is more than one.
 */
export function projectTabGrid(props: StaticRecord): Node[] {
  const tabs = records(props.tabs)
  const header = str(props, "header")
  const nodes: Node[] = header ? [heading(2, header)] : []
  for (const tab of tabs) {
    const items = records(tab.links)
      .map((item) => cardItem(str(item, "title"), str(item, "link"), str(item, "description")))
      .filter((item): item is Node[] => item !== null)
    if (items.length === 0) continue
    const name = str(tab, "name")
    if (tabs.length > 1 && name) nodes.push(heading(3, name))
    nodes.push(list(items))
  }
  return nodes
}

/** ToolsUtilitiesGrid: a titled list of tool cards. */
export function projectToolsUtilitiesGrid(props: StaticRecord): Node[] {
  const title = str(props, "title")
  const items = records(props.links)
    .map((item) => {
      const comingSoon = item.comingSoon === true
      const description = str(item, "description")
      return cardItem(
        str(item, "label"),
        comingSoon ? undefined : str(item, "link"),
        comingSoon && description ? `${description} (Coming soon)` : description
      )
    })
    .filter((item): item is Node[] => item !== null)
  if (items.length === 0) return []
  return [...(title ? [heading(2, title)] : []), list(items)]
}

/** CCIP LandingVersionNote. HTML shows it only on the v1 docs, so markdown does too. */
export function projectLandingVersionNote(mdxAbsPath: string): Node[] {
  if (!/[\\/]content[\\/]ccip[\\/]v1[\\/]/.test(mdxAbsPath)) return []
  return [
    {
      type: "blockquote",
      children: [
        paragraph([
          strong("Note:"),
          text(
            " Some sections on this page are documented only in the latest CCIP docs (v 2) and are not available in this version."
          ),
        ]),
      ],
    } as Parent,
  ]
}

/** ChangelogSnippet: the latest changelog entry for the topic, from the same bundled data as /changelog. */
export function projectChangelogSnippet(props: StaticRecord): Node[] {
  const query = str(props, "query")
  const item = query ? getLatestChangelogItem(query) : undefined
  if (!item) return []
  const date = new Date(item["date-of-release"]).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
  return [
    heading(2, "Changelog"),
    paragraph([strong(item.type), text(` (${date}): `), link(item.name, `/changelog/${item.slug}`)]),
    ...htmlToMdast(item["text-description"] ?? ""),
  ]
}

type HtmlNode = {
  nodeName: string
  value?: string
  attrs?: { name: string; value: string }[]
  childNodes?: HtmlNode[]
}

const attr = (node: HtmlNode, name: string) => node.attrs?.find((attribute) => attribute.name === name)?.value
const hasClass = (node: HtmlNode, className: string) => (attr(node, "class") ?? "").split(/\s+/).includes(className)
const findDescendant = (node: HtmlNode, test: (candidate: HtmlNode) => boolean): HtmlNode | undefined => {
  for (const child of node.childNodes ?? []) {
    if (test(child)) return child
    const found = findDescendant(child, test)
    if (found) return found
  }
}
const textOf = (node: HtmlNode): string =>
  node.nodeName === "#text" ? (node.value ?? "") : (node.childNodes ?? []).map(textOf).join("")

/**
 * A small HTML-to-mdast conversion for changelog descriptions: paragraphs, lists, links, emphasis,
 * code, and the data entries ("<pair link> (<network>)") that feed and stream entries use.
 * parse5 keeps this free of a DOM implementation; scripts and styles never reach the output.
 */
function htmlToMdast(html: string): Node[] {
  if (!html.trim()) return []
  const fragment = parseFragment(html) as unknown as HtmlNode

  const inline = (node: HtmlNode): Node[] => {
    if (node.nodeName === "#text") {
      const value = (node.value ?? "").replace(/\s+/g, " ")
      return value ? [text(value)] : []
    }
    const children = (node.childNodes ?? []).flatMap(inline)
    switch (node.nodeName) {
      case "a": {
        const href = attr(node, "href")
        return href && /^(https?:|\/|#|mailto:)/.test(href)
          ? [{ type: "link", url: href, children } as Parent]
          : children
      }
      case "strong":
      case "b":
        return [{ type: "strong", children } as Parent]
      case "em":
      case "i":
        return [{ type: "emphasis", children } as Parent]
      case "code":
        return [{ type: "inlineCode", value: textOf(node) } as Literal]
      case "br":
        return [{ type: "break" } as Node]
      case "img":
      case "script":
      case "style":
      case "#comment":
        return []
      default:
        return children
    }
  }

  const trimInline = (nodes: Node[]): Node[] => {
    const first = nodes[0] as Literal | undefined
    const last = nodes[nodes.length - 1] as Literal | undefined
    if (first?.type === "text") first.value = String(first.value).trimStart()
    if (last?.type === "text") last.value = String(last.value).trimEnd()
    return nodes.filter((node) => node.type !== "text" || String((node as Literal).value).length > 0)
  }

  const dataEntry = (node: HtmlNode): Node[] => {
    const info = findDescendant(node, (candidate) => hasClass(candidate, "log-item__data-entry-info"))
    const network = findDescendant(node, (candidate) => hasClass(candidate, "log-item__data-entry-info2"))
    const label = trimInline(info ? inline(info) : [])
    const networkName = network ? textOf(network).trim() : ""
    return networkName ? [...label, text(` (${networkName})`)] : label
  }

  const blocks = (nodes: HtmlNode[]): Node[] => {
    const out: Node[] = []
    let entries: Node[][] = []
    const flushEntries = () => {
      if (entries.length > 0) out.push(list(entries.filter((entry) => entry.length > 0)))
      entries = []
    }
    for (const node of nodes) {
      if (hasClass(node, "log-item__data-entry")) {
        entries.push(dataEntry(node))
        continue
      }
      if (node.nodeName === "#text" && !(node.value ?? "").trim()) continue
      flushEntries()
      out.push(...block(node))
    }
    flushEntries()
    return out
  }

  const block = (node: HtmlNode): Node[] => {
    const tag = node.nodeName
    if (tag === "ul" || tag === "ol") {
      const items = (node.childNodes ?? [])
        .filter((child) => child.nodeName === "li")
        .map((li) => trimInline(inline(li)))
        .filter((nodes) => nodes.length > 0)
      return items.length > 0 ? [{ ...list(items), ordered: tag === "ol" } as Parent] : []
    }
    if (/^h[1-6]$/.test(tag)) {
      return [{ type: "heading", depth: Math.max(3, Number(tag[1])), children: trimInline(inline(node)) } as Parent]
    }
    if (tag === "div" || tag === "section") return blocks(node.childNodes ?? [])
    if (tag === "script" || tag === "style" || tag === "#comment") return []
    const nodes = trimInline(inline(node))
    return nodes.length > 0 ? [paragraph(nodes)] : []
  }

  return blocks(fragment.childNodes ?? [])
}
