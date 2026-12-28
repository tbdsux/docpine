import type { NavItem } from "@docpine/core"
import type { SiteInfo } from "@docpine/ui/site"
import BlogIndex from "virtual:docpine/component/BlogIndex"
import Breadcrumbs from "virtual:docpine/component/Breadcrumbs"
import CopyPage from "virtual:docpine/component/CopyPage"
import Feedback from "virtual:docpine/component/Feedback"
import OnThisPage from "virtual:docpine/component/OnThisPage"
import PageFooter from "virtual:docpine/component/PageFooter"
import PageHeader from "virtual:docpine/component/PageHeader"
import type { SitePage } from "virtual:docpine/site"

import { Metadata } from "./metadata.js"
import { Shell } from "./shell.js"

export type DocsPageProps = SitePage & { site: SiteInfo; navs: Record<string, NavItem[]>; pages: SitePage[] }

/** Puts a page's text inside the layout. */
export async function DocsPage({
  page,
  trail,
  previous,
  next,
  editUrl,
  markdown,
  posts,
  load,
  site,
  navs,
  pages,
}: DocsPageProps) {
  const { default: Content } = await load()
  const metadata = <Metadata site={site} page={page} markdown={markdown} />
  const nav = navs[page.project]
  const shell = { site, current: page.url, project: nav ? page.project : (site.projects[0]?.name ?? "") }

  // A page that lays itself out, such as a landing page.
  if (page.frontmatter.layout === "page")
    return (
      <Shell {...shell}>
        {metadata}
        <main key={page.url} id="content" className="prose-docs min-w-0 flex-1 px-4 py-10 sm:px-6">
          <Content />
        </main>
      </Shell>
    )

  return (
    <Shell {...shell} nav={nav}>
      {metadata}
      <main
        id="content"
        className="flex min-w-0 flex-1 justify-center gap-10 p-4 py-8 sm:p-6 md:p-10 lg:px-16 xl:gap-16"
      >
        <div className="w-full max-w-3xl min-w-0">
          <article>
            <Breadcrumbs trail={trail} title={page.title} />
            <PageHeader page={page} base={site.base} actions={<CopyPage href={markdown} />} />
            {posts ? (
              <BlogIndex
                posts={pages.map((other) => other.page).filter(({ url }) => posts.includes(url))}
                base={site.base}
              />
            ) : (
              // The key starts tabs and previews fresh, or React would keep the last page's where the two match.
              <div key={page.url} className="prose-docs">
                <Content />
              </div>
            )}
          </article>
          <PageFooter
            base={site.base}
            previous={previous}
            next={next}
            editUrl={editUrl}
            updatedAt={page.updatedAt}
            feedback={site.feedback && <Feedback key={page.url} endpoint={site.feedback} page={page.url} />}
          />
        </div>
        <aside aria-label="Page outline" className="hidden w-44 shrink-0 xl:block">
          <div className="sticky top-24 max-h-[calc(100svh-8.5rem)] overflow-y-auto pb-10">
            <OnThisPage headings={page.headings} />
          </div>
        </aside>
      </main>
    </Shell>
  )
}
