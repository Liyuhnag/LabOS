import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Eraser, ListTree, Maximize2, Minimize2, SquareTerminal } from 'lucide-react'
import type { Incident } from './model'
import { runTrace, traceCommands, traceHelp, tracesByIncident, type TraceView } from './trace'
import { TraceOutput } from './TraceOutput'
import './trace.css'

type Entry = { cmd: string; output: string | TraceView }

export function Scene({
  item,
  seen,
  requestId,
  onTrace,
  onRun,
}: {
  item: Incident
  seen: number[]
  requestId?: string
  onTrace: (requestId: string) => void
  onRun: (index: number) => void
}) {
  const traces = tracesByIncident[item.id]
  const commands = item.probes.map(([, cmd]) => cmd)
  const examples = traces ? [...commands, 'trace list'] : commands
  const [log, setLog] = useState<Entry[] | undefined>(() => {
    const entries: Entry[] = seen.map((i) => ({ cmd: commands[i], output: item.probes[i][2] }))
    const trace = traces?.find((t) => t.requestId === requestId)
    if (trace) entries.push({ cmd: 'trace show ' + requestId, output: { kind: 'tree', trace } })
    return entries.length ? entries : undefined
  })
  const [value, setValue] = useState('')
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const history = useRef<string[]>([])
  const position = useRef(0)
  const draft = useRef('')
  useLayoutEffect(() => {
    atEnd.current = Boolean(log?.length)
    const screen = scroll.current!
    screen.scrollTop = atEnd.current ? screen.scrollHeight : 0
    // On small screens, start a long trace at its heading instead of cutting off the root.
    const last = screen.lastElementChild
    if (last && typeof log?.at(-1)?.output === 'object' && last.clientHeight > screen.clientHeight) {
      screen.scrollTop += last.getBoundingClientRect().top - screen.getBoundingClientRect().top - 8
      atEnd.current = false
    }
  }, [log])
  useLayoutEffect(() => {
    const screen = scroll.current!
    let width = screen.clientWidth
    let height = screen.clientHeight
    function rememberPosition() {
      // A resize can also fire a scroll event before the observer sees the new dimensions.
      if (width !== screen.clientWidth || height !== screen.clientHeight) return
      atEnd.current = screen.scrollHeight - height - screen.scrollTop < 2
    }
    const observer = new ResizeObserver(() => {
      width = screen.clientWidth
      height = screen.clientHeight
      if (atEnd.current) screen.scrollTop = screen.scrollHeight
    })
    screen.addEventListener('scroll', rememberPosition)
    observer.observe(screen)
    return () => {
      observer.disconnect()
      screen.removeEventListener('scroll', rememberPosition)
    }
  }, [])
  useEffect(() => {
    if (!expanded) return
    function exit(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded])

  function focusPrompt() {
    if (matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true })
  }

  function run(line: string) {
    const cmd = line.trim()
    if (!cmd) return
    const i = commands.indexOf(cmd)
    history.current = [...history.current.slice(-39), cmd]
    position.current = history.current.length
    setValue('')
    if (cmd === 'clear') return setLog([])
    let output: Entry['output']
    if (i !== -1) {
      onRun(i)
      output = item.probes[i][2]
    } else if (traces && /^trace(?:\s|$)/.test(cmd)) {
      output = runTrace(traces, cmd)
      if (typeof output !== 'string' && output.kind !== 'list') onTrace(output.trace.requestId)
    } else if (cmd === 'help') {
      output = [...commands, ...(traces ? ['', traceHelp, ''] : []), 'Tab 补全 · ↑ ↓ 历史 · clear 清屏'].join(
        '\n',
      )
    } else {
      output = '当前现场未模拟这条命令。输入 help 查看可用命令。'
    }
    setLog((prev) => [...(prev?.slice(-39) ?? []), { cmd, output }])
  }

  function linkRequests(output: string) {
    if (!traces) return output
    return output.split(/\b((?:rid|req)=[\w-]+)\b/g).map((text, i) => {
      const id = text.slice(4)
      return i % 2 && traces.some((t) => t.requestId === id) ? (
        <button
          key={i}
          className="tr-link"
          title={'trace show ' + id}
          onClick={() => run('trace show ' + id)}
        >
          {text}
        </button>
      ) : (
        text
      )
    })
  }

  return (
    <section className={'op-scene' + (expanded ? ' is-expanded' : '')} aria-label="现场终端">
      <div className="op-scenebar">
        <SquareTerminal />
        现场终端
        <small className="op-mode">模拟只读</small>
        <span className="spacer" />
        {traces && (
          <button
            className="tr-trigger"
            title="trace list · 查看采样请求"
            aria-label="Trace 调用链"
            onClick={() => {
              run('trace list')
              focusPrompt()
            }}
          >
            {requestId ? <Check className="green" /> : <ListTree />} Trace<span>调用链</span>
          </button>
        )}
        <small title="已执行的快捷命令">
          {traces ? '命令' : '已查'} {seen.length} / {item.probes.length}
        </small>
        <button
          className="icon"
          title="清屏 (Ctrl + L)"
          aria-label="清屏"
          onClick={() => {
            setLog([])
            focusPrompt()
          }}
        >
          <Eraser />
        </button>
        <button
          className="icon"
          title={expanded ? '还原终端 (Esc)' : '放大终端'}
          aria-label={expanded ? '还原终端' : '放大终端'}
          aria-pressed={expanded}
          onClick={() => {
            setExpanded(!expanded)
            focusPrompt()
          }}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="op-probes">
        {item.probes.map(([label, cmd, , source], i) => (
          <button
            type="button"
            key={cmd}
            onClick={() => {
              run(cmd)
              focusPrompt()
            }}
            title={cmd}
            aria-label={[source, label, cmd].filter(Boolean).join(' · ')}
          >
            {seen.includes(i) ? <Check className="green" /> : <ChevronRight />}
            {source && <span className="op-source">{source}</span>}
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div
        className="op-screen"
        ref={scroll}
        role="log"
        aria-label="现场命令输出"
        tabIndex={0}
        onClick={() => {
          if (window.getSelection()?.isCollapsed) focusPrompt()
        }}
      >
        {!log && (
          <div className="op-hint">
            {item.signal
              ? '# metrics 是题库模拟命令，用于查询过去 15 分钟的监控数据。'
              : '# 点击上方快捷命令直接运行，或选择下方命令填入终端'}
            {examples.map((cmd) => (
              <button
                key={cmd}
                type="button"
                title="填入终端"
                onClick={() => {
                  setValue(cmd)
                  input.current?.focus()
                }}
              >
                <b>$</b> {cmd}
              </button>
            ))}
            # help 查看命令 · Tab 补全 · ↑ ↓ 历史
          </div>
        )}
        {log?.map(({ cmd, output }, i) => (
          <div key={i}>
            <code>
              <b>ops@lab</b> <span>~</span> $ {cmd}
            </code>
            {typeof output === 'string' ? (
              <pre
                className={
                  item.signal &&
                  item.probes.some(([, command, , source]) => command === cmd && source !== '日志')
                    ? 'op-table'
                    : undefined
                }
              >
                {linkRequests(output)}
              </pre>
            ) : (
              <TraceOutput view={output} run={run} traces={traces!} />
            )}
          </div>
        ))}
      </div>
      <form
        className="op-input"
        onSubmit={(e) => {
          e.preventDefault()
          run(value)
        }}
      >
        <label htmlFor="op-cmd">
          ops@lab <b>~</b> $
        </label>
        <input
          ref={input}
          id="op-cmd"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="输入排查命令"
          aria-label="现场命令"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Tab' && value && !e.shiftKey) {
              const prefix = value.trimStart()
              const candidates = traces && prefix.startsWith('trace ') ? traceCommands(traces) : examples
              const hits = candidates.filter((cmd) => cmd.startsWith(prefix))
              if (hits.length === 1 && hits[0] !== value) {
                e.preventDefault()
                setValue(hits[0])
              }
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const list = history.current
              if (position.current === list.length) draft.current = value
              position.current = Math.max(
                0,
                Math.min(list.length, position.current + (e.key === 'ArrowUp' ? -1 : 1)),
              )
              setValue(list[position.current] ?? draft.current)
            } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
              e.preventDefault()
              setLog([])
            }
          }}
        />
        <button type="submit" disabled={!value.trim()}>
          运行
        </button>
      </form>
    </section>
  )
}
