export interface HoldOnLogoProps {
  className?: string
}

export function HoldOnLogo({ className = 'w-7 h-7 shrink-0' }: HoldOnLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path
        fill="var(--blue-container)"
        d="M128 36 C158 36, 184 12, 214 42 C244 72, 220 98, 220 128 C220 158, 244 184, 214 214 C184 244, 158 220, 128 220 C98 220, 72 244, 42 214 C12 184, 36 158, 36 128 C36 98, 12 72, 42 42 C72 12, 98 36, 128 36 Z"
      />
      <rect
        x="111"
        y="90"
        width="12"
        height="42"
        rx="6"
        fill="var(--blue-solid)"
      />
      <rect
        x="133"
        y="90"
        width="12"
        height="42"
        rx="6"
        fill="var(--blue-solid)"
      />
      <path
        fill="var(--blue-solid)"
        d="M128 168 C158 168, 192 156, 192 134 C192 121, 187 113, 179 116 L163 122 C155 125, 157 133, 155 138 C152 145, 142 148, 128 148 C114 148, 104 145, 101 138 C99 133, 101 125, 93 122 L77 116 C69 113, 64 121, 64 134 C64 156, 98 168, 128 168 Z"
      />
    </svg>
  )
}
