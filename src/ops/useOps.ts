import { useEffect, useRef, useState } from 'react'
import { openDatabase, readSnapshot } from '../shared/database'
import { incidents } from './bank'
import { initialAttempt, restore, transition, type Incident, type Move, type Progress } from './model'

export function useOps() {
  const db = useRef<IDBDatabase>()
  const latest = useRef<Progress>({})
  const [data, set] = useState<Progress>()
  const [status, label] = useState('读取中')
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const storage = await openDatabase('labos-ops-v1')
        if (!active) return storage.close()
        db.current = storage
        latest.current = restore(incidents, await readSnapshot<Progress>(storage, 'incidents'))
        label('已本地保存')
      } catch {
        db.current?.close()
        db.current = undefined
        label('仅本次会话')
      }
      if (active) set(latest.current)
    }
    void load()
    return () => {
      active = false
      db.current?.close()
    }
  }, [])

  function move(item: Incident, action: Move) {
    const prev = latest.current[item.id] ?? initialAttempt(item)
    const attempt = transition(item, prev, action, Date.now())
    if (attempt === prev) return
    const next = { ...latest.current, [item.id]: attempt }
    latest.current = next
    set(next)
    if (!db.current) return
    try {
      const tx = db.current.transaction('labs', 'readwrite')
      tx.objectStore('labs').put(next, 'incidents')
      tx.oncomplete = () => label('已本地保存')
      tx.onabort = () => label('保存失败')
      // Queue the commit immediately, including when a learner reloads after clicking.
      tx.commit?.()
    } catch {
      label('保存失败')
    }
  }
  return { data, status, move }
}
export type OpsController = ReturnType<typeof useOps>
