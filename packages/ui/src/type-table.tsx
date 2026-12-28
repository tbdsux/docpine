import type { ReactNode } from "react"

export type TypeTableRow = {
  name: string
  type: string
  required: boolean
  default?: string
  description?: string
  deprecated?: string
}

export function TypeTable({ rows }: { rows: TypeTableRow[] }) {
  const defaults = rows.some((row) => row.default !== undefined)

  return (
    <div className="table-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Type</th>
            {defaults && <th scope="col">Default</th>}
            <th scope="col">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="whitespace-nowrap">
                <code className={row.deprecated ? "line-through" : undefined}>
                  {row.name}
                  {!row.required && "?"}
                </code>
              </td>
              <td>
                <code className="break-words">{row.type}</code>
              </td>
              {defaults && <td>{row.default !== undefined && <code>{row.default}</code>}</td>}
              <td>
                {row.deprecated && <p className="text-warning">Deprecated: {inlineCode(row.deprecated)}</p>}
                {row.description && inlineCode(row.description)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Doc comments use backticks for code. */
const inlineCode = (text: string): ReactNode[] =>
  text.split(/`([^`]+)`/).map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part))
