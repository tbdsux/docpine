type Call = { type: string; [key: string]: unknown }
const calls = ((window as unknown as { calls?: Call[] }).calls ??= [])

export const pageView = (page: { path: string; title: string }) => void calls.push({ type: "page", ...page })
export const event = (name: string, data: Record<string, unknown>) => void calls.push({ type: name, ...data })
