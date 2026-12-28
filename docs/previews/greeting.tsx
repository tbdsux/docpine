export const controls = {
  name: "Ada",
  size: ["small", "large"],
  excited: false,
}

export default function Greeting({ name, size, excited }: { name: string; size: "small" | "large"; excited: boolean }) {
  return <Hello name={name} size={size} excited={excited} />
}

function Hello({ name, size, excited }: { name: string; size: "small" | "large"; excited?: boolean }) {
  return (
    <p className={size === "large" ? "text-2xl" : "text-base"}>
      Hello, {name}
      {excited ? "!" : "."}
    </p>
  )
}
