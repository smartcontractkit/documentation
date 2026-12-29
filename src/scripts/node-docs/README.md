# Chainlink Node documentation sync

This directory contains the deterministic sync used to consume release-tagged generated documentation from
`smartcontractkit/chainlink` and prepare a human-reviewed pull request in this repository.

The sync never writes to the Chainlink repository and never merges a pull request.

## What it updates

- `src/content/chainlink-nodes/v1/node-config.mdx`, generated from `docs/CONFIG.md`.
- `src/content/chainlink-nodes/v1/secrets-config.mdx`, generated from `docs/SECRETS.md`.
- Every reference to the documented Node version in the other `src/content/chainlink-nodes` pages: Docker image tags
  (`smartcontract/chainlink:X.Y.Z`) and "version X.Y.Z" in prose. Any other version is treated as a deliberate pin. It is
  left unchanged, and pinned image tags are listed in the pull request.
- `state.json`, which records the latest processed release.

The workflow regenerates `src/content/chainlink-nodes/llms-full.txt` after the sync.

Release announcements on `/changelog` are out of scope: `update-product-changelogs.yml` already publishes them (see
`src/scripts/changelog/README.md`).

Apart from version references, hand-written pages such as `requirements.mdx` are intentionally not changed automatically.
Reviewers must read the release notes and update those pages when a release contains relevant breaking or operational
changes.

## Generated pages belong to the sync

Do not edit `node-config.mdx` or `secrets-config.mdx` by hand. Every run regenerates both pages and compares them with the
published ones, even when no new release is available. Manual lines that the new version would remove are listed in the pull
request under "Manual edits overwritten". To keep such a change, add it to `overrides.ts`.

## Commands

Synchronize to the latest stable release:

```shell
npm run sync:node-docs
```

Synchronize to a specific stable release:

```shell
npm run sync:node-docs -- --tag v2.67.0
```

Check a release without writing repository files:

```shell
npm run sync:node-docs -- --tag v2.66.0 --dry-run
```

Run the focused unit tests:

```shell
npm run test:node-docs-sync
```

`GITHUB_TOKEN` is optional locally but recommended to avoid the unauthenticated GitHub API rate limit.

## Safety model

- Only stable semantic releases matching `vX.Y.Z` are considered.
- The upstream repository (`smartcontractkit/chainlink`) and source paths (`docs/CONFIG.md` and `docs/SECRETS.md`)
  are fixed in code. `state.json` cannot redirect the sync to another repository or file.
- GitHub requests are restricted to `https://api.github.com/repos/smartcontractkit/chainlink/`, and sources are fetched
  from the exact release tag, never from `develop`.
- GitHub release metadata, content responses, and `state.json` are validated before use. The state file accepts only
  a semantic release tag.
- The current release must still be present in the paginated GitHub release history.
- A run catches up every stable release between `state.json` and the target release.
- Unexpected upstream markers, raw HTML or MDX, malformed fences, or unknown override inputs stop the sync. MDX
  metacharacters in generated prose are encoded; fenced and inline code remain unchanged.
- Repository writes are restricted in code to the Node pages and `state.json`, and the workflow independently checks
  that the resulting Git changes stay within that allowlist.
- A fixed automation branch name ensures that only one Node sync PR is open. A later release updates that PR if the
  previous release has not been merged yet.

## Pull request checks

Pull requests opened with `GITHUB_TOKEN` do not start CI by themselves. A maintainer must click **Approve workflows to
run** on the pull request, and again after each automated update.

## Publication overrides

`overrides.ts` contains the small, reviewed differences between upstream generated Markdown and the public docs:

- Correct public documentation and source-code links.
- The supported PostgreSQL minimum.
- Repair of the malformed `CRE.LocalSecretOverrides` generated fence.

Each override accepts only its known upstream or already-corrected form. An unexpected upstream change fails the run
and requires a human to review and update the override.
