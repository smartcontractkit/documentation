import { describe, expect, test } from "@jest/globals"
import { writeGeneratedBlock } from "@lib/markdown/generatedBlocks.js"
import {
  checkPage,
  findMissingSections,
  findStaleSections,
  INSTALL_BLOCK_ID,
  linkedSkillPaths,
  listedSkills,
  orderSkills,
  parseSkillName,
  renderInstallBlock,
  sortSkills,
  toAgentSkill,
  type AgentSkill,
} from "./sync-agent-skills.js"

const SKILL_MD = `---
name: chainlink-ccip-skill
description: "Handles CCIP."
license: MIT
metadata:
  version: "0.0.15"
---

# Chainlink CCIP Skill
`

const skills: AgentSkill[] = sortSkills([
  { name: "chainlink-ccip-skill", path: "chainlink-ccip-skill" },
  { name: "chainlink-cre-skill", path: "chainlink-cre-skill" },
])

const ccipSection =
  "## CCIP Skill\n\n[This skill](https://github.com/smartcontractkit/chainlink-agent-skills/tree/main/chainlink-ccip-skill) covers CCIP."
const creSection =
  "## CRE Skill\n\n[This skill](https://github.com/smartcontractkit/chainlink-agent-skills/tree/main/chainlink-cre-skill) covers CRE."

function page(installBlock: string, sections: string[]): string {
  const markers = `{/* BEGIN GENERATED: ${INSTALL_BLOCK_ID} */}\n{/* END GENERATED: ${INSTALL_BLOCK_ID} */}`
  return [
    "---",
    'title: "Chainlink Developer Agent Skills"',
    "---",
    "",
    "### Install a single skill globally (optional)",
    "",
    writeGeneratedBlock(markers, INSTALL_BLOCK_ID, installBlock),
    "",
    ...sections,
    "",
  ].join("\n")
}

describe("skill frontmatter", () => {
  test("reads the name", () => {
    expect(parseSkillName(SKILL_MD)).toBe("chainlink-ccip-skill")
  })

  test("rejects a folder whose SKILL.md name does not match", () => {
    expect(() => toAgentSkill("chainlink-vrf-skill", SKILL_MD)).toThrow(/does not match its folder/)
  })

  test("rejects a SKILL.md without a name", () => {
    expect(() => toAgentSkill("chainlink-ccip-skill", "# No frontmatter")).toThrow(/missing name/)
  })
})

describe("install block", () => {
  test("renders one global install command per skill", () => {
    expect(renderInstallBlock(skills)).toBe(
      [
        "```shell",
        "npx skills add smartcontractkit/chainlink-agent-skills --skill chainlink-ccip-skill -g",
        "npx skills add smartcontractkit/chainlink-agent-skills --skill chainlink-cre-skill -g",
        "```",
      ].join("\n")
    )
  })

  test("keeps page order for known skills and appends new ones alphabetically", () => {
    const mdx = page("", [creSection, ccipSection])
    const withNew = sortSkills([...skills, { name: "chainlink-ace-skill", path: "chainlink-ace-skill" }])
    expect(orderSkills(withNew, mdx).map((skill) => skill.name)).toEqual([
      "chainlink-cre-skill",
      "chainlink-ccip-skill",
      "chainlink-ace-skill",
    ])
  })

  test("reads the listed skills back out of the block", () => {
    expect(listedSkills(page(renderInstallBlock(skills), [])).map((skill) => skill.name)).toEqual([
      "chainlink-ccip-skill",
      "chainlink-cre-skill",
    ])
  })
})

describe("page coverage", () => {
  test("accepts a page whose sections match the install list", () => {
    expect(checkPage(page(renderInstallBlock(skills), [ccipSection, creSection]))).toEqual([])
  })

  test("reports a listed skill without a section", () => {
    const mdx = page(renderInstallBlock(skills), [ccipSection])
    expect(checkPage(mdx)).toEqual([expect.stringContaining("chainlink-cre-skill is in the install list")])
  })

  test("reports a section for a skill that is not listed", () => {
    const gone =
      "## Gone Skill\n\n[gone](https://github.com/smartcontractkit/chainlink-agent-skills/tree/main/chainlink-gone-skill)"
    const mdx = page(renderInstallBlock(skills), [ccipSection, creSection, gone])
    expect(checkPage(mdx)).toEqual([expect.stringContaining("chainlink-gone-skill has a section")])
  })

  test("ignores links inside the generated block", () => {
    const mdx = page(renderInstallBlock(skills), [ccipSection])
    expect(linkedSkillPaths(mdx)).toEqual(["chainlink-ccip-skill"])
    expect(findMissingSections(skills, mdx).map((skill) => skill.name)).toEqual(["chainlink-cre-skill"])
    expect(findStaleSections(skills, mdx)).toEqual([])
  })
})
