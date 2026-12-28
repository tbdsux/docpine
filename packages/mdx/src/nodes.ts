import type { ImportDeclaration, Node, Program } from "estree"
import { valueToEstree } from "estree-util-value-to-estree"
import type { Root, RootContent } from "mdast"
import type { MdxJsxAttribute, MdxJsxFlowElement, MdxjsEsm, MdxJsxTextElement } from "mdast-util-mdx"

export type JsxElement = MdxJsxFlowElement | MdxJsxTextElement

/** Builds a JSX element. Values other than text become expressions. */
export function jsx(
  name: string,
  props: Record<string, unknown> = {},
  children: RootContent[] = []
): MdxJsxFlowElement {
  return {
    type: "mdxJsxFlowElement",
    name,
    attributes: Object.entries(props).flatMap(([key, value]) => (value === undefined ? [] : attribute(key, value))),
    children: children as MdxJsxFlowElement["children"],
  }
}

function attribute(name: string, value: unknown): MdxJsxAttribute {
  if (typeof value === "string" || value === true)
    return {
      type: "mdxJsxAttribute",
      name,
      value: value === true ? null : value,
    }

  const expression =
    value instanceof Identifier ? ({ type: "Identifier", name: value.name } as const) : valueToEstree(value)

  return {
    type: "mdxJsxAttribute",
    name,
    value: {
      type: "mdxJsxAttributeValueExpression",
      value: "",
      data: { estree: program({ type: "ExpressionStatement", expression }) },
    },
  }
}

/** A prop whose value is a name in the module, not text. */
export class Identifier {
  constructor(public name: string) {}
}

/** `import name from "source"` */
export function importNode(name: string, source: string): MdxjsEsm {
  const declaration: ImportDeclaration = {
    type: "ImportDeclaration",
    specifiers: [
      {
        type: "ImportDefaultSpecifier",
        local: { type: "Identifier", name },
      },
    ],
    source: { type: "Literal", value: source },
    attributes: [],
  }

  return { type: "mdxjsEsm", value: "", data: { estree: program(declaration) } }
}

const program = (statement: Program["body"][number]): Program => ({
  type: "Program",
  sourceType: "module",
  body: [statement],
  comments: [],
})

/** Everything inside a piece of parsed JavaScript. */
function walk(value: unknown, enter: (node: Node) => void) {
  if (!value || typeof value !== "object") return

  if ("type" in value) enter(value as Node)

  for (const child of Object.values(value)) walk(child, enter)
}

/** The names a declaration or a parameter creates, such as `a` and `c` for `{ a, b: c }`. */
function boundNames(node: Node | null): string[] {
  switch (node?.type) {
    case "Identifier":
      return [node.name]
    case "ObjectPattern":
      return node.properties.flatMap((item) => boundNames(item.type === "Property" ? item.value : item))
    case "ArrayPattern":
      return node.elements.flatMap(boundNames)
    case "AssignmentPattern":
      return boundNames(node.left)
    case "RestElement":
      return boundNames(node.argument)
    default:
      return []
  }
}

/** The names that a page's own imports and exports create. */
export function ownNames(tree: Root) {
  const names = new Set<string>()
  const add = (node: Node | null) => boundNames(node).forEach((name) => names.add(name))

  for (const node of tree.children)
    for (const item of (node.type === "mdxjsEsm" && node.data?.estree?.body) || []) {
      if (item.type === "ImportDeclaration") item.specifiers.forEach((specifier) => add(specifier.local))

      const declaration = item.type === "ExportNamedDeclaration" ? item.declaration : undefined

      if (declaration?.type === "VariableDeclaration") declaration.declarations.forEach((each) => add(each.id))
      else if (declaration) add(declaration.id)
    }

  return names
}

/** The components that some JavaScript in a page renders, without those it makes itself. */
export function componentsIn(code: Program | null | undefined) {
  const used = new Set<string>()
  const made = new Set<string>()
  walk(code, (node) => {
    if ("params" in node) node.params.flatMap(boundNames).forEach((name) => made.add(name))

    if (node.type === "VariableDeclarator") boundNames(node.id).forEach((name) => made.add(name))

    // JSX isn't part of the ESTree types.
    const { type, name } = node as unknown as { type: string; name: JsxName }

    if (type !== "JSXOpeningElement") return

    let first = name

    while (first.type === "JSXMemberExpression") first = first.object

    if (first.type === "JSXIdentifier" && /^[A-Z]/.test(first.name)) used.add(first.name)
  })

  return [...used].filter((name) => !made.has(name))
}

type JsxName =
  | { type: "JSXIdentifier"; name: string }
  | { type: "JSXMemberExpression"; object: JsxName }
  | { type: "JSXNamespacedName" }

export const isJsx = (node: { type: string }): node is JsxElement =>
  node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement"

/** A prop's text, or undefined when it's missing or an expression. */
export function prop(node: JsxElement, name: string): string | undefined {
  const found = node.attributes.find(
    (item): item is MdxJsxAttribute => item.type === "mdxJsxAttribute" && item.name === name
  )

  if (!found) return undefined

  if (typeof found.value === "string") return found.value

  // `data={"..."}`, which generated pages use for text with quotes in it.
  const body = found.value?.data?.estree?.body[0]

  if (
    body?.type === "ExpressionStatement" &&
    body.expression.type === "Literal" &&
    typeof body.expression.value === "string"
  )
    return body.expression.value

  return undefined
}
