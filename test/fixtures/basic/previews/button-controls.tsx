import { Button } from "../components/ui/button"

export const controls = {
  variant: ["default", "outline", "ghost"],
  label: "Save",
  disabled: false,
  tabIndex: 0,
}

export default function ButtonControls({
  variant,
  label,
  disabled,
  tabIndex,
}: {
  variant: "default"
  label: string
  disabled: boolean
  tabIndex: number
}) {
  return (
    <Button variant={variant} disabled={disabled} tabIndex={tabIndex}>
      {label}
    </Button>
  )
}
