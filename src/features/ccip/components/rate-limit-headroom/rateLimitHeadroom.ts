/**
 * Model and custom element for RateLimitHeadroom.astro: why a token pool's inbound limit should be 10% higher than
 * the outbound limit on the other chain's pool.
 *
 * The A → B lane plays twice on one clock: once with Chain B's inbound limit 10% higher, once with it equal to Chain
 * A's outbound limit. Chain A's pool spends its outbound bucket when a transfer is sent; Chain B's pool spends its
 * inbound bucket when Chain B executes it. Both transfers wait for Chain A's finality and leave together, so Chain B
 * executes them 1 second apart, though Chain A sent them 8 seconds apart. Checked against chainlink-ccip
 * contracts-ccip-v2.0.0 (TokenPool, RateLimiter): a bucket refills at `rate` up to `capacity`, and a transfer larger
 * than what it holds is rejected and consumes nothing. "10% higher" raises capacity and rate, like the deployment
 * tooling's 1.1x.
 */

type Mode = "ten" | "same"
type Run = "idle" | "playing" | "paused" | "done"
type TransferState = "flight" | "ok" | "fail"

interface Limit {
  capacity: number
  rate: number
}

interface Bucket extends Limit {
  tokens: number
  at: number
}

interface Send {
  t: number
  exec: number
  amount: number
}

interface Transfer {
  send: Send
  state: TransferState
}

interface Scene {
  outbound: Bucket
  inbound: Bucket
  transfers: (Transfer | null)[]
}

const TAG = "ccip-rate-limit-headroom"
const LANES: Mode[] = ["ten", "same"]
const OUTBOUND: Limit = { capacity: 100_000, rate: 1_000 }
const INBOUND: Record<Mode, Limit> = {
  ten: { capacity: 110_000, rate: 1_100 },
  same: { capacity: 100_000, rate: 1_000 },
}
/** `t`: Chain A sends it. `exec`: Chain B executes it. In simulated seconds. */
const SENDS: Send[] = [
  { t: 0, exec: 10, amount: 100_000 },
  { t: 8, exec: 11, amount: 8_000 },
]
const FINAL_T = 9 // Chain A finalizes both transfers, and they leave for Chain B together
const END_T = 11
const PRE_MS = 1_000 // after Play or Replay, the buckets stay full for 1 s before the first send
const MS_PER_S = 600 // until finality, 9 simulated seconds play in 5.4 s
const SLOW_MS_PER_S = 1_500 // after it, slow motion: the 1 s between the two executions plays as 1.5 s
const FINAL_MS = PRE_MS + FINAL_T * MS_PER_S
const END_MS = FINAL_MS + (END_T - FINAL_T) * SLOW_MS_PER_S + 700 // the last frame holds 0.7 s before Replay shows
const GUARD_MS = 400 // Play splits into pause and reset under the pointer, so they ignore clicks right after it

// Drawing, in px: a bucket holds 1 px per 1,000 tokens; transfers move in stage coordinates. A transfer appears just
// below Chain A's band and waits above the finality line, DOCK - V * (exec - FINAL_T), until Chain A finalizes it.
// Then it moves on at the same speed V as before, so Chain B executes the two of them exactly 1 s apart.
const PX_PER_TOKEN = 0.001
const SPAWN = 160
const V = 36 // px per simulated second, for both transfers
const DOCK = 250 // reaches Chain B's band when Chain B executes it,
const SINK = 34 // and sinks into the bucket if it lands
const SINK_MS = 500
const BUMP_MS = 320 // a failed transfer bumps the bucket and stays put

const BUTTON: Record<Run, { label: string; name: string; tip: string }> = {
  idle: { label: "Play", name: "Play", tip: "" },
  playing: { label: "Play", name: "Pause", tip: "Pause" },
  paused: { label: "Play", name: "Resume", tip: "Resume" },
  done: { label: "Replay", name: "Replay", tip: "" },
}

const full = (limit: Limit): Bucket => ({ ...limit, tokens: limit.capacity, at: 0 })
const level = (bucket: Bucket, t: number) => Math.min(bucket.capacity, bucket.tokens + (t - bucket.at) * bucket.rate)
const format = (tokens: number) => Math.floor(tokens + 1e-6).toLocaleString("en-US")
const round = (value: number) => Math.round(value * 100) / 100
const smooth = (p: number) => {
  const x = Math.max(0, Math.min(1, p))
  return x * x * (3 - 2 * x)
}

/** Simulated seconds `ms` after Play: -1 during the pre-roll, then normal speed until finality, then slow motion. */
function simT(ms: number) {
  if (ms < PRE_MS) return -1
  if (ms <= FINAL_MS) return (ms - PRE_MS) / MS_PER_S
  return Math.min(END_T, FINAL_T + (ms - FINAL_MS) / SLOW_MS_PER_S)
}

/** Real ms after Play at simulated second t. */
const msAt = (t: number) => (t <= FINAL_T ? PRE_MS + t * MS_PER_S : FINAL_MS + (t - FINAL_T) * SLOW_MS_PER_S)

function take(bucket: Bucket, amount: number, t: number): Bucket | null {
  const available = level(bucket, t)
  return amount <= available ? { ...bucket, tokens: available - amount, at: t } : null
}

/** One lane at simulated second t. Before Play and during the pre-roll, pass t = -1. */
function sceneAt(mode: Mode, t: number): Scene {
  let outbound = full(OUTBOUND)
  let inbound = full(INBOUND[mode])
  const transfers = SENDS.map((send): Transfer | null => {
    if (send.t > t) return null
    outbound = take(outbound, send.amount, send.t) ?? outbound
    if (send.exec > t) return { send, state: "flight" }
    const landed = take(inbound, send.amount, send.exec)
    inbound = landed ?? inbound
    return { send, state: landed ? "ok" : "fail" }
  })
  return { outbound, inbound, transfers }
}

/** The shared status. Both lanes run the same steps; only their endings differ, and each lane shows its own. */
function statusOf(t: number, started: boolean) {
  if (!started) {
    return {
      title: "Only Chain B's inbound limit differs",
      detail: "Press Play to send the same two transfers from Chain A to Chain B in both lanes.",
    }
  }
  if (t >= SENDS[1].exec) {
    return {
      title: "Chain B has less time to refill than Chain A",
      detail:
        "Chain A sent the transfers 8 seconds apart and finalized both at once, so Chain B executes them only 1 second apart.",
    }
  }
  if (t >= SENDS[0].exec) {
    return {
      title: "The 100,000 lands on Chain B",
      detail: "It leaves the extra 10,000 in one bucket and empties the other. Both start refilling.",
    }
  }
  if (t >= SENDS[1].t) {
    return {
      title: "Chain A sends 8,000 more",
      detail:
        "Its bucket refilled 8,000 in 8 seconds. Chain A finalizes both at once, so they reach Chain B close together.",
    }
  }
  return {
    title: "Chain A sends 100,000",
    detail: "That empties its bucket. The transfer waits until Chain A finalizes it.",
  }
}

function bucketView(bucket: Bucket, t: number) {
  const tokens = level(bucket, t)
  return {
    height: round(bucket.capacity * PX_PER_TOKEN + 2), // plus the 2 px bottom border
    liquid: Math.round(tokens * PX_PER_TOKEN * 2) / 2, // 0.5 px steps, so the 400 ms height transition can finish
    amount: format(tokens),
    refilling: tokens < bucket.capacity,
  }
}

function transferView(transfer: Transfer | null, t: number, ms: number, index: number) {
  const amount = format(SENDS[index].amount)
  if (!transfer) return { amount, hidden: true, top: SPAWN, opacity: 1, state: "flight" }
  const { send, state } = transfer
  if (state === "flight") {
    const slot = DOCK - V * (send.exec - FINAL_T)
    const top = t < FINAL_T ? Math.min(slot, SPAWN + V * (t - send.t)) : slot + V * (t - FINAL_T)
    return { amount, hidden: false, top: round(top), opacity: 1, state }
  }
  const since = ms - msAt(send.exec) // real ms since Chain B executed it
  if (state === "ok") {
    const sunk = smooth(since / SINK_MS)
    return { amount, hidden: sunk >= 1, top: round(DOCK + SINK * sunk), opacity: round(1 - sunk), state }
  }
  const bump = 6 * Math.sin(Math.PI * Math.min(1, since / BUMP_MS))
  return { amount, hidden: false, top: round(DOCK + bump), opacity: 1, state }
}

/** A lane's ending, once Chain B has executed the 8,000. */
function resultOf(scene: Scene, t: number) {
  const last = scene.transfers[SENDS.length - 1]
  if (!last || last.state === "flight") return { state: "", text: "" }
  return last.state === "ok"
    ? { state: "ok", text: `Both transfers land, with ${format(level(scene.inbound, t))} to spare` }
    : { state: "fail", text: "The 8,000 fails.\nSomeone has to execute it manually." }
}

/** Everything the diagram shows for a run and time. The server render and the element both use it. */
export function viewAt(run: Run, ms: number) {
  const started = run !== "idle"
  const t = started ? simT(ms) : -1
  const at = Math.max(0, t)
  const lanes = LANES.map((mode) => {
    const scene = sceneAt(mode, t)
    return {
      mode,
      outA: bucketView(scene.outbound, at),
      inB: bucketView(scene.inbound, at),
      rateB: `+${format(INBOUND[mode].rate)}/s`,
      transfers: scene.transfers.map((transfer, index) => transferView(transfer, t, ms, index)),
      result: resultOf(scene, at),
    }
  })
  return {
    lanes,
    pre: started && ms < PRE_MS,
    final: t >= FINAL_T,
    clock: started ? `t = ${Math.floor(at + 1e-6)} s` : "",
    status: statusOf(t, started),
    button: BUTTON[run],
  }
}

function write(element: Element, name: string, value: string) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

function text(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value
}

/** Registers <ccip-rate-limit-headroom>. A function, so the server render can import viewAt from this module. */
export function defineRateLimitHeadroom() {
  if (customElements.get(TAG)) return

  /** The server render shows the idle state; this element plays the run and updates the markup in place. */
  class RateLimitHeadroomElement extends HTMLElement {
    private run: Run = "idle"
    private ms = 0
    private t0 = 0
    private armed = 0
    private frame = 0
    private wired = false
    private refs = new Map<string, HTMLElement>()

    connectedCallback() {
      // A client script moves article nodes into <section> wrappers, so this can run more than once.
      if (!this.wired) {
        this.wired = true
        this.ref("main").addEventListener("click", () => this.onMain())
        this.ref("reset").addEventListener("click", () => this.onReset())
      }
      if (this.run === "playing") this.schedule()
      this.render()
    }

    disconnectedCallback() {
      this.stop()
    }

    private onMain() {
      if (this.run === "playing") {
        if (performance.now() >= this.armed) this.pause()
      } else if (this.run === "paused") {
        this.t0 = performance.now() - this.ms
        this.set("playing", this.ms)
        this.schedule()
      } else {
        this.t0 = performance.now()
        this.armed = this.t0 + GUARD_MS
        this.set("playing", 0)
        this.schedule()
      }
    }

    private pause() {
      this.stop()
      const ms = Math.min(END_MS, performance.now() - this.t0)
      this.set(ms < END_MS ? "paused" : "done", ms)
    }

    private onReset() {
      if (performance.now() < this.armed) return
      this.stop()
      this.set("idle", 0)
    }

    private tick = () => {
      this.frame = 0
      const ms = Math.min(END_MS, performance.now() - this.t0)
      if (ms < END_MS) {
        this.ms = ms
        this.render()
        this.schedule()
      } else {
        this.set("done", END_MS)
      }
    }

    private schedule() {
      if (!this.frame) this.frame = requestAnimationFrame(this.tick)
    }

    private stop() {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }

    private set(run: Run, ms: number) {
      // Reset hides once the run stops, so hand keyboard focus to the main button first.
      if (run !== "playing" && run !== "paused" && document.activeElement === this.ref("reset")) {
        this.ref("main").focus()
      }
      this.run = run
      this.ms = ms
      this.render()
    }

    /** The element marked data-part="name". Not `part`, which HTMLElement already has. */
    private ref(name: string): HTMLElement {
      let element = this.refs.get(name)
      if (!element) {
        element = this.querySelector<HTMLElement>(`[data-part="${name}"]`) ?? undefined
        if (!element) throw new Error(`${TAG}: missing [data-part="${name}"]`)
        this.refs.set(name, element)
      }
      return element
    }

    private render() {
      const view = viewAt(this.run, this.ms)
      write(this, "data-run", this.run)
      write(this, "data-pre", String(view.pre))
      write(this, "data-final", String(view.final))
      for (const lane of view.lanes) {
        for (const key of ["outA", "inB"] as const) {
          const id = `${lane.mode}-${key}`
          write(this.ref(`${id}-liquid`), "style", `height: ${lane[key].liquid}px`)
          text(this.ref(`${id}-amount`), lane[key].amount)
          write(this.ref(`${id}-rate`), "data-refilling", String(lane[key].refilling))
        }
        lane.transfers.forEach((transfer, index) => {
          const chip = this.ref(`${lane.mode}-transfer-${index}`)
          chip.hidden = transfer.hidden
          write(chip, "data-state", transfer.state)
          write(chip, "style", `top: ${transfer.top}px; opacity: ${transfer.opacity}`)
        })
        write(this.ref(`${lane.mode}-result`), "data-state", lane.result.state)
        text(this.ref(`${lane.mode}-result-text`), lane.result.text)
      }
      text(this.ref("clock"), view.clock)
      text(this.ref("status-title"), view.status.title)
      text(this.ref("status-detail"), view.status.detail)
      text(this.ref("main-label"), view.button.label)
      write(this.ref("main"), "aria-label", view.button.name)
      write(this.ref("main"), "title", view.button.tip)
    }
  }

  customElements.define(TAG, RateLimitHeadroomElement)
}
