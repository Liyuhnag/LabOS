export function KubeMark() {
  return (
    <svg viewBox="0 0 36 36" className="wheel" aria-hidden="true">
      <path
        fill="#6597ff"
        d="M16.7 1.8a3 3 0 0 1 2.6 0l10.8 5.1a3 3 0 0 1 1.6 2.1l2.7 11.6a3 3 0 0 1-.6 2.6l-7.5 9.3a3 3 0 0 1-2.3 1.1H12a3 3 0 0 1-2.3-1.1l-7.5-9.3a3 3 0 0 1-.6-2.6L4.3 9a3 3 0 0 1 1.6-2.1z"
      />
      <g fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
        <circle cx="18" cy="18.3" r="9.5" />
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d="M18 5.6V8l.7 2-1 6" transform={'rotate(' + (i * 360) / 7 + ' 18 18.3)'} />
        ))}
        <circle cx="18" cy="18.3" r="2.3" />
      </g>
    </svg>
  )
}
