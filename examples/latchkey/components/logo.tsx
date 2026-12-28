/** A keycap with a keyhole. */
export function Logo() {
  return (
    <span className="flex items-center gap-2 font-(family-name:--font-legend) text-lg font-bold">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
        <rect x="1" y="2" width="22" height="21" rx="5" fill="#c98f0c" />
        <rect x="3" y="2" width="18" height="17" rx="4" fill="#ffc53d" />
        <path d="M12 6a2.6 2.6 0 0 0-1.3 4.85L10 15h4l-.7-4.15A2.6 2.6 0 0 0 12 6Z" fill="#2a1d00" />
      </svg>
      Latchkey
    </span>
  )
}
