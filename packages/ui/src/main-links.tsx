import { isPath, type SiteInfo } from "./site.js"

/** The site's own links, the blog and the changelog. In the header, and in the menu on small screens. */
export function MainLinks({ site, current, className = "" }: { site: SiteInfo; current: string; className?: string }) {
  const links = mainLinks(site)

  if (!links.length) return null

  // With a link to the docs and one to a part of them, only the closest one is current.
  const closeness = ({ href, section = href }: (typeof links)[number]) =>
    current === href ? Infinity : isPath(href) && current.startsWith(`${section}/`) ? section.length : -1
  const closest = links.reduce((best, link) => (closeness(link) > closeness(best) ? link : best))

  return (
    <nav aria-label="Main" className={`gap-1 ${className}`}>
      {links.map((link, index) => (
        <a
          key={index}
          href={isPath(link.href) ? site.base + link.href : link.href}
          aria-current={link === closest && closeness(link) >= 0 ? "true" : undefined}
          className="rounded-md px-2 py-1 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground aria-current:font-medium aria-current:text-foreground"
        >
          {link.title}
        </a>
      ))}
    </nav>
  )
}

export function mainLinks(site: SiteInfo): SiteInfo["links"] {
  const more = [
    { title: "Blog", href: site.blog },
    { title: "Changelog", href: site.changelog },
  ]

  return [
    ...site.links,
    // The site can have its own link to one of these, with another name or in another place.
    ...more.flatMap(({ title, href }) =>
      href && !site.links.some((link) => link.href === href) ? [{ title, href }] : []
    ),
  ]
}
