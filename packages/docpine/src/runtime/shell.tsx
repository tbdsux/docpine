import type { NavItem } from "@docpine/core"
import { mainLinks, MainLinks } from "@docpine/ui/main-links"
import type { SiteInfo } from "@docpine/ui/site"
import type { ReactNode } from "react"
import AskAi from "virtual:docpine/component/AskAi"
import Banner from "virtual:docpine/component/Banner"
import Footer from "virtual:docpine/component/Footer"
import Header from "virtual:docpine/component/Header"
import Logo from "virtual:docpine/component/Logo"
import ProjectSwitcher from "virtual:docpine/component/ProjectSwitcher"
import Search from "virtual:docpine/component/Search"
import Sidebar from "virtual:docpine/component/Sidebar"
import ThemeToggle from "virtual:docpine/component/ThemeToggle"

export type ShellProps = {
  site: SiteInfo
  /** The current page's URL. */
  current: string
  project: string
  /** Leave it out for a page without a sidebar. */
  nav?: NavItem[]
  children: ReactNode
}

/** The header and sidebar around every page. */
export function Shell({ site, current, project, nav, children }: ShellProps) {
  const menu = !!nav || mainLinks(site).length > 0

  return (
    <>
      <a
        href="#content"
        className="sr-only z-50 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      {site.banner && <Banner site={site} />}
      <Header
        site={site}
        current={current}
        menu={menu}
        logo={<Logo site={site} />}
        projects={site.projects.length > 1 && <ProjectSwitcher site={site} project={project} />}
        tools={
          <>
            {site.ask && <AskAi endpoint={site.ask} base={site.base} />}
            <Search base={site.base} projects={site.projects} project={project} />
            <ThemeToggle />
          </>
        }
      />
      <div className="mx-auto flex max-w-7xl">
        {menu && (
          <aside
            id="docs-menu"
            popover="auto"
            aria-label="Docs menu"
            className={nav ? "docs-menu docs-sidebar" : "docs-menu"}
          >
            <MainLinks site={site} current={current} className="mb-4 flex flex-col border-b pb-4 sm:hidden" />
            {nav && <Sidebar items={nav} current={current} base={site.base} />}
          </aside>
        )}
        {children}
      </div>
      <Footer site={site} />
    </>
  )
}
