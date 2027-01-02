#!/usr/bin/env node
/**
 * Keeps the Chainlink Developer Agent Skills page in step with
 * smartcontractkit/chainlink-agent-skills.
 *
 * `npm run sync:agent-skills` reads the skill folders (GitHub `main` by default,
 * or a local checkout with `--repo`) and rewrites the install list between the
 * generated markers on the page. The page is the only state: the install list
 * names every skill, and each skill's section links to its folder.
 *
 * `npm run check:agent-skills` is offline. It verifies that every skill in the
 * install list has a section, and that no section links to a skill that is no
 * longer in the bundle.
 *
 * Section prose and example prompts stay hand-written; only the install list is
 * derived, because everything else is editorial.
 */
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  formatGeneratedBody,
  readGeneratedBlock,
  stripGeneratedBlocks,
  writeGeneratedBlock,
} from "@lib/markdown/generatedBlocks.js"

export type AgentSkill = { name: string; path: string }

export const SKILLS_SOURCE = "smartcontractkit/chainlink-agent-skills"
/** The bundle's default branch. Section links on the page point here too. */
export const REF = "main"
export const INSTALL_BLOCK_ID = "agent-skills-install"
export const PAGE_PATH = "src/content/resources/chainlink-developer-agent-skills.mdx"

export function parseSkillName(raw: string): string | undefined {
  if (!raw.startsWith("---")) return undefined
  const end = raw.indexOf("\n---", 3)
  if (end < 0) return undefined
  return raw.slice(3, end).match(/^name:\s*["']?([\w.-]+)["']?\s*$/m)?.[1]
}

export function toAgentSkill(dir: string, raw: string): AgentSkill {
  const name = parseSkillName(raw)
  if (!name) throw new Error(`${dir}/SKILL.md: missing name in frontmatter`)
  if (name !== dir) throw new Error(`${dir}/SKILL.md: name "${name}" does not match its folder`)
  return { name, path: dir }
}

export function sortSkills(skills: AgentSkill[]): AgentSkill[] {
  return [...skills].sort((a, b) => a.name.localeCompare(b.name))
}

export function renderInstallBlock(skills: AgentSkill[]): string {
  const commands = skills.map((skill) => `npx skills add ${SKILLS_SOURCE} --skill ${skill.name} -g`)
  return ["```shell", ...commands, "```"].join("\n")
}

/** Skill folders linked from the page, in page order. Generated blocks are ignored. */
export function linkedSkillPaths(mdx: string): string[] {
  const pattern = new RegExp(`https://github\\.com/${SKILLS_SOURCE}/tree/${REF}/([\\w.-]+)`, "g")
  return [...stripGeneratedBlocks(mdx).matchAll(pattern)].map((match) => match[1])
}

/** Page order first, then new skills alphabetically, so adding one does not reshuffle the page. */
export function orderSkills(skills: AgentSkill[], mdx: string): AgentSkill[] {
  const rank = new Map(linkedSkillPaths(mdx).map((skillPath, index) => [skillPath, index]))
  return [...skills].sort((a, b) => {
    const rankA = rank.get(a.path) ?? Number.MAX_SAFE_INTEGER
    const rankB = rank.get(b.path) ?? Number.MAX_SAFE_INTEGER
    return rankA === rankB ? a.name.localeCompare(b.name) : rankA - rankB
  })
}

export function findMissingSections(skills: AgentSkill[], mdx: string): AgentSkill[] {
  const linked = new Set(linkedSkillPaths(mdx))
  return skills.filter((skill) => !linked.has(skill.path))
}

export function findStaleSections(skills: AgentSkill[], mdx: string): string[] {
  const known = new Set(skills.map((skill) => skill.path))
  return linkedSkillPaths(mdx).filter((skillPath) => !known.has(skillPath))
}

/** Skills named in the generated install list, in list order. */
export function listedSkills(mdx: string): AgentSkill[] {
  const body = readGeneratedBlock(mdx, INSTALL_BLOCK_ID) ?? ""
  return [...body.matchAll(/--skill ([\w.-]+) -g/g)].map((match) => ({ name: match[1], path: match[1] }))
}

/**
 * Offline invariants: every listed skill has a section, and no section links to a
 * skill that is not listed. Upstream drift is the sync's job, not the check's.
 */
export function checkPage(mdx: string): string[] {
  const skills = listedSkills(mdx)
  const problems = findMissingSections(skills, mdx).map(
    (skill) =>
      `${skill.name} is in the install list but has no section. Add a "## ... Skill" section that links to ` +
      `https://github.com/${SKILLS_SOURCE}/tree/${REF}/${skill.path}.`
  )
  for (const skillPath of findStaleSections(skills, mdx)) {
    problems.push(`${skillPath} has a section but is not in the install list. Run \`npm run sync:agent-skills\`.`)
  }
  return problems
}

async function githubJson<T>(url: string, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "chainlink-docs-agent-skills-sync",
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url, { headers })
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`)
  return (await response.json()) as T
}

export async function fetchSkillsFromGitHub(
  token = process.env.SOURCE_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN
): Promise<AgentSkill[]> {
  const entries = await githubJson<{ name: string; type: string }[]>(
    `https://api.github.com/repos/${SKILLS_SOURCE}/contents?ref=${REF}`,
    token
  )
  const folders = entries.filter((entry) => entry.type === "dir" && entry.name.endsWith("-skill"))
  const skills = await Promise.all(
    folders.map(async ({ name }) => {
      const response = await fetch(`https://raw.githubusercontent.com/${SKILLS_SOURCE}/${REF}/${name}/SKILL.md`)
      if (!response.ok) throw new Error(`${name}/SKILL.md: ${response.status} ${response.statusText}`)
      return toAgentSkill(name, await response.text())
    })
  )
  return sortSkills(skills)
}

export async function readSkillsFromDirectory(root: string): Promise<AgentSkill[]> {
  const entries = await fs.readdir(root, { withFileTypes: true })
  const folders = entries.filter((entry) => entry.isDirectory() && entry.name.endsWith("-skill"))
  const skills = await Promise.all(
    folders.map(async ({ name }) => toAgentSkill(name, await fs.readFile(path.join(root, name, "SKILL.md"), "utf8")))
  )
  return sortSkills(skills)
}

type CliOptions = { repo?: string; check: boolean }

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { check: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--repo") options.repo = argv[++i]
    else if (arg === "--check") options.check = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return options
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2))
  const mdx = await fs.readFile(PAGE_PATH, "utf8")

  if (options.check) {
    const problems = checkPage(mdx)
    if (problems.length > 0) {
      console.error(
        `❌ Agent skills page is out of date (${problems.length} problem${problems.length === 1 ? "" : "s"}):`
      )
      for (const problem of problems) console.error(`  - ${problem}`)
      process.exit(1)
    }
    console.log(`✅ Agent skills page covers all ${listedSkills(mdx).length} skills in the install list`)
    return
  }

  const skills = options.repo ? await readSkillsFromDirectory(options.repo) : await fetchSkillsFromGitHub()
  const body = await formatGeneratedBody(renderInstallBlock(orderSkills(skills, mdx)))
  const updated = writeGeneratedBlock(mdx, INSTALL_BLOCK_ID, body)
  await fs.writeFile(PAGE_PATH, updated)

  console.log(`[agent-skills] ${skills.length} skills from ${SKILLS_SOURCE}@${REF} → ${PAGE_PATH}`)

  const missing = findMissingSections(skills, updated)
  if (missing.length > 0) {
    console.warn(`[agent-skills] ${missing.length} skill(s) still need a section on the page:`)
    for (const skill of missing) {
      console.warn(`  - ${skill.name} → https://github.com/${SKILLS_SOURCE}/tree/${REF}/${skill.path}`)
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(`[agent-skills] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}
