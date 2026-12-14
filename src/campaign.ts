import { missionLab, missions } from './missions'
import { settle, unlocked, type Scores, type Mode } from './score'
import type { Lab } from './session'

export type Outcome = { passed: boolean; stars: number; earned: number; elapsed: number }
export type Attempt = {
  id: number
  started: number
  mode: Mode
  hints: Record<number, number>
  lab: Lab
  outcome?: Outcome
}
export type Campaign = { scores: Scores; attempts: Record<number, Attempt> }
export const emptyCampaign: Campaign = { scores: {}, attempts: {} }

export function begin(c: Campaign, id: number, mode: Mode, now: number): Campaign {
  if (!unlocked(c.scores, id)) return c
  const next: Attempt = { id, started: now, mode, hints: {}, lab: missionLab(id) }
  return { ...c, attempts: { ...c.attempts, [id]: next } }
}

export function limit(id: number) {
  return missions[id - 1].minutes * 60000
}
export function reveal(c: Campaign, id: number, index: number): Campaign {
  const a = c.attempts[id]
  if (!a || a.mode === 'exam' || a.outcome) return c
  const hints = { ...a.hints, [index]: Math.min(3, (a.hints[index] ?? 0) + 1) }
  return { ...c, attempts: { ...c.attempts, [id]: { ...a, hints } } }
}

// Grade only worker snapshots for this run. An old response must never grade a retry.
export function evaluate(c: Campaign, id: number, started: number, lab: Lab, now: number): Campaign {
  const a = c.attempts[id]
  if (!a || a.started !== started || a.outcome) return c
  const next = { ...a, lab }
  const elapsed = Math.max(0, now - started)
  let scores = c.scores
  if (a.mode === 'exam' && elapsed >= limit(id)) {
    next.outcome = { passed: false, stars: 0, earned: 0, elapsed: limit(id) }
  } else {
    const checks = missions[id - 1].objectives(lab)
    if (checks.length && checks.every((step) => step.done)) {
      const hintLevel = Math.max(0, ...Object.values(a.hints))
      const result = settle(scores, id, a.mode, hintLevel, elapsed)
      scores = result.scores
      next.outcome = { passed: true, stars: result.stars, earned: result.earned, elapsed }
    }
  }
  return { scores, attempts: { ...c.attempts, [id]: next } }
}
