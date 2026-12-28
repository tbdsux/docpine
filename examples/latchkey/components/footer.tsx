export function Footer() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <p>
          Latchkey is made up, and isn’t on npm. This is an example of a site built with{" "}
          <a href="https://docpine.tbdh.dev" className="underline underline-offset-4">
            Docpine
          </a>
          .
        </p>
        <a href={`${import.meta.env.BASE_URL}blog/rss.xml`} className="underline underline-offset-4">
          RSS feed
        </a>
      </div>
    </footer>
  )
}
