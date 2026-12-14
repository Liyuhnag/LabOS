import { mixedTraces } from './traceMixed'
import { monitorTraces } from './traceMonitor'
import { webTraces } from './traceWeb'

export type TraceSample = {
  time: string
  requestId: string
  spans: {
    service: string
    name: string
    start: number // Milliseconds from request start
    ms: number
    parent?: number // Zero-based index in the depth-first span list
    status?: number
    error?: string
    attrs?: Record<string, string | number>
    log?: string
  }[]
}

export type Span = TraceSample['spans'][number] & { spanId: string }
export type Trace = Omit<TraceSample, 'spans'> & { traceId: string; spans: Span[] }

// Stable identifiers for these offline examples, independent of list order and browser session.
function sampleId(key: string, words: number) {
  let hash = 2166136261
  let id = ''
  for (let i = 0; i < words; i++) {
    for (const ch of key) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
    id += (hash >>> 0).toString(16).padStart(8, '0')
  }
  return id
}

export const tracesByIncident: Partial<Record<string, Trace[]>> = {}
for (const [incident, samples] of Object.entries({ ...monitorTraces, ...mixedTraces, ...webTraces })) {
  tracesByIncident[incident] = samples.map(({ time, requestId, spans }) => {
    const traceId = sampleId(incident + '/' + requestId, 4)
    return {
      time,
      requestId,
      traceId,
      spans: spans.map((span, i) => ({ ...span, spanId: sampleId(i + '/' + traceId, 2) })),
    }
  })
}

export function atTime(time: string, offset: number) {
  const start = Date.parse('2000-01-01T' + time + 'Z')
  return new Date(start + offset).toISOString().slice(11, 23)
}

export function hasError(span: Span) {
  return Boolean(span.error) || (span.status ?? 0) >= 400
}

export function treePrefix(spans: Span[], index: number) {
  let prefix = ''
  let child = index
  while (spans[child].parent !== undefined) {
    const parent = spans[child].parent!
    const last = !spans.some((s, i) => i > child && s.parent === parent)
    prefix = (child === index ? (last ? '└─ ' : '├─ ') : last ? '   ' : '│  ') + prefix
    child = parent
  }
  return prefix
}

export const traceHelp = [
  'trace list                       列出采样请求',
  '  --service 服务名   --min-ms 入口耗时下限   --error 任一环节出错',
  'trace show <ID>                  查看调用树和各环节耗时',
  'trace span <ID> <序号或 Span ID>  查看单次操作的属性和父级',
  'trace logs <ID>                  查看关联日志',
  'trace diff <对照ID> <当前ID>      对比同一入口的两条调用链',
  'ID 可用请求 ID、Trace ID 或其前缀（至少 4 位）。',
].join('\n')

export type TraceView =
  | { kind: 'list'; rows: Trace[]; total: number }
  | { kind: 'tree' | 'logs'; trace: Trace }
  | { kind: 'diff'; trace: Trace; baseline: Trace }
  | { kind: 'span'; trace: Trace; index: number }

export function sameEntry(a: Trace, b: Trace) {
  return a !== b && a.spans[0].service === b.spans[0].service && a.spans[0].name === b.spans[0].name
}

export function traceCommands(traces: Trace[]) {
  return [
    'trace list',
    'trace help',
    ...traces.flatMap((t) => [
      'trace show ' + t.requestId,
      'trace span ' + t.requestId,
      'trace logs ' + t.requestId,
      ...traces
        .filter((other) => sameEntry(t, other))
        .map((other) => 'trace diff ' + t.requestId + ' ' + other.requestId),
    ]),
  ]
}

// Match the nth occurrence of an operation under the same parent. A new sibling
// (e.g. a retry) shouldn't shift unrelated operations later in the request.
export function pairSpans(baseline: Trace, trace: Trace) {
  const paired: (Span | undefined)[] = []
  for (const span of trace.spans) {
    const parent = span.parent === undefined ? undefined : paired[span.parent]
    const match = baseline.spans.find(
      (s) =>
        s.service === span.service &&
        s.name === span.name &&
        !paired.includes(s) &&
        (s.parent === undefined ? span.parent === undefined : baseline.spans[s.parent] === parent),
    )
    paired.push(match)
  }
  return paired
}

function listTraces(traces: Trace[], args: string[]): TraceView | string {
  let rows = traces
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]
    if (flag === '--error') rows = rows.filter((t) => t.spans.some(hasError))
    else if (flag === '--min-ms' && /^\d+$/.test(args[i + 1])) {
      const ms = Number(args[++i])
      rows = rows.filter((t) => t.spans[0].ms >= ms)
    } else if (flag === '--service' && args[i + 1] && !args[i + 1].startsWith('-')) {
      const service = args[++i].toLowerCase()
      rows = rows.filter((t) => t.spans.some((s) => s.service.toLowerCase() === service))
    } else return '用法  trace list [--service 服务名] [--min-ms 毫秒] [--error]'
  }
  return { kind: 'list', rows, total: traces.length }
}

function lookupTrace(traces: Trace[], id: string) {
  const key = id.toLowerCase().replace(/^(trace_id|rid|req)=/, '')
  const hits = traces.filter(
    (t) => t.requestId.toLowerCase() === key || (key.length >= 4 && t.traceId.startsWith(key)),
  )
  if (!hits.length) return '本题没有该请求。输入 trace list 查看可用的请求 ID。'
  if (hits.length > 1) return '匹配到多条请求，请使用更长的 Trace ID。'
  return hits[0]
}

export function runTrace(traces: Trace[], cmd: string): TraceView | string {
  const [, action = 'list', ...args] = cmd.trim().split(/\s+/)
  if (action === 'help' || action === '--help') return traceHelp
  if (action === 'list') return listTraces(traces, args)
  const shorthand = !['show', 'span', 'logs', 'diff'].includes(action)
  if (shorthand) args.unshift(action)
  if (args.length !== (action === 'diff' || action === 'span' ? 2 : 1)) return traceHelp
  const trace = lookupTrace(traces, action === 'diff' ? args[1] : args[0])
  if (typeof trace === 'string') return trace
  if (action === 'diff') {
    const baseline = lookupTrace(traces, args[0])
    if (typeof baseline === 'string') return baseline
    if (!sameEntry(baseline, trace)) return '请选择入口服务和操作相同的两个不同请求。'
    return { kind: 'diff', baseline, trace }
  }
  if (action === 'span') {
    const span = args[1].replace(/^span_id=/, '')
    const index = trace.spans.findIndex((s, i) => String(i + 1) === span || s.spanId === span.toLowerCase())
    if (index < 0) return '未找到该 Span。输入 trace show ' + trace.requestId + ' 查看序号。'
    return { kind: 'span', trace, index }
  }
  return { kind: action === 'logs' ? 'logs' : 'tree', trace }
}
