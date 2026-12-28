import type { Problem } from "@docpine/core"
import ts from "typescript"

// What `react` leaves out on the server.
const clientOnly = new Set([
  "Component",
  "PureComponent",
  "createContext",
  "useActionState",
  "useContext",
  "useDeferredValue",
  "useEffect",
  "useEffectEvent",
  "useImperativeHandle",
  "useInsertionEffect",
  "useLayoutEffect",
  "useOptimistic",
  "useReducer",
  "useRef",
  "useState",
  "useSyncExternalStore",
  "useTransition",
])

/** Whether a file has a default export. A comment or a text that says so doesn't count. */
export const hasDefaultExport = (code: string, file: string) =>
  ts
    .createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    .statements.some(
      (node) =>
        ts.isExportAssignment(node) ||
        (ts.canHaveModifiers(node) && node.modifiers?.some((item) => item.kind === ts.SyntaxKind.DefaultKeyword)) ||
        (ts.isExportDeclaration(node) &&
          !!node.exportClause &&
          ts.isNamedExports(node.exportClause) &&
          node.exportClause.elements.some((item) => item.name.text === "default"))
    )

/** Finds hooks and event handlers in a file that runs on the server, before React fails on them. */
export function checkServerComponent(code: string, file: string): Problem[] {
  if (!/\b(use[A-Z]|createContext|(?:Pure)?Component|on[A-Z])/.test(code)) return []

  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const problems: Problem[] = []
  const fix = 'Add "use client" as the first line of this file'
  const report = (node: ts.Node, message: string) => {
    const { line, character } = tree.getLineAndCharacterOfPosition(node.getStart())
    problems.push({ file, line: line + 1, column: character + 1, message: `${message}. ${fix}` })
  }

  const namespaces = new Set<string>()

  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) || (node.moduleSpecifier as ts.StringLiteral).text !== "react") continue

    const clause = node.importClause

    if (!clause || clause.isTypeOnly) continue

    if (clause.name) namespaces.add(clause.name.text)

    const named = clause.namedBindings

    if (named && ts.isNamespaceImport(named)) namespaces.add(named.name.text)

    if (named && ts.isNamedImports(named))
      for (const item of named.elements) {
        const name = (item.propertyName ?? item.name).text

        if (!item.isTypeOnly && clientOnly.has(name)) report(item, `\`${name}\` only works in the browser`)
      }
  }

  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      namespaces.has(node.expression.text) &&
      clientOnly.has(node.name.text)
    )
      report(node, `\`${node.name.text}\` only works in the browser`)

    // A handler on a component can be fine, since a server component may take a function.
    if (
      ts.isJsxAttribute(node) &&
      /^on[A-Z]/.test(node.name.getText()) &&
      /^[a-z]/.test(node.parent.parent.tagName.getText())
    )
      report(node, `\`${node.name.getText()}\` needs the browser`)

    ts.forEachChild(node, visit)
  }

  visit(tree)

  return problems
}
