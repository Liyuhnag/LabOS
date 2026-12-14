import { it, expect } from 'vitest'
import { begin, emptyCampaign, evaluate, limit, reveal } from './campaign'
import { newLab, transition } from './session'
import { missions } from './missions'

it('grades a restored attempt and ignores stale responses after a retry', () => {
  const first = begin(emptyCampaign, 1, 'practice', 100)
  expect(begin(first, 2, 'practice', 101)).toBe(first)
  const before = reveal(first, 1, 0)
  const lab = structuredClone(before.attempts[1].lab)
  for (let i = 0; i < 8; i++) {
    const step = missions[0].objectives(lab)[i]
    if (!step.done) transition(lab, { type: 'command', host: step.host, cmd: step.cmd })
  }
  const completed = evaluate(structuredClone(before), 1, 100, lab, 1000)
  expect(completed.attempts[1].outcome).toMatchObject({ passed: true, earned: 100, stars: 1 })
  expect(evaluate(completed, 1, 100, lab, 2000)).toBe(completed)
  const retry = begin(completed, 1, 'practice', 4000)
  expect(evaluate(retry, 1, 100, lab, 4010)).toBe(retry)
  expect(retry.scores).toEqual(completed.scores)
  expect(retry.attempts[1].hints).toEqual({})
  expect(retry.attempts[1].lab.cluster.cni).toBe(false)
  expect(completed.attempts[1].lab.cluster.cni).toBe(true)
  const next = begin(retry, 2, 'practice', 4020)
  expect(next.attempts[2].lab.cluster.cni).toBe(true)
  expect(next.attempts[1]).toEqual(retry.attempts[1])
})

it('uses an absolute exam deadline even on reload, irrespective of simulated time', () => {
  const exam = begin(emptyCampaign, 1, 'exam', 5000)
  expect(reveal(exam, 1, 0)).toBe(exam)
  const lab = structuredClone(exam.attempts[1].lab)
  lab.cluster.now = 4 * limit(1)
  const onTime = evaluate(exam, 1, 5000, lab, 5000 + limit(1) - 1)
  expect(onTime.attempts[1].outcome).toBeUndefined()
  const restored = structuredClone(onTime)
  const late = evaluate(restored, 1, 5000, lab, 5000 + limit(1))
  expect(late.attempts[1].outcome).toEqual({ passed: false, earned: 0, stars: 0, elapsed: limit(1) })
  expect(late.scores).toEqual({})
})

it('never shares cluster objects with a sandbox of the same name', () => {
  const sandbox = newLab('mission-01')
  const saved = structuredClone(sandbox)
  const attempt = begin(emptyCampaign, 1, 'learn', 1000).attempts[1]
  transition(attempt.lab, { type: 'command', cmd: 'echo isolated > note' })
  expect(attempt.lab.cluster.machines[0].files['/root/note']).toBe('isolated\n')
  expect(sandbox).toEqual(saved)
})
