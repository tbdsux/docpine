export type Modifier = "mod" | "ctrl" | "alt" | "shift" | "meta"
export type Platform = "mac" | "other"

/** One press of a key, with the modifiers held down. */
export type Press = { key: string; held: Modifier[] }

/** The parts of a `KeyboardEvent` that say what was pressed. */
export type KeyPress = Pick<KeyboardEvent, "key" | "code" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">

// The order each platform writes them in.
const order: Record<Platform, Modifier[]> = {
  mac: ["ctrl", "alt", "shift", "mod", "meta"],
  other: ["mod", "ctrl", "alt", "shift", "meta"],
}

const symbols: Record<Platform, Record<Modifier, string>> = {
  mac: { mod: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧", meta: "⌘" },
  other: { mod: "Ctrl", ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Win" },
}

const words: Record<Platform, Record<Modifier, string>> = {
  mac: { mod: "Command", ctrl: "Control", alt: "Option", shift: "Shift", meta: "Command" },
  other: { mod: "Control", ctrl: "Control", alt: "Alt", shift: "Shift", meta: "Windows" },
}

/** Short names for what the browser calls a key, with the label to show and the word to say. */
const keys: Record<string, { key: string; label: string; word: string }> = {
  up: { key: "arrowup", label: "↑", word: "Up" },
  down: { key: "arrowdown", label: "↓", word: "Down" },
  left: { key: "arrowleft", label: "←", word: "Left" },
  right: { key: "arrowright", label: "→", word: "Right" },
  esc: { key: "escape", label: "Esc", word: "Escape" },
  space: { key: " ", label: "Space", word: "Space" },
  plus: { key: "+", label: "+", word: "Plus" },
  "?": { key: "?", label: "?", word: "Question mark" },
  "/": { key: "/", label: "/", word: "Slash" },
}

const named = (key: string) => Object.entries(keys).find(([, item]) => item.key === key)

/**
 * Reads a shortcut such as "mod+k" or "g d" into its presses.
 *
 * Throws when a shortcut has no key or names a modifier that doesn't exist, so a typo
 * shows up the first time the component renders.
 *
 * @param shortcut Keys joined by `+`. A space separates the presses of a sequence.
 * @example
 * parseShortcut("mod+shift+k") // [{ key: "k", held: ["mod", "shift"] }]
 */
export function parseShortcut(shortcut: string): Press[] {
  return shortcut
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((press) => {
      const held = press.split("+")
      const key = held.pop()
      const unknown = held.find((name) => !order.mac.includes(name as Modifier))

      if (unknown !== undefined)
        throw new Error(`"${unknown}" in "${shortcut}" isn't a modifier. Use mod, ctrl, alt, shift or meta.`)

      if (!key) throw new Error(`"${shortcut}" has no key. Write the + key as "plus".`)

      return { key: keys[key]?.key ?? key, held: held as Modifier[] }
    })
}

/** Whether a key event is the press. */
export function matchesPress(event: KeyPress, { key, held }: Press, platform: Platform): boolean {
  const wants = (name: Modifier) => held.includes(name)
  const mod = wants("mod")
  // With these held, the browser reports what they type: "˚" for alt+k on a Mac, "!" for shift+1.
  const byPosition = (wants("alt") || wants("shift")) && /^(Key|Digit)\w$/.test(event.code)
  const isKey = event.key.toLowerCase() === key || (byPosition && event.code.at(-1)!.toLowerCase() === key)
  // "?" needs shift on some keyboards and not on others, so it's allowed without being named.
  const anyShift = needsNoShift(key) && !wants("shift")

  return (
    isKey &&
    event.ctrlKey === (wants("ctrl") || (mod && platform === "other")) &&
    event.metaKey === (wants("meta") || (mod && platform === "mac")) &&
    event.altKey === wants("alt") &&
    (anyShift || event.shiftKey === wants("shift"))
  )
}

const needsNoShift = (key: string) => /^[^a-z ]$/.test(key)

/** Writes a key event as a shortcut. A modifier on its own isn't one yet. */
export function toShortcut(event: KeyPress, platform: Platform): string | undefined {
  if (isModifier(event.key)) return undefined

  const typed = event.altKey && /^(Key|Digit)\w$/.test(event.code) ? event.code.at(-1)! : event.key
  const key = typed.toLowerCase()
  const mac = platform === "mac"
  const held = [
    (mac ? event.metaKey : event.ctrlKey) && "mod",
    mac && event.ctrlKey && "ctrl",
    event.altKey && "alt",
    event.shiftKey && !needsNoShift(key) && "shift",
    !mac && event.metaKey && "meta",
  ].filter(Boolean)

  return [...held, named(key)?.[0] ?? key].join("+")
}

export const isModifier = (key: string) => ["Alt", "AltGraph", "Control", "Meta", "Shift"].includes(key)

/**
 * The labels to show for a shortcut: one list for each press.
 *
 * @example
 * formatShortcut("mod+k", "mac") // [["⌘", "K"]]
 * formatShortcut("g d", "other") // [["G"], ["D"]]
 */
export function formatShortcut(shortcut: string, platform: Platform): string[][] {
  return parseShortcut(shortcut).map(({ key, held }) => [
    ...order[platform].filter((name) => held.includes(name)).map((name) => symbols[platform][name]),
    named(key)?.[1].label ?? capitalize(key),
  ])
}

/**
 * Says a shortcut in words, for a tooltip or a screen reader.
 *
 * @example
 * describeShortcut("mod+k", "mac") // "Command K"
 * describeShortcut("g d", "mac") // "G, then D"
 */
export function describeShortcut(shortcut: string, platform: Platform): string {
  return parseShortcut(shortcut)
    .map(({ key, held }) =>
      [
        ...order[platform].filter((name) => held.includes(name)).map((name) => words[platform][name]),
        named(key)?.[1].word ?? capitalize(key),
      ].join(" ")
    )
    .join(", then ")
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
