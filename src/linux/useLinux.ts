import { useEffect, useRef, useState } from 'react'
import { openDatabase, readSnapshot } from '../shared/database'
import { apply, fresh, restoreData, type Edit, type LinuxData, type Stage } from './state'

export function useLinux() {
  const [data, set] = useState<LinuxData>()
  const [status, label] = useState('读取中')
  const db = useRef<IDBDatabase>()
  const latest = useRef<LinuxData>()
  useEffect(() => {
    async function load() {
      try {
        const storage = await openDatabase('linuxlab-v1')
        try {
          latest.current = restoreData(await readSnapshot<LinuxData>(storage, 'linux'))
          db.current = storage
        } catch (e) {
          storage.close()
          throw e
        }
        label('已本地保存')
      } catch {
        latest.current = fresh()
        label('仅本次会话')
      }
      set(latest.current)
    }
    void load()
    return () => db.current?.close()
  }, [])
  function change(action: Parameters<typeof apply>[1]) {
    const { data: next, result } = apply(latest.current!, action)
    latest.current = next
    set(next)
    if (db.current) {
      try {
        const tx = db.current.transaction('labs', 'readwrite')
        tx.objectStore('labs').put(next, 'linux')
        tx.oncomplete = () => label('已本地保存')
        tx.onabort = () => label('保存失败')
      } catch {
        label('保存失败')
      }
    }
    return result
  }
  return {
    data,
    status,
    go: (id: number, stage: Stage) =>
      change({ type: 'lesson', id, stage, now: Date.now(), seed: Math.floor(Math.random() * 1000000) }),
    reset: (id: number, stage: Stage) =>
      change({ type: 'reset', id, stage, now: Date.now(), seed: Math.floor(Math.random() * 1000000) }),
    enter: (id: number, stage: Stage, line: string, edit?: Edit) =>
      change({ type: 'command', id, stage, line, edit, now: Date.now() }),
  }
}
export type LinuxController = ReturnType<typeof useLinux>
