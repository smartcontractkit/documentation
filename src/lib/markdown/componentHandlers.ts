/**
 * Handlers for custom MDX components
 */

import fs from "fs"
import path from "path"
import type { Parent, Literal, Node } from "unist"
import type { MdxJsxNode, ComponentContext } from "./types.js"
import {
  readStaticDefaultImports,
  readStaticJsxSelectorConditions,
  removeLeadingMdxFrontmatter,
  stripHighlighterComments,
} from "./sourceScanners.js"
import {
  calculateNetworkFeesForTokenMechanismDirect,
  calculateMessagingNetworkFeesDirect,
} from "../../config/data/ccip/utils.js"
import { TokenMechanism, type CCIPEventEntry, type CCIPSendErrorEntry } from "../../config/data/ccip/types.js"
import { getChainSelectorCatalog } from "../../config/data/ccip/selectorCatalog.js"
import { REPORT_SCHEMA_DEFINITIONS } from "../../features/feeds/components/reportSchemaData.js"
import { StreamsNetworksData } from "../../features/feeds/data/StreamsNetworksData.js"
import { feedPageMarkdown } from "../../features/feeds/components/feedPageMarkdown.js"
import {
  REPORT_SCHEMA_TABS_HEADER,
  reportSchemaPagesFor,
} from "../../features/data-streams/common/reportSchemaPages.js"
import { streamsPageMarkdown } from "../../features/streams/components/streamsPageMarkdown.js"
import { marketPricingRiskMarkdown } from "../../features/feeds/content/marketPricingRiskMarkdown.js"
import { describeRequiredRole } from "../../components/RequiredRole/roles.js"
import { VERSIONS } from "../../config/versions/index.js"
import {
  projectChangelogSnippet,
  projectLandingVersionNote,
  projectLayoutHero,
  projectTabGrid,
  projectToolsUtilitiesGrid,
} from "./landingComponents.js"

type StaticValue = null | boolean | number | string | StaticValue[] | { [key: string]: StaticValue }
type EstreeNode = {
  type?: string
  value?: unknown
  name?: string
  operator?: string
  argument?: EstreeNode
  elements?: (EstreeNode | null)[]
  properties?: EstreeNode[]
  key?: EstreeNode
  computed?: boolean
  kind?: string
  method?: boolean
  shorthand?: boolean
  expressions?: EstreeNode[]
  quasis?: { value?: { cooked?: string | null; raw?: string } }[]
  object?: EstreeNode
  property?: EstreeNode
  optional?: boolean
}

const NON_STATIC = Symbol("non-static")

/** Values of a page's top-level `export const` declarations, for resolving identifiers in props. */
export type StaticScope = ReadonlyMap<string, StaticValue>

export function staticEstreeValue(node: EstreeNode | undefined, scope?: StaticScope): StaticValue | typeof NON_STATIC {
  if (!node) return NON_STATIC
  if (node.type === "Identifier") {
    return node.name !== undefined && scope?.has(node.name) ? (scope.get(node.name) as StaticValue) : NON_STATIC
  }
  if (node.type === "Literal") {
    return node.value === null || ["boolean", "number", "string"].includes(typeof node.value)
      ? (node.value as StaticValue)
      : NON_STATIC
  }
  if (node.type === "MemberExpression" && !node.optional) {
    const object = staticEstreeValue(node.object, scope)
    const key = node.computed
      ? staticEstreeValue(node.property, scope)
      : node.property?.type === "Identifier"
        ? node.property.name
        : NON_STATIC
    if (object === NON_STATIC || object === null || typeof object !== "object") return NON_STATIC
    if (typeof key !== "string" && typeof key !== "number") return NON_STATIC
    if (Array.isArray(object)) return typeof key === "number" && key in object ? object[key] : NON_STATIC
    return Object.hasOwn(object, key) ? object[key] : NON_STATIC
  }
  if (node.type === "TemplateLiteral") {
    const quasis = node.quasis ?? []
    const expressions = node.expressions ?? []
    if (quasis.length !== expressions.length + 1) return NON_STATIC
    let value = quasis[0].value?.cooked ?? quasis[0].value?.raw ?? ""
    for (let i = 0; i < expressions.length; i++) {
      const part = staticEstreeValue(expressions[i], scope)
      if (typeof part !== "string" && typeof part !== "number") return NON_STATIC
      value += String(part) + (quasis[i + 1].value?.cooked ?? quasis[i + 1].value?.raw ?? "")
    }
    return value
  }
  if (node.type === "UnaryExpression" && (node.operator === "+" || node.operator === "-")) {
    const value = staticEstreeValue(node.argument, scope)
    return typeof value === "number" ? (node.operator === "-" ? -value : value) : NON_STATIC
  }
  if (node.type === "ArrayExpression") {
    const values: StaticValue[] = []
    for (const element of node.elements || []) {
      if (!element) return NON_STATIC
      const value = staticEstreeValue(element, scope)
      if (value === NON_STATIC) return NON_STATIC
      values.push(value)
    }
    return values
  }
  if (node.type === "ObjectExpression") {
    const value: { [key: string]: StaticValue } = {}
    for (const property of node.properties || []) {
      if (
        property.type !== "Property" ||
        property.computed ||
        property.kind !== "init" ||
        property.method ||
        property.shorthand
      ) {
        return NON_STATIC
      }
      const key =
        property.key?.type === "Identifier"
          ? property.key.name
          : property.key?.type === "Literal" &&
              (typeof property.key.value === "string" || typeof property.key.value === "number")
            ? String(property.key.value)
            : undefined
      const propertyValue = staticEstreeValue(property.value as EstreeNode, scope)
      if (key === undefined || propertyValue === NON_STATIC) return NON_STATIC
      value[key] = propertyValue
    }
    return value
  }
  return NON_STATIC
}

function staticAttribute(
  node: MdxJsxNode,
  name: string,
  scope?: StaticScope
): StaticValue | typeof NON_STATIC | undefined {
  const attribute = node.attributes?.find((candidate) => candidate.name === name)
  if (!attribute) return undefined
  const rawValue = attribute.value as unknown
  if (rawValue === null || rawValue === undefined) return true
  if (typeof rawValue === "string") return rawValue
  if (typeof rawValue !== "object") return NON_STATIC
  const expression = (
    rawValue as {
      data?: { estree?: { body?: { expression?: EstreeNode }[] } }
    }
  ).data?.estree?.body?.[0]?.expression
  return staticEstreeValue(expression, scope)
}

/**
 * Plain-data modules that pages import for values they interpolate, such as the current CLI version.
 * JSON round-tripping turns getters into plain values and drops anything that is not data.
 */
const STATIC_IMPORTS: Record<string, Record<string, StaticValue>> = (() => {
  const versions = { VERSIONS: JSON.parse(JSON.stringify(VERSIONS)) as StaticValue }
  return { "~/config/versions": versions, "@config/versions": versions, "@config/versions/index.ts": versions }
})()

/**
 * Collects the statically evaluable `export const` declarations of an MDX tree, in source order,
 * so later declarations and component props can refer to earlier ones by name.
 */
export function collectStaticScope(tree: Node): Map<string, StaticValue> {
  const scope = new Map<string, StaticValue>()
  for (const child of (tree as Parent).children ?? []) {
    if (child.type !== "mdxjsEsm") continue
    const program = (child as { data?: { estree?: { body?: EstreeNode[] } } }).data?.estree
    for (const statement of program?.body ?? []) {
      if (statement.type === "ImportDeclaration") {
        const importDeclaration = statement as {
          source?: EstreeNode
          specifiers?: (EstreeNode & { imported?: EstreeNode; local?: EstreeNode })[]
        }
        const imported = STATIC_IMPORTS[String(importDeclaration.source?.value ?? "")]
        for (const specifier of importDeclaration.specifiers ?? []) {
          const name = specifier.type === "ImportSpecifier" ? specifier.imported?.name : undefined
          if (imported && name && name in imported && specifier.local?.name) {
            scope.set(specifier.local.name, imported[name])
          }
        }
        continue
      }
      const declaration = (statement as { declaration?: EstreeNode & { declarations?: EstreeNode[] } }).declaration
      if (statement.type !== "ExportNamedDeclaration" || declaration?.type !== "VariableDeclaration") continue
      for (const declarator of declaration.declarations ?? []) {
        const id = (declarator as { id?: EstreeNode }).id
        const value = staticEstreeValue((declarator as { init?: EstreeNode }).init, scope)
        if (id?.type === "Identifier" && id.name && value !== NON_STATIC) scope.set(id.name, value)
      }
    }
  }
  return scope
}

/** All statically known props of a component, or null when any listed prop is dynamic. */
function staticProps(node: MdxJsxNode, names: string[], scope?: StaticScope): { [key: string]: StaticValue } | null {
  const props: { [key: string]: StaticValue } = {}
  for (const name of names) {
    const value = staticAttribute(node, name, scope)
    if (value === NON_STATIC) return null
    if (value !== undefined) props[name] = value
  }
  return props
}

const LANDING_COMPONENT_PROPS: Record<string, string[]> = {
  LayoutHero: ["title", "description", "buttons"],
  TabGrid: ["header", "tabs"],
  ChainAwareTabGrid: ["header", "tabs"],
  ToolsUtilitiesGrid: ["title", "links"],
  ChangelogSnippet: ["query"],
  LandingVersionNote: [],
}

export function isLandingComponent(name: string | null | undefined): boolean {
  return !!name && name in LANDING_COMPONENT_PROPS
}

/** Projects the product landing-page components; see landingComponents.ts. */
export function handleLandingComponent(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const name = node.name ?? ""
  const props = staticProps(node, LANDING_COMPONENT_PROPS[name] ?? [], context.staticScope as StaticScope | undefined)
  if (!props) {
    console.warn(`Dynamic ${name} props in ${context.mdxAbsPath}`)
    return dropNode(parent, index)
  }
  const replacement =
    name === "LayoutHero"
      ? projectLayoutHero(props)
      : name === "TabGrid" || name === "ChainAwareTabGrid"
        ? projectTabGrid(props)
        : name === "ToolsUtilitiesGrid"
          ? projectToolsUtilitiesGrid(props)
          : name === "ChangelogSnippet"
            ? projectChangelogSnippet(props)
            : projectLandingVersionNote(context.mdxAbsPath)
  return replaceNode(node, parent, index, replacement)
}

function dropNode(parent: Parent, index: number): number {
  parent.children.splice(index, 1)
  return index
}

function textNode(value: string): Literal {
  return { type: "text", value } as Literal
}

function headingNode(depth: number, value: string): Parent {
  return { type: "heading", depth, children: [textNode(value)] } as Parent
}

function paragraphNode(children: Node[]): Parent {
  return { type: "paragraph", children } as Parent
}

const FLOW_TYPES: Record<string, true> = {
  paragraph: true,
  heading: true,
  blockquote: true,
  list: true,
  listItem: true,
  code: true,
  table: true,
  tableRow: true,
  tableCell: true,
  thematicBreak: true,
  html: true,
  definition: true,
  footnoteDefinition: true,
  mdxJsxFlowElement: true,
  mdxFlowExpression: true,
  mdxjsEsm: true,
}

export function replaceNode(node: { type: string }, parent: Parent, index: number, replacement: Node[]): number {
  if (node.type === "mdxJsxFlowElement" || node.type === "mdxFlowExpression") {
    const flowNodes: Node[] = []
    let phrasingNodes: Node[] = []
    for (const replacementNode of replacement) {
      if (FLOW_TYPES[replacementNode.type]) {
        if (phrasingNodes.length > 0) {
          flowNodes.push(paragraphNode(phrasingNodes))
          phrasingNodes = []
        }
        flowNodes.push(replacementNode)
      } else {
        phrasingNodes.push(replacementNode)
      }
    }
    if (phrasingNodes.length > 0) flowNodes.push(paragraphNode(phrasingNodes))
    replacement = flowNodes
  }
  parent.children.splice(index, 1, ...replacement)
  return index
}

/**
 * Unwraps a product-scoped block. Shared blocks always render; product blocks
 * render for their product or, without a product context, on the full page.
 */
export function handleProductSection(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number {
  const product = staticAttribute(node, "product")
  const shared = staticAttribute(node, "shared") === true
  const productContext = context.productContext
  const include = shared || !productContext || (typeof product === "string" && product === productContext)
  return replaceNode(node, parent, index, include ? ((node as Parent).children ?? []) : [])
}

/**
 * Unwraps content restricted to the listed products. Without a product context,
 * non-strict content renders on the full page; strict content does not.
 */
export function handleProductOnly(node: MdxJsxNode, parent: Parent, index: number, context: ComponentContext): number {
  const products = staticAttribute(node, "products")
  const strict = staticAttribute(node, "strict") === true
  const productContext = context.productContext
  const allowed = typeof products === "string" ? products.split(",").map((value) => value.trim()) : []
  const include = productContext ? allowed.includes(productContext) : !strict
  return replaceNode(node, parent, index, include ? ((node as Parent).children ?? []) : [])
}

/**
 * Projects <RequiredRole> as a sentence, for example:
 * "**Required role:** ACE Operator or higher. [What each role can do](/chainlink-platform/rbac?parent=ace#ace)".
 * Any body of the component follows the sentence.
 */
export function handleRequiredRole(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const description = describeRequiredRole(staticAttribute(node, "product"), staticAttribute(node, "role"))
  if (!description) {
    console.warn(`Unknown or dynamic RequiredRole in ${context.mdxAbsPath}`)
    return dropNode(parent, index)
  }
  const sentence = `${description.name}${description.orHigher ? " or higher" : ""}. `
  return replaceNode(node, parent, index, [
    { type: "strong", children: [textNode("Required role:")] } as Parent,
    textNode(` ${sentence}`),
    linkNode("What each role can do", description.url),
    ...((node as Parent).children ?? []),
  ])
}

function linkNode(label: string, url: string): Parent {
  return { type: "link", url, children: [textNode(label)] } as Parent
}

function staticNodeText(node: Node): string | typeof NON_STATIC {
  if (node.type === "text" || node.type === "inlineCode") {
    return typeof (node as Literal).value === "string" ? String((node as Literal).value) : NON_STATIC
  }
  if (node.type === "break") return " "
  if (node.type === "paragraph" || node.type === "emphasis" || node.type === "strong" || node.type === "delete") {
    const parts: string[] = []
    for (const child of (node as Parent).children || []) {
      const part = staticNodeText(child)
      if (part === NON_STATIC) return NON_STATIC
      parts.push(part)
    }
    return parts.join("")
  }
  return NON_STATIC
}

function staticChildrenText(node: Parent): string | typeof NON_STATIC {
  const parts: string[] = []
  for (const child of node.children || []) {
    const part = staticNodeText(child)
    if (part === NON_STATIC) return NON_STATIC
    parts.push(part)
  }
  return parts.join("").trim()
}

function resolveExistingWithin(root: string, candidate: string): string | undefined {
  try {
    const realRoot = fs.realpathSync(root)
    const realCandidate = fs.realpathSync(path.resolve(root, candidate))
    if (realCandidate === realRoot || realCandidate.startsWith(realRoot + path.sep)) return realCandidate
  } catch {
    // Missing files are not projectable.
  }
}

function getStringAttribute(node: MdxJsxNode, name: string): string | undefined {
  const attr = node.attributes?.find((a) => a.name === name)
  return typeof attr?.value === "string" ? attr.value : undefined
}

function nodesToPlainText(nodes: Node[] = []): string {
  return nodes
    .map((node) => {
      if ("value" in node && typeof node.value === "string") {
        return node.type === "inlineCode" ? `\`${node.value}\`` : node.value
      }

      if ("children" in node && Array.isArray(node.children)) {
        return nodesToPlainText(node.children as Node[])
      }

      return ""
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * A card body as inline content for a single list item: paragraphs are joined with spaces, and
 * inline formatting such as code spans and links is kept rather than flattened to text.
 */
function inlineContent(nodes: Node[] = []): Node[] {
  const parts: Node[][] = []
  for (const node of nodes) {
    if (node.type === "paragraph") parts.push([...((node as Parent).children ?? [])])
    else if (FLOW_TYPES[node.type]) {
      const text = nodesToPlainText([node])
      if (text) parts.push([textNode(text)])
    } else parts.push([node])
  }
  const result: Node[] = []
  for (const part of parts) {
    if (result.length > 0) result.push(textNode(" "))
    result.push(...part)
  }
  // Collapse source line wrapping inside the text so the item stays on one line.
  for (const node of result) {
    if (node.type === "text") (node as Literal).value = String((node as Literal).value).replace(/\s*\n\s*/g, " ")
  }
  const first = result[0] as Literal | undefined
  if (first?.type === "text") first.value = String(first.value).trimStart()
  const last = result[result.length - 1] as Literal | undefined
  if (last?.type === "text") last.value = String(last.value).trimEnd()
  return result
}

function createDocCardListItem(node: MdxJsxNode): Parent | null {
  const title = getStringAttribute(node, "title")
  if (!title) return null

  const href = getStringAttribute(node, "href")
  const body = inlineContent((node as Parent).children as Node[])
  const paragraphChildren: Node[] = []

  if (href) {
    paragraphChildren.push({
      type: "link",
      url: href,
      children: [{ type: "text", value: title } as Literal],
    } as Parent & { url: string })
  } else {
    paragraphChildren.push({
      type: "strong",
      children: [{ type: "text", value: title } as Literal],
    } as Parent)
  }

  if (body.length > 0) {
    paragraphChildren.push({ type: "text", value: ": " } as Literal, ...body)
  }

  return {
    type: "listItem",
    spread: false,
    children: [
      {
        type: "paragraph",
        children: paragraphChildren,
      } as Parent,
    ],
  } as Parent
}

/**
 * Load CcipCommon callout mapping dynamically from CcipCommon.astro
 * @returns Mapping of callout names to file paths
 */
export function loadCcipCommonMapping(): Record<string, string> {
  try {
    const astroFilePath = path.resolve("src/features/ccip/CcipCommon.astro")
    const astroContent = fs.readFileSync(astroFilePath, "utf-8")

    // First, build a map of Component names to file paths from imports
    const componentToFile = readStaticDefaultImports(astroContent)

    // Then, parse the conditional statements to map callout names to component names
    const conditions = readStaticJsxSelectorConditions(astroContent, "callout")
    const mapping: Record<string, string> = {}

    for (const [calloutName, componentName] of conditions) {
      const filePath = componentToFile.get(componentName)
      if (filePath) {
        mapping[calloutName] = filePath.startsWith("./") ? filePath.slice(2) : filePath
      }
    }

    return mapping
  } catch (e) {
    console.warn("Failed to load CcipCommon mapping:", e)
    return {}
  }
}

/**
 * Handle CcipCommon component - inline the referenced markdown content
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleCcipCommon(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  try {
    const calloutAttr = node.attributes?.find((a) => a.name === "callout")
    const calloutValue = typeof calloutAttr?.value === "string" ? calloutAttr.value : undefined

    if (calloutValue) {
      // Load mapping dynamically from CcipCommon.astro
      const calloutFileMap = loadCcipCommonMapping()
      const fileName = calloutFileMap[calloutValue]

      if (fileName) {
        const calloutPath = resolveExistingWithin(path.resolve("src/features/ccip"), fileName)

        if (calloutPath) {
          let calloutContent = fs.readFileSync(calloutPath, "utf-8")

          // Strip frontmatter if present
          calloutContent = removeLeadingMdxFrontmatter(calloutContent)

          // Strip import statements
          calloutContent = calloutContent.replace(/^import\s+.+$/gm, "").trim()

          // Parse the callout markdown and insert it
          const calloutTree = context.processor.parse(calloutContent)
          if (calloutTree && calloutTree.children) {
            parent.children.splice(index, 1, ...calloutTree.children)
            return index
          }
        }
      }
    }
    return dropNode(parent, index)
  } catch (e) {
    console.warn(`Failed to process CcipCommon in ${context.mdxAbsPath}:`, e)
    return dropNode(parent, index)
  }
}

/**
 * Handle CodeHighlightBlock component - inline imported code
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleCodeHighlightBlock(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  try {
    const codeVarAttr = node.attributes?.find((a) => a.name === "code")
    const codeVarName = (codeVarAttr?.value as { data?: { estree?: { body?: { expression?: { name?: string } }[] } } })
      ?.data?.estree?.body?.[0]?.expression?.name

    if (codeVarName) {
      const importPath = readStaticDefaultImports(context.markdown).get(codeVarName)?.split("?")[0]

      if (importPath) {
        const codeAbsPath = resolveExistingWithin(
          process.cwd(),
          path.resolve(path.dirname(context.mdxAbsPath), importPath)
        )
        if (!codeAbsPath) {
          return dropNode(parent, index)
        }
        const codeContent = stripHighlighterComments(fs.readFileSync(codeAbsPath, "utf-8"))

        const langAttr = node.attributes?.find((a) => a.name === "lang")
        const titleAttr = node.attributes?.find((a) => a.name === "title")

        const newNodes: Node[] = []

        if (titleAttr) {
          const title = `Code snippet for ${titleAttr.value}:`
          newNodes.push({ type: "paragraph", children: [{ type: "text", value: title } as Literal] } as Parent)
        }

        newNodes.push({
          type: "code",
          lang: langAttr?.value || "",
          value: codeContent.trim(),
        } as Literal)

        parent.children.splice(index, 1, ...newNodes)
        return index + newNodes.length
      }
    }
    return dropNode(parent, index)
  } catch (e) {
    console.warn(`Failed to process CodeHighlightBlock in ${context.mdxAbsPath}:`, e)
    return dropNode(parent, index)
  }
}

/**
 * Handle CodeHighlightBlockMulti component - inline language-specific code
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleCodeHighlightBlockMulti(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  try {
    const languagesAttr = node.attributes?.find((attribute) => attribute.name === "languages")
    const expression = (
      languagesAttr?.value as {
        data?: { estree?: { body?: { expression?: EstreeNode }[] } }
      }
    )?.data?.estree?.body?.[0]?.expression
    const requestedLanguage = context.targetLanguage?.toLowerCase()
    const normalizedLanguage =
      requestedLanguage === "typescript"
        ? "ts"
        : requestedLanguage === "golang"
          ? "go"
          : requestedLanguage === "ts" || requestedLanguage === "go"
            ? requestedLanguage
            : undefined
    if (expression?.type !== "ObjectExpression") {
      return dropNode(parent, index)
    }
    const targetLanguage =
      normalizedLanguage &&
      (expression.properties || []).some(
        (property) =>
          property.type === "Property" &&
          !property.computed &&
          ((property.key?.type === "Identifier" && property.key.name === normalizedLanguage) ||
            (property.key?.type === "Literal" && property.key.value === normalizedLanguage))
      )
        ? normalizedLanguage
        : undefined

    const codeNodes: Node[] = []
    const imports = readStaticDefaultImports(context.markdown)
    for (const languageProperty of expression.properties || []) {
      if (languageProperty.type !== "Property" || languageProperty.computed) continue
      const language =
        languageProperty.key?.type === "Identifier"
          ? languageProperty.key.name
          : languageProperty.key?.type === "Literal" && typeof languageProperty.key.value === "string"
            ? languageProperty.key.value
            : undefined
      if (!language || (targetLanguage && language !== targetLanguage)) continue

      const languageConfig = languageProperty.value as EstreeNode
      if (languageConfig?.type !== "ObjectExpression") continue
      const codeProperty = (languageConfig.properties || []).find((property) => {
        if (property.type !== "Property" || property.computed) return false
        return (
          (property.key?.type === "Identifier" && property.key.name === "code") ||
          (property.key?.type === "Literal" && property.key.value === "code")
        )
      })
      const titleProperty = (languageConfig.properties || []).find((property) => {
        if (property.type !== "Property" || property.computed) return false
        return (
          (property.key?.type === "Identifier" && property.key.name === "title") ||
          (property.key?.type === "Literal" && property.key.value === "title")
        )
      })
      const title = staticEstreeValue(titleProperty?.value as EstreeNode | undefined)
      const codeExpression = codeProperty?.value as EstreeNode | undefined
      let code: string | undefined
      let codeLanguage = language

      if (codeExpression?.type === "Identifier" && codeExpression.name) {
        const importPath = imports.get(codeExpression.name)?.split("?")[0]
        if (importPath) {
          const codePath = resolveExistingWithin(
            process.cwd(),
            path.resolve(path.dirname(context.mdxAbsPath), importPath)
          )
          if (codePath) {
            code = fs.readFileSync(codePath, "utf-8")
            codeLanguage = path.extname(codePath).slice(1) || language
          }
        }
      } else {
        const staticCode = staticEstreeValue(codeExpression)
        if (typeof staticCode === "string") code = staticCode
      }

      if (code !== undefined) {
        if (!targetLanguage && typeof title === "string" && title) {
          codeNodes.push(headingNode(3, title))
        }
        codeNodes.push({
          type: "code",
          lang: codeLanguage,
          value: stripHighlighterComments(code).trim(),
        } as Literal)
      }
    }

    if (codeNodes.length === 0) {
      return dropNode(parent, index)
    }
    parent.children.splice(index, 1, ...codeNodes)
    return index + codeNodes.length
  } catch (e) {
    console.warn(`Failed to process CodeHighlightBlockMulti in ${context.mdxAbsPath}:`, e)
    return dropNode(parent, index)
  }
}

/**
 * Handle CopyText component - extract text attribute
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleCopyText(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const text = staticAttribute(node, "text")
  if (typeof text !== "string") return dropNode(parent, index)
  const asCode = staticAttribute(node, "code") === true
  return replaceNode(node, parent, index, [asCode ? ({ type: "inlineCode", value: text } as Literal) : textNode(text)])
}

/**
 * Handle generic MDX div elements - extract children
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleDiv(node: MdxJsxNode, parent: Parent, index: number): number | void {
  // Replace the <div> element with just its children
  if ((node as Parent).children) {
    parent.children.splice(index, 1, ...(node as Parent).children)
    return index
  }
}

/**
 * Handle DocCards component - convert contained DocCard components to a markdown list.
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @returns New index or void
 */
export function handleDocCards(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const cardItems = ((node as Parent).children || [])
    .filter(
      (child): child is MdxJsxNode => child.type === "mdxJsxFlowElement" && (child as MdxJsxNode).name === "DocCard"
    )
    .map((child) => createDocCardListItem(child))
    .filter((item): item is Parent => Boolean(item))

  if (cardItems.length === 0) {
    parent.children.splice(index, 1, ...((node as Parent).children || []))
    return index
  }

  parent.children[index] = {
    type: "list",
    ordered: false,
    spread: false,
    children: cardItems,
  } as Parent
}

/**
 * Handle DocCard component - convert a standalone card to a one-item markdown list.
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @returns New index or void
 */
export function handleDocCard(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const item = createDocCardListItem(node)

  if (!item) {
    parent.children.splice(index, 1, ...((node as Parent).children || []))
    return index
  }

  parent.children[index] = {
    type: "list",
    ordered: false,
    spread: false,
    children: [item],
  } as Parent
}

/**
 * Handle Aside component - convert to markdown blockquote
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleAside(node: MdxJsxNode, parent: Parent, index: number, context: ComponentContext): number | void {
  try {
    const scope = context.staticScope as StaticScope | undefined
    const typeValue = staticAttribute(node, "type", scope)
    const titleValue = staticAttribute(node, "title", scope)
    if (
      typeValue === NON_STATIC ||
      (typeValue !== undefined && typeof typeValue !== "string") ||
      titleValue === NON_STATIC ||
      (titleValue !== undefined && typeof titleValue !== "string")
    ) {
      return dropNode(parent, index)
    }
    const type = typeof typeValue === "string" ? typeValue.toUpperCase() : "NOTE"
    const title = typeof titleValue === "string" ? titleValue : ""
    const header = title ? `${type}: ${title}` : type
    const blockquote = {
      type: "blockquote",
      children: [
        paragraphNode([{ type: "strong", children: [textNode(header)] } as Parent]),
        ...((node as Parent).children || []),
      ],
    } as Parent
    parent.children.splice(index, 1, blockquote)
    return index
  } catch (e) {
    console.warn(`Failed to process Aside in ${context.mdxAbsPath}:`, e)
    return dropNode(parent, index)
  }
}

/**
 * Handle a one-line <Aside>…</Aside>, which MDX parses as the only inline child of a paragraph.
 * Projects it like a flow Aside instead of leaking the raw JSX.
 */
export function handleInlineAsideParagraph(
  node: Parent,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const children = (node.children || []).filter(
    (child) => child.type !== "text" || String((child as Literal).value).trim() !== ""
  )
  const aside = children[0] as MdxJsxNode | undefined
  if (children.length !== 1 || aside?.type !== "mdxJsxTextElement" || aside.name !== "Aside") return
  const flowAside = {
    ...aside,
    type: "mdxJsxFlowElement",
    children: [paragraphNode((aside as Parent).children || [])],
  } as MdxJsxNode
  return handleAside(flowAside, parent, index, context)
}

/**
 * Handle ClickToZoom component - convert to markdown image
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleClickToZoom(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  try {
    const srcAttr = node.attributes?.find((a) => a.name === "src")
    const altAttr = node.attributes?.find((a) => a.name === "alt")

    const src = typeof srcAttr?.value === "string" ? srcAttr.value : ""
    const alt = typeof altAttr?.value === "string" ? altAttr.value : "Image"

    if (!src) return

    replaceNode(node, parent, index, [
      {
        type: "image",
        url: src,
        alt,
      } as Literal & { url: string; alt: string },
    ])
  } catch (e) {
    console.warn(`Failed to process ClickToZoom in ${context.mdxAbsPath}:`, e)
  }
}

/**
 * Handle CodeSample component - generate Remix link or inline code
 * @param node - AST node
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleCodeSample(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  try {
    const srcAttr = node.attributes?.find((a) => a.name === "src")
    const showButtonOnlyAttr = node.attributes?.find((a) => a.name === "showButtonOnly")

    const src = typeof srcAttr?.value === "string" ? srcAttr.value : ""

    // showButtonOnly is a boolean attribute - check for its presence or explicit value
    let showButtonOnly = false
    if (showButtonOnlyAttr) {
      if (
        typeof showButtonOnlyAttr.value === "object" &&
        showButtonOnlyAttr.value &&
        "value" in showButtonOnlyAttr.value
      ) {
        showButtonOnly = Boolean(showButtonOnlyAttr.value.value)
      } else if (showButtonOnlyAttr.value === undefined || showButtonOnlyAttr.value === null) {
        // Attribute present without value means true
        showButtonOnly = true
      }
    }

    if (!src) return

    if (showButtonOnly) {
      // Generate Remix link
      const fileName = path.basename(src)
      const remixUrl = `https://remix.ethereum.org/#url=https://docs.chain.link/${src}`

      parent.children[index] = {
        type: "paragraph",
        children: [
          {
            type: "link",
            url: remixUrl,
            children: [{ type: "text", value: `Open ${fileName} in Remix` } as Literal],
          } as Parent & { url: string },
        ],
      } as Parent
    } else {
      // Try to inline the code
      const publicPath = path.join(process.cwd(), "public", src)
      const possiblePaths = [publicPath, path.resolve(src), path.join(process.cwd(), "src", src)]

      let codeContent: string | null = null
      for (const candidate of possiblePaths) {
        const safePath = resolveExistingWithin(process.cwd(), candidate)
        if (safePath) {
          codeContent = fs.readFileSync(safePath, "utf-8")
          break
        }
      }

      if (codeContent) {
        // Detect language from file extension
        const ext = path.extname(src).slice(1)
        const lang = ext || "text"

        parent.children[index] = {
          type: "code",
          lang,
          value: codeContent.trim(),
        } as Literal & { lang: string }
      } else {
        // Fallback to link if file not found
        const fileName = path.basename(src)
        parent.children[index] = {
          type: "paragraph",
          children: [
            {
              type: "text",
              value: `Code sample: ${fileName} (file not found at build time)`,
            } as Literal,
          ],
        } as Parent
      }
    }
  } catch (e) {
    console.warn(`Failed to process CodeSample in ${context.mdxAbsPath}:`, e)
  }
}

/**
 * Handle Billing component - generate markdown table with CCIP network fees
 * @param parent - Parent node
 * @param index - Index in parent's children
 * @param context - Component context
 * @returns New index or void
 */
export function handleBilling(parent: Parent, index: number, context: ComponentContext): number | void {
  try {
    // Calculate fees using the same logic as Billing.astro
    const lockAndUnlockAllLanes = calculateNetworkFeesForTokenMechanismDirect(TokenMechanism.LockAndUnlock, "allLanes")
    const restFromEthereumToNonEthereum = calculateNetworkFeesForTokenMechanismDirect(
      TokenMechanism.BurnAndMint,
      "fromEthereumToNonEthereum"
    )
    const restFromEthereumToSolana = calculateNetworkFeesForTokenMechanismDirect(
      TokenMechanism.BurnAndMint,
      "fromEthereumToSolana"
    )
    const restFromNonEthereumToEthereum = calculateNetworkFeesForTokenMechanismDirect(
      TokenMechanism.BurnAndMint,
      "fromNonEthereumToEthereum"
    )
    const restFromNonEthereumToNonEthereum = calculateNetworkFeesForTokenMechanismDirect(
      TokenMechanism.BurnAndMint,
      "fromNonEthereumToNonEthereum"
    )
    const restFromNonEthereumToSolana = calculateNetworkFeesForTokenMechanismDirect(
      TokenMechanism.BurnAndMint,
      "fromNonEthereumToSolana"
    )
    const messagingFeesFromToEthereum = calculateMessagingNetworkFeesDirect("fromToEthereum")
    const messagingFeesFromNonEthereumToNonEthereum =
      calculateMessagingNetworkFeesDirect("fromNonEthereumToNonEthereum")
    const messagingFeesFromNonEthereumToSolana = calculateMessagingNetworkFeesDirect("fromNonEthereumToSolana")

    // Generate markdown table
    const tableRows = [
      "| Use case | Token Pool Mechanism | Source Chain | Destination Chain | LINK | Others |",
      "|----------|----------------------|--------------|-------------------|------|--------|",
      `| Token Transfers / Programmable Token Transfers | Lock and Unlock | All Chains | All Chains | ${lockAndUnlockAllLanes.linkFee} | ${lockAndUnlockAllLanes.gasTokenFee} |`,
      `| Token Transfers / Programmable Token Transfers | Lock and Mint / Burn and Mint / Burn and Unlock | Ethereum | Not Ethereum | ${restFromEthereumToNonEthereum.linkFee} | ${restFromEthereumToNonEthereum.gasTokenFee} |`,
      `| Token Transfers / Programmable Token Transfers | Lock and Mint / Burn and Mint / Burn and Unlock | Ethereum | Solana | ${restFromEthereumToSolana.linkFee} | ${restFromEthereumToSolana.gasTokenFee} |`,
      `| Token Transfers / Programmable Token Transfers | Lock and Mint / Burn and Mint / Burn and Unlock | Not Ethereum | Solana | ${restFromNonEthereumToSolana.linkFee} | ${restFromNonEthereumToSolana.gasTokenFee} |`,
      `| Token Transfers / Programmable Token Transfers | Lock and Mint / Burn and Mint / Burn and Unlock | Not Ethereum | Ethereum | ${restFromNonEthereumToEthereum.linkFee} | ${restFromNonEthereumToEthereum.gasTokenFee} |`,
      `| Token Transfers / Programmable Token Transfers | Lock and Mint / Burn and Mint / Burn and Unlock | Not Ethereum | Not Ethereum | ${restFromNonEthereumToNonEthereum.linkFee} | ${restFromNonEthereumToNonEthereum.gasTokenFee} |`,
      `| Messaging | N/A | Ethereum | Not Ethereum | ${messagingFeesFromToEthereum.linkFee} | ${messagingFeesFromToEthereum.gasTokenFee} |`,
      `| Messaging | N/A | Ethereum | Solana | ${messagingFeesFromToEthereum.linkFee} | ${messagingFeesFromToEthereum.gasTokenFee} |`,
      `| Messaging | N/A | Not Ethereum | Solana | ${messagingFeesFromNonEthereumToSolana.linkFee} | ${messagingFeesFromNonEthereumToSolana.gasTokenFee} |`,
      `| Messaging | N/A | Not Ethereum | Ethereum | ${messagingFeesFromToEthereum.linkFee} | ${messagingFeesFromToEthereum.gasTokenFee} |`,
      `| Messaging | N/A | Not Ethereum | Not Ethereum | ${messagingFeesFromNonEthereumToNonEthereum.linkFee} | ${messagingFeesFromNonEthereumToNonEthereum.gasTokenFee} |`,
    ]

    const markdownTable = tableRows.join("\n")

    // Parse the table markdown and insert it
    const tableTree = context.processor.parse(markdownTable)
    if (tableTree && tableTree.children) {
      parent.children.splice(index, 1, ...tableTree.children)
      return index + tableTree.children.length
    }
  } catch (e) {
    console.warn(`Failed to process Billing in ${context.mdxAbsPath}:`, e)
    // Fallback: replace with a note about the table
    parent.children[index] = {
      type: "paragraph",
      children: [
        {
          type: "text",
          value: "(Network fee table - see https://docs.chain.link/ccip/concepts/fees-and-billing for details)",
        } as Literal,
      ],
    } as Parent
  }
}

export function handlePageTabs(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const pages = staticAttribute(node, "pages")
  const showHeader = staticAttribute(node, "showHeader")
  const headerTitle = staticAttribute(node, "headerTitle")
  const headerDescription = staticAttribute(node, "headerDescription")
  if (
    pages === NON_STATIC ||
    !Array.isArray(pages) ||
    showHeader === NON_STATIC ||
    (showHeader !== undefined && typeof showHeader !== "boolean") ||
    headerTitle === NON_STATIC ||
    (headerTitle !== undefined && typeof headerTitle !== "string") ||
    headerDescription === NON_STATIC ||
    (headerDescription !== undefined && typeof headerDescription !== "string")
  ) {
    return dropNode(parent, index)
  }

  const links: { label: string; url: string }[] = []
  for (const pageOrGroup of pages) {
    const group = Array.isArray(pageOrGroup) ? pageOrGroup : [pageOrGroup]
    if (group.length === 0) {
      return dropNode(parent, index)
    }
    const groupPages: { name: string; url: string }[] = []
    for (const page of group) {
      if (
        !page ||
        Array.isArray(page) ||
        typeof page !== "object" ||
        typeof page.name !== "string" ||
        typeof page.url !== "string"
      ) {
        return dropNode(parent, index)
      }
      groupPages.push({ name: page.name, url: page.url })
    }
    links.push({ label: groupPages.map((page) => page.name).join(" / "), url: groupPages[0].url })
  }

  const replacement: Node[] = []
  if (showHeader !== false) {
    replacement.push(headingNode(2, typeof headerTitle === "string" ? headerTitle : "Guide Versions"))
    // Same default as PageTabs.astro.
    const description =
      typeof headerDescription === "string"
        ? headerDescription
        : "This guide is available in multiple versions. Choose the one that matches your needs."
    if (description) replacement.push(paragraphNode([textNode(description)]))
  }
  if (links.length > 0) {
    replacement.push({
      type: "list",
      ordered: false,
      children: links.map(
        ({ label, url }) =>
          ({
            type: "listItem",
            children: [paragraphNode([linkNode(label, url)])],
          }) as Parent
      ),
    } as Parent)
  }
  parent.children.splice(index, 1, ...replacement)
  return index + replacement.length
}

type SlottedElement = { node: MdxJsxNode; parent: Parent; slot: string }

function slottedElements(node: Parent): SlottedElement[] {
  const elements: SlottedElement[] = []
  const collect = (parent: Parent) => {
    for (const child of parent.children || []) {
      if (child.type === "mdxJsxFlowElement" || child.type === "mdxJsxTextElement") {
        const slot = staticAttribute(child as MdxJsxNode, "slot")
        if (typeof slot === "string") elements.push({ node: child as MdxJsxNode, parent, slot })
        continue
      }
      if ((child as Parent).children) collect(child as Parent)
    }
  }
  collect(node)
  return elements
}

/**
 * Tab labels become headings one level below the closest authored heading before the tab block, and never
 * shallower than ###. A fixed ### under a ### network heading left that heading as an empty section, so an agent
 * reading the markdown saw "### Arbitrum Mainnet" with nothing in it. Labels from an earlier tab block are skipped
 * so consecutive blocks under one heading stay siblings.
 */
function tabHeadingDepth(parent: Parent, index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    const sibling = parent.children[i] as Parent & { depth?: number; data?: { tabLabel?: boolean } }
    if (sibling.type !== "heading" || sibling.data?.tabLabel) continue
    return Math.min(6, Math.max(3, (sibling.depth ?? 2) + 1))
  }
  return 3
}

function tabLabelHeading(depth: number, label: string): Parent {
  const heading = headingNode(depth, label)
  heading.data = { tabLabel: true }
  return heading
}

export function handleTabs(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const tabs: { key: string; label: string }[] = []
  const panels = new Map<string, Node[]>()

  for (const { node: child, slot } of slottedElements(node as Parent)) {
    if (slot.startsWith("tab.")) {
      const label = staticChildrenText(child as Parent)
      if (label !== NON_STATIC && label) tabs.push({ key: slot.slice(4), label })
    } else if (slot.startsWith("panel.")) {
      panels.set(slot.slice(6), (child as Parent).children || [])
    }
  }

  const depth = tabHeadingDepth(parent, index)
  const replacement: Node[] = []
  for (const tab of tabs) {
    const panel = panels.get(tab.key)
    if (!panel) continue
    replacement.push(tabLabelHeading(depth, tab.label), ...panel)
  }
  if (replacement.length === 0) {
    return replaceNode(node, parent, index, (node as Parent).children || [])
  }
  return replaceNode(node, parent, index, replacement)
}

export function handlePackageManagerTabs(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const slots = slottedElements(node as Parent)
  const depth = tabHeadingDepth(parent, index)
  const replacement: Node[] = []
  for (const manager of ["npm", "yarn"]) {
    const content = slots.find(({ slot }) => slot === manager)?.node as Parent | undefined
    if (content) replacement.push(tabLabelHeading(depth, manager), ...(content.children || []))
  }
  if (replacement.length === 0) {
    return replaceNode(node, parent, index, (node as Parent).children || [])
  }
  return replaceNode(node, parent, index, replacement)
}

export function handleMethodTabs(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const slots = slottedElements(node as Parent)
  const replacement: Node[] = []
  const methods = [
    { slot: "ui", label: "Platform UI" },
    { slot: "api", label: "API" },
  ]
  // Keep both methods in tab bar order. Bold labels avoid nesting errors under ### sections.
  for (const { slot, label } of methods) {
    const content = slots.find((element) => element.slot === slot)?.node as Parent | undefined
    if (content) {
      replacement.push(paragraphNode([{ type: "strong", children: [textNode(label)] } as Parent]))
      replacement.push(...(content.children || []))
    }
  }
  if (replacement.length === 0) {
    return replaceNode(node, parent, index, (node as Parent).children || [])
  }
  return replaceNode(node, parent, index, replacement)
}

export function handleFragment(node: MdxJsxNode, parent: Parent, index: number): number | void {
  return replaceNode(node, parent, index, (node as Parent).children || [])
}

export function handleAccordion(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const title = staticAttribute(node, "title")
  const number = staticAttribute(node, "number")
  const depth = staticAttribute(node, "depth")
  const titleSlot = slottedElements(node as Parent).find(({ slot }) => slot === "title")
  const slotTitle = titleSlot ? staticChildrenText(titleSlot.node as Parent) : undefined
  if (
    title === NON_STATIC ||
    typeof title !== "string" ||
    number === NON_STATIC ||
    (number !== undefined && typeof number !== "number") ||
    slotTitle === NON_STATIC ||
    (titleSlot && !slotTitle)
  ) {
    return dropNode(parent, index)
  }
  if (titleSlot) {
    titleSlot.parent.children.splice(titleSlot.parent.children.indexOf(titleSlot.node), 1)
  }
  const label = `${typeof number === "number" ? `${number}. ` : ""}${slotTitle || title}`
  const headingDepth = node.name === "AnchoredAccordion" && depth !== 3 && depth !== 4 ? 2 : depth === 4 ? 4 : 3
  const heading = headingNode(headingDepth, label)
  const anchorId = staticAttribute(node, "anchorId")
  if (node.name === "AnchoredAccordion" && typeof anchorId === "string" && anchorId.length > 0) {
    heading.data = { markdownAnchorId: anchorId }
  }
  const replacement: Node[] = [heading, ...((node as Parent).children || [])]
  return replaceNode(node, parent, index, replacement)
}

export function handleGitHubCard(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const title = staticAttribute(node, "title")
  const href = staticAttribute(node, "href")
  const badge = staticAttribute(node, "badge")
  if (typeof title !== "string" || typeof href !== "string" || badge === NON_STATIC) return dropNode(parent, index)
  const label: Node[] = [linkNode(title, href)]
  if (typeof badge === "string") label.push(textNode(` ${badge}`))
  return replaceNode(node, parent, index, [paragraphNode(label), ...((node as Parent).children || [])])
}

export function handleHtmlList(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const start = staticAttribute(node, "start")
  const parsedStart = typeof start === "number" || typeof start === "string" ? Number(start) : 1
  const items: Parent[] = []
  const children = ((node as Parent).children || []).flatMap((child) =>
    child.type === "paragraph" ? (child as Parent).children : [child]
  )
  for (const child of children) {
    if (
      (child.type !== "mdxJsxFlowElement" && child.type !== "mdxJsxTextElement") ||
      (child as MdxJsxNode).name !== "li"
    ) {
      continue
    }
    const item: Parent = { type: "listItem", children: [] }
    // Reuse the flow/phrasing normalization used by all component projections.
    replaceNode({ type: "mdxJsxFlowElement" }, item, 0, (child as Parent).children || [])
    items.push(item)
  }
  return replaceNode(node, parent, index, [
    {
      type: "list",
      ordered: node.name === "ol",
      start: node.name === "ol" && Number.isInteger(parsedStart) ? parsedStart : undefined,
      spread: false,
      children: items,
    } as Parent,
  ])
}

export function handleAddress(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const contractUrl = staticAttribute(node, "contractUrl")
  const address = staticAttribute(node, "address")
  const endLength = staticAttribute(node, "endLength")
  if (
    contractUrl === NON_STATIC ||
    typeof contractUrl !== "string" ||
    address === NON_STATIC ||
    (address !== undefined && typeof address !== "string") ||
    endLength === NON_STATIC ||
    (endLength !== undefined && (typeof endLength !== "number" || !Number.isInteger(endLength) || endLength < 0))
  ) {
    return dropNode(parent, index)
  }

  const value = typeof address === "string" && address ? address : contractUrl.split("/").pop() || contractUrl
  const display =
    typeof endLength === "number" && endLength > 0
      ? `${value.slice(0, endLength + 2)}...${value.slice(-endLength)}`
      : value
  replaceNode(node, parent, index, [linkNode(display, contractUrl)])
}

export function handleCallout(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAside(node, parent, index, context)
}

const SELECTOR_COMPONENTS = {
  AnyApiCallout: { astro: "src/features/any-api/common/AnyApiCallout.astro", attribute: "callout" },
  FeedsCommonCallout: { astro: "src/features/feeds/callouts/FeedsCommonCallout.astro", attribute: "callout" },
  ResourcesCallout: { astro: "src/features/resources/callouts/ResourcesCallout.astro", attribute: "callout" },
  DataStreams: { astro: "src/features/data-streams/common/DataStreams.astro", attribute: "section" },
  VrfDeprecation: { astro: "src/features/vrf/VrfDeprecation.astro", attribute: "version" },
  Common: { astro: "src/features/chainlink-local/Common.astro", attribute: "callout" },
  AceCallout: { astro: "src/features/ace/callouts/AceCallout.astro", attribute: "callout" },
  CrecCommon: { astro: "src/features/crec/common/CrecCommon.astro", attribute: "callout" },
  Vrf2_5Common: { astro: "src/features/vrf/v2-5/Vrf2_5Common.astro", attribute: "callout" },
  Dta: { astro: "src/features/dta/common/Dta.astro", attribute: "section" },
  TokenizedEquityFeeds: {
    astro: "src/features/tokenized-equity-feeds/common/TokenizedEquityFeeds.astro",
    attribute: "section",
  },
  ContentCommon: { astro: "src/features/common/ContentCommon.astro", attribute: "section" },
} as const

export function isSelectorComponent(name: string | null | undefined): name is keyof typeof SELECTOR_COMPONENTS {
  return typeof name === "string" && Object.hasOwn(SELECTOR_COMPONENTS, name)
}

/** Inline the static MDX that a registered Astro selector component renders for its attribute value. */
export function handleSelectorComponent(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  if (!isSelectorComponent(node.name)) return
  return handleAstroSelector(node, parent, index, context, node.name)
}

function handleAstroSelector(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext,
  componentName: keyof typeof SELECTOR_COMPONENTS
): number | void {
  const config = SELECTOR_COMPONENTS[componentName]
  const selector = staticAttribute(node, config.attribute)
  if (typeof selector !== "string") {
    return dropNode(parent, index)
  }

  try {
    const astroPath = resolveExistingWithin(process.cwd(), config.astro)
    if (!astroPath) {
      return dropNode(parent, index)
    }
    const astroDirectory = path.dirname(astroPath)
    const source = fs.readFileSync(astroPath, "utf-8")
    const imports = readStaticDefaultImports(source)
    const conditions = readStaticJsxSelectorConditions(source, config.attribute)

    const importPath = imports.get(conditions.get(selector) || "")
    const markdownPath = importPath && resolveExistingWithin(astroDirectory, importPath)
    if (!markdownPath || path.extname(markdownPath) !== ".mdx") {
      return dropNode(parent, index)
    }
    const markdown = removeLeadingMdxFrontmatter(fs.readFileSync(markdownPath, "utf-8"))
    const tree = context.processor.parse(markdown) as Parent
    parent.children.splice(index, 1, ...(tree.children || []))
    return index
  } catch (e) {
    console.warn(`Failed to process ${componentName} in ${context.mdxAbsPath}:`, e)
    return dropNode(parent, index)
  }
}

export function handleAnyApiCallout(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAstroSelector(node, parent, index, context, "AnyApiCallout")
}

export function handleFeedsCommonCallout(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAstroSelector(node, parent, index, context, "FeedsCommonCallout")
}

export function handleResourcesCallout(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAstroSelector(node, parent, index, context, "ResourcesCallout")
}

export function handleDataStreams(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAstroSelector(node, parent, index, context, "DataStreams")
}

export function handleVrfDeprecation(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  return handleAstroSelector(node, parent, index, context, "VrfDeprecation")
}

function escapeTableCell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ")
}

export function handleSchemaFieldsTable(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const schema = staticAttribute(node, "schema")
  const definition = typeof schema === "string" ? REPORT_SCHEMA_DEFINITIONS[schema] : undefined
  if (!definition) {
    return dropNode(parent, index)
  }
  const rows = [
    "| Field | Type | Description |",
    "| --- | --- | --- |",
    ...definition.fields.map((field) => {
      const description = `${field.description}${field.link ? ` — [${field.link.label}](${field.link.href})` : ""}`
      return `| \`${escapeTableCell(field.field)}\` | \`${escapeTableCell(field.type)}\` | ${escapeTableCell(description)} |`
    }),
  ]
  const tree = context.processor.parse(rows.join("\n")) as Parent
  parent.children.splice(index, 1, ...(tree.children || []))
  return index + (tree.children?.length || 0)
}

// Same type-to-data mapping as the CCIPSendError and CCIPEvent Astro components.
const CCIP_ERROR_FILES: Record<string, string> = {
  erc20: "erc20.json",
  router: "router.json",
  onramp: "onramp.json",
  "rate-limiter": "ratelimiter.json",
  "price-registry": "priceregistry.json",
  pool: "pool.json",
  burnMintERC20: "burnMintERC20.json",
  feequoter: "feequoter.json",
}

const CCIP_EVENT_FILES: Record<string, string> = {
  "onramp-send": "onramp-send.json",
  "pool-send": "pool-send.json",
  "offramp-receive": "offramp-receive.json",
  "router-receive": "router-receive.json",
  "pool-receive": "pool-receive.json",
}

function readCcipReferenceEntries<T>(node: MdxJsxNode, kind: "errors" | "events", files: Record<string, string>): T[] {
  const type = staticAttribute(node, "type")
  const version = staticAttribute(node, "version")
  const file = typeof type === "string" && Object.hasOwn(files, type) ? files[type] : undefined
  if (!file || typeof version !== "string" || !/^v\d+_\d+_\d+$/.test(version)) return []
  const dataPath = resolveExistingWithin(path.resolve("src/config/data/ccip", kind), `${version}/${file}`)
  const entries: unknown = dataPath ? JSON.parse(fs.readFileSync(dataPath, "utf-8")) : []
  return Array.isArray(entries) ? (entries as T[]) : []
}

function replaceWithTable(parent: Parent, index: number, context: ComponentContext, rows: string[][]): number {
  const [header, ...body] = rows
  const markdown = [header, header.map(() => "---"), ...body].map((cells) => `| ${cells.join(" | ")} |`).join("\n")
  const tree = context.processor.parse(markdown) as Parent
  parent.children.splice(index, 1, ...(tree.children || []))
  return index + (tree.children?.length || 0)
}

export function handleSectionWrapper(node: MdxJsxNode, parent: Parent, index: number): number | void {
  const title = staticAttribute(node, "title")
  const depth = staticAttribute(node, "depth")
  const id = staticAttribute(node, "idOverride")
  if (typeof title !== "string" || (depth !== 2 && depth !== 3 && depth !== 4)) return

  const heading = headingNode(depth, title)
  if (typeof id === "string" && id) heading.data = { markdownAnchorId: id }
  return replaceNode(node, parent, index, [heading, ...((node as Parent).children ?? [])])
}

function verifierAddressCell(address: string | undefined, explorerUrl: string | undefined): string {
  if (!address) return "-"
  const code = `\`${escapeTableCell(address)}\``
  return explorerUrl ? `[${code}](${explorerUrl.replace("%s", address)})` : code
}

export function handleStreamsNetworkAddressesTable(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const networkType = staticAttribute(node, "networkType")
  const initialSearch = staticAttribute(node, "initialSearch")
  if (networkType !== undefined && networkType !== "mainnet" && networkType !== "testnet") return
  if (initialSearch !== undefined && typeof initialSearch !== "string") return

  const query = (initialSearch ?? "").toLowerCase().replaceAll(" ", "")
  const environments = networkType ? [networkType] : (["mainnet", "testnet"] as const)
  const rows = [["Network", "Environment", "Verifier proxy or program ID", "Access controller"]]

  for (const environment of environments) {
    for (const network of StreamsNetworksData) {
      const details = network[environment]
      if (!details) continue

      const verifier = details.verifierProgramId ?? details.verifierProxy
      const matches = [network.network, details.label, verifier].some((value) =>
        value?.toLowerCase().replaceAll(" ", "").includes(query)
      )
      if (!matches) continue

      const verifierCell = network.isCanton
        ? "[See Canton integration guide](/data-streams/canton-integration)"
        : verifierAddressCell(verifier, details.explorerUrl)
      rows.push([
        escapeTableCell(details.label),
        environment === "mainnet" ? "Mainnet" : "Testnet",
        details.note ? `${verifierCell}. ${escapeTableCell(details.note)}` : verifierCell,
        verifierAddressCell(details.accessController, details.explorerUrl),
      ])
    }
  }

  return replaceWithTable(parent, index, context, rows)
}

/** Project CCIPSendError as a Markdown table with the columns shown on the page. */
export function handleCcipSendErrors(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const entries = readCcipReferenceEntries<CCIPSendErrorEntry>(node, "errors", CCIP_ERROR_FILES)
  if (entries.length === 0) return dropNode(parent, index)
  const hasParameters = entries.some((entry) => entry.parameters?.length)
  const hasSelector = entries.some((entry) => entry.errorSelector)
  const header = ["Error", ...(hasParameters ? ["Parameters"] : []), ...(hasSelector ? ["Error selector"] : [])]
  const rows = entries.map((entry) => [
    `\`${escapeTableCell(entry.error)}\``,
    ...(hasParameters
      ? [entry.parameters?.map((p) => `\`${escapeTableCell(`${p.type} ${p.name}`)}\``).join(", ") || "-"]
      : []),
    ...(hasSelector ? [entry.errorSelector ? `\`${escapeTableCell(entry.errorSelector)}\`` : "-"] : []),
    escapeTableCell(entry.description),
  ])
  return replaceWithTable(parent, index, context, [[...header, "Description"], ...rows])
}

/** Project CCIPEvent as a Markdown table; parameters use Solidity syntax and keep type links. */
export function handleCcipEvents(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const entries = readCcipReferenceEntries<CCIPEventEntry>(node, "events", CCIP_EVENT_FILES)
  if (entries.length === 0) return dropNode(parent, index)
  const hasParameters = entries.some((entry) => entry.parameters?.length)
  const parameter = (p: NonNullable<CCIPEventEntry["parameters"]>[number]) => {
    const name = escapeTableCell(`${p.indexed ? "indexed " : ""}${p.name}`)
    const type = escapeTableCell(p.type)
    return p.typeLink ? `[\`${type}\`](${p.typeLink}) \`${name}\`` : `\`${type} ${name}\``
  }
  const rows = entries.map((entry) => [
    `\`${escapeTableCell(entry.event)}\``,
    ...(hasParameters ? [entry.parameters?.map(parameter).join(", ") || "-"] : []),
    escapeTableCell(entry.description),
  ])
  return replaceWithTable(parent, index, context, [
    ["Event", ...(hasParameters ? ["Parameters"] : []), "Description"],
    ...rows,
  ])
}

/** Project ChainSelectorCatalog as a Markdown table with the columns shown on the page. */
export function handleChainSelectorCatalog(parent: Parent, index: number, context: ComponentContext): number {
  const rows = getChainSelectorCatalog().map((entry) => [
    `\`${escapeTableCell(entry.name)}\``,
    `\`${entry.selector}\``,
    `\`${escapeTableCell(entry.chainId)}\``,
    entry.chainType,
    entry.networkType,
  ])
  return replaceWithTable(parent, index, context, [
    ["Chain selector name", "Chain selector", "Chain ID", "Chain family", "Network type"],
    ...rows,
  ])
}

export function handleFeedPage(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const dataFeedType = staticAttribute(node, "dataFeedType")
  const ecosystem = staticAttribute(node, "ecosystem")
  const tree = context.processor.parse(
    feedPageMarkdown({
      dataFeedType: typeof dataFeedType === "string" ? dataFeedType : undefined,
      ecosystem: typeof ecosystem === "string" ? ecosystem : undefined,
    })
  ) as Parent
  return replaceNode(node, parent, index, tree.children || [])
}

export function handleMarketPricingRiskTiers(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const product = staticAttribute(node, "product")
  if (product !== undefined && product !== "feeds" && product !== "streams") return dropNode(parent, index)
  const tree = context.processor.parse(marketPricingRiskMarkdown(product)) as Parent
  return replaceNode(node, parent, index, tree.children || [])
}

export function handleStreamsPage(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const ecosystem = staticAttribute(node, "ecosystem")
  const tree = context.processor.parse(
    streamsPageMarkdown({ ecosystem: typeof ecosystem === "string" ? ecosystem : undefined })
  ) as Parent
  return replaceNode(node, parent, index, tree.children || [])
}

/** ReportSchemaTabs: the PageTabs list of report schema pages. */
export function handleReportSchemaTabs(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const contentPath = context.mdxAbsPath.split(`${path.sep}content${path.sep}`).pop() ?? ""
  const pagePath = `/${contentPath.replace(/\\/g, "/").replace(/(\/index)?\.mdx?$/, "")}`
  return replaceNode(node, parent, index, [
    headingNode(2, REPORT_SCHEMA_TABS_HEADER.title),
    paragraphNode([textNode(REPORT_SCHEMA_TABS_HEADER.description)]),
    {
      type: "list",
      ordered: false,
      spread: false,
      children: reportSchemaPagesFor(pagePath).map(
        ({ name, url }) =>
          ({ type: "listItem", spread: false, children: [paragraphNode([linkNode(name, url)])] }) as Parent
      ),
    } as Parent,
  ])
}

/**
 * Components whose rendered content is fixed copy, projected as MDX. Keep each entry in sync with
 * its component.
 */
const STATIC_COMPONENT_MARKDOWN: Record<string, () => string> = {
  // src/components/DownloadButton.tsx
  DownloadButton: () =>
    `[Download the CRE CLI from GitHub Releases](https://github.com/smartcontractkit/cre-cli/releases/tag/${VERSIONS["cre-cli"].LATEST})`,
  // src/features/resources/components/DeveloperCommunicationsCallout.astro
  DeveloperCommunicationsCallout:
    () => `**Subscribe to the latest Chainlink Developer news** using the newsletter form on the [Developer Communications](https://docs.chain.link/resources/developer-communications) page.

### 微信中文开发者社区 (WeChat Chinese Developer Community)

[https://u.wechat.com/MFfVjWlXvRIvwy5_hxFgvaE](https://u.wechat.com/MFfVjWlXvRIvwy5_hxFgvaE)`,
}

export function isStaticMarkdownComponent(name: string | null | undefined): boolean {
  return !!name && Object.hasOwn(STATIC_COMPONENT_MARKDOWN, name)
}

export function handleStaticMarkdownComponent(
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
): number | void {
  const tree = context.processor.parse(STATIC_COMPONENT_MARKDOWN[node.name ?? ""]()) as Parent
  return replaceNode(node, parent, index, tree.children || [])
}
