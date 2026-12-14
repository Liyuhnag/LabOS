// Stencil for the terminal's bitmap wordmark. Drawn on an integer grid so the
// mark remains crisp without downloading a display font.
const letters = [
  ['1100011', '1100110', '1101100', '1111000', '1111100', '1101100', '1100110', '1100110', '1100011'],
  ['0000000', '0000000', '1100011', '1100011', '1100011', '1100011', '1100011', '1100111', '0111011'],
  ['1100000', '1100000', '1101110', '1110011', '1100011', '1100011', '1100011', '1110011', '1101110'],
  ['0000000', '0000000', '0111110', '1100011', '1100011', '1111111', '1100000', '1100011', '0111110'],
  ['1100000', '1100000', '1100000', '1100000', '1100000', '1100000', '1100000', '1100000', '1111111'],
  ['0000000', '0000000', '0111110', '0000011', '0111111', '1100011', '1100011', '1100111', '0111011'],
  ['1100000', '1100000', '1101110', '1110011', '1100011', '1100011', '1100011', '1110011', '1101110'],
]
const outline = letters
  .map((letter, i) =>
    letter
      .map((row, y) =>
        [...row].map((v, x) => (v === '1' ? 'M' + (i * 8 + x) + ' ' + y + 'h1v1h-1z' : '')).join(''),
      )
      .join(''),
  )
  .join('')

export function Banner() {
  return (
    <div className="intro">
      <div className="mountains" />
      <div className="intro-text">
        <svg
          className="wordmark"
          viewBox="0 0 56 10"
          shapeRendering="crispEdges"
          role="img"
          aria-label="KubeLab"
        >
          <defs>
            <linearGradient id="mint" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#a1ffdb" />
              <stop offset="100%" stopColor="#58e9a6" />
            </linearGradient>
          </defs>
          <path d={outline} transform="translate(0 0.8)" fill="#206957" />
          <path d={outline} fill="url(#mint)" />
        </svg>
        <div className="subtitle">
          Kubernetes 交互式模拟终端 <span>v1.0.0</span>
        </div>
      </div>
    </div>
  )
}
