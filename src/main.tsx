import { useEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { KubeLab } from './KubeLab'
import { LinuxLab } from './linux/LinuxLab'
import { useLinux } from './linux/useLinux'
import { useOps } from './ops/useOps'
import { Workbench } from './Workbench'
import './workbench.css'
import './linux/linux.css'
import './ops/ops.css'

const root = document.getElementById('root')!
const current = () => location.hash.slice(1) || root.dataset.default || 'home'
function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}
function App() {
  const route = useSyncExternalStore(subscribe, current)
  const linux = useLinux()
  const ops = useOps()
  const inOps = /^ops(?:[/?]|$)/.test(route)
  useEffect(() => {
    const title = inOps
      ? '运维题库'
      : route.startsWith('linux')
        ? 'LinuxLab'
        : route === 'records'
          ? '学习记录'
          : /^(workbench|challenges|mission-)/.test(route)
            ? 'KubeLab'
            : '实验工作台'
    document.title = title + ' · LabOS'
  }, [route, inOps])
  if (/^(workbench|challenges|mission-\d+)$/.test(route)) return <KubeLab />
  if (!linux.data) return <div className="loading">正在读取本地进度…</div>
  if (/^linux(?:-\d+|-terminal)?$/.test(route)) return <LinuxLab route={route} linux={linux} />
  if (!ops.data) return <div className="loading">正在读取题库进度…</div>
  return <Workbench records={route === 'records'} linux={linux} ops={ops} opsRoute={inOps ? route : ''} />
}
createRoot(root).render(<App />)
