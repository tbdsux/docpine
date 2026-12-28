"use client"

import type { Control, ControlValue } from "@docpine/core"
import { useId, useState, type ReactNode } from "react"

import { CodeTabs } from "./code-tabs.js"
import { ControlsContext } from "./preview-context.js"

export type PreviewProps = {
  name: string
  controls?: Record<string, Control>
  /** The live demo's panel, then the code's. */
  children: ReactNode
}

/** A live demo with its source, and inputs for the props it lets readers change. */
export function Preview({ name, controls, children }: PreviewProps) {
  const [values, setValues] = useState<Record<string, ControlValue>>(() =>
    Object.fromEntries(Object.entries(controls ?? {}).map(([key, control]) => [key, control.default]))
  )

  return (
    <div data-preview={name}>
      <ControlsContext value={{ controls: controls ?? {}, values }}>
        <CodeTabs labels={["Preview", "Code"]} className="preview">
          {children}
        </CodeTabs>
        {controls && (
          <Controls
            controls={controls}
            values={values}
            onChange={(key, value) => setValues((old) => ({ ...old, [key]: value }))}
          />
        )}
      </ControlsContext>
    </div>
  )
}

function Controls({
  controls,
  values,
  onChange,
}: {
  controls: Record<string, Control>
  values: Record<string, ControlValue>
  onChange: (key: string, value: ControlValue) => void
}) {
  const id = useId()
  const field = "h-8 rounded-md border bg-background px-2 text-sm"

  return (
    <fieldset className="needs-js -mt-3 mb-6 flex flex-wrap items-end gap-4 rounded-xl border p-4">
      <legend className="sr-only">Props</legend>
      {Object.entries(controls).map(([key, control]) => {
        const value = values[key]!

        return (
          <div key={key} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${key}`} className="font-mono text-xs text-muted-foreground">
              {key}
            </label>
            {control.type === "choice" ? (
              <select
                id={`${id}-${key}`}
                className={`select ${field}`}
                value={control.options.indexOf(value)}
                onChange={(event) => onChange(key, control.options[Number(event.target.value)]!)}
              >
                {control.options.map((option, index) => (
                  <option key={index} value={index}>
                    {String(option)}
                  </option>
                ))}
              </select>
            ) : control.type === "boolean" ? (
              <input
                id={`${id}-${key}`}
                type="checkbox"
                className="my-2 size-4"
                checked={value === true}
                onChange={(event) => onChange(key, event.target.checked)}
              />
            ) : (
              <input
                id={`${id}-${key}`}
                type={control.type}
                className={field}
                // The field keeps its own text, because a number can start as nothing, or as a minus.
                defaultValue={String(value)}
                onChange={(event) => {
                  if (control.type === "text") return onChange(key, event.target.value)

                  // An empty number field isn't zero; keep the last number.
                  if (!Number.isNaN(event.target.valueAsNumber)) onChange(key, event.target.valueAsNumber)
                }}
                onBlur={(event) => (event.target.value = String(value))}
              />
            )}
          </div>
        )
      })}
    </fieldset>
  )
}
