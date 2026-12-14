import { expect, it } from 'vitest'
import { formatTime, profile, settle, unlocked, type Scores } from './score'

it('starts at level one and unlocks one mission per first pass', () => {
  expect(profile({})).toEqual({ level: 1, xp: 0, next: 100, title: '运维实习生' })
  expect(unlocked({}, 1)).toBe(true)
  expect(unlocked({}, 2)).toBe(false)
  const first = settle({}, 1, 'learn', 3, 90_000)
  expect(first).toMatchObject({ earned: 50, stars: 1 })
  expect(unlocked(first.scores, 2)).toBe(true)
  expect(unlocked(first.scores, 3)).toBe(false)
  const second = settle(first.scores, 2, 'learn', 0, 30_000)
  expect(profile(second.scores)).toMatchObject({ level: 2, xp: 100, next: 200 })
})

it('credits upgrades only and tracks independent personal bests without mutating previous scores', () => {
  const first = settle({}, 1, 'learn', 0, 81_000)
  const hinted = settle(first.scores, 1, 'practice', 1, 73_000)
  expect(hinted).toMatchObject({ earned: 50, stars: 1 })
  const solo = settle(hinted.scores, 1, 'practice', 0, 90_000)
  expect(solo).toMatchObject({ earned: 0, stars: 2 })
  const exam = settle(solo.scores, 1, 'exam', 0, 80_000)
  expect(exam).toMatchObject({ earned: 100, stars: 3 })
  expect(exam.scores[1]).toEqual({ xp: 200, stars: 3, bestMs: 73_000, mode: 'exam' })
  const replay = settle(exam.scores, 1, 'learn', 0, 33_000)
  expect(replay).toMatchObject({ earned: 0, stars: 1 })
  expect(replay.scores[1]).toEqual({ xp: 200, stars: 3, bestMs: 33_000, mode: 'exam' })
  expect(first.scores[1]).toEqual({ xp: 50, stars: 1, bestMs: 81_000, mode: 'learn' })
})

it('sums all five exam records and applies rank thresholds', () => {
  let scores: Scores = {}
  for (let id = 1; id <= 5; id++) {
    expect(unlocked(scores, id)).toBe(true)
    scores = settle(scores, id, 'exam', 0, 30_000).scores
    if (id === 2) expect(profile(scores).title).toBe('初级运维工程师')
  }
  expect(profile(scores)).toEqual({ level: 11, xp: 1000, next: 1100, title: 'Kubernetes 工程师' })
  expect(unlocked(scores, 6)).toBe(false)
})

it('formats nonnegative elapsed seconds without wrapping minutes', () => {
  expect(formatTime(-1)).toBe('00:00')
  expect(formatTime(59_999)).toBe('00:59')
  expect(formatTime(184_000)).toBe('03:04')
  expect(formatTime(3_600_000)).toBe('60:00')
})
