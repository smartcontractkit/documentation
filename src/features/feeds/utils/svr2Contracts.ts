/**
 * SVR 2.0 searcher-facing contracts, keyed by chain page.
 *
 * Public copy must not use internal auction-system names; labels here are the
 * contract roles searchers interact with.
 */
export interface Svr2ContractRow {
  label: string
  address: string
}

export interface Svr2Contracts {
  explorerUrl: string
  contracts: Svr2ContractRow[]
  /** When false, render a pending state instead of addresses. */
  published: boolean
}

export const SVR2_CHAINS: { label: string; key: string }[] = [{ label: "Arbitrum", key: "arbitrum" }]

export const SVR2_CONTRACTS: Record<string, Svr2Contracts> = {
  arbitrum: {
    explorerUrl: "https://arbiscan.io/address/%s",
    published: true,
    contracts: [
      { label: "Auction Entrypoint (1.0.0-dev)", address: "0x4112959A89927e6a8C47da5306B159D70ea01c50" },
      { label: "Auction Escrow (1.0.0)", address: "0xeA5663152cC7bAba3cb9C620A1F63ECe23F1631F" },
      { label: "HandlerDS (1.0.0)", address: "0x5014B5572deEb37eF7BC9bF0f8125C6b4E559cE0" },
      { label: "DataFeedsStore", address: "0xcFB9691908d629F8de73076cf0faA310dc65dB7E" },
      { label: "Data Streams VerifierProxy", address: "0x478Aa2aC9F6D65F84e09D9185d126c3a17c2a93C" },
    ],
  },
}
