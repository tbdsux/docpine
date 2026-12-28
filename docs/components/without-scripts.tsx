"use client"

import { useState } from "react"

// The tree of the logo: how far along the edge each one stands, in percent, and how tall it is, in pixels.
const trees = [
  [1, 58],
  [5, 84],
  [9, 46],
  [14, 70],
  [31, 40],
  [35, 62],
  [38, 44],
  [56, 52],
  [72, 48],
  [76, 88],
  [81, 60],
  [85, 104],
  [91, 72],
  [96, 50],
] as const

/** A page of the docs in a frame that blocks its scripts, until the reader allows them. */
export function WithoutScripts({ page, label, next }: { page: string; label: string; next: string }) {
  const [scripts, setScripts] = useState(false)

  return (
    <section className="not-prose">
      <div className="landing-trees" aria-hidden="true">
        {trees.map(([left, height]) => (
          <svg key={left} viewBox="5 2 22 28" style={{ left: `${left}%`, height }}>
            <path d="M16 2 7 14h4l-6 8h9v8h4v-8h9l-6-8h4z" />
          </svg>
        ))}
      </div>
      <div className="landing-band">
        <a href={next} className="sr-only focus:not-sr-only">
          Skip the example page
        </a>
        <div className="landing-band-text">
          <p role="status">
            {scripts
              ? "Now its scripts run too, so the tabs switch, code can be copied and search opens."
              : "This is a real page of our docs with every script blocked. Its tabs show all their panels."}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={scripts}
            className="landing-switch needs-js"
            onClick={() => setScripts(!scripts)}
          >
            JavaScript
            <span aria-hidden="true" />
          </button>
        </div>
        {/* A sandbox without `allow-scripts` runs none. It needs its origin to load styles. A new key loads the page again. */}
        <iframe
          key={String(scripts)}
          src={import.meta.env.BASE_URL + page}
          title={`${label}, a page of the docs with JavaScript ${scripts ? "on" : "off"}`}
          sandbox={scripts ? undefined : "allow-same-origin"}
          scrolling="no"
          loading="lazy"
        />
      </div>
    </section>
  )
}
