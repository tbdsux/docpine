import { useId } from "react"

import { Icon } from "./icons.js"

export type MarkdownImageProps = {
  src: string
  alt: string
  title?: string
  width?: number
  height?: number
  /** Smaller copies, made when the site is built. */
  srcSet?: string
  sizes?: string
  /** Opens the original at full size. */
  zoom?: boolean
}

/** An image written as `![alt](/image.png)`. The larger view is a popover, so it needs no script. */
export function MarkdownImage({ zoom, ...image }: MarkdownImageProps) {
  const id = useId()

  if (!zoom) return <img {...image} loading="lazy" decoding="async" />

  // All of this can be inside a paragraph, which can't hold a <div>.
  return (
    <span className="relative my-6 block w-fit">
      <img {...image} loading="lazy" decoding="async" className="my-0" />
      <button
        type="button"
        popoverTarget={id}
        aria-label={image.alt ? `Enlarge image: ${image.alt}` : "Enlarge image"}
        className="absolute inset-0 cursor-zoom-in rounded-xl"
      />
      <span id={id} popover="auto" className="image-zoom not-prose">
        <img src={image.src} alt={image.alt} loading="lazy" />
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          className="absolute inset-0 cursor-zoom-out"
        >
          <span className="absolute top-3 right-3 rounded-lg bg-background p-2 text-foreground">
            <Icon name="close" />
            <span className="sr-only">Close</span>
          </span>
        </button>
      </span>
    </span>
  )
}
