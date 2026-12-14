import { ArrowLeft, ChevronRight, GitCompareArrows, ListTree, Logs } from 'lucide-react'
import {
  atTime,
  hasError,
  pairSpans,
  sameEntry,
  treePrefix,
  type Span,
  type Trace,
  type TraceView,
} from './trace'

type Run = (cmd: string) => void

function Status({ span }: { span: Span }) {
  const failed = hasError(span)
  return (
    <span className={failed ? 'error' : (span.status ?? 0) >= 300 ? 'warning' : 'green'} title={span.error}>
      {span.status ?? (failed ? 'ERR' : 'OK')}
    </span>
  )
}

function Requests({ rows, total, run }: { rows: Trace[]; total: number; run: Run }) {
  return (
    <>
      <div className="tr-tools">
        <strong>
          请求样本 · {rows.length} / {total}
        </strong>
        <span className="spacer" />
        {rows.length !== total && <button onClick={() => run('trace list')}>查看全部</button>}
        {rows.length === total &&
          rows.some((t) => !t.spans.some(hasError)) &&
          rows.some((t) => t.spans.some(hasError)) && (
            <button onClick={() => run('trace list --error')}>只看异常</button>
          )}
        <button onClick={() => run('trace help')}>命令帮助</button>
      </div>
      {rows.length ? (
        <>
          <div className="tr-row tr-request tr-head">
            <span>开始时间</span>
            <span>请求 ID</span>
            <span>入口服务 / 操作</span>
            <span>入口耗时</span>
            <span>状态</span>
          </div>
          {rows.map(({ time, requestId, spans }) => (
            <button
              className="tr-row tr-request"
              key={requestId}
              onClick={() => run('trace show ' + requestId)}
              title={'trace show ' + requestId}
            >
              <time>{time}</time>
              <b>{requestId}</b>
              <span className="tr-name">
                <span>{spans[0].service}</span> {spans[0].name}
              </span>
              <span>{spans[0].ms} ms</span>
              <Status span={spans[0]} />
              <ChevronRight />
            </button>
          ))}
          <div className="tr-tip"># 选中请求查看调用链 · 采样数据不代表整体流量分布</div>
        </>
      ) : (
        <div className="tr-tip">没有符合条件的样本，试试其他筛选条件。</div>
      )}
    </>
  )
}

function Operation({ spans, index }: { spans: Span[]; index: number }) {
  return (
    <span className="tr-name">
      <i>{treePrefix(spans, index)}</i>
      <span>{spans[index].service}</span> {spans[index].name}
    </span>
  )
}

function Comparison({ baseline, trace, run }: { baseline: Trace; trace: Trace; run: Run }) {
  const paired = pairSpans(baseline, trace)
  const omitted = baseline.spans.length - paired.filter(Boolean).length
  return (
    <>
      <div className="tr-row tr-diff tr-head">
        <span>服务 / 操作</span>
        <span>{baseline.requestId}</span>
        <span>{trace.requestId}</span>
        <span>变化</span>
      </div>
      {trace.spans.map((s, i) => {
        const before = paired[i]?.ms
        const diff = before === undefined ? undefined : s.ms - before
        return (
          <button
            className="tr-row tr-diff"
            key={s.spanId}
            onClick={() => run('trace span ' + trace.requestId + ' ' + (i + 1))}
          >
            <Operation spans={trace.spans} index={i} />
            <span>{before === undefined ? '—' : before + ' ms'}</span>
            <span>{s.ms} ms</span>
            <span className={diff === undefined || diff > 0 ? 'warning' : diff < 0 ? 'green' : 'muted'}>
              {diff === undefined ? '新增' : (diff > 0 ? '+' : '') + diff + ' ms'}
            </span>
            <ChevronRight />
          </button>
        )
      })}
      <div className="tr-tip">
        # 按调用层级、服务、操作和出现顺序匹配。父子耗时有重叠，不能相加。
        {omitted > 0 && '另有 ' + omitted + ' 项仅见于 ' + baseline.requestId + '。'}
      </div>
    </>
  )
}

function Tree({ trace, run }: { trace: Trace; run: Run }) {
  const { spans, requestId } = trace
  const last = Math.max(...spans.map((s) => s.start + s.ms))
  return (
    <>
      <div className="tr-row tr-node tr-head">
        <span>#</span>
        <span>服务 / 操作</span>
        <span>开始</span>
        <span>结束</span>
        <span>耗时</span>
        <span>状态</span>
      </div>
      {spans.map((s, i) => (
        <button
          className="tr-row tr-node"
          key={s.spanId}
          title={'trace span ' + requestId + ' ' + (i + 1)}
          onClick={() => run('trace span ' + requestId + ' ' + (i + 1))}
        >
          <span>{i + 1}</span>
          <Operation spans={spans} index={i} />
          <span>+{s.start} ms</span>
          <span>+{s.start + s.ms} ms</span>
          <span>{s.ms} ms</span>
          <Status span={s} />
          <ChevronRight />
        </button>
      ))}
      {last > spans[0].ms && (
        <div className="warning">
          入口在 +{spans[0].ms} ms 结束，下游仍执行至 +{last} ms。
        </div>
      )}
      <div className="tr-tip"># 每行是一次操作（Span），时间从入口开始计算。选中一行查看详情。</div>
    </>
  )
}

function SpanDetail({ trace, index, run }: { trace: Trace; index: number; run: Run }) {
  const s = trace.spans[index]
  const parent = s.parent !== undefined && trace.spans[s.parent]
  return (
    <div className="tr-detail">
      <div>
        <span className="tr-name">
          <span>
            #{index + 1} {s.service}
          </span>{' '}
          {s.name}
        </span>
        {' · '}
        {s.ms} ms · <Status span={s} /> {s.error && <span className="error">{s.error}</span>}
      </div>
      <div>
        开始 {atTime(trace.time, s.start)} · 结束 {atTime(trace.time, s.start + s.ms)}
      </div>
      <div>
        span_id={s.spanId}{' '}
        {parent ? (
          <button onClick={() => run('trace span ' + trace.requestId + ' ' + parent.spanId)}>
            parent_id={parent.spanId} ↗
          </button>
        ) : (
          '（入口）'
        )}
      </div>
      {Object.entries(s.attrs ?? {}).map(([key, value]) => (
        <div key={key}>
          {key}=<b>{value}</b>
        </div>
      ))}
      {s.log && <div className="tr-tip">日志　{s.log}</div>}
    </div>
  )
}

function TraceLogs({ trace, run }: { trace: Trace; run: Run }) {
  const entries = trace.spans.filter((s) => s.log).sort((a, b) => a.start - b.start)
  return (
    <>
      <div className="tr-tip"># 按 Span 开始时间排列 · 选择 span_id 查看详情</div>
      {entries.map((s) => (
        <div className="tr-entry" key={s.spanId}>
          <time>{atTime(trace.time, s.start)}</time> <span className="blue">{s.service}</span>{' '}
          <button onClick={() => run('trace span ' + trace.requestId + ' ' + s.spanId)}>
            span_id={s.spanId}
          </button>
          <div>{s.log}</div>
        </div>
      ))}
    </>
  )
}

export function TraceOutput({ view, run, traces }: { view: TraceView; run: Run; traces: Trace[] }) {
  if (view.kind === 'list')
    return (
      <div className="tr-output">
        <Requests {...view} run={run} />
      </div>
    )
  const { trace } = view
  const { time, requestId, traceId, spans } = trace
  const reference =
    view.kind === 'tree' &&
    traces.filter((t) => sameEntry(t, trace)).sort((a, b) => a.spans[0].ms - b.spans[0].ms)[0]
  const title = { tree: '调用链', span: 'Span 详情', logs: '关联日志', diff: '耗时对比' }[view.kind]
  return (
    <div className="tr-output">
      <div className="tr-tools">
        <strong>
          {title} · {view.kind === 'diff' && view.baseline.requestId + ' → '}
          {requestId}
        </strong>
        <span className="spacer" />
        <button onClick={() => run('trace list')}>
          <ArrowLeft />
          请求列表
        </button>
        {reference && (
          <button onClick={() => run('trace diff ' + reference.requestId + ' ' + requestId)}>
            <GitCompareArrows />
            对比 {reference.requestId}
          </button>
        )}
        {view.kind !== 'tree' && (
          <button onClick={() => run('trace show ' + requestId)}>
            <ListTree />
            调用链
          </button>
        )}
        {view.kind !== 'logs' && (
          <button onClick={() => run('trace logs ' + requestId)}>
            <Logs />
            关联日志
          </button>
        )}
      </div>
      <div className="tr-meta">
        <span>trace_id={traceId}</span>
        <span>
          {time} · 入口 {spans[0].ms} ms · {spans.length} Spans
        </span>
      </div>
      {view.kind === 'tree' && <Tree trace={trace} run={run} />}
      {view.kind === 'diff' && <Comparison trace={trace} baseline={view.baseline} run={run} />}
      {view.kind === 'span' && <SpanDetail trace={trace} index={view.index} run={run} />}
      {view.kind === 'logs' && <TraceLogs trace={trace} run={run} />}
    </div>
  )
}
