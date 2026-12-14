import { useEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { KubeLab } from './KubeLab'
import { LinuxLab } from './linux/LinuxLab'
import { useLinux } from './linux/useLinux'
import { Workbench } from './Workbench'
import './workbench.css'
import './linux/linux.css'

const root = document.getElementById('root')!
const current = () => location.hash.slice(1) || root.dataset.default || 'home'
function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}
function App() {
  const route = useSyncExternalStore(subscribe, current)
  const linux = useLinux()
  useEffect(() => {
    const title = route.startsWith('linux')
      ? 'LinuxLab'
      : route === 'records'
        ? '学习记录'
        : /^(workbench|challenges|mission-)/.test(route)
          ? 'KubeLab'
          : '实验工作台'
    document.title = title + ' · LabOS'
  }, [route])
  if (/^(workbench|challenges|mission-\d+)$/.test(route)) return <KubeLab />
  if (!linux.data) return <div className="loading">正在读取本地进度…</div>
  if (/^linux(?:-\d+|-terminal)?$/.test(route)) return <LinuxLab route={route} linux={linux} />
  return <Workbench records={route === 'records'} linux={linux} />
}
createRoot(root).render(<App />)
