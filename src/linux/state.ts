import { challenge, grade, practice, lessons, type Scenario } from './course'
import { checkSpace, writeFile, exists, parent } from './fs'
import { execute, type FS, type ShellResult } from './shell'

export type Stage = 'learn' | 'practice' | 'incident'
export type Entry = { cwd: string; line: string; output: string; error?: boolean }
export type ConsoleState = { entries: Entry[]; cleared?: number; count: number; reads: string[] }
export type Attempt = {
  seed: number
  scenario: Scenario
  log: ConsoleState
  started: number
  finished?: number
  failed?: string
}
export type Sandbox = { fs: FS; log: ConsoleState }
export type LessonRun = { stage: Stage; practice: Sandbox; attempt?: Attempt }
export type Edit = NonNullable<ShellResult['editor']>
export type LinuxData = {
  version?: number
  runs: Record<number, LessonRun>
  passed: Record<number, { date: number; duration: number; count: number }>
  free: Sandbox
  current: number
}
export type Action =
  | { type: 'lesson'; id: number; stage: Stage; seed?: number; now: number }
  | { type: 'reset'; id: number; stage: Stage; seed: number; now: number }
  | { type: 'command'; id: number; stage: Stage; line: string; now: number; edit?: Edit }

export const stageLabel = { learn: '命令学习', practice: '自由练习', incident: '排障挑战' }
const log = (): ConsoleState => ({ entries: [], count: 0, reads: [] })
const sandbox = (): Sandbox => ({ fs: practice(), log: log() })
const lesson = (): LessonRun => ({ stage: 'learn', practice: sandbox() })
export const fresh = (): LinuxData => ({
  version: 2,
  runs: { 1: lesson() },
  passed: {},
  free: sandbox(),
  current: 1,
})
// Saved incident scenes are immutable course material. Only add the new
// fixtures to old practice environments, never replacing a learner's files.
export function restoreData(saved?: LinuxData) {
  if (!saved) return fresh()
  if (saved.version === 2) return saved
  const sample = practice()
  for (const { fs } of [saved.free, ...Object.values(saved.runs).map((r) => r.practice)]) {
    for (const dir of sample.dirs) {
      if (!dir.startsWith('/home') && !exists(fs, dir) && fs.dirs.includes(parent(dir))) fs.dirs.push(dir)
    }
    for (const [name, text] of Object.entries(sample.files)) {
      if (name.startsWith('/home') && !/\/(hosts\.csv|access\.log|plan\.txt\.gz)$/.test(name)) continue
      if (exists(fs, name) || !fs.dirs.includes(parent(name))) continue
      fs.files[name] = text
      if (sample.meta?.[name]) (fs.meta ??= {})[name] = { ...sample.meta[name] }
    }
  }
  saved.version = 2
  return saved
}

export const available = (d: LinuxData, id: number) => !!lessons[id - 1] && (id === 1 || !!d.passed[id - 1])
export function session(d: LinuxData, id: number, stage: Stage): Sandbox {
  if (!id) return d.free
  const run = d.runs[id]
  if (stage !== 'incident') return run.practice
  const a = run.attempt!
  return { fs: a.scenario.fs, log: a.log }
}

function run(env: Sandbox, action: Extract<Action, { type: 'command' }>, incidentId = 0): ShellResult {
  const { edit, line } = action
  if (edit) {
    const draft = structuredClone(env.fs)
    if (edit.elevated) draft.elevated = true
    try {
      writeFile(draft, edit.path, edit.content)
      checkSpace(draft)
      delete draft.elevated
      Object.assign(env.fs, draft)
      return { output: '文件已保存' }
    } catch (err) {
      return { output: err instanceof Error ? err.message : '文件写入失败', error: true }
    }
  }

  const { fs, log } = env
  const cwd = fs.cwd
  if (line === 'clear') {
    log.cleared = log.entries.length
    return { output: '' }
  }
  const result = execute(fs, line, { incident: !!incidentId, history: log.entries.map((e) => e.line) })
  // Only the discovery lesson accepts seeing a filename as evidence of locating it.
  const seen = incidentId === 1 ? [...(result.read ?? []), ...(result.listed ?? [])] : result.read
  if (incidentId && seen?.length) log.reads = [...new Set([...log.reads, ...seen])].slice(-200)
  log.entries.push({
    cwd,
    line,
    output: result.page
      ? ''
      : result.output.length > 20000
        ? result.output.slice(0, 20000) + '\n… 输出已截断，请分次查看。'
        : result.output,
    error: result.error,
  })
  log.count++
  if (log.entries.length > 120) {
    log.entries.shift()
    if (log.cleared) log.cleared--
  }
  return result
}

// The course, each incident, and the free shell have separate mutable filesystems.
// Only the active lesson is copied on input, keeping previous snapshots immutable.
export function apply(d: LinuxData, a: Action): { data: LinuxData; result?: ShellResult } {
  const { id, stage, now } = a
  if (!id) {
    if (a.type === 'lesson') return { data: d }
    const free = a.type === 'reset' ? sandbox() : structuredClone(d.free)
    const result = a.type === 'command' ? run(free, a) : undefined
    return { data: { ...d, free }, result }
  }
  if (!available(d, id)) return { data: d }
  const current = structuredClone(d.runs[id] ?? lesson())
  const data = { ...d, current: id, runs: { ...d.runs, [id]: current } }
  current.stage = stage
  if (a.type !== 'command') {
    if (a.type === 'reset' && stage !== 'incident') current.practice = sandbox()
    if (stage === 'incident' && (a.type === 'reset' || !current.attempt)) {
      const seed = current.attempt ? current.attempt.seed + 1 : (a.seed ?? 0)
      current.attempt = { seed, scenario: challenge(id, seed), log: log(), started: now }
    }
    return { data }
  }
  const attempt = current.attempt
  const incident = stage === 'incident'
  if (incident && (!attempt || attempt.finished !== undefined)) return { data: d }
  const result = run(session(data, id, stage), a, incident ? id : 0)
  if (incident && attempt) {
    const { checks, fatal } = grade(attempt.scenario, attempt.log.reads)
    if (fatal) {
      attempt.failed = fatal
      attempt.finished = now
    } else if (checks.length > 0 && checks.every(Boolean)) {
      attempt.finished = now
      data.passed = {
        ...d.passed,
        [id]: { date: now, duration: Math.max(0, now - attempt.started), count: attempt.log.count },
      }
    }
  }
  return { data, result }
}
