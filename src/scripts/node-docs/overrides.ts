const FLAGS_RELATIVE_LINK = "[Flags contract](../contracts/src/v0.8/Flags.sol)"
const FLAGS_PUBLIC_LINK =
  "[Flags contract](https://github.com/smartcontractkit/chainlink-evm/blob/develop/contracts/src/v0.8/l2ep/Flags.sol)"

const LEGACY_CLI_LINK = "[CLI](/docs/configuration-variables/#cli-client)"
const CURRENT_CLI_LINK = "[CLI](/chainlink-nodes/configuring-nodes)"

const LEGACY_RUNNING_NODE_LINK =
  "[Running a Chainlink Node](https://docs.chain.link/docs/running-a-chainlink-node/#set-the-remote-database_url-config)"
const CURRENT_RUNNING_NODE_LINK =
  "[Running a Chainlink Node](/chainlink-nodes/v1/running-a-chainlink-node#configure-your-node)"

const LOCAL_SECRET_OVERRIDE_WITH_EXAMPLE_OUTSIDE_FENCE = `## CRE.LocalSecretOverrides
\`\`\`toml
[CRE.LocalSecretOverrides]
\`\`\`
LocalSecretOverrides maps workflow owner to (secret id -> secret value) map.
When non-empty, overrides are used as fallback when Vault calls fail.

"0000000000000000000000000000000000000000" = { "my-secret-id" = "my-plaintext-value" } # Example`

const LOCAL_SECRET_OVERRIDE_FIXED = `## CRE.LocalSecretOverrides
\`\`\`toml
[CRE.LocalSecretOverrides]
"0000000000000000000000000000000000000000" = { "my-secret-id" = "my-plaintext-value" } # Example
\`\`\`
LocalSecretOverrides maps workflow owner to (secret id -> secret value) map.
When non-empty, overrides are used as fallback when Vault calls fail.`

function replaceKnownVariant(content: string, legacy: string, current: string, name: string): string {
  if (content.includes(current)) return content
  if (!content.includes(legacy)) {
    throw new Error(`Unable to apply ${name}: neither the upstream nor the published variant was found`)
  }
  return content.replace(legacy, current)
}

export function repairSecretsSource(source: string): string {
  return replaceKnownVariant(
    source,
    LOCAL_SECRET_OVERRIDE_WITH_EXAMPLE_OUTSIDE_FENCE,
    LOCAL_SECRET_OVERRIDE_FIXED,
    "CRE.LocalSecretOverrides fence override"
  )
}

export function applyConfigOverrides(body: string): string {
  const transformed = replaceKnownVariant(body, FLAGS_RELATIVE_LINK, FLAGS_PUBLIC_LINK, "Flags contract link override")
  return replaceKnownVariant(transformed, LEGACY_CLI_LINK, CURRENT_CLI_LINK, "CLI link override")
}

export function applySecretsOverrides(body: string): string {
  let transformed = replaceKnownVariant(
    body,
    LEGACY_RUNNING_NODE_LINK,
    CURRENT_RUNNING_NODE_LINK,
    "Running a Chainlink Node link override"
  )

  const postgresRequirement = transformed.match(/Chainlink nodes require Postgres versions >= (\d+)\./)
  if (!postgresRequirement) {
    throw new Error("Unable to find the PostgreSQL minimum version in SECRETS.md")
  }

  const upstreamMinimum = Number(postgresRequirement[1])
  if (upstreamMinimum === 11) {
    transformed = transformed.replace(
      "Chainlink nodes require Postgres versions >= 11.",
      "Chainlink nodes require Postgres versions >= 15."
    )
  } else if (upstreamMinimum !== 15) {
    throw new Error(
      `Unexpected PostgreSQL minimum ${upstreamMinimum}; review the release notes and update the override explicitly`
    )
  }

  return transformed
}
