/**
 * The markdown variant of StreamsPage.astro: the static copy around the live stream table, as MDX
 * that the markdown pipeline parses and projects. Keep in sync with StreamsPage.astro.
 */
export function streamsPageMarkdown(props: { ecosystem?: string }): string {
  const intro =
    props.ecosystem === "deprecating"
      ? `Due to the rapid evolution of onchain ecosystems, Chainlink Data Streams feeds are regularly evaluated to ensure that network usage, cost efficiency, and long-term sustainability remain aligned with the needs of the ecosystem.

As part of this ongoing evaluation, Data Streams feeds without publicly known active users may be scheduled for deprecation. Doing so not only allows us to keep our Data Streams offering aligned with today's market landscape, but it also helps to reduce unnecessary costs incurred by Chainlink node operators. This process is part of a broader ecosystem initiative to maximize the adoption of the Chainlink network while optimizing for cost-efficiency and long-term economic sustainability.

For status updates regarding Data Streams and Data Feeds, users should join the official [Chainlink Discord](https://chain.link/discord) and subscribe to the [data-feeds-user-notifications channel](https://discord.gg/Dqy5N9UbsR).

A list of Data Streams feeds designated for deprecation, along with their corresponding shutdown date, can be found below.

<Aside type="note" title="Reactivation">
**Deprecated Data Streams feeds can be reactivated at any time should new demand emerge**. Teams interested in re-enabling a deprecated Data Streams feed (or requesting a new one) can [reach out](https://chainlinkcommunity.typeform.com/datastreams?#ref_id=docs) to discuss requirements, expected usage, and deployment timelines.

Always use caution and perform proper due diligence before integrating Chainlink Data Streams into your application. Review our [Data Streams Best Practices](/data-streams/concepts/best-practices) to help manage risks, optimize performance, and ensure compliance with market standards.
</Aside>`
      : `To learn how to use Data Streams, see the [Fetch and decode reports](/data-streams/tutorials/go-sdk-fetch) tutorial.

For LINK token and Faucet details, see the [LINK Token Contracts](/resources/link-token-contracts?parent=dataFeeds) page.

<Aside type="note" title="Talk to an expert">
[Contact us](https://chainlinkcommunity.typeform.com/datastreams?#ref_id=docs) to talk to an expert about integrating Chainlink Data Streams with your applications.
</Aside>`
  return `${intro}

Live values such as stream IDs and deprecation dates are not inlined here. See the HTML page for the current list.`
}
