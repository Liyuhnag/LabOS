import { traceCommands, tracesByIncident } from './trace'

export const topics = {
  linux: 'Linux',
  shell: 'Shell',
  docker: 'Docker',
  k8s: 'Kubernetes',
  monitor: '监控告警',
  web: '网络与 Web',
  mixed: '综合排障',
}
export type Topic = keyof typeof topics
export const levels = { 1: '基础', 2: '进阶', 3: '挑战' }
export type Choice = [label: string, explanation: string]

// In the source data the supported answer comes first. Presentation order is separate.
type BaseIncident = {
  level: keyof typeof levels
  title: string
  report: string
  causes: [Choice, Choice, Choice, Choice]
  actions: [Choice, Choice, Choice]
  verify: string
}
type Probe = [label: string, command: string, output: string]
type Source = '监控' | 'Linux' | '日志' | 'Shell' | 'Docker' | 'K8s'
export type MixedIncident = BaseIncident & {
  id: `mixed-${string}`
  signal: { question: string; choices: [Choice, Choice, Choice] }
  probes: [...Probe, source: Source][]
}
export type Incident =
  | MixedIncident
  | (BaseIncident & {
      id: `${Exclude<Topic, 'mixed'>}-${string}`
      signal?: never
      probes: Probe[]
    })
export const topicOf = (item: Incident) => item.id.split('-')[0] as Topic

type Step = 'signal' | 'cause' | 'action'
type Question = { key: Step; label: string; title: string; prompt: string; choices: Choice[] }
export function questions(item: Incident): Question[] {
  const steps: Question[] = [
    {
      key: 'cause',
      label: '定位原因',
      title: '故障原因',
      prompt: '最可能的故障原因是什么？',
      choices: item.causes,
    },
    {
      key: 'action',
      label: '选择处置',
      title: '推荐处置',
      prompt: '优先采取哪项措施？',
      choices: item.actions,
    },
  ]
  if (item.signal)
    steps.unshift({
      key: 'signal',
      label: '读指标',
      title: '指标研判',
      prompt: item.signal.question,
      choices: item.signal.choices,
    })
  return steps
}

export type Attempt = {
  seen: number[]
  requestId?: string
  signal?: number
  cause?: number
  action?: number
  stage: Step | 'result'
  round: number
  last?: 'wrong' | 'solved'
  updated: number
}
export type Progress = Record<string, Attempt>
export const empty: Attempt = { seen: [], stage: 'cause', round: 1, updated: 0 }
export const initialAttempt = (item: Incident): Attempt =>
  item.signal ? { ...empty, stage: 'signal' } : empty
export type Move =
  | { type: 'probe' | Step; index: number }
  | { type: 'trace'; requestId: string }
  | { type: 'next' | 'back' | 'submit' | 'retry' }

function valid(index: unknown, length: number): index is number {
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < length
}

// One reading per source, in any order. A second Linux command cannot substitute for a log.
export function missingEvidence(item: Incident, stage: Step, seen: number[], requestId?: string): string[] {
  if (!item.signal)
    return seen.length || tracesByIncident[item.id]?.some((t) => t.requestId === requestId)
      ? []
      : ['现场命令']
  const needed = new Set<Source>(stage === 'signal' ? ['监控'] : item.probes.map((p) => p[3]))
  for (const index of seen) needed.delete(item.probes[index][3])
  return [...needed]
}

function outcome(steps: Question[], a: Attempt) {
  return steps.every((step) => a[step.key] === 0) ? 'solved' : 'wrong'
}

export function restore(items: Incident[], stored?: Progress): Progress {
  const progress: Progress = {}
  for (const item of items) {
    const a = stored?.[item.id]
    if (
      !a ||
      !Array.isArray(a.seen) ||
      !a.seen.every((i) => valid(i, item.probes.length)) ||
      new Set(a.seen).size !== a.seen.length ||
      !Number.isSafeInteger(a.round) ||
      a.round < 1 ||
      !Number.isFinite(a.updated) ||
      (a.last !== undefined && a.last !== 'wrong' && a.last !== 'solved')
    )
      continue
    const steps = questions(item)
    const index = a.stage === 'result' ? steps.length : steps.findIndex((s) => s.key === a.stage)
    if (index < 0 || (!item.signal && a.signal !== undefined)) continue
    // Answers after the current step may still be present after going back.
    if (
      steps.some(
        ({ key, choices }, i) =>
          (a[key] !== undefined && !valid(a[key], choices.length)) ||
          (i < index && (a[key] === undefined || missingEvidence(item, key, a.seen, a.requestId).length)),
      )
    )
      continue
    if (a.stage === 'result' && a.last !== outcome(steps, a)) continue
    progress[item.id] = a
  }
  return progress
}

export function transition(item: Incident, a: Attempt, move: Move, updated: number): Attempt {
  if (move.type === 'trace') {
    if (
      move.requestId === a.requestId ||
      !tracesByIncident[item.id]?.some((t) => t.requestId === move.requestId)
    )
      return a
    return { ...a, requestId: move.requestId, updated }
  }
  if (move.type === 'probe') {
    if (!valid(move.index, item.probes.length) || a.seen.includes(move.index)) return a
    return { ...a, seen: [...a.seen, move.index], updated }
  }
  if (a.stage === 'result') {
    return move.type === 'retry' ? { ...initialAttempt(item), last: a.last, round: a.round + 1, updated } : a
  }
  const steps = questions(item)
  const index = steps.findIndex((s) => s.key === a.stage)
  if (index < 0) return a
  if (move.type === a.stage && valid(move.index, steps[index].choices.length)) {
    return { ...a, [a.stage]: move.index, updated }
  }
  if (move.type === 'back' && index > 0) return { ...a, stage: steps[index - 1].key, updated }
  if (a[a.stage] === undefined || missingEvidence(item, a.stage, a.seen, a.requestId).length) return a
  if (move.type === 'next' && steps[index + 1]) return { ...a, stage: steps[index + 1].key, updated }
  if (move.type === 'submit' && a.stage === 'action' && steps.every((s) => a[s.key] !== undefined)) {
    return { ...a, stage: 'result', last: outcome(steps, a), updated }
  }
  return a
}

// A stable shuffle lets a learner resume after refreshing without moving the choices.
export function order(item: Incident, stage: Step, round: number) {
  const ids = questions(item)
    .find((s) => s.key === stage)!
    .choices.map((_, i) => i)
  let seed = 2166136261
  for (const ch of [stage, item.id, round].join('/')) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  for (let i = ids.length - 1; i > 0; i--) {
    seed = Math.imul(seed, 1664525) + 1013904223
    const j = Math.floor(((seed >>> 0) / 4294967296) * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}

export const states = { all: '全部', new: '未作答', wrong: '错题本', solved: '已解决' }
export type Filter = { topic: string; level: string; q: string; status: keyof typeof states }

export function readFilter(query = ''): Filter {
  const params = new URLSearchParams(query)
  const status = params.get('status') as Filter['status']
  const topic = params.get('topic') || ''
  const level = params.get('level') || ''
  return {
    status: Object.hasOwn(states, status) ? status : 'all',
    topic: Object.hasOwn(topics, topic) ? topic : '',
    level: Object.hasOwn(levels, level) ? level : '',
    q: params.get('q') || '',
  }
}
export function routeFor(filter: Filter, id?: string) {
  const params = new URLSearchParams()
  if (filter.topic) params.set('topic', filter.topic)
  if (filter.level) params.set('level', filter.level)
  if (filter.status !== 'all') params.set('status', filter.status)
  if (filter.q.trim()) params.set('q', filter.q.trim())
  return '#ops' + (id ? '/' + id : '') + (params.toString() ? '?' + params : '')
}

export function matches(item: Incident, filter: Filter) {
  const topic = topicOf(item)
  if ((filter.topic && topic !== filter.topic) || (filter.level && String(item.level) !== filter.level))
    return false
  if (!filter.q.trim()) return true
  const traces = tracesByIncident[item.id]
  const fields = [
    item.id,
    topics[topic],
    item.title,
    item.report,
    ...(traces ? [...traceCommands(traces), '调用链', '链路追踪', '关联日志'] : []),
    ...item.probes.map(([label, cmd, , source]) => [source, label, cmd].join(' ')),
  ].map((field) => field.toLowerCase().replace(/\s+/g, ''))
  return (
    filter.q
      .toLowerCase()
      .trim()
      .split(/\s+/)
      // Some unrelated shell drills also have filenames ending in .trace.
      .every((term) => (term === 'trace' ? Boolean(traces) : fields.some((field) => field.includes(term))))
  )
}

export function practiceTarget(items: Incident[], progress: Progress) {
  const draft = items
    .filter((i) => progress[i.id] && progress[i.id].stage !== 'result')
    .sort((a, b) => progress[b.id].updated - progress[a.id].updated)[0]
  return (
    draft ??
    items.find((i) => !progress[i.id]?.last) ??
    items.find((i) => progress[i.id].last === 'wrong') ??
    items[0]
  )
}
