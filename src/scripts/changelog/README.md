# Changelog sources

`/changelog`, `/changelog/<slug>`, both RSS feeds, and the `<ChangelogSnippet>` cards are built at site build time from two sources. Nothing is read from an external index.

| Source                       | Owner              | Written by                                                                                                                            | File                                                          |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Documentation notices        | Documentation team | Hand-edited PRs, `detect-new-data.yml`, `detect-new-tokens.yml`                                                                       | `public/changelog.json`                                       |
| Product changelogs, releases | Product teams      | `update-product-changelogs.yml` runs `aggregate.ts` hourly over the repositories in `src/data/changelog-products.json` and opens a PR | `public/product-changelogs.json`, `public/release-notes.json` |

`src/components/ChangelogSnippet/changelogJson.ts` merges both into one list, newest first. A change appears on docs.chain.link when its PR merges and the site deploys.

## Moving a product from hand-written notices to automation

Products move over one at a time. Until a product is in the manifest, keep writing its notices in `public/changelog.json` as before.

1. Add the product to `src/data/changelog-products.json`:

   ```json
   {
     "id": "new-product",
     "name": "New Product",
     "repository": "smartcontractkit/new-product",
     "ref": "main",
     "changelogPath": "CHANGELOG.md",
     "topic": "CCIP",
     "since": "2026-12-15"
   }
   ```

   - `topic` is an existing changelog topic (`CCIP`, `CRE`, `Data Feeds`, `Data Streams`, `Nodes`, ...). It drives filters and the product-page snippet.
   - `since` is the cutover. Set it to the day after the product's last hand-written notice. Earlier sections stay in the aggregate but are not shown, so the hand-written history and the automated entries never overlap.
   - The repository must be public. For an approved internal repository, add `"visibility": "internal"` (see [Tokens](#tokens)).

2. Run `npm run changelog:aggregate` and `npm run validate:changelog`, and open a PR with the manifest change and the regenerated feeds.
3. After it merges, stop writing release notices for that product. Its releases now arrive through the hourly bot PR.

To roll a product back, remove it from the manifest. Its entries leave the site on the next build, and the next aggregate run drops them from the feeds.

## What is shown

For each product in the manifest, a `CHANGELOG.md` version section is shown when:

- It is not the `Unreleased` section.
- It has a date. Undated sections, which are common with Changesets, take the publish date of the matching GitHub Release (`v1.2.3` or `1.2.3`). Sections with neither are skipped.
- The date is on or after the product's `since`.

Section bodies are shown as written, except for the hashtags Chainlink Node changesets add (`#added`, `#bugfix`, `#internal`, ...). Items tagged `#internal` and "Minor bump to start next version" items are dropped, along with any heading they leave empty. `#breaking_change` becomes a **Breaking change:** label, and the other tags are removed. A release with only internal items shows "This release contains internal changes only." The tag vocabulary is in `src/components/ChangelogSnippet/changesetTags.ts`, and changelogs without those tags are not changed.

Entries are titled `<name> v<version>`, plus the section's release title when it has one. Their URL is `/changelog/<id>-v<version>`. Public products get a link to the section on GitHub. Topic and name come from the manifest, so editing either needs no re-aggregation.

Documentation notices are validated strictly. Exact duplicate entries are dropped, and distinct entries that share a title and date each get their own slug.

## Commands

```sh
npm run changelog:aggregate          # fetch every product and rewrite the two product feeds
npm run changelog:aggregate:check    # fetch again; fail if the checked-in feeds are stale (writes nothing)
npm run validate:changelog           # validate all changelog data and render both RSS feeds
npm run test:changelog-aggregate     # aggregator contract tests, with mocked GitHub responses
npm run changelog:validate-product -- /path/to/CHANGELOG.md product-id   # check one changelog file
```

`SOURCE_GITHUB_TOKEN` is optional and only raises the public rate limit. `INTERNAL_SOURCE_GITHUB_TOKEN` is needed for products marked `internal`.

## Failure behavior

The manifest is validated in full before any request. Each product is then collected independently: either its changelog and releases both succeed, or the product keeps its previously published entries while the others refresh. A missing `CHANGELOG.md` (404) is not a failure, and the file starts contributing once it exists. Skipped products are reported as workflow warnings and listed in the bot PR. `--check` stays strict and fails on any source failure.

## Tokens

The workflow checks out only this repository and reads product data through the GitHub Contents and Releases APIs. Each repository's actual visibility must match its manifest entry, which is checked before anything else is read.

- Public products use `secrets.SOURCE_GITHUB_TOKEN` when it is set, otherwise `github.token`. Give that secret no private access.
- Internal products use only `secrets.INTERNAL_SOURCE_GITHUB_TOKEN`, with no fallback. Use a fine-grained token or GitHub App installation limited to the opted-in repositories, with read-only **Contents** and **Metadata**. Until it exists, internal products are skipped with a warning. Their content is published publicly, so confirm that with the owning team first.

Pull-request CI receives no source token. It runs the contract tests against mocked responses.

## For product teams

Your team owns your repository's `CHANGELOG.md` and its published GitHub Releases. You never edit this repository: once your product is in the manifest, merged changelog updates arrive through the hourly bot PR. Your repository can send a `product-changelog-updated` repository dispatch to trigger the run sooner.

Write one level-two section per release:

```markdown
## Unreleased

- Work in progress (not shown on docs.chain.link).

## [1.11.0] - 2026-09-14 - CCIP lane expansion

### Added

- Support for three new lanes.

## [1.10.0](https://github.com/smartcontractkit/example/compare/v1.9.0...v1.10.0) (2026-07-14)

## 1.9.0
```

- The accepted headings are `## [x.y.z] - YYYY-MM-DD`, with an optional ` - Title`, the linked `## [x.y.z](url) (YYYY-MM-DD)` form, a bare `## x.y.z` or `## vx.y.z` (Changesets), and `## Unreleased`.
- Prefer dated headings. A bare version is shown only when a GitHub Release with the matching tag exists.
- Use `###` headings freely inside a section. Any other `##` heading fails validation, as do malformed dates and duplicate versions with conflicting metadata.
- Section bodies are Markdown and are rendered on docs.chain.link, so write for that audience.

To validate on your changelog PRs, call the reusable workflow:

```yaml
jobs:
  changelog:
    uses: smartcontractkit/documentation/.github/workflows/validate-product-changelog.yml@main
    with:
      repository: ${{ github.repository }}
      ref: ${{ github.event.pull_request.head.sha }}
      product-id: your-product-id
```

If validation fails in the aggregate run, your product stays at its last published state until the source is fixed.
