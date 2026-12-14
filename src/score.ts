export type Mode = 'learn' | 'practice' | 'exam'

export const modes: Record<Mode, { label: string; xp: number }> = {
  learn: { label: '教学模式', xp: 50 },
  practice: { label: '练习模式', xp: 100 },
  exam: { label: '考核模式', xp: 200 },
}

export type Scores = Record<number, { stars: number; xp: number; bestMs: number; mode: Mode }>

export function unlocked(scores: Scores, id: number): boolean {
  if (!Number.isInteger(id) || id < 1 || id > 5) return false
  return id === 1 || scores[id - 1]?.stars > 0
}

// Call only on a successful attempt. Each mission contributes its highest XP
// once, while the fastest time and best star rating can improve separately.
export function settle(scores: Scores, id: number, mode: Mode, hintLevel: number, elapsedMs: number) {
  const previous = scores[id]
  const stars = mode === 'exam' ? 3 : mode === 'practice' && !hintLevel ? 2 : 1
  const xp = modes[mode].xp
  const earned = Math.max(0, xp - (previous?.xp ?? 0))
  const record = {
    stars: Math.max(stars, previous?.stars ?? 0),
    xp: Math.max(xp, previous?.xp ?? 0),
    bestMs: Math.max(0, Math.min(elapsedMs, previous?.bestMs ?? elapsedMs)),
    mode: previous && previous.xp > xp ? previous.mode : mode,
  }
  return { scores: { ...scores, [id]: record }, earned, stars }
}

export function profile(scores: Scores) {
  const xp = Object.values(scores).reduce((sum, record) => sum + record.xp, 0)
  const level = Math.floor(xp / 100) + 1
  const title = level >= 10 ? 'Kubernetes 工程师' : level >= 5 ? '初级运维工程师' : '运维实习生'
  return { xp, level, title, next: level * 100 }
}

export { formatTime } from './shared/time'
