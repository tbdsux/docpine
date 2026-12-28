import type { CSSProperties } from "react"

/** A diagram written in Mermaid, drawn when the site is built. */
export function Diagram({ title, svg, width }: { title?: string; svg: string; width: number }) {
  // One without an `accTitle` of its own has no name for a screen reader.
  const named = /^<svg[^>]*\saria-labelledby=/.test(svg) ? svg : svg.replace("<svg ", '<svg aria-label="Diagram" ')

  return (
    <figure className="diagram my-6" style={{ "--diagram-width": `${width}px` } as CSSProperties}>
      <div tabIndex={0} className="overflow-x-auto" dangerouslySetInnerHTML={{ __html: named }} />
      {title && <figcaption className="mt-3 text-center text-sm text-muted-foreground">{title}</figcaption>}
    </figure>
  )
}
