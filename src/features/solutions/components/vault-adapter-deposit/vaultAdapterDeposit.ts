/**
 * Custom element for VaultAdapterDeposit.astro: one deposit from another chain, with or without the
 * Cross-Chain Vault Adapter. The server render shows "With the adapter"; this element only flips the
 * toggle. It shows the parts marked data-route-only for the chosen route and swaps the arrows'
 * accessible names (data-label-with / data-label-without).
 */
const TAG = "vault-adapter-deposit"

type Route = "with" | "without"

function write(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

/** Registers <vault-adapter-deposit>. */
export function defineVaultAdapterDeposit() {
  if (customElements.get(TAG)) return

  class VaultAdapterDepositElement extends HTMLElement {
    private route: Route = "with"
    private picks: HTMLButtonElement[] = []

    connectedCallback() {
      // A client script moves article nodes into <section> wrappers, so this can run more than once.
      if (!this.picks.length) {
        this.picks = [...this.querySelectorAll<HTMLButtonElement>('[data-part="pick"]')]
        for (const pick of this.picks) {
          pick.addEventListener("click", () => this.pick(pick.dataset.route === "without" ? "without" : "with"))
        }
      }
      this.render()
    }

    private pick(route: Route) {
      if (route === this.route) return
      this.route = route
      this.render()
    }

    private render() {
      write(this, "data-route", this.route)
      for (const pick of this.picks) write(pick, "aria-pressed", String(pick.dataset.route === this.route))
      for (const element of this.querySelectorAll<HTMLElement>("[data-route-only]")) {
        element.hidden = element.dataset.routeOnly !== this.route
      }
      for (const element of this.querySelectorAll<HTMLElement>("[data-label-with]")) {
        const label = this.route === "with" ? element.dataset.labelWith : element.dataset.labelWithout
        if (label) write(element, "aria-label", label)
      }
    }
  }

  customElements.define(TAG, VaultAdapterDepositElement)
}
