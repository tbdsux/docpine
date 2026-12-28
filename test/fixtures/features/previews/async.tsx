export default async function Async() {
  const text = await Promise.resolve("From the server")

  return <p>{text}</p>
}
