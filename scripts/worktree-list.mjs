#!/usr/bin/env node
// List git worktrees and the Astro dev server running in each one.
//
// Usage: npm run worktree:list

import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM means the process exists but belongs to another user.
    return error.code === "EPERM"
  }
}

function readDevServer(worktreePath) {
  const lockFile = path.join(worktreePath, ".astro", "dev.json")
  try {
    const data = JSON.parse(readFileSync(lockFile, "utf8"))
    return isAlive(data.pid) ? data : null
  } catch {
    return null
  }
}

function listWorktrees() {
  const output = execFileSync("git", ["worktree", "list", "--porcelain"], { encoding: "utf8" })
  const worktrees = []
  let current = null

  for (const line of output.split("\n")) {
    if (line.startsWith("worktree ")) {
      current = { path: line.slice("worktree ".length), branch: "(detached)" }
      worktrees.push(current)
    } else if (line.startsWith("branch ") && current) {
      current.branch = line.slice("branch ".length).replace(/^refs\/heads\//, "")
    }
  }

  return worktrees
}

let worktrees
try {
  worktrees = listWorktrees()
} catch (error) {
  console.error(`Failed to list git worktrees: ${error.message}`)
  process.exit(1)
}

const rows = worktrees.map((worktree) => {
  const server = readDevServer(worktree.path)
  return {
    branch: worktree.branch,
    path: worktree.path,
    server: server ? `${server.url} (pid ${server.pid})` : "-",
  }
})

const branchWidth = Math.max("BRANCH".length, ...rows.map((row) => row.branch.length))
const pathWidth = Math.max("PATH".length, ...rows.map((row) => row.path.length))

console.log(`${"BRANCH".padEnd(branchWidth)}  ${"PATH".padEnd(pathWidth)}  DEV SERVER`)
for (const row of rows) {
  console.log(`${row.branch.padEnd(branchWidth)}  ${row.path.padEnd(pathWidth)}  ${row.server}`)
}
