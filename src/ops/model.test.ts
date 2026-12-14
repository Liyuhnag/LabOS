import { describe, expect, it } from 'vitest'
import { incidents } from './bank'
import {
  empty,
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
    for (const group of [item.causes, item.actions]) {
      expect(new Set(group.map((c) => c[0])).size).toBe(group.length)
    }
    const all = [
      item.title,
      item.report,
      item.verify,
      ...item.probes.flat(),
      ...item.causes.flat(),
      ...item.actions.flat(),
    ]
    expect(all.every((s) => s.trim().length > 0)).toBe(true)
    expect(item.probes.every(([, cmd]) => cmd === cmd.trim() && !cmd.includes('\n'))).toBe(true)
    for (const stage of ['cause', 'action'] as const) {
      const ids = order(item, stage, 1)
      expect(order(item, stage, 1)).toEqual(ids)
      expect(ids.slice().sort()).toEqual(stage === 'cause' ? [0, 1, 2, 3] : [0, 1, 2])
    }
    let a = empty
    item.probes.forEach((_, index) => {
      a = transition(item, a, { type: 'probe', index }, 1)
    })
    expect(a.seen).toHaveLength(item.probes.length)
    for (const move of [
      { type: 'cause', index: 0 },
      { type: 'next' },
      { type: 'action', index: 0 },
      { type: 'submit' },
    ] as const)
      a = transition(item, a, move, 2)
    expect(a.last).toBe('solved')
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
