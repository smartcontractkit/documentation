import type { Solution } from "./types.ts"

/** Every solution disclaimer, default or custom, must link to this page. */
export const SOLUTION_TERMS_URL = "https://chain.link/terms"

/**
 * Default disclaimer (Markdown) shown on solution pages and in their Markdown/TXT exports.
 * A solution replaces it by declaring `disclaimer` in its manifest.
 */
export const SOLUTION_DISCLAIMER =
  "Please note, this repo contains community examples only — these are not Chainlink products or services and are not supported or maintained by Chainlink. This code represents an example of using a Chainlink product or service, and is intended for demonstration and educational purposes only. It is provided “AS IS” and “AS AVAILABLE” without warranties of any kind, may not have been audited, and may omit checks or error handling. Each party intending to use this example code does so entirely at their own risk and must perform its own audits, security and code review, key management, and testing before any production deployment and ensure the operation and performance of such code matches expectations. Neither Chainlink Labs nor the Chainlink Foundation deploys, operates, monitors, maintains or endorses any deployment of this code. Note that this is not a Chainlink product, feature or service, and there are no commitments made with respect to the code, including compatibility with future Chainlink releases. You should not rely on this code without first conducting your own technical, engineering, and security review. This code is also outside the scope of any Chainlink bug bounty programs. Neither Chainlink Labs, the Chainlink Foundation, nor Chainlink node operators are responsible for outcomes due to errors in this example or how it is deployed or operated, or liable for any resulting claims or damages. Use of the Chainlink Network is subject to the Chainlink Foundation [Terms of Service](https://chain.link/terms), which provides important information and disclosures. By using this code, you acknowledge and agree to these terms."

/**
 * Single source for the disclaimer of one solution, as Markdown: its own when declared,
 * the default otherwise. Every surface (layout, Markdown/TXT exports, llms validation) goes
 * through this function. Throws on an invalid custom disclaimer, which fails the build.
 */
export function getSolutionDisclaimer(solution: Pick<Solution, "slug" | "disclaimer">): string {
  if (solution.disclaimer === undefined) return SOLUTION_DISCLAIMER
  const disclaimer = solution.disclaimer.trim()
  const where = `[solutions] "${solution.slug}": the custom disclaimer in src/config/solutions/${solution.slug}.ts`
  if (!disclaimer) throw new Error(`${where} is empty. Remove the field to use the default disclaimer.`)
  if (!disclaimer.includes(`](${SOLUTION_TERMS_URL})`)) {
    throw new Error(`${where} must include a Markdown link to the Terms of Service: [label](${SOLUTION_TERMS_URL}).`)
  }
  return disclaimer
}
