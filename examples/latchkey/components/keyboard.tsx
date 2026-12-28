type Key = { code: string; legend: string; width?: number; mod?: boolean }

const letters = (text: string): Key[] => [...text].map((letter) => ({ code: `Key${letter}`, legend: letter }))
const digits = (text: string): Key[] => [...text].map((digit) => ({ code: `Digit${digit}`, legend: digit }))
const mod = (code: string, legend: string, width: number): Key => ({ code, legend, width, mod: true })

/** The rows of a small US keyboard. Each is 15 letter keys wide. */
const rows: Key[][] = [
  [
    { code: "Backquote", legend: "`" },
    ...digits("1234567890"),
    { code: "Minus", legend: "-" },
    { code: "Equal", legend: "=" },
    mod("Backspace", "delete", 2),
  ],
  [
    mod("Tab", "tab", 1.5),
    ...letters("QWERTYUIOP"),
    { code: "BracketLeft", legend: "[" },
    { code: "BracketRight", legend: "]" },
    { code: "Backslash", legend: "\\", width: 1.5 },
  ],
  [
    mod("CapsLock", "caps", 1.75),
    ...letters("ASDFGHJKL"),
    { code: "Semicolon", legend: ";" },
    { code: "Quote", legend: "'" },
    mod("Enter", "enter", 2.25),
  ],
  [
    mod("ShiftLeft", "shift", 2.25),
    ...letters("ZXCVBNM"),
    { code: "Comma", legend: "," },
    { code: "Period", legend: "." },
    { code: "Slash", legend: "/" },
    mod("ShiftRight", "shift", 2.75),
  ],
  [
    mod("ControlLeft", "ctrl", 1.25),
    mod("AltLeft", "alt", 1.25),
    mod("MetaLeft", "cmd", 1.25),
    { code: "Space", legend: "", width: 6.25 },
    mod("MetaRight", "cmd", 1.25),
    mod("AltRight", "alt", 1.25),
    mod("Fn", "fn", 1.25),
    mod("ControlRight", "ctrl", 1.25),
  ],
]

/** A picture of a keyboard. What it shows is also in the list below it, so screen readers skip it. */
export function Keyboard({ caps, lit, down }: { caps: string; lit: string[]; down: ReadonlySet<string> }) {
  return (
    <div className="keyboard" data-caps={caps} aria-hidden="true">
      <div className="keyboard-case">
        {rows.flat().map(({ code, legend, width = 1, mod }) => (
          <div
            key={code}
            className="keycap"
            style={{ gridColumn: `span ${width * 4}` }}
            data-kind={mod && "mod"}
            data-lit={lit.includes(code) || undefined}
            data-down={down.has(code) || undefined}
          >
            <span>{legend}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
