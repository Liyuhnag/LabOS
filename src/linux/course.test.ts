import { expect, it } from 'vitest'
import { challenge, grade, lessons, practice, type Scenario } from './course'
import { execute } from './shell'

function solve(s: Scenario, id: number) {
  const read: string[] = []
  const result = s.solution.map((line) => {
    const r = execute(s.fs, line)
    expect(r.error, line + ' / ' + r.output).toBeFalsy()
    read.push(...(r.read ?? []))
    if (id === 1) read.push(...(r.listed ?? []))
    const progress = grade(s, read)
    expect(progress.fatal).toBeUndefined()
    return progress.checks.every(Boolean)
  })
  expect(result.at(-1)).toBe(true)
  return read
}

it('each independent practice example runs outside of the challenge environment', () => {
  for (const lesson of lessons) {
    for (const command of lesson.commands) {
      for (const example of [command.example, ...(command.extraExamples ?? [])]) {
        const r = execute(practice(), example)
        expect(r.error, example + ' / ' + r.output).toBeFalsy()
      }
    }
  }
  const fs = practice()
  execute(fs, 'rm ~/notes/plan.txt')
  expect(practice().files['/home/student/notes/plan.txt']).toBeTruthy()
})

it.each(lessons)(
  'randomizes $title reproducibly and solves every variant without teaching future commands',
  (lesson) => {
    const known = lessons.filter((l) => l.id <= lesson.id).flatMap((l) => l.commands.map((c) => c.name))
    for (let seed = 0; seed < 27; seed++) {
      const s = challenge(lesson.id, seed)
      expect(s).toEqual(challenge(lesson.id, seed))
      expect(s.fs).not.toEqual(challenge(lesson.id, seed + 1).fs)
      const initial = grade(s, [])
      expect(initial.fatal).toBeUndefined()
      expect(initial.checks).toHaveLength(s.goals.length)
      expect(initial.checks.every(Boolean)).toBe(false)
      for (const line of s.solution) expect(known).toContain(line.split(' ')[0])
      const read = solve(s, lesson.id)
      expect(grade(JSON.parse(JSON.stringify(s)), read).checks.every(Boolean)).toBe(true)
    }
  },
)

it('requires discovering the hidden config even if a learner enters the correct directory first', () => {
  const s = challenge(1, 0)
  execute(s.fs, 'cd ' + s.rules[1].path)
  expect(grade(s, execute(s.fs, 'ls').listed!).checks).toEqual([false, true])
  expect(grade(s, execute(s.fs, 'ls -la').listed!).checks).toEqual([true, true])
})

it('accepts arbitrary valid paths and operation order without matching a canned answer', () => {
  const s = challenge(2, 0)
  const [base, ready] = s.rules.map((r) => r.path)
  execute(s.fs, 'mkdir ' + base + '/failed && touch ' + ready)
  expect(grade(s, []).checks).toEqual([false, true])
  execute(s.fs, 'mkdir ' + base + '/done')
  expect(grade(s, [])).toEqual({ checks: [true, true] })
  execute(s.fs, 'echo 1 > ' + ready)
  expect(grade(s, []).checks[1]).toBe(false)
})

it('marks a destructive fix as failed even if the goals appear fulfilled', () => {
  for (const lesson of lessons) {
    const s = challenge(lesson.id, 1)
    const read = solve(s, lesson.id)
    execute(s.fs, 'rm ' + Object.keys(s.protectedFiles)[0])
    expect(grade(s, read).fatal).toBeTruthy()
  }
  const lost = challenge(3, 0)
  const path = Object.keys(lost.fs.files).find((key) => lost.fs.files[key] === lost.preserveContent)
  execute(lost.fs, 'rm ' + path)
  expect(grade(lost, []).fatal).toContain('副本')
})

it('requires comparing the log and matching candidate rather than merely guessing a filename', () => {
  const s = challenge(4, 0)
  solve(s, 4)
  expect(grade(s, []).checks).toEqual([false, false, true])
  const read = execute(s.fs, 'cat ' + s.rules[0].path + ' ' + s.rules[1].path).read!
  expect(grade(s, read).checks.every(Boolean)).toBe(true)
  execute(s.fs, 'cp /etc/gateway/available/red.conf /etc/gateway/active.conf')
  expect(grade(s, read).checks).toEqual([true, true, false])
})
