import { openDatabase } from './shared/database'
import { useEffect, useRef, useState } from 'react'
import type { Lab } from './session'
import Simulator from './simulator.worker?worker&inline'
import type { Request } from './simulator.worker'

// Keep a session usable when browser storage is disabled and the learner
// switches labs. The worker itself still shuts down on leaving KubeLab.
const sessionLabs = new Map<string, Lab>()
let sessionActive: string | undefined

export function useLabs() {
  const worker = useRef<Worker>()
  const db = useRef<IDBDatabase>()
  const saved = useRef(new Map<string, Lab>())
  const [lab, setLab] = useState<Lab>()
  const [status, setStatus] = useState('读取存档中')
  const [names, setNames] = useState<string[]>([])
  const send = (message: Request) => worker.current?.postMessage(message)
  const load = (name: string) => {
    const lab = saved.current.get(name)
    if (lab) send({ type: 'load', lab })
  }
  const remove = (name: string) => {
    if (name === lab?.cluster.name) return
    saved.current.delete(name)
    setNames([...saved.current.keys()])
    db.current?.transaction('labs', 'readwrite').objectStore('labs').delete(name)
  }

  useEffect(() => {
    const sim = new Simulator()
    worker.current = sim
    sim.onmessage = ({ data }: MessageEvent<Lab>) => {
      const name = data.cluster.name
      saved.current.set(name, data)
      setLab(data)
      setNames([...saved.current.keys()])
      if (!db.current) {
        sessionActive = name
        setStatus('仅本次会话')
        return
      }
      const tx = db.current.transaction('labs', 'readwrite')
      tx.objectStore('labs').put(data, name)
      tx.objectStore('labs').put(name, '@active')
      tx.oncomplete = () => setStatus('已本地保存')
      tx.onabort = () => setStatus('本地保存失败')
    }
    sim.onerror = () => setStatus('模拟器异常，请刷新重试')
    let stopped = false
    async function start() {
      let active: string | undefined
      try {
        const store = await openDatabase()
        if (stopped) return store.close()
        const entries = await new Promise<(string | Lab)[]>((resolve, reject) => {
          const req = store.transaction('labs').objectStore('labs').getAll()
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        if (stopped) return store.close()
        db.current = store
        for (const item of entries) {
          if (typeof item === 'string') active = item
          else saved.current.set(item.cluster.name, item)
        }
      } catch {
        saved.current = sessionLabs
        active = sessionActive
        setStatus('仅本次会话')
      }
      if (stopped) return
      if (active && saved.current.has(active)) load(active)
      else send({ type: 'new', name: 'lab-cluster', demo: true, count: 3 })
    }
    void start()
    return () => {
      stopped = true
      sim.terminate()
      db.current?.close()
    }
  }, [])
  return { lab, status, names, load, remove, send }
}
