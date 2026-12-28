// Links written in a component don't get the base path by themselves.
export default function Link({ href = "", ...props }: React.ComponentProps<"a">) {
  return <a {...props} href={import.meta.env.BASE_URL.replace(/\/$/, "") + href} />
}
