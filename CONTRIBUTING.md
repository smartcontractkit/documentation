# Contributing to the Chainlink Documentation

PRs are welcome! We try to keep a clean commit history, so we'll follow a standard process:

- Create a PR
  - If your PR contains multiple commits, we'll ask you to squash them
  - If your PR has conflicts with `main`, we'll ask you to rebase it
- Someone will review your PR
- Your PR will be merged, amended, closed, or you'll be asked for changes

## Standards

- Commit messages
  - Start with a present tense verb
  - Keep your commit headline short but sufficient to understand the scope and focus of the change.
  - Changes are often formatted like `add doc X`, `fix page Y`, `improve docs for Z`.
  - Example: "`update contract addresses for BNB Chain`".
- If you touch any infrastructure, make sure it builds with `npm run build`
  - If you haven't already, `npm install -g astro`
- Trust the autoformatter (prettier)
- Make sure images are optimized and compressed
- Keep images < 20kb whenever possible to keep the site fast and the repo small (try [trimage](https://trimage.org/))

## Working in a git worktree

Create worktrees anywhere you like, for example `../documentation-my-branch`:

```shell
git worktree add ../documentation-my-branch -b my-branch
cd ../documentation-my-branch
npm run dev
```

No extra setup step is needed. The `.husky/post-checkout` hook runs automatically after `git worktree add` and links the primary checkout's `node_modules` and `.env`/`.env.local` into the new worktree, so dependencies, environment files, and git hooks behave the same as in the primary checkout.

- Run `npm install` in the primary checkout when dependencies change. If a worktree's branch changes them, run `npm install` in that worktree; npm replaces the linked `node_modules` with a separate install.
- Each worktree keeps its own Vite/Astro caches in `.cache`. If port 4321 is taken, Astro chooses the next free port and prints the URL; pass `--port` (for example `npm run dev -- --port 4400`) to pin one.
- Run `npm run worktree:list` to see every worktree and the dev server URL running in each.

## How to rebase a PR

```shell
git fetch
git rebase origin/main
# resolve conflicts
git push -f
```

It's okay to force push over your own PR branch. In fact, that's what we want so that the commits are clean.

## How to squash a PR

To squash multiple commits, use the following steps:

### 1. Rebase multiple commits into one

When squashing commits, you should always rebase from the main branch of the repo: `git rebase -i origin/main`.

After rebasing, you can squash the commits by changing `pick` into `squash` for all of your commits except the recent one:

```shell
pick 686e386 add doc structure
squash ee2eed7 add main content
squash 3eccd39 fix typos

# Rebase 287bc79..3eccd39 onto 287bc79 (3 commands)
# …
```

### 2. Fix your commit message

Next, comment or remove all of your commit messages and leave the one that describes your PR.

### 3. Force push to your branch

Lastly, force push the changes to your branch to have a clean history:

```shell
git push -f
```

It's easier to use `git --amend` while working on your PR first. Avoiding multiple commits is much cleaner and easier than fixing them.

## Adding a new chain feed

Data Feeds information comes from a private GitHub repository that processed and updated automatically.

## Checking Links

To check the site for broken links, run `npm run linkcheck-internal` (links within the site) or
`npm run linkcheck-external` (links to other sites). Both scripts build the site, serve the static
output on port 4321, and then crawl it once with the bundled link checker.

## Adding or updating code samples

The main code samples are stored in the `/public/samples/` directory.

## Style Guide

- **Bold** key terms or any terms the user must absolutely know when reading a doc.
- _Italicize_ terms for emphasis but only when necessary.
- When referring to dropdown menus or a sequence of dropdown events, bold the relevant entities. Example: Go to **Menu Name** > **Option**. Do not use quotes.
- Use markdown over HTML wherever possible.
- When writing an additional note, start it with **Note:**.
- Use a consistent voice. When writing documentation, avoid first person plural "we" and opt for second person singular "you". Avoid passive voice.
