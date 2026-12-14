import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Eraser, Maximize2, Minimize2, SquareTerminal } from 'lucide-react'
import type { Incident } from './model'

export function Scene({
  item,
  seen,
  onRun,
}: {
  item: Incident
  seen: number[]
  onRun: (index: number) => void
}) {
  const commands = item.probes.map(([, cmd]) => cmd)
  const [log, setLog] = useState(() =>
    seen.length ? seen.map((i) => ({ cmd: commands[i], output: item.probes[i][2] })) : undefined,
  )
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
    if (scroll.current) scroll.current.scrollTop = atEnd.current ? scroll.current.scrollHeight : 0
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
    if (i !== -1) onRun(i)
    const output =
      i !== -1
        ? item.probes[i][2]
        : cmd === 'help'
          ? commands.join('\n') + '\nTab 补全 · ↑ ↓ 历史 · clear 清屏'
          : '当前现场未模拟这条命令。输入 help 查看可用命令。'
    setLog((prev) => [...(prev?.slice(-39) ?? []), { cmd, output }])
  }

  return (
    <section className={'op-scene' + (expanded ? ' is-expanded' : '')} aria-label="现场终端">
      <div className="op-scenebar">
        <SquareTerminal />
        现场终端
        <small className="op-mode">模拟只读</small>
        <span className="spacer" />
        <small>
          已查 {seen.length} / {item.probes.length}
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
            {commands.map((cmd) => (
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
            <pre
              className={
                item.signal &&
                item.probes.some(([, command, , source]) => command === cmd && source !== '日志')
                  ? 'op-table'
                  : undefined
              }
            >
              {output}
            </pre>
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
              const hits = commands.filter((cmd) => cmd.startsWith(value.trimStart()))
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
