/**
 * Type definitions for markdown transformation library
 */

import type { Node, Parent } from "unist"

/**
 * Metadata about a documentation page
 */
export interface PageMetadata {
  /** Page title */
  title: string
  /** Canonical URL */
  sourceUrl: string
  /** Last modified date (ISO string) */
  lastModified?: string
  /** Section (e.g., 'ccip', 'vrf') */
  section?: string
  /** SDK language (for language-specific pages) */
  sdkLang?: string
}

/**
 * Frontmatter extracted from MDX files
 */
export interface Frontmatter {
  /** Raw body content (without frontmatter) */
  body: string
  /** Page title from frontmatter */
  fmTitle?: string
  /** Last modified date from metadata */
  fmLastModified?: string
  /** SDK language */
  sdkLang?: string
  /** Top-level frontmatter `description`, when it is a single-line quoted string */
  fmDescription?: string
  /** The "What's next" links from frontmatter `whatsnext`, as [label, url] pairs in source order */
  whatsNext?: [string, string][]
}

/**
 * MDX JSX attribute
 */
export interface MdxJsxAttribute {
  name: string
  value?: string | { value: string } | { data?: { estree?: { body?: unknown[] } } }
}

/**
 * MDX JSX node in the AST
 */
export interface MdxJsxNode extends Node {
  name?: string
  attributes?: MdxJsxAttribute[]
}

/**
 * Context passed to component handlers
 */
export interface ComponentContext {
  /** Absolute path to the MDX file being processed */
  mdxAbsPath: string
  /** Original markdown content */
  markdown: string
  /** Target language (if any) */
  targetLanguage?: string
  /** Product docs context (for example, "cre"), used by product-scoped components */
  productContext?: string
  /** Statically evaluable `export const` values of the page, by name */
  staticScope?: ReadonlyMap<string, unknown>
  /** Unified processor instance */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  processor: any
}

/**
 * Handler function for custom components
 */
export type ComponentHandler = (
  node: MdxJsxNode,
  parent: Parent,
  index: number,
  context: ComponentContext
) => number | void

/** An unhandled JSX subtree removed by a successful transform. */
export interface DroppedComponent {
  name: string
}

/**
 * Configuration for markdown transformation
 */
export interface TransformConfig {
  /** Base URL for the documentation site */
  siteBase: string
  /** Target language for language-specific content */
  targetLanguage?: string
  /** Product docs context (for example, "cre"), used by product-scoped components */
  productContext?: string
  /** Whether to include frontmatter in output */
  includeFrontmatter?: boolean
  /** Custom component handlers */
  componentHandlers?: Record<string, ComponentHandler>
  /** Synchronous, best-effort observer. Events are delivered only after a successful transform. */
  onDropComponent?: (drop: DroppedComponent) => void
}

/**
 * Result of markdown transformation
 */
export interface TransformResult {
  /** The transformed markdown content */
  markdown: string
  /** Metadata extracted from the page */
  metadata: PageMetadata
}

/**
 * Code block with metadata
 */
export interface CodeBlock {
  /** Programming language */
  lang: string
  /** Code content */
  value: string
  /** Optional title */
  title?: string
}

export type MarkdownArtifact = {
  requestPath: string
  routeKind: "normal" | "special" | "selector" | "redirect"
  transformMode: "normal" | "sanitized" | "fallback" | "replacement"
  sourcePath?: string
  markdown: string
}
