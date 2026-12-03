import assert from "node:assert/strict"
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { test, type TestContext } from "node:test"

import { buildAvailableOutputs, buildOutputs, parseChangelog, parseReleases, renderOutputs, run } from "./aggregate.ts"

const PRODUCT = {
  id: "widget",
  name: "Widget",
  repository: "smartcontractkit/widget",
  ref: "main",
  changelogPath: "CHANGELOG.md",
  topic: "widget",
  since: "2026-01-01",
}
// PRODUCT as loadManifest returns it, for calling the parsers directly. PRODUCT itself omits
// visibility because the manifest accepts the field only for internal products.
const PARSED_PRODUCT = { ...PRODUCT, visibility: "public" as const }
const CHANGELOG = "## [Unreleased]\n\nNext change\n\n## [1.0.0] - 2026-08-01\n\nFirst release\n"
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024

async function fixture(t: TestContext, manifest: unknown = { products: [PRODUCT] }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "changelog-build-"))
  t.after(() => rm(root, { recursive: true, force: true }))
  await Promise.all([
    mkdir(resolve(root, "src/data"), { recursive: true }),
    mkdir(resolve(root, "public"), { recursive: true }),
  ])
  await Promise.all([writeFile(resolve(root, "src/data/changelog-products.json"), JSON.stringify(manifest))])
  return root
}

function response(url: string, body: string | ReadableStream<Uint8Array> | null, init: ResponseInit = {}): Response {
  const result = new Response(body, init)
  Object.defineProperty(result, "url", { value: url })
  return result
}

function release(tag: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    draft: false,
    tag_name: tag,
    published_at: "2026-08-02T03:04:05Z",
    html_url: `https://github.com/${PRODUCT.repository}/releases/tag/${tag}`,
    prerelease: false,
    name: tag,
    body: `Notes for ${tag}`,
    ...overrides,
  }
}

type ReleasePage = { releases: unknown[]; link?: string }
type FetchScenario = {
  visibility?: string
  changelog?: string | null
  changelogResponse?: (url: string) => Response
  releasePages?: ReleasePage[]
}

function githubFetch(scenario: FetchScenario = {}): {
  fetch: typeof globalThis.fetch
  urls: string[]
  authorizations: Array<string | undefined>
} {
  const urls: string[] = []
  const authorizations: Array<string | undefined> = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input)
    urls.push(url)
    authorizations.push(new Headers(init?.headers).get("authorization") ?? undefined)
    if (url === `https://api.github.com/repos/${PRODUCT.repository}`) {
      return response(url, JSON.stringify({ visibility: scenario.visibility ?? "public" }))
    }
    if (url.includes(`/repos/${PRODUCT.repository}/contents/`)) {
      if (scenario.changelogResponse) {
        return scenario.changelogResponse(url)
      }
      if (scenario.changelog === null) {
        return response(url, "", { status: 404 })
      }
      return response(url, scenario.changelog ?? CHANGELOG)
    }
    if (url.includes(`/repos/${PRODUCT.repository}/releases?`)) {
      const page = Number(new URL(url).searchParams.get("page"))
      const result = (scenario.releasePages ?? [{ releases: [] }])[page - 1]
      if (!result) {
        throw new Error(`unexpected releases page ${page}`)
      }
      const headers: Record<string, string> = result.link === undefined ? {} : { link: result.link }
      return response(url, JSON.stringify(result.releases), { headers })
    }
    throw new Error(`unexpected URL ${url}`)
  }
  return { fetch, urls, authorizations }
}

test("identical inputs render byte-identical outputs", async (t) => {
  const root = await fixture(t)
  const firstFetch = githubFetch({
    releasePages: [{ releases: [release("v1.0.0")] }],
  })
  const secondFetch = githubFetch({
    releasePages: [{ releases: [release("v1.0.0")] }],
  })

  const first = renderOutputs(await buildOutputs({ root, fetch: firstFetch.fetch }))
  const second = renderOutputs(await buildOutputs({ root, fetch: secondFetch.fetch }))

  for (const name of ["product-changelogs.json", "release-notes.json"] as const) {
    assert.deepEqual(Buffer.from(first[name]), Buffer.from(second[name]))
  }
})

test("full manifest validation rejects invalid inputs before fetch", async (t) => {
  const cases: Array<{ name: string; manifest: unknown; message: RegExp }> = [
    {
      name: "root shape",
      manifest: [],
      message: /manifest: expected an object/,
    },
    {
      name: "missing root field",
      manifest: {},
      message: /manifest: missing fields: products/,
    },
    {
      name: "unknown root field",
      manifest: { products: [PRODUCT], extra: true },
      message: /manifest: unknown fields: extra/,
    },
    {
      name: "empty products",
      manifest: { products: [] },
      message: /manifest products: expected a nonempty array/,
    },
    {
      name: "products shape",
      manifest: { products: {} },
      message: /manifest products: expected a nonempty array/,
    },
    {
      name: "product shape",
      manifest: { products: [null] },
      message: /manifest product 1: expected an object/,
    },
    {
      name: "missing product field",
      manifest: {
        products: [
          {
            id: PRODUCT.id,
            name: PRODUCT.name,
            repository: PRODUCT.repository,
            ref: PRODUCT.ref,
            changelogPath: PRODUCT.changelogPath,
          },
        ],
      },
      message: /manifest product 1: missing fields: since, topic/,
    },
    {
      name: "unknown product field",
      manifest: { products: [{ ...PRODUCT, extra: true }] },
      message: /manifest product 1: unknown fields: extra/,
    },
    {
      name: "duplicate IDs",
      manifest: { products: [PRODUCT, { ...PRODUCT }] },
      message: /duplicate product id 'widget'/,
    },
    {
      name: "foreign repository",
      manifest: {
        products: [{ ...PRODUCT, repository: "another-owner/widget" }],
      },
      message: /expected smartcontractkit\/name/,
    },
    {
      name: "invalid ref",
      manifest: { products: [{ ...PRODUCT, ref: "main..next" }] },
      message: /invalid Git ref/,
    },
    {
      name: "invalid cutover date",
      manifest: { products: [{ ...PRODUCT, since: "2026-02-30" }] },
      message: /manifest product 1 since/,
    },
    {
      name: "explicit public visibility",
      manifest: { products: [{ ...PRODUCT, visibility: "public" }] },
      message: /manifest product 1 visibility: expected 'internal' when present/,
    },
    {
      name: "unsupported visibility",
      manifest: { products: [{ ...PRODUCT, visibility: "private" }] },
      message: /manifest product 1 visibility: expected 'internal' when present/,
    },
    {
      name: "absolute changelog path",
      manifest: {
        products: [{ ...PRODUCT, changelogPath: "/CHANGELOG.md" }],
      },
      message: /expected a normalized relative path/,
    },
    {
      name: "non-normalized changelog path",
      manifest: {
        products: [{ ...PRODUCT, changelogPath: "docs/../CHANGELOG.md" }],
      },
      message: /expected a normalized relative path/,
    },
  ]

  for (const item of cases) {
    await t.test(item.name, async (subtest) => {
      const root = await fixture(subtest, item.manifest)
      let fetchCalls = 0
      const fetch: typeof globalThis.fetch = async () => {
        fetchCalls += 1
        throw new Error("fetch must not run")
      }

      await assert.rejects(buildOutputs({ root, fetch, env: {} }), item.message)
      assert.equal(fetchCalls, 0)
    })
  }
})

test("an optional changelog 404 retains published releases", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch({
    changelog: null,
    releasePages: [{ releases: [release("v2.0.0")] }],
  })

  const outputs = await buildOutputs({ root, fetch: remote.fetch })

  assert.deepEqual(outputs["product-changelogs.json"], [])
  assert.deepEqual(
    outputs["release-notes.json"].map((entry) => entry.id),
    ["widget:v2.0.0"]
  )
})

test("a malformed changelog fails the strict build before fetching releases", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch({ changelog: "## [1.0.0]\n\nMissing date\n" })

  await assert.rejects(buildOutputs({ root, fetch: remote.fetch }), /released sections require a date/)
  assert.equal(
    remote.urls.some((url) => url.includes("/releases?")),
    false
  )
})

const PUBLISHED_CHANGELOG_ENTRY = {
  id: "widget:0.9.0",
  category: "release",
  date: "2026-07-01",
  description: "Previously published",
  title: "0.9.0",
  topic: "widget",
  product: "widget",
  productName: "Widget",
  repository: PRODUCT.repository,
  version: "0.9.0",
  sourceUrl: `https://github.com/${PRODUCT.repository}/blob/main/CHANGELOG.md#090`,
  unreleased: false,
}
const PUBLISHED_RELEASE_ENTRY = {
  id: "widget:v0.9.0",
  product: "widget",
  productName: "Widget",
  repository: PRODUCT.repository,
  tagName: "v0.9.0",
  name: "v0.9.0",
  publishedAt: "2026-07-01T00:00:00Z",
  url: `https://github.com/${PRODUCT.repository}/releases/tag/v0.9.0`,
  prerelease: false,
  body: "Previously published notes",
}

async function seedPublished(root: string): Promise<void> {
  // The removed product is no longer in the manifest, so it is not carried forward.
  const removed = { ...PUBLISHED_RELEASE_ENTRY, id: "removed:v1", product: "removed" }
  await Promise.all([
    writeFile(resolve(root, "public/product-changelogs.json"), JSON.stringify([PUBLISHED_CHANGELOG_ENTRY])),
    writeFile(resolve(root, "public/release-notes.json"), JSON.stringify([PUBLISHED_RELEASE_ENTRY, removed])),
  ])
}

const SECRET_PRODUCT = {
  ...PRODUCT,
  id: "secret",
  name: "Secret",
  repository: "smartcontractkit/secret",
  visibility: "internal",
}

// Routes the secret repository to a 404 (no access) and everything else to `fallback`.
function withInaccessibleSecret(fallback: typeof globalThis.fetch, urls: string[]): typeof globalThis.fetch {
  return async (input, init) => {
    const url = String(input)
    const secret = `https://api.github.com/repos/${SECRET_PRODUCT.repository}`
    if (url === secret || url.startsWith(`${secret}/`)) {
      urls.push(url)
      return response(url, "Not Found", { status: 404 })
    }
    return fallback(input, init)
  }
}

test("a malformed changelog keeps the product's published entries in a normal run", async (t) => {
  const root = await fixture(t)
  await seedPublished(root)
  const remote = githubFetch({ changelog: "## [1.0.0]\n\nMissing date\n" })

  const failures = await run([], { root, fetch: remote.fetch })

  assert.deepEqual(
    failures.map((failure) => failure.product),
    ["widget"]
  )
  assert.match(failures[0].message, /released sections require a date/)
  assert.equal(
    remote.urls.some((url) => url.includes("/releases?")),
    false
  )
  const changelog = JSON.parse(await readFile(resolve(root, "public/product-changelogs.json"), "utf8")) as unknown[]
  const releases = JSON.parse(await readFile(resolve(root, "public/release-notes.json"), "utf8")) as unknown[]
  assert.deepEqual(changelog, [PUBLISHED_CHANGELOG_ENTRY])
  assert.deepEqual(releases, [PUBLISHED_RELEASE_ENTRY])
})

test("an inaccessible repository is skipped while other products refresh", async (t) => {
  const root = await fixture(t, { products: [PRODUCT, SECRET_PRODUCT] })
  const remote = githubFetch({
    releasePages: [{ releases: [release("v1.0.0")] }],
  })
  const secretUrls: string[] = []

  const { outputs, failures } = await buildAvailableOutputs({
    root,
    fetch: withInaccessibleSecret(remote.fetch, secretUrls),
    env: TOKENS,
  })

  assert.deepEqual(
    failures.map((failure) => failure.product),
    ["secret"]
  )
  assert.match(failures[0].message, /^secret repository: /)
  // Only the metadata request was made for the inaccessible repository.
  assert.deepEqual(secretUrls, [`https://api.github.com/repos/${SECRET_PRODUCT.repository}`])
  // No published feeds exist yet, so the skipped product contributes nothing.
  assert.deepEqual(
    outputs["product-changelogs.json"].map((entry) => entry.title),
    ["Unreleased", "1.0.0"]
  )
  assert.deepEqual(
    outputs["release-notes.json"].map((entry) => entry.id),
    ["widget:v1.0.0"]
  )
})

test("a missing internal token skips only internal products, without fetching them", async (t) => {
  const root = await fixture(t, { products: [PRODUCT, SECRET_PRODUCT] })
  const remote = githubFetch()
  const secretUrls: string[] = []

  const { failures } = await buildAvailableOutputs({
    root,
    fetch: withInaccessibleSecret(remote.fetch, secretUrls),
    env: { SOURCE_GITHUB_TOKEN: "public-token" },
  })

  assert.deepEqual(failures, [
    {
      product: "secret",
      message: "secret repository: INTERNAL_SOURCE_GITHUB_TOKEN is not set",
    },
  ])
  assert.deepEqual(secretUrls, [])
  assert.ok(remote.urls.length >= 3)
})

test("--check stays strict when a source fails", async (t) => {
  const root = await fixture(t, { products: [PRODUCT, SECRET_PRODUCT] })
  await seedPublished(root)
  const remote = githubFetch()

  await assert.rejects(
    run(["--check"], {
      root,
      fetch: withInaccessibleSecret(remote.fetch, []),
      env: TOKENS,
    }),
    /secret repository: /
  )
})

test("undated and Unreleased changelog sections retain null dates", () => {
  const entries = parseChangelog(PARSED_PRODUCT, "## [Unreleased]\n\nNext\n\n## 1.2.3\n\nUndated\n")

  assert.deepEqual(
    entries.map(({ version, date, unreleased }) => ({
      version,
      date,
      unreleased,
    })),
    [
      { version: "Unreleased", date: null, unreleased: true },
      { version: "1.2.3", date: null, unreleased: false },
    ]
  )
})

test("drafts are excluded and published prereleases are retained", () => {
  const entries = parseReleases(PARSED_PRODUCT, [{ draft: true }, release("v2.0.0-beta.1", { prerelease: true })])

  assert.equal(entries.length, 1)
  assert.equal(entries[0].tagName, "v2.0.0-beta.1")
  assert.equal(entries[0].prerelease, true)
})

test("Link pagination collects two pages and stops", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch({
    changelog: null,
    releasePages: [
      {
        releases: [release("v2.0.0")],
        link: `<https://api.github.com/repos/${PRODUCT.repository}/releases?per_page=100&page=2>; rel="next"`,
      },
      {
        releases: [release("v1.0.0", { published_at: "2026-07-01T00:00:00Z" })],
      },
    ],
  })

  const outputs = await buildOutputs({ root, fetch: remote.fetch })
  const releasePages = remote.urls
    .filter((url) => url.includes("/releases?"))
    .map((url) => Number(new URL(url).searchParams.get("page")))

  assert.deepEqual(releasePages, [1, 2])
  assert.deepEqual(
    outputs["release-notes.json"].map((entry) => entry.tagName),
    ["v2.0.0", "v1.0.0"]
  )
})

test("declared and streamed responses over 10 MiB reject", async (t) => {
  await t.test("declared length", async (subtest) => {
    const root = await fixture(subtest)
    const remote = githubFetch({
      changelogResponse: (url) =>
        response(url, "too large", {
          headers: { "content-length": String(MAX_RESPONSE_BYTES + 1) },
        }),
    })

    await assert.rejects(buildOutputs({ root, fetch: remote.fetch }), /response exceeds 10485760 bytes/)
  })

  await t.test("streamed length", async (subtest) => {
    const root = await fixture(subtest)
    const chunk = new Uint8Array(1024 * 1024)
    const remote = githubFetch({
      changelogResponse: (url) => {
        let count = 0
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (count === 11) {
              controller.close()
              return
            }
            controller.enqueue(chunk)
            count += 1
          },
        })
        return response(url, body)
      },
    })

    await assert.rejects(buildOutputs({ root, fetch: remote.fetch }), /response exceeds 10485760 bytes/)
  })
})

test("rendered feeds are top-level product changelog and release arrays", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch({
    releasePages: [{ releases: [release("v1.0.0")] }],
  })
  const rendered = renderOutputs(await buildOutputs({ root, fetch: remote.fetch }))
  const changelog = JSON.parse(rendered["product-changelogs.json"]) as unknown
  const releases = JSON.parse(rendered["release-notes.json"]) as unknown

  assert.equal(Array.isArray(changelog), true)
  assert.equal(Array.isArray(releases), true)
})

const INTERNAL_PRODUCT = { ...PRODUCT, visibility: "internal" }
const TOKENS = {
  SOURCE_GITHUB_TOKEN: "public-token",
  INTERNAL_SOURCE_GITHUB_TOKEN: "internal-token",
}

test("public products send only the public token", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch({
    releasePages: [{ releases: [release("v1.0.0")] }],
  })

  await buildOutputs({ root, fetch: remote.fetch, env: TOKENS })

  assert.ok(remote.authorizations.length >= 3)
  for (const authorization of remote.authorizations) {
    assert.equal(authorization, "Bearer public-token")
  }
})

test("public products stay unauthenticated without a public token", async (t) => {
  const root = await fixture(t)
  const remote = githubFetch()

  await buildOutputs({
    root,
    fetch: remote.fetch,
    env: { INTERNAL_SOURCE_GITHUB_TOKEN: "internal-token" },
  })

  assert.deepEqual(
    remote.authorizations,
    remote.urls.map(() => undefined)
  )
})

test("internal products are collected with only the internal token", async (t) => {
  const root = await fixture(t, { products: [INTERNAL_PRODUCT] })
  const remote = githubFetch({
    visibility: "internal",
    releasePages: [{ releases: [release("v1.0.0")] }],
  })

  const outputs = await buildOutputs({
    root,
    fetch: remote.fetch,
    env: TOKENS,
  })

  assert.ok(remote.authorizations.length >= 3)
  for (const authorization of remote.authorizations) {
    assert.equal(authorization, "Bearer internal-token")
  }
  assert.deepEqual(
    outputs["product-changelogs.json"].map((entry) => entry.title),
    ["Unreleased", "1.0.0"]
  )
  assert.deepEqual(
    outputs["release-notes.json"].map((entry) => entry.id),
    ["widget:v1.0.0"]
  )
})

test("internal products without the internal token fail before fetch", async (t) => {
  for (const env of [{}, { SOURCE_GITHUB_TOKEN: "public-token" }, { INTERNAL_SOURCE_GITHUB_TOKEN: "" }]) {
    await t.test(JSON.stringify(env), async (subtest) => {
      const root = await fixture(subtest, {
        products: [PRODUCT, INTERNAL_PRODUCT].map((product, index) => ({
          ...product,
          id: `${product.id}-${index}`,
        })),
      })
      const remote = githubFetch()

      await assert.rejects(
        buildOutputs({ root, fetch: remote.fetch, env }),
        /INTERNAL_SOURCE_GITHUB_TOKEN is required for internal products: widget-1/
      )
      assert.deepEqual(remote.urls, [])
    })
  }
})

test("repository visibility must match the configured visibility", async (t) => {
  const cases: Array<{ configured: typeof PRODUCT & { visibility?: string }; actual: string }> = [
    { configured: PRODUCT, actual: "internal" },
    { configured: PRODUCT, actual: "private" },
    { configured: INTERNAL_PRODUCT, actual: "public" },
    { configured: INTERNAL_PRODUCT, actual: "private" },
  ]
  for (const item of cases) {
    await t.test(`${item.configured.visibility ?? "public"} vs ${item.actual}`, async (subtest) => {
      const root = await fixture(subtest, { products: [item.configured] })
      const remote = githubFetch({ visibility: item.actual })

      await assert.rejects(
        buildOutputs({ root, fetch: remote.fetch, env: TOKENS }),
        new RegExp(`repository visibility '${item.actual}' does not match`)
      )
      assert.deepEqual(remote.urls, [`https://api.github.com/repos/${PRODUCT.repository}`])
    })
  }
})
