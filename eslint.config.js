import path from "node:path"
import stylistic from "@stylistic/eslint-plugin"
import parser from "@typescript-eslint/parser"
import { defineConfig, globalIgnores, includeIgnoreFile } from "eslint/config"

// The statements that get an empty line before them. All but the exits get one after them too, as blocks do.
const logic = ["if", "for", "while", "do", "switch", "try"]

export default defineConfig([
  includeIgnoreFile(path.join(import.meta.dirname, ".gitignore")),
  globalIgnores(["test/fixtures/basic/components/ui"]),
  {
    files: ["**/*.{js,mjs,ts,tsx}"],
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { "@stylistic": stylistic },
    rules: {
      "@stylistic/padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "*", next: [...logic, "return", "throw"] },
        { blankLine: "always", prev: ["block-like", ...logic], next: "*" },
      ],
    },
  },
])
