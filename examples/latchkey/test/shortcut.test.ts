import { describe, expect, it } from "vitest"

import {
  describeShortcut,
  formatShortcut,
  matchesPress,
  parseShortcut,
  toShortcut,
  type KeyPress,
} from "../src/shortcut"

const press = (key: string, code = "", held: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...held,
})
const matches = (shortcut: string, event: KeyPress, platform: "mac" | "other" = "mac") =>
  matchesPress(event, parseShortcut(shortcut)[0]!, platform)

describe("shortcuts", () => {
  it("are read into presses, and say what's wrong with a typo", () => {
    expect(parseShortcut(" Mod+Shift+K ")).toEqual([{ key: "k", held: ["mod", "shift"] }])
    expect(parseShortcut("g esc")).toEqual([
      { key: "g", held: [] },
      { key: "escape", held: [] },
    ])
    expect(() => parseShortcut("cmd+k")).toThrow('"cmd" in "cmd+k" isn\'t a modifier')
    expect(() => parseShortcut("mod+")).toThrow("has no key")
    expect(() => parseShortcut("")).toThrow("has no key")
  })
  it("use the platform's own key for mod, and no other modifiers", () => {
    expect(matches("mod+k", press("k", "KeyK", { metaKey: true }))).toBe(true)
    expect(matches("mod+k", press("k", "KeyK", { ctrlKey: true }))).toBe(false)
    expect(matches("mod+k", press("k", "KeyK", { ctrlKey: true }), "other")).toBe(true)
    expect(matches("k", press("k", "KeyK", { metaKey: true }))).toBe(false)
    expect(matches("k", press("K", "KeyK", { shiftKey: true }))).toBe(false)
  })
  it("match a symbol however the keyboard types it, and a key whose modifier changes what it types", () => {
    expect(matches("?", press("?", "Slash", { shiftKey: true }))).toBe(true)
    expect(matches("?", press("?", "Slash"))).toBe(true)
    expect(matches("alt+k", press("˚", "KeyK", { altKey: true }))).toBe(true)
    expect(matches("shift+1", press("!", "Digit1", { shiftKey: true }))).toBe(true)
    expect(matches("1", press("!", "Digit1", { shiftKey: true }))).toBe(false)
  })
  it("come back the same from a recorded press", () => {
    expect(toShortcut(press("Shift", "ShiftLeft", { shiftKey: true }), "mac")).toBeUndefined()

    for (const [event, platform, shortcut] of [
      [press("K", "KeyK", { metaKey: true, shiftKey: true }), "mac", "mod+shift+k"],
      [press("k", "KeyK", { ctrlKey: true }), "other", "mod+k"],
      [press("˚", "KeyK", { altKey: true }), "mac", "alt+k"],
      [press("?", "Slash", { shiftKey: true }), "mac", "?"],
      [press("+", "Equal", { shiftKey: true }), "other", "plus"],
      [press("ArrowUp", "ArrowUp"), "mac", "up"],
      [press(" ", "Space", { ctrlKey: true }), "mac", "ctrl+space"],
    ] as const) {
      expect(toShortcut(event, platform)).toBe(shortcut)
      expect(matches(shortcut, event, platform), shortcut).toBe(true)
    }
  })
  it("are shown and said the way each platform does", () => {
    expect(formatShortcut("mod+shift+k", "mac")).toEqual([["⇧", "⌘", "K"]])
    expect(formatShortcut("mod+shift+k", "other")).toEqual([["Ctrl", "Shift", "K"]])
    expect(formatShortcut("g up", "mac")).toEqual([["G"], ["↑"]])
    expect(describeShortcut("mod+k", "mac")).toBe("Command K")
    expect(describeShortcut("g ?", "other")).toBe("G, then Question mark")
  })
})
