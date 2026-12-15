import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, test } from "@jest/globals"
import { preactModulesMatcher } from "./preactModules.js"

const PREACT = `/** @jsxImportSource preact */\nexport const C = () => <div />\n`
const REACT = `export const C = () => <div />\n`

// A minimal project: Preact and React components side by side, barrels, and a JSONC tsconfig with aliases
const FILES: Record<string, string> = {
  "tsconfig.json": `{
    // comments and trailing commas are valid in a tsconfig
    "compilerOptions": {
      "baseUrl": ".",
      "paths": {
        "~/*": ["src/*"],
        "@components": ["src/components/index.ts"],
        "@components/*": ["src/components/*"],
      },
    },
  }`,
  "src/components/index.ts": `export * from "./Feedback.js"\nexport * from "./ReactWidget.js"\n`,
  "src/components/Feedback.tsx": PREACT,
  "src/components/ReactWidget.tsx": REACT,
  "src/components/Tabs/index.ts": `export { C as Tabs } from "./Tabs.js"\n`,
  "src/components/Tabs/Tabs.tsx": PREACT,
  "src/components/Mixed/index.ts": `export * from "./P.js"\nexport * from "./R.js"\n`,
  "src/components/Mixed/P.tsx": PREACT,
  "src/components/Mixed/R.tsx": REACT,
}

let root: string
let matcher: RegExp

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "preact-modules-"))
  for (const [file, content] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), content)
  }
  // astro.config.ts passes the root with a trailing slash
  matcher = preactModulesMatcher(root + path.sep)
})

afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const abs = (file: string) => path.join(root, file)

describe("preactModulesMatcher", () => {
  test("matches a Preact file by its absolute path (JSX transform, dev islands, Astro < 7.5 builds)", () => {
    expect(matcher.test(abs("src/components/Feedback.tsx"))).toBe(true)
    expect(matcher.test(abs("src/components/Feedback"))).toBe(true)
  })

  test("matches a Preact file by its root-relative path (Astro >= 7.5 build islands)", () => {
    expect(matcher.test("/src/components/Feedback.tsx")).toBe(true)
    expect(matcher.test("/src/components/Feedback")).toBe(true)
    expect(matcher.test("/src/components/Tabs/Tabs.tsx")).toBe(true)
  })

  test("matches a Preact file by its tsconfig aliases", () => {
    expect(matcher.test("~/components/Feedback")).toBe(true)
    expect(matcher.test("~/components/Feedback.tsx")).toBe(true)
    expect(matcher.test("@components/Feedback")).toBe(true)
  })

  test("accepts a query string on every spelling", () => {
    expect(matcher.test(abs("src/components/Feedback.tsx") + "?v=123")).toBe(true)
    expect(matcher.test("/src/components/Feedback.tsx?v=123")).toBe(true)
    expect(matcher.test("~/components/Feedback?v=123")).toBe(true)
  })

  test("matches a barrel that only re-exports Preact components, as a file and as a directory", () => {
    expect(matcher.test(abs("src/components/Tabs/index.ts"))).toBe(true)
    expect(matcher.test(abs("src/components/Tabs"))).toBe(true)
    expect(matcher.test("/src/components/Tabs/index.ts")).toBe(true)
    expect(matcher.test("@components/Tabs")).toBe(true)
    expect(matcher.test("~/components/Tabs/index")).toBe(true)
  })

  test("leaves barrels that mix both frameworks to React, but still matches their Preact files", () => {
    expect(matcher.test(abs("src/components/Mixed/index.ts"))).toBe(false)
    expect(matcher.test(abs("src/components/Mixed"))).toBe(false)
    expect(matcher.test("/src/components/Mixed/index.ts")).toBe(false)
    expect(matcher.test("@components/Mixed")).toBe(false)
    expect(matcher.test("@components")).toBe(false)
    expect(matcher.test("/src/components/index.ts")).toBe(false)
    expect(matcher.test("/src/components/Mixed/P.tsx")).toBe(true)
  })

  test("never matches a React file, whatever the spelling", () => {
    for (const id of [
      abs("src/components/ReactWidget.tsx"),
      abs("src/components/ReactWidget"),
      "/src/components/ReactWidget.tsx",
      "~/components/ReactWidget",
      "@components/ReactWidget",
      "/src/components/Mixed/R.tsx",
    ]) {
      expect(matcher.test(id)).toBe(false)
    }
  })

  test("is anchored: a longer or shorter path that merely contains a Preact path does not match", () => {
    expect(matcher.test("/other/src/components/Feedback.tsx")).toBe(false)
    expect(matcher.test("src/components/Feedback.tsx")).toBe(false)
    expect(matcher.test("/src/components/Feedback.tsx.bak")).toBe(false)
    expect(matcher.test("/src/components/FeedbackForm.tsx")).toBe(false)
  })
})
