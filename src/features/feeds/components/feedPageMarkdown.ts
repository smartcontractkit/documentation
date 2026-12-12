/**
 * The markdown variant of FeedPage.astro: the static copy around the live feed table, as MDX that
 * the markdown pipeline parses and projects (Aside and FeedsCommonCallout have their own handlers).
 * Keep in sync with FeedPage.astro.
 */

const TALK_TO_AN_EXPERT_FEEDS = `<Aside type="note" title="Talk to an expert">
[Contact us](https://chain.link/contact?ref_id=pricefeeds) to talk to an expert about integrating Chainlink Data Feeds with your applications.
</Aside>`

const LIVE_DATA_NOTE =
  "Live values such as feed contract addresses are not inlined here. Wait for the official API to obtain current data."

const STREAMS_TYPES = new Set(["streamsCrypto", "streamsRwa", "streamsNav", "streamsExRate", "streamsBacked"])

function intro(dataFeedType: string | undefined, ecosystem: string | undefined): string {
  if (ecosystem === "deprecating") {
    return `The smart contract ecosystem is constantly evolving. As a result, Data Feeds within the Chainlink ecosystem are continuously evaluated for their usage and economic viability across all the blockchains and layer-2 networks they are deployed on.

Data Feeds with low or no usage or feeds that do not have a viable path to economic sustainability may be scheduled for deprecation. Doing so helps preserve blockchains as public goods by optimizing blockspace usage. It also helps to reduce unnecessary costs incurred by Chainlink node operators. This process is part of a broader ecosystem shift towards Chainlink Economics 2.0, designed to maximize the adoption of the Chainlink protocol while optimizing for cost-efficiency and long-term economic sustainability. Over time, new Data Feeds may be launched or relocated to alternative blockchains/layer-2s that better reflect current user demand.

For status updates regarding Data Feeds, users should join the official Chainlink Discord and subscribe to the [data-feeds-user-notifications channel](https://discord.gg/Dqy5N9UbsR).

Users with additional questions are encouraged to reach out [here](https://chainlinkcommunity.typeform.com/s/dataFeedQs).

A list of data feeds designated for deprecation along with their corresponding shutdown date can be found below. Please be advised that we will cease data quality monitoring for feeds designated for deprecation two weeks prior to the date of deprecation.`
  }

  if (dataFeedType && STREAMS_TYPES.has(dataFeedType)) {
    const singleSource =
      dataFeedType === "streamsNav"
        ? "NAV and Proof of Reserve values typically come from a single issuer, fund administrator, custodian, or attestor."
        : dataFeedType === "streamsExRate"
          ? "Exchange rates are typically read from a single onchain contract or calculated by a single issuing protocol."
          : undefined
    return [
      "To learn how to use Data Streams, see the [Fetch and decode reports](/data-streams/tutorials/go-sdk-fetch) tutorial.",
      "[Programmatically discover streams](/data-streams/reference/data-streams-api/discovery-endpoint) | [LINK Token Contracts](/resources/link-token-contracts?parent=dataFeeds) | [Supported networks & verifier proxies](/data-streams/supported-networks)",
      `<Aside type="note" title="Talk to an expert">
[Contact us](https://chainlinkcommunity.typeform.com/datastreams?#ref_id=docs) to talk to an expert about integrating Chainlink Data Streams with your applications.
</Aside>`,
      ...(singleSource
        ? [
            `<Aside type="caution" title="Single source risk">
${singleSource} Review [Single Source Data Providers](/data-streams/selecting-data-streams#single-source-data-providers) and implement the safeguards described there before using these streams.
</Aside>`,
          ]
        : []),
    ].join("\n\n")
  }

  if (dataFeedType === "smartdata") {
    return [
      TALK_TO_AN_EXPERT_FEEDS,
      "[SmartData Feeds documentation](/data-feeds/smartdata) | [LINK token addresses & faucets](/resources/link-token-contracts?parent=dataFeeds)",
      "Before using feeds, review the risk considerations and disclaimer below.",
    ].join("\n\n")
  }

  if (dataFeedType === "rates") {
    return "[Learn to use data feeds](/data-feeds/using-data-feeds) | [LINK token addresses & faucets](/resources/link-token-contracts?parent=dataFeeds)"
  }

  if (dataFeedType === "usGovernmentMacroeconomicData") {
    return [
      TALK_TO_AN_EXPERT_FEEDS,
      "[About these feeds](https://blog.chain.link/united-states-department-of-commerce-macroeconomic-data) | [Learn to use data feeds](/data-feeds/using-data-feeds) | [LINK token addresses & faucets](/resources/link-token-contracts?parent=dataFeeds)",
      "Before using feeds in production, review the [best practices](#data-feed-best-practices) below.",
    ].join("\n\n")
  }

  return [
    TALK_TO_AN_EXPERT_FEEDS,
    "[Learn to use data feeds](/data-feeds/using-data-feeds) | [LINK token addresses & faucets](/resources/link-token-contracts?parent=dataFeeds)",
    "Before using feeds in production, review the [best practices](#data-feed-best-practices) below.",
  ].join("\n\n")
}

function outro(dataFeedType: string | undefined): string {
  if (dataFeedType === "smartdata") {
    return `<FeedsCommonCallout callout="porWalletAddressManager" />

<Aside title="Disclaimer" type="caution">
Proof of Reserve feeds can vary in their configurations. Please be careful with the configuration of the feeds used by your smart contracts. You are solely responsible for reviewing the quality of the data (e.g., a Proof of Reserve feed) that you integrate into your smart contracts and assume full responsibility for any damage, injury, or any other loss caused by your use of the feeds used by your smart contracts. Many Proof of Reserve and NAV feeds rely on a single data provider. Review [Single Source Data Providers](/data-feeds/selecting-data-feeds#single-source-data-providers) for the associated risks and required safeguards. [Learn more about making responsible data quality decisions.](/data-feeds/selecting-data-feeds#risk-mitigation)
</Aside>`
  }
  if ((dataFeedType && STREAMS_TYPES.has(dataFeedType)) || dataFeedType === "rates") return ""
  if (dataFeedType === "usGovernmentMacroeconomicData") return `<FeedsCommonCallout callout="quality" />`
  return `<FeedsCommonCallout callout="quality" />

<Aside type="caution">
Please be careful with the feeds used by your smart contracts. The feeds listed in our official documentation have been reviewed; feeds built for custom deployments by other community members might have additional risks. Please do close diligence on your feeds before implementing them in your contracts. [Learn more about making responsible data quality decisions.](/data-feeds/selecting-data-feeds)
</Aside>`
}

/** FeedPage's static copy as MDX, with a note standing in for the live feed table. */
export function feedPageMarkdown(props: { dataFeedType?: string; ecosystem?: string }): string {
  return [intro(props.dataFeedType, props.ecosystem), LIVE_DATA_NOTE, outro(props.dataFeedType)]
    .filter(Boolean)
    .join("\n\n")
}
