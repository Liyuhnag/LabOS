import { expect, it } from 'vitest'
import { lessons } from './course'
import { apply, available, fresh, session, type LinuxData, type Stage } from './state'

function start(data: LinuxData, id: number, seed = 0) {
  return apply(data, { type: 'lesson', id, stage: 'incident', seed, now: id * 1000 }).data
}

function command(data: LinuxData, id: number, line: string, stage: Stage = 'incident') {
  const { log } = session(data, id, stage)
  const now = (data.runs[id]?.attempt?.started ?? 0) + (log.count + 1) * 10
  const next = apply(data, { type: 'command', id, stage, line, now })
  expect(next.result, line).toBeDefined()
  expect(next.result?.error, line + ' / ' + next.result?.output).toBeFalsy()
  return next.data
}

function solve(data: LinuxData, id: number) {
  const attempt = data.runs[id].attempt!
  for (const line of attempt.scenario.solution) {
    // IndexedDB snapshots use the structured clone algorithm.
    data = command(structuredClone(data), id, line)
  }
  return data
}

it.each([0, 13, 26, 913780])('unlocks lessons in sequence across restored snapshots for seed %i', (seed) => {
  let data = fresh()
  for (const { id } of lessons) {
    expect(available(data, id)).toBe(true)
    expect(available(data, id + 1)).toBe(false)
    expect(start(data, id + 1, seed)).toBe(data)
    const initial = start(data, id, seed)
    data = solve(initial, id)
    const attempt = data.runs[id].attempt!
    expect(initial.runs[id].attempt!.log.count).toBe(0)
    expect(attempt.failed).toBeUndefined()
    const count = attempt.scenario.solution.length
    expect(attempt.finished).toBe(attempt.started + count * 10)
    expect(data.passed[id]).toEqual({ date: attempt.finished, duration: count * 10, count })
    expect(available(data, id + 1)).toBe(id < lessons.length)
  }
  expect(Object.keys(data.passed)).toHaveLength(lessons.length)
})

it('keeps free, practice, and incident files and histories separate on navigation and reset', () => {
  let data = command(fresh(), 0, 'touch ~/free', 'practice')
  data = command(data, 1, 'touch ~/practice', 'practice')
  data = command(start(data, 1, 13), 1, 'touch ~/incident')
  const free = session(data, 0, 'practice')
  const practice = session(data, 1, 'practice')
  const incident = session(data, 1, 'incident')
  for (const [name, sandbox] of Object.entries({ free, practice, incident })) {
    const files = ['free', 'practice', 'incident'].filter((n) => '/home/student/' + n in sandbox.fs.files)
    expect(files).toEqual([name])
    expect(sandbox.log.entries.map((e) => e.line)).toEqual(['touch ~/' + name])
  }
  data = apply(data, { type: 'reset', id: 1, stage: 'practice', now: 1200, seed: 23 }).data
  expect(session(data, 1, 'practice')).toEqual(fresh().runs[1].practice)
  expect(data.free).toEqual(free)
  data = start(structuredClone(data), 1, 99)
  expect(data.runs[1].attempt!.seed).toBe(13)
  expect(session(data, 1, 'incident')).toEqual(incident)
})

it('requires discovering the hidden file, even after changing into its directory', () => {
  let data = start(fresh(), 1)
  const cwd = data.runs[1].attempt!.scenario.rules.find((r) => r.kind === 'cwd')!
  data = command(data, 1, 'cd ' + cwd.path)
  data = command(data, 1, 'ls')
  expect(data.runs[1].attempt!.finished).toBeUndefined()
  expect(available(data, 2)).toBe(false)
  data = command(data, 1, 'ls -a')
  expect(available(data, 2)).toBe(true)
})

it('freezes a destructive attempt, refreshes the incident and retains a pass after a failed retry', () => {
  const retry = (data: LinuxData, now: number) =>
    apply(data, { type: 'reset', id: 1, stage: 'incident', seed: 42, now }).data
  function damage(data: LinuxData) {
    const path = Object.keys(data.runs[1].attempt!.scenario.protectedFiles)[0]
    return command(data, 1, 'rm ' + path)
  }
  const failed = damage(start(fresh(), 1, 1))
  expect(failed.runs[1].attempt!.failed).toBeTruthy()
  expect(available(failed, 2)).toBe(false)
  const blocked = apply(failed, { type: 'command', id: 1, stage: 'incident', line: 'pwd', now: 1100 })
  expect(blocked.data).toBe(failed)
  const reset = retry(failed, 1200)
  const attempt = reset.runs[1].attempt!
  expect(attempt.seed).toBe(2)
  expect(attempt.log.count).toBe(0)
  expect(attempt.failed).toBeUndefined()
  expect(attempt.finished).toBeUndefined()
  const passed = solve(reset, 1)
  const reopened = start(structuredClone(passed), 1, 7654)
  expect(reopened.runs[1].attempt).toEqual(passed.runs[1].attempt)
  const replay = retry(reopened, 1400)
  expect(replay.passed[1]).toEqual(passed.passed[1])
  expect(replay.runs[1].attempt!.finished).toBeUndefined()
  const retried = damage(replay)
  expect(retried.runs[1].attempt!.failed).toBeTruthy()
  expect(retried.passed[1]).toEqual(passed.passed[1])
  expect(available(retried, 2)).toBe(true)
})

it.each([4, 5])('does not credit directory listings as reading files in lesson %i', (id) => {
  let data = fresh()
  for (let earlier = 1; earlier < id; earlier++) data = solve(start(data, earlier), earlier)
  data = start(data, id)
  const scenario = data.runs[id].attempt!.scenario
  const files = scenario.rules.filter((r) => r.kind === 'read').map((r) => r.path)
  expect(files.length).toBeGreaterThan(0)
  data = command(data, id, 'ls -la ' + files.join(' '))
  for (const line of scenario.solution) {
    if (!/^(cat|less|more) /.test(line)) data = command(data, id, line)
  }
  expect(data.runs[id].attempt!.log.reads).toEqual([])
  expect(data.passed[id]).toBeUndefined()
  data = command(data, id, 'cat ' + files.join(' '))
  expect(data.passed[id]).toBeDefined()
})

it('clears the initial banner and the visible output without losing command history or files', () => {
  const cleared = command(fresh(), 0, 'clear', 'practice')
  expect(cleared.free.log.cleared).toBe(0)
  const changed = command(cleared, 0, 'touch ~/keep', 'practice')
  const next = command(changed, 0, 'clear', 'practice')
  expect(next.free.log.entries.slice(next.free.log.cleared)).toHaveLength(0)
  expect(next.free.fs.files['/home/student/keep']).toBe('')
  const restored = command(next, 0, 'history', 'practice')
  expect(restored.free.log.entries.at(-1)?.output).toContain('touch ~/keep')
})
