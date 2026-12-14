import { useEffect, useRef, useState } from 'react'
import { loadCampaign, saveCampaign } from './campaignStorage'
import Simulator from './simulator.worker?worker&inline'
import type { Lab, Action } from './session'
import type { Mode } from './score'
import { begin, evaluate, limit, reveal, type Campaign } from './campaign'

export function useCampaign() {
  const [route, navigate] = useState(location.hash)
  const [campaign, update] = useState<Campaign>()
  const [status, statusText] = useState('读取挑战存档中')
  const db = useRef<IDBDatabase>()
  const worker = useRef<Worker>()
  const id = Number(/^#mission-(\d+)$/.exec(route)?.[1])
  const attempt = campaign?.attempts[id]
  const running = attempt && !attempt.outcome
  const map = route === '#challenges' || (!!id && !attempt)
  const [selected, select] = useState(0)
  useEffect(() => {
    const change = () => navigate(location.hash)
    window.addEventListener('hashchange', change)
    // Deliberately separate from the sandbox DB, including its active lab key.
    let stopped = false
    void loadCampaign().then(({ db: database, campaign }) => {
      if (stopped) return database?.close()
      db.current = database
      update(campaign)
    })
    return () => {
      stopped = true
      window.removeEventListener('hashchange', change)
      db.current?.close()
    }
  }, [])
  useEffect(() => {
    if (campaign) saveCampaign(db.current, campaign, statusText)
  }, [campaign])
  useEffect(() => {
    if (!running) return
    const { started, mode, lab } = attempt
    const sim = new Simulator()
    worker.current = sim
    const grade = (snapshot?: Lab) => {
      const now = Date.now()
      update((c) => c && evaluate(c, id, started, snapshot ?? c.attempts[id].lab, now))
    }
    sim.onmessage = ({ data }: MessageEvent<Lab>) => grade(data)
    sim.onerror = () => statusText('模拟器异常，请刷新重试')
    sim.postMessage({ type: 'load', lab })
    // Exam time is wall time. Varying simulation speed or leaving this route
    // cannot buy extra time, even after a reload.
    const timeout =
      mode === 'exam'
        ? setTimeout(() => grade(), Math.max(0, started + limit(id) - Date.now()) + 30)
        : undefined
    return () => {
      clearTimeout(timeout)
      sim.terminate()
      worker.current = undefined
    }
  }, [attempt?.started, id, running])

  function openMap(index?: number) {
    select(index ?? attempt?.id ?? 0)
    location.hash = 'challenges'
  }
  function start(id: number, mode: Mode) {
    const now = Date.now()
    update((c) => c && begin(c, id, mode, now))
    location.hash = 'mission-' + id
  }
  function send(action: Action) {
    if (!running || (attempt.mode === 'exam' && ['pause', 'speed'].includes(action.type))) return
    worker.current?.postMessage(action)
  }
  return {
    map,
    campaign,
    attempt,
    openMap,
    start,
    status,
    selected,
    select,
    send,
    hint: (index: number) => update((c) => c && reveal(c, id, index)),
    resume: (id: number) => (location.hash = 'mission-' + id),
    free: () => (location.hash = 'workbench'),
  }
}
export type ChallengeState = ReturnType<typeof useCampaign>
