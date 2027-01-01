/**
 * Core markdown transformation using unified/remark pipeline
 */

import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkMdx from "remark-mdx"
import remarkGfm from "remark-gfm"
import remarkStringify from "remark-stringify"
import { SKIP, visit } from "unist-util-visit"
import type { Node, Parent, Literal } from "unist"
import type { TransformConfig, MdxJsxNode, ComponentContext, DroppedComponent } from "./types.js"
import {
  handleCcipCommon,
  handleCodeHighlightBlock,
  handleCodeHighlightBlockMulti,
  handleCopyText,
  handleDiv,
  handleAside,
  handleInlineAsideParagraph,
  handleClickToZoom,
  handleCodeSample,
  handleBilling,
  handleDocCards,
  handleDocCard,
  handlePageTabs,
  handleTabs,
  handlePackageManagerTabs,
  handleMethodTabs,
  handleFragment,
  handleAccordion,
  handleGitHubCard,
  handleHtmlList,
  handleAddress,
  handleCallout,
  handleAnyApiCallout,
  handleFeedsCommonCallout,
  handleResourcesCallout,
  handleDataStreams,
  handleVrfDeprecation,
  handleSelectorComponent,
  isSelectorComponent,
  handleSchemaFieldsTable,
  handleSectionWrapper,
  handleStreamsNetworkAddressesTable,
  handleCcipSendErrors,
  handleCcipEvents,
  handleChainSelectorCatalog,
  handleFeedPage,
  handleProductOnly,
  handleProductSection,
  handleRequiredRole,
  handleLandingComponent,
  handleMarketPricingRiskTiers,
  handleStreamsPage,
  handleReportSchemaTabs,
  handleStaticMarkdownComponent,
  isStaticMarkdownComponent,
  isLandingComponent,
  collectStaticScope,
  loadCcipCommonMapping,
  replaceNode,
  staticEstreeValue,
  type StaticScope,
} from "./componentHandlers.js"
import fs from "fs"
import path from "path"
import { removeLeadingMdxFrontmatter } from "./sourceScanners.js"

function staticMdxString(value: unknown, scope?: StaticScope): string | undefined {
  const expression = (
    value as { data?: { estree?: { body?: { expression?: Parameters<typeof staticEstreeValue>[0] }[] } } } | undefined
  )?.data?.estree?.body?.[0]?.expression
  const staticValue = staticEstreeValue(expression, scope)
  return typeof staticValue === "string" ? staticValue : undefined
}

/** Whether a node still renders visible text after component projection. */
function hasRenderableContent(node: Parent): boolean {
  return (node.children ?? []).some((child) => {
    if (child.type === "text") return String((child as Literal).value).trim().length > 0
    if (child.type === "paragraph") return hasRenderableContent(child as Parent)
    return true
  })
}

/** Keep an explicit JSX space inline with adjacent source text, including soft source line breaks. */
function replaceInlineJsxSpace(parent: Parent, index: number): number {
  const previous = parent.children[index - 1]
  const next = parent.children[index + 1]
  const previousText = previous?.type === "text" ? (previous as Literal) : undefined
  const nextText = next?.type === "text" ? (next as Literal) : undefined

  // Generated text (for example, {"\n"}) keeps its intentional whitespace.
  // Hard breaks and block boundaries are separate nodes and are never crossed.
  if (previousText?.position) {
    previousText.value = String(previousText.value).replace(/[ \t]*\r?\n[ \t]*$/, "")
  }
  if (nextText?.position) {
    nextText.value = String(nextText.value).replace(/^[ \t]*\r?\n[ \t]*/, "")
  }
  if (previousText) {
    previousText.value = String(previousText.value) + " " + (nextText ? String(nextText.value) : "")
    parent.children.splice(index, nextText ? 2 : 1)
    return index
  }
  if (nextText) {
    nextText.value = " " + String(nextText.value)
    parent.children.splice(index, 1)
    return index
  }
  return replaceNode({ type: "mdxTextExpression" }, parent, index, [{ type: "text", value: " " } as Literal])
}

/**
 * Preprocess CcipCommon components by inlining their content
 * Inlined MDX components continue through the normal remark AST visitor
 * @param markdown - Raw markdown content
 * @returns Markdown with CcipCommon components replaced by their content
 */
function preprocessCcipCommon(markdown: string): string {
  const ccipCommonRegex = /<CcipCommon\s+callout="(\w+)"\s*\/>/g
  let preprocessedMarkdown = markdown

  for (const match of markdown.matchAll(ccipCommonRegex)) {
    const [fullMatch, calloutName] = match
    const calloutFileMap = loadCcipCommonMapping()
    const fileName = calloutFileMap[calloutName]

    if (fileName) {
      let calloutPath: string | undefined
      try {
        const ccipRoot = fs.realpathSync(path.resolve("src/features/ccip"))
        const candidate = fs.realpathSync(path.resolve(ccipRoot, fileName))
        if (candidate === ccipRoot || candidate.startsWith(ccipRoot + path.sep)) calloutPath = candidate
      } catch {
        // Missing or escaping selector targets remain unexpanded and are dropped by the AST visitor.
      }
      if (calloutPath) {
        let calloutContent = fs.readFileSync(calloutPath, "utf-8")

        // Strip frontmatter if present
        calloutContent = removeLeadingMdxFrontmatter(calloutContent)

        // Strip import statements
        calloutContent = calloutContent.replace(/^import\s+.+$/gm, "").trim()

        // Replace the CcipCommon tag with the inlined content
        preprocessedMarkdown = preprocessedMarkdown.replace(fullMatch, "\n\n" + calloutContent + "\n\n")
      }
    }
  }

  return preprocessedMarkdown
}

/**
 * Transform markdown content using unified/remark pipeline
 * @param markdown - Raw markdown content
 * @param mdxAbsPath - Absolute path to the MDX file
 * @param config - Transformation configuration
 * @returns Transformed markdown string
 */
export async function transformMarkdown(
  markdown: string,
  mdxAbsPath: string,
  config: Partial<TransformConfig> = {}
): Promise<string> {
  const { targetLanguage, productContext } = config
  const drops: DroppedComponent[] = []

  // Inline CcipCommon content before AST parsing so embedded components reach the normal AST handlers.
  const preprocessedMarkdown = preprocessCcipCommon(markdown)

  // Create unified processor with remark plugins
  const processor = unified()
    .use(remarkParse)
    .use(remarkMdx)
    .use(remarkGfm)
    .use(() => (tree: Node) => {
      // Create context for component handlers
      const context: ComponentContext = {
        mdxAbsPath,
        markdown,
        targetLanguage,
        productContext,
        staticScope: collectStaticScope(tree),
        processor,
      }
      const scope = context.staticScope as StaticScope

      const projectNode = (node: Node, index: number | undefined, parent: Parent | undefined) => {
        if (!parent || typeof index !== "number") return

        // Handle CodeHighlightBlockMulti
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CodeHighlightBlockMulti") {
          return handleCodeHighlightBlockMulti(node as MdxJsxNode, parent, index, context)
        }

        // Handle CodeHighlightBlock
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CodeHighlightBlock") {
          return handleCodeHighlightBlock(node as MdxJsxNode, parent, index, context)
        }

        // Handle CcipCommon
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CcipCommon") {
          return handleCcipCommon(node as MdxJsxNode, parent, index, context)
        }

        // Handle product-scoped blocks and inline content
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "ProductSection") {
          return handleProductSection(node as MdxJsxNode, parent, index, context)
        }
        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          (node as MdxJsxNode).name === "ProductOnly"
        ) {
          return handleProductOnly(node as MdxJsxNode, parent, index, context)
        }

        // Handle RequiredRole
        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          (node as MdxJsxNode).name === "RequiredRole"
        ) {
          return handleRequiredRole(node as MdxJsxNode, parent, index, context)
        }

        // Handle Aside
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "Aside") {
          return handleAside(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "paragraph") {
          const projected = handleInlineAsideParagraph(node as Parent, parent, index, context)
          if (typeof projected === "number") return projected
        }

        // Handle ClickToZoom
        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          (node as MdxJsxNode).name === "ClickToZoom"
        ) {
          return handleClickToZoom(node as MdxJsxNode, parent, index, context)
        }

        // Handle CodeSample
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CodeSample") {
          return handleCodeSample(node as MdxJsxNode, parent, index, context)
        }

        // Handle Billing
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "Billing") {
          return handleBilling(parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "PageTabs") {
          return handlePageTabs(node as MdxJsxNode, parent, index)
        }

        if (
          node.type === "mdxJsxFlowElement" &&
          ((node as MdxJsxNode).name === "Tabs" || (node as MdxJsxNode).name === "TabsContent")
        ) {
          return handleTabs(node as MdxJsxNode, parent, index)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "PackageManagerTabs") {
          return handlePackageManagerTabs(node as MdxJsxNode, parent, index)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "MethodTabs") {
          return handleMethodTabs(node as MdxJsxNode, parent, index)
        }

        if (
          node.type === "mdxJsxFlowElement" &&
          ((node as MdxJsxNode).name === "Accordion" || (node as MdxJsxNode).name === "AnchoredAccordion")
        ) {
          return handleAccordion(node as MdxJsxNode, parent, index)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "GitHubCard") {
          return handleGitHubCard(node as MdxJsxNode, parent, index)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "Callout") {
          return handleCallout(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "AnyApiCallout") {
          return handleAnyApiCallout(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "FeedsCommonCallout") {
          return handleFeedsCommonCallout(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "ResourcesCallout") {
          return handleResourcesCallout(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "DataStreams") {
          return handleDataStreams(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "VrfDeprecation") {
          return handleVrfDeprecation(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && isSelectorComponent((node as MdxJsxNode).name)) {
          return handleSelectorComponent(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "SchemaFieldsTable") {
          return handleSchemaFieldsTable(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "SectionWrapper") {
          const projected = handleSectionWrapper(node as MdxJsxNode, parent, index)
          if (typeof projected === "number") return projected
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "StreamsNetworkAddressesTable") {
          const projected = handleStreamsNetworkAddressesTable(node as MdxJsxNode, parent, index, context)
          if (typeof projected === "number") return projected
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CCIPSendError") {
          return handleCcipSendErrors(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "CCIPEvent") {
          return handleCcipEvents(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "ChainSelectorCatalog") {
          return handleChainSelectorCatalog(parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "FeedPage") {
          return handleFeedPage(node as MdxJsxNode, parent, index, context)
        }

        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          (node as MdxJsxNode).name === "Address"
        ) {
          return handleAddress(node as MdxJsxNode, parent, index)
        }

        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          ["Fragment", "GitHubCards", "OverviewWrapper", "RateLimitHeadroom", "VaultAdapterDeposit"].includes(
            (node as MdxJsxNode).name ?? ""
          )
        ) {
          return handleFragment(node as MdxJsxNode, parent, index)
        }

        if (node.type === "mdxJsxFlowElement" && isStaticMarkdownComponent((node as MdxJsxNode).name)) {
          return handleStaticMarkdownComponent(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "ReportSchemaTabs") {
          return handleReportSchemaTabs(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "StreamsPage") {
          return handleStreamsPage(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "MarketPricingRiskTiers") {
          return handleMarketPricingRiskTiers(node as MdxJsxNode, parent, index, context)
        }

        if (node.type === "mdxJsxFlowElement" && isLandingComponent((node as MdxJsxNode).name)) {
          return handleLandingComponent(node as MdxJsxNode, parent, index, context)
        }

        // Handle DocCards
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "DocCards") {
          return handleDocCards(node as MdxJsxNode, parent, index)
        }

        // Handle DocCard
        if (node.type === "mdxJsxFlowElement" && (node as MdxJsxNode).name === "DocCard") {
          return handleDocCard(node as MdxJsxNode, parent, index)
        }

        if (
          (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          (node as MdxJsxNode).name === "CopyText"
        ) {
          return handleCopyText(node as MdxJsxNode, parent, index)
        }

        // Handle MDX JSX text elements
        if (node.type === "mdxJsxTextElement") {
          const nodeName = (node as MdxJsxNode).name

          // Handle <div> tags (often used for styling in tables)
          if (nodeName === "div" && (node as Parent).children) {
            return handleDiv(node as MdxJsxNode, parent, index)
          }
        }

        if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
          const mdxNode = node as MdxJsxNode
          const nodeName = mdxNode.name
          const children = (mdxNode as Parent).children || []

          if (nodeName === "img" && mdxNode.attributes?.some(({ name, value }) => name === "alt" && value === "")) {
            return replaceNode(mdxNode, parent, index, [])
          }

          if (nodeName === "ol" || (nodeName === "ul" && mdxNode.type === "mdxJsxFlowElement")) {
            return handleHtmlList(mdxNode, parent, index)
          }

          if (nodeName === "a") {
            const hrefAttribute = mdxNode.attributes?.find((attribute) => attribute.name === "href")
            const href =
              typeof hrefAttribute?.value === "string"
                ? hrefAttribute.value
                : staticMdxString(hrefAttribute?.value, scope)
            if (href !== undefined) {
              return replaceNode(mdxNode, parent, index, [
                { type: "link", url: href, children } as Parent & { url: string },
              ])
            }
            return replaceNode(mdxNode, parent, index, children)
          }

          if (nodeName === "code") {
            let value = ""
            for (const child of children) {
              if (child.type === "text") value += String((child as Literal).value)
              else if (child.type === "mdxTextExpression" || child.type === "mdxFlowExpression") {
                value += staticMdxString(child, scope) ?? ""
              }
            }
            return replaceNode(mdxNode, parent, index, [{ type: "inlineCode", value } as Literal])
          }

          if (nodeName === "b" || nodeName === "strong") {
            return replaceNode(mdxNode, parent, index, [{ type: "strong", children } as Parent])
          }

          if (nodeName === "em" || nodeName === "i") {
            return replaceNode(mdxNode, parent, index, [{ type: "emphasis", children } as Parent])
          }

          if (nodeName === "ul") {
            const replacement: Node[] = []
            let listItemCount = 0
            for (const child of children) {
              if (
                (child.type === "mdxJsxFlowElement" || child.type === "mdxJsxTextElement") &&
                (child as MdxJsxNode).name === "li"
              ) {
                if (listItemCount > 0) replacement.push({ type: "text", value: "; " } as Literal)
                replacement.push(...((child as Parent).children || []))
                listItemCount++
              } else if (child.type !== "text" || String((child as Literal).value).trim()) {
                replacement.push(child)
              }
            }
            return replaceNode(mdxNode, parent, index, replacement)
          }

          // ponytail: unwrap HTML tables to text; emit markdown tables if agents need grid structure
          if (
            nodeName === "li" ||
            nodeName === "sub" ||
            nodeName === "span" ||
            nodeName === "p" ||
            nodeName === "div" ||
            nodeName === "center" ||
            nodeName === "table" ||
            nodeName === "thead" ||
            nodeName === "tbody" ||
            nodeName === "tr" ||
            nodeName === "th" ||
            nodeName === "td" ||
            ((nodeName === "br" || nodeName === "nobr") && children.length > 0)
          ) {
            return replaceNode(mdxNode, parent, index, children)
          }

          if (nodeName === "br" || nodeName === "nobr") {
            parent.children.splice(index, 1)
            return index
          }
        }

        if (node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") {
          const value = staticMdxString(node, scope)
          if (value === undefined) return replaceNode(node, parent, index, [])
          if (node.type === "mdxFlowExpression" && !value.trim()) return replaceNode(node, parent, index, [])
          if (node.type === "mdxTextExpression" && value === " ") return replaceInlineJsxSpace(parent, index)
          return replaceNode(node, parent, index, [{ type: "text", value } as Literal])
        }

        // Drop MDX/import/export nodes except the explicitly projected component names above.
        if (
          ((node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
            (node as MdxJsxNode).name !== "Aside" &&
            (node as MdxJsxNode).name !== "RequiredRole" &&
            (node as MdxJsxNode).name !== "CcipCommon" &&
            (node as MdxJsxNode).name !== "ClickToZoom" &&
            (node as MdxJsxNode).name !== "CodeSample" &&
            (node as MdxJsxNode).name !== "Billing" &&
            (node as MdxJsxNode).name !== "PageTabs" &&
            (node as MdxJsxNode).name !== "Tabs" &&
            (node as MdxJsxNode).name !== "TabsContent" &&
            (node as MdxJsxNode).name !== "PackageManagerTabs" &&
            (node as MdxJsxNode).name !== "Fragment" &&
            (node as MdxJsxNode).name !== "Accordion" &&
            (node as MdxJsxNode).name !== "Address" &&
            (node as MdxJsxNode).name !== "Callout" &&
            (node as MdxJsxNode).name !== "AnyApiCallout" &&
            (node as MdxJsxNode).name !== "FeedsCommonCallout" &&
            (node as MdxJsxNode).name !== "ResourcesCallout" &&
            (node as MdxJsxNode).name !== "DataStreams" &&
            (node as MdxJsxNode).name !== "SchemaFieldsTable" &&
            (node as MdxJsxNode).name !== "FeedPage" &&
            (node as MdxJsxNode).name !== "DocCards" &&
            (node as MdxJsxNode).name !== "DocCard") ||
          node.type === "mdxjsEsm" ||
          node.type === "import" ||
          node.type === "export" ||
          node.type === "html"
        ) {
          if (config.onDropComponent && (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement")) {
            drops.push({ name: (node as MdxJsxNode).name ?? "anonymous" })
          }
          parent.children.splice(index, 1)
          return index
        }

        // Note: We preserve link nodes as-is so they're rendered as markdown links [text](url)
      }
      visit(tree, (node, index, parent) => {
        const nextIndex = projectNode(node, index, parent)
        // A replaced node is detached. Traverse its replacement instead of mutating its old children.
        return typeof nextIndex === "number" ? ([SKIP, nextIndex] as [typeof SKIP, number]) : undefined
      })
      // Product-scoped content can leave an empty list item behind. Drop those so
      // the Markdown export does not contain stray bullets.
      visit(tree, "list", (node) => {
        const list = node as Parent
        list.children = list.children.filter(
          (child) => child.type !== "listItem" || hasRenderableContent(child as Parent)
        )
      })
      // Materialize generated anchors after projection, which continues to drop source HTML.
      visit(tree, "heading", (node) => {
        const heading = node as Parent
        const anchorId = (heading.data as { markdownAnchorId?: unknown } | undefined)?.markdownAnchorId
        if (typeof anchorId !== "string") return
        const escapedId = anchorId
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\\/g, "&#92;")
        heading.children.push(
          { type: "text", value: " " } as Literal,
          { type: "html", value: `<a id="${escapedId}"></a>` } as Literal
        )
      })
    })
    .use(remarkStringify, {
      fences: true,
      bullet: "-",
    })

  const file = await processor.process(preprocessedMarkdown)
  let result = String(file)

  // Remove any JSX comments that might have slipped through as text
  result = result
    .split("\n")
    .filter((line) => !line.trim().match(/^{\/\*.*?\*\/}$/))
    .join("\n")

  // A failed normal/sanitized attempt must not emit events for output that was abandoned.
  for (const drop of drops) {
    try {
      config.onDropComponent?.(drop)
    } catch {
      // Observers cannot change Markdown output or trigger a fallback/retry.
    }
  }

  return result
}

/**
 * Transform a single page to markdown with metadata
 * @param mdxContent - Raw MDX content
 * @param mdxAbsPath - Absolute path to MDX file
 * @param config - Transformation configuration
 * @returns Transformed markdown with frontmatter
 */
export async function transformPageToMarkdown(
  mdxContent: string,
  mdxAbsPath: string,
  config: Partial<TransformConfig> = {}
): Promise<string> {
  // Transform the markdown
  const transformed = await transformMarkdown(mdxContent, mdxAbsPath, config)

  return transformed
}
