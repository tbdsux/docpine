import path from "node:path"

import ts from "typescript"

export type TypeRow = {
  name: string
  type: string
  required: boolean
  default?: string
  description?: string
  deprecated?: string
}

export type ApiExport = {
  name: string
  kind: "function" | "class" | "interface" | "type" | "enum" | "variable"
  description: string
  deprecated?: string
  /** The declaration as TypeScript, without its body. */
  signature: string
  params: TypeRow[]
  returns?: { type: string; description: string }
  properties: TypeRow[]
  methods: { name: string; signature: string; description: string }[]
  examples: string[]
}

const flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope

/** The files read with one `tsconfig.json`. */
type Package = {
  roots: Set<string>
  parsed: Map<string, { text: string; file: ts.SourceFile }>
  program?: ts.Program
  stale: boolean
}

/** Reads types from the project's source with the TypeScript compiler. */
export function createTypeReader(root: string) {
  // The packages of a monorepo can each set their own paths and options.
  const packages = new Map<string, Package>()

  const load = (file: string) => {
    const absolute = path.resolve(root, file)

    if (!ts.sys.fileExists(absolute)) throw new Error(`can't read the type file "${file}"`)

    const configFile = ts.findConfigFile(absolute, ts.sys.fileExists) ?? ""
    const own: Package = packages.get(configFile) ?? { roots: new Set(), parsed: new Map(), stale: true }
    const { roots, parsed } = own
    packages.set(configFile, own)

    if (!roots.has(absolute)) {
      roots.add(absolute)
      own.stale = true
    }

    if (own.stale || !own.program) {
      const config =
        configFile &&
        ts.parseJsonConfigFileContent(
          ts.readConfigFile(configFile, ts.sys.readFile).config,
          ts.sys,
          path.dirname(configFile)
        ).options
      const options: ts.CompilerOptions = {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        jsx: ts.JsxEmit.ReactJSX,
        ...config,
        strict: true,
        noEmit: true,
        composite: false,
        incremental: false,
        skipLibCheck: true,
      }
      const host = ts.createCompilerHost(options, true)
      host.getSourceFile = (name, language) => {
        const text = ts.sys.readFile(name)

        if (text === undefined) return undefined

        const known = parsed.get(name)

        if (known?.text === text) return known.file

        const source = ts.createSourceFile(name, text, language, true)
        parsed.set(name, { text, file: source })

        return source
      }

      own.program = ts.createProgram([...roots], options, host, own.program)
      own.stale = false
    }

    const { program } = own
    const deps = program
      .getSourceFiles()
      .map((file) => file.fileName)
      .filter((file) => !file.includes("/node_modules/"))

    return { checker: program.getTypeChecker(), source: program.getSourceFile(absolute)!, deps }
  }

  const exportsOf = (checker: ts.TypeChecker, source: ts.SourceFile) => {
    const symbol = checker.getSymbolAtLocation(source)

    return symbol ? checker.getExportsOfModule(symbol) : []
  }

  const resolve = (checker: ts.TypeChecker, symbol: ts.Symbol) =>
    symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol

  return {
    /** After a file changed, the next read sees its new types. */
    reset() {
      for (const own of packages.values()) own.stale = true
    },
    isUsed: (file: string) => [...packages.values()].some((own) => own.parsed.has(file)),

    /** The properties of one exported, or local, type of a file. */
    table(file: string, name: string) {
      const { checker, source, deps } = load(file)
      const symbol =
        exportsOf(checker, source).find((item) => item.name === name) ??
        checker
          .getSymbolsInScope(source, ts.SymbolFlags.Type)
          .find((item) => item.name === name && item.declarations?.some((node) => node.getSourceFile() === source))

      if (!symbol) throw new Error(`no type "${name}" in "${file}"`)

      const type = checker.getDeclaredTypeOfSymbol(resolve(checker, symbol))

      return { value: propertyRows(checker, type, source), deps }
    },

    /** Everything a file exports. */
    api(file: string) {
      const { checker, source, deps } = load(file)
      const value = exportsOf(checker, source)
        .map((symbol) => describe(checker, symbol.name, resolve(checker, symbol)))
        .filter((item) => item !== undefined)
        .sort((a, b) => a.name.localeCompare(b.name, "en"))

      return { value, deps }
    },
  }
}

export type TypeReader = ReturnType<typeof createTypeReader>

const docs = (checker: ts.TypeChecker, symbol: ts.Symbol) =>
  ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim()

const tag = (
  symbol: { getJsDocTags(checker?: ts.TypeChecker): ts.JSDocTagInfo[] },
  checker: ts.TypeChecker,
  ...names: string[]
) =>
  symbol
    .getJsDocTags(checker)
    .filter((item) => names.includes(item.name))
    .map((item) => ts.displayPartsToString(item.text).trim())

function row(checker: ts.TypeChecker, symbol: ts.Symbol, at: ts.Node, fallback?: string, unnamed = "options"): TypeRow {
  const node = symbol.valueDeclaration ?? symbol.declarations?.[0]
  // TypeScript calls `{ a, b }` something like "__0". Its comment may have a real name for it.
  const name =
    node && ts.isParameter(node) && !ts.isIdentifier(node.name)
      ? (ts.getJSDocParameterTags(node)[0]?.name.getText() ?? unnamed)
      : symbol.name
  const optional =
    !!(symbol.flags & ts.SymbolFlags.Optional) ||
    (!!node && ts.isParameter(node) && (!!node.questionToken || !!node.initializer || !!node.dotDotDotToken))
  let type = checker.getTypeOfSymbolAtLocation(symbol, at)

  if (optional) type = withoutUndefined(checker, type)

  const initial =
    tag(symbol, checker, "default", "defaultValue")[0] ??
    (node && ts.isParameter(node) ? node.initializer?.getText() : undefined)
  const [deprecated] = tag(symbol, checker, "deprecated")
  const comment = docs(checker, symbol)
  // `@param name - What it is` is the common way to write one, and the dash isn't part of what it says.
  const description = (node && ts.isParameter(node) ? comment.replace(/^-\s+/, "") : comment) || fallback

  return {
    name: node && ts.isParameter(node) && node.dotDotDotToken ? `...${name}` : name,
    type: checker.typeToString(type, at, flags),
    required: !optional,
    ...(initial !== undefined && {
      default: initial.replace(/^`{1,3}(?:\w+\n)?|`{1,3}$/g, "").trim(),
    }),
    ...(description && { description }),
    ...(deprecated !== undefined && {
      deprecated: deprecated || "Avoid this in new code.",
    }),
  }
}

// getNonNullableType would drop `null` too, which callers can still pass.
function withoutUndefined(checker: ts.TypeChecker, type: ts.Type) {
  if (!type.isUnion()) return type

  const rest = type.types.filter((item) => !(item.flags & ts.TypeFlags.Undefined))

  if (rest.length === type.types.length) return type

  return rest.some((item) => item.flags & ts.TypeFlags.Null)
    ? checker.getNullableType(checker.getNonNullableType(type), ts.TypeFlags.Null)
    : checker.getNonNullableType(type)
}

function propertyRows(checker: ts.TypeChecker, type: ts.Type, at: ts.Node): TypeRow[] {
  return checker
    .getPropertiesOfType(type)
    .filter((symbol) => {
      const files = symbol.declarations?.map((node) => node.getSourceFile().fileName)

      if (symbol.name.startsWith("__@") || symbol.name.startsWith("#")) return false

      const node = symbol.valueDeclaration

      if (
        node &&
        ts.getCombinedModifierFlags(node as ts.Declaration) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)
      )
        return false

      // `extends ComponentProps<"button">` would add every DOM attribute.
      return !files?.every((file) => /\/node_modules\/(?:.*\/)?(?:@types\/react|typescript\/lib)\//.test(file))
    })
    .map((symbol) => row(checker, symbol, at))
}

function describe(checker: ts.TypeChecker, name: string, symbol: ts.Symbol): ApiExport | undefined {
  const node = symbol.valueDeclaration ?? symbol.declarations?.[0]

  if (!node) return undefined

  const [deprecated] = tag(symbol, checker, "deprecated")
  const base = {
    name,
    description: docs(checker, symbol),
    ...(deprecated !== undefined && {
      deprecated: deprecated || "Avoid this in new code.",
    }),
    params: [] as TypeRow[],
    properties: [] as TypeRow[],
    methods: [] as ApiExport["methods"],
    examples: tag(symbol, checker, "example"),
  }

  const callable = (signatures: readonly ts.Signature[], prefix: string) => {
    const signature = signatures.at(-1)!
    const paramDocs = new Map(
      symbol
        .getJsDocTags(checker)
        .filter((item) => item.name === "param")
        .map((item) => {
          const [, key = "", text = ""] = /^(\S+)\s*(?:-\s+)?([\s\S]*)$/.exec(ts.displayPartsToString(item.text)) ?? []

          return [key, text]
        })
    )

    return {
      signature: signatures.map((item) => prefix + checker.signatureToString(item, node, flags)).join("\n"),
      params: signature.parameters.map((param) =>
        row(checker, param, node, paramDocs.get(param.name), /^[A-Z]/.test(name) ? "props" : "options")
      ),
      returns: {
        type: checker.typeToString(signature.getReturnType(), node, flags),
        description: tag(symbol, checker, "returns", "return")[0] ?? "",
      },
    }
  }

  if (symbol.flags & ts.SymbolFlags.Class) {
    const type = checker.getDeclaredTypeOfSymbol(symbol)
    const construct = checker.getTypeOfSymbolAtLocation(symbol, node).getConstructSignatures()
    const rows = propertyRows(checker, type, node)
    const isMethod = (item: ts.Symbol) => !!(item.flags & ts.SymbolFlags.Method)
    const members = checker.getPropertiesOfType(type)
    const isAbstract = !!(ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Abstract)
    // A private or protected constructor is only for the class itself, and those that extend it.
    const open = construct.filter(
      ({ declaration }) =>
        !declaration ||
        !(ts.getCombinedModifierFlags(declaration) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected))
    )
    const { signature, params } =
      isAbstract || !open.length
        ? { signature: `${isAbstract ? "abstract " : ""}class ${name}`, params: [] }
        : callable(open, `new ${name}`)

    return {
      ...base,
      kind: "class",
      signature: signature.replaceAll(/\): [^\n]+$/gm, ")"),
      params,
      properties: rows.filter((item) => !members.some((m) => m.name === item.name && isMethod(m))),
      methods: members
        .filter((m) => isMethod(m) && rows.some((item) => item.name === m.name))
        .map((m) => ({
          name: m.name,
          signature: checker
            .getTypeOfSymbolAtLocation(m, node)
            .getCallSignatures()
            .map((item) => m.name + checker.signatureToString(item, node, flags))
            .join("\n"),
          description: docs(checker, m),
        })),
    }
  }

  if (symbol.flags & ts.SymbolFlags.Enum)
    return {
      ...base,
      kind: "enum",
      signature: node.getText().replace(/^export\s+(?:declare\s+)?/, ""),
    }

  if (symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) {
    const type = checker.getDeclaredTypeOfSymbol(symbol)
    const isInterface = !!(symbol.flags & ts.SymbolFlags.Interface)
    const objectLike =
      isInterface || (!type.isUnion() && !!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)))

    return {
      ...base,
      kind: isInterface ? "interface" : "type",
      signature: withoutComments(node),
      properties: objectLike && !type.getCallSignatures().length ? propertyRows(checker, type, node) : [],
    }
  }

  if (!(symbol.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable))) return undefined

  const type = checker.getTypeOfSymbolAtLocation(symbol, node)
  const calls = type.getCallSignatures()

  if (calls.length) return { ...base, kind: "function", ...callable(calls, `function ${name}`) }

  return {
    ...base,
    kind: "variable",
    signature: `const ${name}: ${checker.typeToString(type, node, flags)}`,
    properties: [],
  }
}

function withoutComments(node: ts.Node) {
  return ts
    .createPrinter({ removeComments: true })
    .printNode(ts.EmitHint.Unspecified, node, node.getSourceFile())
    .replace(/^export\s+(?:declare\s+|default\s+)?/, "")
}
