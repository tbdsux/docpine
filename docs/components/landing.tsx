import type { ReactNode } from "react"

/** The headline next to what to do about it. */
export function Hero({ children }: { children: ReactNode }) {
  return <div className="landing-hero">{children}</div>
}

/** What we say on the left, and the proof of it on the right. */
export function Evidence({ even, children }: { even?: boolean; children: ReactNode }) {
  return <section className={even ? "landing-pair landing-even" : "landing-pair"}>{children}</section>
}
