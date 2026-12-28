import { readFile } from "node:fs/promises"
import path from "node:path"

import { slotText, type Control, type ControlValue, type Slot } from "@docpine/core"
import ts from "typescript"

export type PreviewSource = {
  file: string
  code: string
  controls: Record<string, Control>
  slots: Slot[]
  /** Module names the file imports, which the playground offers too. */
  imports: string[]
}

/** The modules a file imports: those its code needs, and those it only takes types from. */
export function importedNames(source: string, file: string) {
  const all = ts
    .createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    .statements.filter(ts.isImportDeclaration)
  const names = (types: boolean) =>
    all
      .filter((node) => !!node.importClause?.isTypeOnly === types)
      .map((node) => (node.moduleSpecifier as ts.StringLiteral).text)

  return { code: names(false), types: names(true) }
}

/** Reads a preview, its `controls` export, and where the shown code uses them. */
export async function readPreview(folders: string[], name: string): Promise<PreviewSource> {
  let found: { file: string; source: string } | undefined

  for (const folder of folders)
    for (const extension of [".tsx", ".jsx"]) {
      const file = path.join(folder, name + extension)
      const source = await readFile(file, "utf8").catch(() => undefined)

      if (source !== undefined) found ??= { file, source }
    }

  if (!found)
    throw new Error(
      `no preview "${name}": expected ${folders.map((folder) => `${path.basename(folder)}/${name}.tsx`).join(" or ")}`
    )

  const { file, source } = found

  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const { code: imports } = importedNames(source, file)
  const declaration = tree.statements
    .filter(ts.isVariableStatement)
    .filter((node) => node.modifiers?.some((item) => item.kind === ts.SyntaxKind.ExportKeyword))
    .flatMap((node) => [...node.declarationList.declarations])
    .find((item) => item.name.getText() === "controls")

  if (!declaration) return { file, code: source.trim(), controls: {}, slots: [], imports }

  const controls = readControls(declaration.initializer)
  const { edits, slots } = findUses(tree, controls)
  const list = declaration.parent as ts.VariableDeclarationList
  const index = list.declarations.indexOf(declaration)
  // The reader's copy has the values in place, so it needs neither of these.
  edits.push({
    text: "",
    // Others declared in the same statement stay, without the comma between them.
    ...(list.declarations.length === 1
      ? { start: list.parent.getStart(), end: list.parent.end }
      : index
        ? { start: list.declarations[index - 1]!.end, end: declaration.end }
        : { start: declaration.getStart(), end: list.declarations[1]!.getStart() }),
  })

  let code = ""
  let from = 0
  const placed: Slot[] = []
  const changes = [
    ...edits.map((edit) => ({ ...edit, slot: undefined })),
    ...slots.map((slot) => ({
      ...slot,
      text: slotText(slot, controls[slot.control]!.default),
      slot,
    })),
  ].sort((a, b) => a.start - b.start)

  for (const { start, end, text, slot } of changes) {
    code += source.slice(from, start)

    if (slot) placed.push({ ...slot, start: code.length, end: code.length + text.length })

    code += text
    from = end
  }

  code += source.slice(from)

  // Removing `controls` leaves blank lines behind.
  const shift = (pattern: RegExp) => {
    for (let match; (match = pattern.exec(code));) {
      const cut = match[0].length - (match[1]?.length ?? 0)
      const at = match.index
      code = code.slice(0, at) + (match[1] ?? "") + code.slice(at + match[0].length)

      for (const slot of placed)
        if (slot.start >= at + match[0].length) {
          slot.start -= cut
          slot.end -= cut
        }
    }
  }

  shift(/\n(\n\n)\n*(?!\n)/)
  shift(/\n(\n)\n/)
  shift(/^\s+/)

  return { file, code: code.trimEnd(), controls, slots: placed, imports }
}

function readControls(node: ts.Expression | undefined): Record<string, Control> {
  while (node && (ts.isAsExpression(node) || ts.isSatisfiesExpression(node))) node = node.expression

  if (!node || !ts.isObjectLiteralExpression(node)) throw new Error("`controls` must be an object written in place")

  return Object.fromEntries(
    node.properties.map((property) => {
      const name = property.name?.getText().replace(/^["']|["']$/g, "") ?? ""
      const wrong = () => {
        throw new Error(`control "${name}" must be text, a number, true, false, or a list of choices`)
      }

      if (!ts.isPropertyAssignment(property)) return wrong()

      let value = property.initializer

      while (ts.isAsExpression(value)) value = value.expression

      if (ts.isArrayLiteralExpression(value)) {
        const options = value.elements.map((item) => literal(item) ?? wrong())

        if (!options.length) return wrong()

        return [name, { type: "choice", default: options[0]!, options }]
      }

      const initial = literal(value) ?? wrong()
      const type = typeof initial === "string" ? "text" : (typeof initial as "number" | "boolean")

      return [name, { type, default: initial }]
    })
  )
}

function literal(node: ts.Expression): ControlValue | undefined {
  if (ts.isStringLiteralLike(node)) return node.text

  if (ts.isNumericLiteral(node)) return Number(node.text)

  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text)

  if (node.kind === ts.SyntaxKind.TrueKeyword) return true

  if (node.kind === ts.SyntaxKind.FalseKeyword) return false

  return undefined
}

function findUses(tree: ts.SourceFile, controls: Record<string, Control>) {
  const edits: { start: number; end: number; text: string }[] = []
  const slots: Slot[] = []
  const names = Object.keys(controls)

  let component: ts.FunctionLikeDeclaration | undefined
  const exported = tree.statements.find(ts.isExportAssignment)?.expression
  const wanted = exported && ts.isIdentifier(exported) ? exported.text : ""

  for (const node of tree.statements) {
    if (
      ts.isFunctionDeclaration(node) &&
      (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) || (wanted && node.name?.text === wanted))
    )
      component = node

    if (ts.isVariableStatement(node))
      for (const item of node.declarationList.declarations)
        if (wanted && item.name.getText() === wanted && item.initializer && ts.isArrowFunction(item.initializer))
          component = item.initializer
  }

  if (exported && ts.isArrowFunction(exported)) component = exported

  const param = component?.parameters[0]

  if (!component || !param) return { edits, slots }

  // Local name to control name, for `{ size: buttonSize }`.
  const local = new Map<string, string>()
  let whole = ""

  if (ts.isObjectBindingPattern(param.name)) {
    for (const item of param.name.elements) {
      const from = (item.propertyName ?? item.name).getText()

      if (names.includes(from)) local.set(item.name.getText(), from)
    }
  } else whole = param.name.getText()

  edits.push({ start: param.getStart(), end: param.end, text: "" })

  const before = (node: ts.Node) => node.getFullStart()
  const visit = (node: ts.Node): void => {
    if (ts.isJsxSpreadAttribute(node) && node.expression.getText() === whole) {
      // Written out one after another, in place of `{...props}`.
      const start = before(node)
      names.forEach((control, index) =>
        slots.push({
          start,
          end: index === names.length - 1 ? node.end : start,
          control,
          kind: "attribute",
          attribute: control,
        })
      )

      return
    }

    if (ts.isJsxAttribute(node) && node.initializer && ts.isJsxExpression(node.initializer)) {
      const control = controlOf(node.initializer.expression)

      if (control) {
        slots.push({
          start: before(node),
          end: node.end,
          control,
          kind: "attribute",
          attribute: node.name.getText(),
        })

        return
      }
    }

    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) {
      const control = controlOf(node.expression)

      if (control) {
        slots.push({ start: node.getStart(), end: node.end, control, kind: "child" })

        return
      }
    }

    // `{ count }` has no place for a value, so it becomes `{ count: 3 }`.
    if (ts.isShorthandPropertyAssignment(node)) {
      const control = local.get(node.name.text)

      if (control) {
        const start = node.getStart()
        edits.push({ start, end: start, text: `${node.name.text}: ` })
        slots.push({ start, end: node.end, control, kind: "value" })
      }

      return
    }

    if (ts.isExpression(node)) {
      const control = controlOf(node)

      if (control) {
        slots.push({ start: node.getStart(), end: node.end, control, kind: "value" })

        return
      }
    }

    ts.forEachChild(node, visit)
  }

  const controlOf = (node: ts.Expression | undefined) => {
    if (!node) return undefined

    if (ts.isIdentifier(node)) {
      const parent = node.parent

      // A property or a key with the same name isn't the control.
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return undefined

      if (ts.isPropertyAssignment(parent) && parent.name === node) return undefined

      return local.get(node.text)
    }

    if (
      whole &&
      ts.isPropertyAccessExpression(node) &&
      node.expression.getText() === whole &&
      names.includes(node.name.text)
    )
      return node.name.text

    return undefined
  }

  if (component.body) visit(component.body)

  return { edits, slots }
}
