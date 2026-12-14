import { ChevronLeft } from 'lucide-react'
import { KubeMark } from '../Mark'

export function LabHome({ lab }: { lab: 'KubeLab' | 'LinuxLab' }) {
  return (
    <a href="#home" className="brand lab-home" title="返回统一工作台" aria-label="返回统一工作台">
      <ChevronLeft />
      {lab === 'KubeLab' ? <KubeMark /> : <Logo />}
      {lab}
    </a>
  )
}

export function Logo() {
  return (
    <svg className="labos-logo" viewBox="0 0 36 34" aria-hidden="true">
      <path d="M2 4h3V1h26v3h3v23h-3v3h-9v3h-8v-3H5v-3H2z" fill="#50eab1" />
      <path d="M6 6h24v19H6z" fill="#0b1722" />
      <path d="M10 10h3v2h2v2h2v3h-2v2h-2v2h-3v-3h2v-2h2v-1h-2v-2h-2zM19 18h7v3h-7z" fill="#8afbd1" />
    </svg>
  )
}
