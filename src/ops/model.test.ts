import { describe, expect, it } from 'vitest'
import { incidents } from './bank'
import { mixed } from './mixed'
import {
  empty,
  initialAttempt,
  missingEvidence,
  questions,
  matches,
  order,
  practiceTarget,
  readFilter,
  restore,
  routeFor,
  topicOf,
  topics,
  transition,
  type Attempt,
  type Move,
} from './model'

const first = incidents[0]
function step(a: Attempt, ...moves: Move[]) {
  return moves.reduce((state, move) => transition(first, state, move, state.updated + 1), a)
}
function submit(a: Attempt, cause: number, action: number) {
  return step(
    a,
    { type: 'probe', index: 0 },
    { type: 'cause', index: cause },
    { type: 'next' },
    { type: 'action', index: action },
    { type: 'submit' },
  )
}

describe('incident bank', () => {
  it('covers each topic at each difficulty with stable, unique question IDs', () => {
    expect(new Set(incidents.map((i) => i.id)).size).toBe(incidents.length)
    expect(new Set(incidents.map((i) => i.title)).size).toBe(incidents.length)
    for (const topic of Object.keys(topics)) {
      const part = incidents.filter((i) => topicOf(i) === topic)
      expect(part.length).toBeGreaterThanOrEqual(6)
      expect(new Set(part.map((i) => i.level))).toEqual(new Set([1, 2, 3]))
    }
  })
  it.each(incidents)('$id has distinct commands, outcomes, explanations and a solvable path', (item) => {
    expect(item.id).toMatch(/^[a-z0-9]+-\d+$/)
    expect(item.probes.length).toBeGreaterThanOrEqual(3)
    expect(new Set(item.probes.map((p) => p[1])).size).toBe(item.probes.length)
    const steps = questions(item)
    for (const { choices: group } of steps) {
      expect(new Set(group.map((c) => c[0])).size).toBe(group.length)
    }
    const all = [
      item.title,
      item.report,
      item.verify,
      ...item.probes.flat(),
      ...steps.flatMap((q) => [q.prompt, ...q.choices.flat()]),
    ]
    expect(all.every((s) => s.trim().length > 0)).toBe(true)
    expect(item.probes.every(([, cmd]) => cmd === cmd.trim() && !cmd.includes('\n'))).toBe(true)
    for (const { key: stage } of steps) {
      const ids = order(item, stage, 1)
      expect(order(item, stage, 1)).toEqual(ids)
      expect(ids.slice().sort()).toEqual(stage === 'cause' ? [0, 1, 2, 3] : [0, 1, 2])
    }
    let a = initialAttempt(item)
    item.probes.forEach((_, index) => {
      a = transition(item, a, { type: 'probe', index }, 1)
    })
    expect(a.seen).toHaveLength(item.probes.length)
    for (const { key } of steps) {
      expect(a.stage).toBe(key)
      a = transition(item, a, { type: key, index: 0 }, 2)
      a = transition(item, a, { type: key === 'action' ? 'submit' : 'next' }, 3)
    }
    expect(a.last).toBe('solved')
    expect(restore(incidents, { [item.id]: a })[item.id]).toEqual(a)
  })
  it('varies both answer positions across incidents', () => {
    expect(new Set(incidents.map((i) => order(i, 'cause', 1).indexOf(0))).size).toBe(4)
    expect(new Set(incidents.map((i) => order(i, 'action', 1).indexOf(0))).size).toBe(3)
  })
})

describe('incident attempts', () => {
  it('requires evidence and a choice for each step', () => {
    expect(
      step(
        empty,
        { type: 'probe', index: 90 },
        { type: 'cause', index: -1 },
        { type: 'next' },
        { type: 'submit' },
      ),
    ).toBe(empty)
    const chosen = step(empty, { type: 'cause', index: 1 }, { type: 'next' })
    expect(chosen.stage).toBe('cause')
    const action = step(
      chosen,
      { type: 'probe', index: 0 },
      { type: 'probe', index: 0 },
      { type: 'next' },
      { type: 'submit' },
    )
    expect(action.seen).toEqual([0])
    expect(action.stage).toBe('action')
    expect(
      step(
        action,
        { type: 'action', index: 2 },
        { type: 'back' },
        { type: 'cause', index: 0 },
        { type: 'next' },
      ),
    ).toMatchObject({ cause: 0, action: 2 })
  })
  it('grades each combination, keeps the last mark on retry and updates it exactly once', () => {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const a = submit(empty, i, j)
        expect(a.last).toBe(i === 0 && j === 0 ? 'solved' : 'wrong')
        expect(step(a, { type: 'cause', index: 1 }, { type: 'submit' })).toBe(a)
        const retry = step(a, { type: 'retry' })
        expect(retry).toEqual({ ...empty, updated: a.updated + 1, round: 2, last: a.last })
        expect(submit(retry, 0, 0).last).toBe('solved')
      }
  })
  it('restores partial attempts and skips invalid snapshots without affecting other records', () => {
    const wrong = submit(empty, 2, 1)
    const p = { [first.id]: wrong, [incidents[1].id]: step(empty, { type: 'probe', index: 0 }) }
    expect(
      restore(incidents, {
        ...p,
        missing: empty,
        [incidents[2].id]: { ...wrong, seen: [999] },
        [incidents[3].id]: { ...wrong, last: 'solved' },
      }),
    ).toEqual(p)
    expect(practiceTarget(incidents, p)).toBe(incidents[1])
    expect(practiceTarget([first], p)).toBe(first)
    expect(practiceTarget([], p)).toBeUndefined()
  })
  it('supports combined topic, level and command search and returns a shareable hash', () => {
    const filter = { ...readFilter('topic=linux&status=wrong&level=1'), q: 'DF -h /data' }
    expect(incidents.filter((i) => matches(i, filter))).toContain(first)
    expect(matches(first, { ...filter, topic: 'shell' })).toBe(false)
    expect(matches(first, { ...filter, level: '3' })).toBe(false)
    expect(matches(first, { ...filter, q: first.causes[0][0] })).toBe(false)
    const hash = routeFor(filter, first.id)
    expect(hash).toMatch(/^#ops\/linux-01\?/)
    expect(readFilter(hash.split('?')[1])).toEqual(filter)
    expect(readFilter('status=other&level=6&topic=unknown')).toEqual(readFilter())
  })
})

describe('cross-source diagnosis', () => {
  it('finds trace-enabled incidents by command or Chinese name', () => {
    const supported = incidents.filter((i) => ['monitor', 'web', 'mixed'].includes(topicOf(i)))
    for (const q of ['trace', '调用链', 'Span']) {
      expect(incidents.filter((i) => matches(i, { ...readFilter(), q }))).toEqual(supported)
    }
    expect(
      incidents.filter((i) => matches(i, readFilter('q=trace+diff+ac01+ac17'))).map((i) => i.id),
    ).toEqual(['mixed-08'])
  })
  it('resumes the last inspected request and accepts it as ordinary evidence, scoped to the case', () => {
    const item = incidents.find((i) => i.id === 'web-04')!
    const act = (a: Attempt, m: Move) => transition(item, a, m, a.updated + 1)
    const start = act(initialAttempt(item), { type: 'cause', index: 0 })
    expect(act(start, { type: 'trace', requestId: 'ac17' })).toBe(start)
    const viewed = act(start, { type: 'trace', requestId: 'r81' })
    const next = act(viewed, { type: 'next' })
    expect(next).toMatchObject({ stage: 'action', requestId: 'r81', seen: [] })
    expect(restore([item], { [item.id]: next })[item.id]).toEqual(next)
    expect(restore([item], { [item.id]: { ...next, requestId: 'ac17' } })).toEqual({})
    const done = act(act(next, { type: 'action', index: 0 }), { type: 'submit' })
    expect(done.last).toBe('solved')
    expect(act(done, { type: 'retry' }).requestId).toBeUndefined()
  })
  it('keeps the original monitoring and host evidence requirements when a trace is open', () => {
    const item = mixed.find((i) => i.id === 'mixed-08')!
    const a = transition(item, initialAttempt(item), { type: 'trace', requestId: 'ac17' }, 1)
    expect(a.requestId).toBe('ac17')
    expect(missingEvidence(item, 'signal', a.seen, a.requestId)).toEqual(['监控'])
    expect(missingEvidence(item, 'cause', [0, 1], a.requestId)).toEqual(['日志'])
  })
  it.each(mixed)('$id requires monitoring and a check from each distinct source', (item) => {
    const sources = item.probes.map((p) => p[3])
    expect(sources[0]).toBe('监控')
    expect(item.probes[0][1]).toMatch(/^metrics \S+ \S+ 15m$/)
    expect(new Set(sources).size).toBe(3)
    expect(sources).toContain('Linux')
    const act = (a: Attempt, m: Move) => transition(item, a, m, a.updated + 1)
    let a = act(initialAttempt(item), { type: 'signal', index: 0 })
    expect(act(a, { type: 'next' })).toBe(a)
    const linux = sources.indexOf('Linux')
    a = act(a, { type: 'probe', index: linux })
    expect(act(a, { type: 'next' })).toBe(a)
    a = act(a, { type: 'probe', index: 0 })
    a = act(a, { type: 'next' })
    expect(a.stage).toBe('cause')
    a = act(a, { type: 'cause', index: 0 })
    expect(act(a, { type: 'probe', index: linux })).toBe(a)
    expect(act(a, { type: 'next' })).toBe(a)
    expect(restore([item], { [item.id]: { ...a, stage: 'action' } })).toEqual({})
    const missing = missingEvidence(item, 'cause', a.seen)
    expect(missing).toHaveLength(1)
    a = act(a, { type: 'probe', index: sources.findIndex((s) => s === missing[0]) })
    expect(a.seen).toHaveLength(3)
    const restored = restore([item], { [item.id]: a })[item.id]
    expect(act(restored, { type: 'next' }).stage).toBe('action')
    const back = act(restored, { type: 'back' })
    expect(back.stage).toBe('signal')
    expect(act(back, { type: 'next' }).cause).toBe(0)
  })
  it('counts every answer and retains a failed mark until a complete retry', () => {
    const item = mixed[0]
    function solve(a: Attempt, signal: number, cause: number, action: number) {
      const moves: Move[] = [
        { type: 'probe', index: 0 },
        { type: 'probe', index: 1 },
        { type: 'probe', index: 3 },
        { type: 'signal', index: signal },
        { type: 'next' },
        { type: 'cause', index: cause },
        { type: 'next' },
        { type: 'action', index: action },
        { type: 'submit' },
      ]
      return moves.reduce((s, m) => transition(item, s, m, s.updated + 1), a)
    }
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 3; k++) {
          const result = solve(initialAttempt(item), i, j, k)
          expect(result.last).toBe(i + j + k === 0 ? 'solved' : 'wrong')
        }
    const wrong = solve(initialAttempt(item), 1, 0, 0)
    expect(restore([item], { [item.id]: { ...wrong, signal: undefined } })).toEqual({})
    expect(restore([item], { [item.id]: { ...wrong, last: 'solved' } })).toEqual({})
    const retry = transition(item, wrong, { type: 'retry' }, 10)
    expect(retry).toEqual({ ...initialAttempt(item), last: 'wrong', round: 2, updated: 10 })
    expect(solve(retry, 0, 0, 0).last).toBe('solved')
  })
  it('finds the CPU incident by source and keeps topic filters in deep links', () => {
    const f = readFilter('topic=mixed&q=Linux+监控+CPU')
    expect(incidents.filter((i) => matches(i, f))).toContain(mixed[0])
    expect(matches(mixed[0], { ...f, q: 'cpu激增' })).toBe(true)
    expect(readFilter(routeFor(f, mixed[0].id).split('?')[1])).toEqual(f)
  })
})
