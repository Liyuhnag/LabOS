import { describe, expect, it } from 'vitest'
import { incidents } from './bank'
import { topicOf } from './model'
import { atTime, pairSpans, runTrace, traceHelp, tracesByIncident, treePrefix } from './trace'

const supported = incidents.filter((i) => ['monitor', 'mixed', 'web'].includes(topicOf(i)))
const daily = tracesByIncident['web-04']!
const stock = tracesByIncident['mixed-08']!

describe('incident traces', () => {
  it('covers the monitoring, mixed and web incidents with unique identifiers', () => {
    expect(Object.keys(tracesByIncident).sort()).toEqual(supported.map((i) => i.id).sort())
    const all = supported.flatMap((i) => tracesByIncident[i.id]!)
    const spans = all.flatMap((t) => t.spans)
    expect(new Set(all.map((t) => t.traceId)).size).toBe(all.length)
    expect(new Set(spans.map((s) => s.spanId)).size).toBe(spans.length)
  })

  it.each(supported)('$id has comparable requests, linked logs and a valid span tree', ({ id }) => {
    const traces = tracesByIncident[id]!
    expect(traces.length).toBeGreaterThanOrEqual(2)
    for (const trace of traces) {
      const { requestId, traceId, time, spans } = trace
      expect(traceId).toMatch(/^(?!0+$)[a-f0-9]{32}$/)
      expect(atTime(time, 0)).toBe(time)
      expect(runTrace(traces, 'trace show ' + requestId)).toEqual({ kind: 'tree', trace })
      expect(runTrace(traces, 'trace logs ' + traceId)).toEqual({ kind: 'logs', trace })
      expect(spans.some((s) => s.log?.trim())).toBe(true)
      expect(spans[0].start).toBe(0)
      expect(spans[0].parent).toBeUndefined()
      const path = [0]
      spans.forEach((s, i) => {
        expect(s.spanId).toMatch(/^(?!0+$)[a-f0-9]{16}$/)
        expect(s.service.trim() && s.name.trim()).toBeTruthy()
        expect(Number.isInteger(s.ms) && s.ms > 0 && Number.isInteger(s.start)).toBe(true)
        if (!i) return
        // Depth-first trees cannot return to a branch that has already closed.
        expect(path).toContain(s.parent)
        path.length = path.indexOf(s.parent!) + 1
        path.push(i)
        const parent = spans[s.parent!]
        expect(s.start).toBeGreaterThanOrEqual(parent.start)
        if (!s.attrs?.['upstream.continued_after_timeout'])
          expect(s.start + s.ms).toBeLessThanOrEqual(parent.start + parent.ms)
      })
    }
  })

  it('keeps the full r81 query after the gateway times out, filtering by entry duration', () => {
    const { spans } = daily.find((t) => t.requestId === 'r81')!
    const db = spans.find((s) => s.service === 'db')!
    expect(spans[0]).toMatchObject({ ms: 3003, status: 504 })
    expect(db.ms).toBe(4520)
    expect(db.start + db.ms).toBeGreaterThan(spans[0].ms)
    expect(runTrace(daily, 'trace list --min-ms 3004')).toMatchObject({ rows: [] })
  })

  it('matches every stock retry and successful call to the millisecond in outbound.log', () => {
    const item = incidents.find((i) => i.id === 'mixed-08')!
    const log = item.probes.find(([, cmd]) => cmd.endsWith('outbound.log'))![2]
    const lines = stock.flatMap(({ requestId, time, spans }) => {
      const pid = spans[0].attrs?.['process.pid']
      return spans
        .filter((s) => s.service === 'stock-api' && s.log)
        .map((s) => {
          const retry = s.attrs?.['Retry-After']
          return [
            atTime(time, s.start),
            `pid=${pid}`,
            `rid=${requestId}`,
            `attempt=${s.attrs?.attempt}`,
            `status=${s.status}`,
            retry && `Retry-After=${retry}`,
          ]
            .filter(Boolean)
            .join(' ')
        })
    })
    expect(lines.sort()).toEqual(log.split('\n'))
  })

  it('continues the branch under the first sibling and closes it under the last', () => {
    const spans = [undefined, 0, 1, 0, 3].map((parent) => ({ ...daily[0].spans[0], parent }))
    expect(spans.map((_, i) => treePrefix(spans, i))).toEqual(['', '├─ ', '│  └─ ', '└─ ', '   └─ '])
  })
})

describe('trace command', () => {
  it('accepts identifiers copied directly from logs and span output', () => {
    const trace = daily[1]
    expect(runTrace(daily, 'trace show req=r81')).toEqual({ kind: 'tree', trace })
    expect(runTrace(stock, 'trace rid=ac17')).toMatchObject({ kind: 'tree' })
    expect(
      runTrace(daily, 'trace span trace_id=' + trace.traceId + ' span_id=' + trace.spans[2].spanId),
    ).toEqual({ kind: 'span', trace, index: 2 })
  })
  it('compares a normal request and a retrying request and keeps repeated spans distinct', () => {
    const result = runTrace(stock, 'trace diff ac01 ac17')
    if (typeof result === 'string' || result.kind !== 'diff') throw new Error('Missing diff')
    const pairs = pairSpans(result.baseline, result.trace)
    expect(pairs.map((s) => s?.ms)).toEqual([52, 5, 38, undefined, undefined, undefined])
    expect(result.trace.spans[1].ms - pairs[1]!.ms).toBe(871)
    for (const args of ['ac01', 'ac01 ac01', 'bb38 ac17', 'ac17 r81', 'ac17 bb38 ac01'])
      expect(runTrace(stock, 'trace diff ' + args)).toBeTypeOf('string')
  })
  it('does not pair identical operations across different parents', () => {
    const trace = tracesByIncident['web-05']![1]
    const baseline = {
      ...trace,
      spans: trace.spans.filter((_, i) => i !== 2).map((s) => (s.parent === 3 ? { ...s, parent: 2 } : s)),
    }
    const pairs = pairSpans(baseline, trace)
    expect(pairs[2]).toBeUndefined()
    expect(pairs[4]?.spanId).toBe(trace.spans[4].spanId)
  })
  it('lists all requests and combines service, minimum latency and error filters', () => {
    expect(runTrace(daily, 'trace')).toEqual({ kind: 'list', rows: daily, total: daily.length })
    expect(runTrace(daily, 'trace list --service DB --min-ms 3003 --error')).toMatchObject({
      rows: [{ requestId: 'r81' }],
      total: daily.length,
    })
    expect(runTrace(daily, 'trace list --service stock-api')).toMatchObject({ rows: [] })
  })

  it('includes downstream failures even if the caller recovered', () => {
    const trace = daily.find((t) => t.requestId === 'r80')!
    for (const fault of [{ error: 'deadline exceeded' }, { status: 429 }]) {
      const failed = {
        ...trace,
        spans: trace.spans.map((s) => (s.service === 'report' ? { ...s, ...fault } : s)),
      }
      expect(runTrace([trace, failed], 'trace list --error')).toMatchObject({ rows: [failed] })
    }
  })

  it('accepts short Trace IDs, request IDs, one-based span numbers and Span IDs', () => {
    const trace = daily[0]
    const prefix = trace.traceId.slice(0, 4).toUpperCase()
    expect(runTrace(daily, 'trace ' + prefix)).toEqual({ kind: 'tree', trace })
    const expected = { kind: 'span', trace, index: 1 }
    expect(runTrace(daily, `trace span ${trace.requestId} 2`)).toEqual(expected)
    expect(runTrace(daily, `trace span ${prefix} ${trace.spans[1].spanId}`)).toEqual(expected)
  })

  it('rejects ambiguous, incomplete and other incidents’ IDs', () => {
    const prefix = daily[0].traceId.slice(0, 4)
    const collision = { ...daily[1], traceId: prefix + daily[1].traceId.slice(4) }
    expect(runTrace([daily[0], collision], 'trace ' + prefix)).toMatch(/多条/)
    expect(runTrace(daily, 'trace ' + prefix.slice(0, 3))).toBeTypeOf('string')
    expect(runTrace(stock, 'trace show r81')).toBeTypeOf('string')
    expect(runTrace(stock, 'trace logs ' + daily[0].traceId)).toBeTypeOf('string')
  })

  it('reports missing arguments, malformed filters and invalid spans', () => {
    expect(runTrace(daily, 'trace help')).toBe(traceHelp)
    for (const cmd of [
      'show',
      'logs r81 r80',
      'span r81',
      'span r81 0',
      'span r81 99',
      'list --min-ms -1',
      'list --min-ms 3ms',
      'list --service --error',
      'list --unknown',
    ])
      expect(runTrace(daily, 'trace ' + cmd), cmd).toBeTypeOf('string')
  })
})
