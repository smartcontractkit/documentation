import type { Solution } from "./types.ts"

export const chainlinkMarketEngine: Solution = {
  slug: "chainlink-market-engine",
  title: "Chainlink Market Engine",
  description:
    "A managed service, operated by Chainlink Labs, that delivers outcome data for prediction markets once independent data providers agree, evaluated on a decentralized oracle network (DON). Part of Chainlink for Prediction Markets.",
  products: ["cre"],
  categories: ["prediction-markets"],
  datePublished: "2026-12-10",
  nav: [
    {
      group: "Overview",
      pages: [
        "index",
        "overview/how-it-works",
        "overview/supported-markets",
        "overview/trust-and-failure-handling",
        "overview/outcome-delivery",
      ],
    },
    {
      group: "Tutorial",
      pages: ["tutorial/before-you-begin", "tutorial/list-markets", "tutorial/track-event-status"],
    },
    {
      group: "Reference",
      pages: ["reference/market-catalog-api", "reference/lifecycle", "reference/glossary"],
    },
  ],
  // Legal-approved text. Do not edit without Legal sign-off.
  disclaimer:
    "The Chainlink prediction market service provides market information and supporting data to prediction market platforms. A platform’s operation depends on the rules the platform adopts, the availability and performance of data providers, and the platform’s own configuration and integration choices. Platform operators remain solely responsible for the markets they offer, their settlement decisions, and any payments or disputes with their users. Information and data provided through the service support the platform’s process and they do not themselves determine or settle a market. Access to and use of this service are subject to the [Chainlink Terms of Service](https://chain.link/terms). To the extent these terms conflict with an applicable written agreement, the written agreement shall control.",
}
