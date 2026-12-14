export const topics = {
  linux: 'Linux',
  shell: 'Shell',
  docker: 'Docker',
  k8s: 'Kubernetes',
  monitor: '监控告警',
  web: '网络与 Web',
}
export type Topic = keyof typeof topics
export const levels = { 1: '基础', 2: '进阶', 3: '挑战' }
export type Choice = [label: string, explanation: string]

// In the source data the supported answer comes first. Presentation order is separate.
export type Incident = {
  id: `${Topic}-${string}`
  level: keyof typeof levels
  title: string
  report: string
  probes: [label: string, command: string, output: string][]
  causes: [Choice, Choice, Choice, Choice]
  actions: [Choice, Choice, Choice]
  verify: string
}
export const topicOf = (item: Incident) => item.id.split('-')[0] as Topic
export type Attempt = {
  seen: number[]
  cause?: number
  action?: number
  stage: 'cause' | 'action' | 'result'
  round: number
  last?: 'wrong' | 'solved'
  updated: number
}
export type Progress = Record<string, Attempt>
export const empty: Attempt = { seen: [], stage: 'cause', round: 1, updated: 0 }
export type Move =
  | { type: 'probe' | 'cause' | 'action'; index: number }
  | { type: 'next' | 'back' | 'submit' | 'retry' }

function valid(index: unknown, length: number): index is number {
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < length
}

export function restore(items: Incident[], stored?: Progress): Progress {
  const progress: Progress = {}
  for (const item of items) {
    const a = stored?.[item.id]
    if (
      !a ||
      !Array.isArray(a.seen) ||
      !a.seen.every((i) => valid(i, item.probes.length)) ||
      !Number.isSafeInteger(a.round) ||
      a.round < 1 ||
      !Number.isFinite(a.updated) ||
      !['cause', 'action', 'result'].includes(a.stage) ||
      (a.last !== undefined && a.last !== 'wrong' && a.last !== 'solved') ||
      (a.cause !== undefined && !valid(a.cause, item.causes.length)) ||
      (a.action !== undefined && !valid(a.action, item.actions.length)) ||
      (a.stage !== 'cause' && (a.cause === undefined || !a.seen.length)) ||
      (a.stage === 'result' && (a.action === undefined || a.last !== outcome(a)))
    )
      continue
    progress[item.id] = a
  }
  return progress
}

function outcome(a: Attempt) {
  return a.cause === 0 && a.action === 0 ? 'solved' : 'wrong'
}

export function transition(item: Incident, a: Attempt, move: Move, updated: number): Attempt {
  if (move.type === 'probe') {
    if (!valid(move.index, item.probes.length) || a.seen.includes(move.index)) return a
    return { ...a, seen: [...a.seen, move.index], updated }
  }
  if (a.stage === 'result') {
    // Keep the last mark (in particular a wrong answer) until the new attempt is graded.
    return move.type === 'retry' ? { ...empty, last: a.last, round: a.round + 1, updated } : a
  }
  if (a.stage === 'cause') {
    if (move.type === 'cause' && valid(move.index, item.causes.length))
      return { ...a, cause: move.index, updated }
    if (move.type === 'next' && a.seen.length && a.cause !== undefined)
      return { ...a, stage: 'action', updated }
  }
  if (a.stage === 'action') {
    if (move.type === 'action' && valid(move.index, item.actions.length))
      return { ...a, action: move.index, updated }
    if (move.type === 'back') return { ...a, stage: 'cause', updated }
    if (move.type === 'submit' && a.action !== undefined)
      return { ...a, stage: 'result', last: outcome(a), updated }
  }
  return a
}

// A stable shuffle lets a learner resume after refreshing without moving the choices.
export function order(item: Incident, stage: 'cause' | 'action', round: number) {
  const ids = (stage === 'cause' ? item.causes : item.actions).map((_, index) => index)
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
  const text = [
    item.id,
    topics[topic],
    item.title,
    item.report,
    ...item.probes.map(([label, cmd]) => label + ' ' + cmd),
  ]
    .join(' ')
    .toLowerCase()
  return filter.q
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((term) => text.includes(term))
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
