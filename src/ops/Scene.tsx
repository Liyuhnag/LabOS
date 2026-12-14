import { useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronRight, SquareTerminal } from 'lucide-react'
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
  const [log, setLog] = useState(() => seen.map((i) => ({ cmd: commands[i], output: item.probes[i][2] })))
  const [value, setValue] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const history = useRef<string[]>([])
  const position = useRef(0)
  const draft = useRef('')
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [log])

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
          : '当前现场仅模拟上方命令。输入 help 查看可用命令。'
    setLog((prev) => [...prev.slice(-39), { cmd, output }])
  }

  return (
    <section className="op-scene">
      <div className="op-scenebar">
        <SquareTerminal />
        现场终端
        <span className="spacer" />
        <small>
          模拟只读 · 已查 {seen.length} / {item.probes.length}
        </small>
      </div>
      <div className="op-probes">
        {item.probes.map(([label, cmd], i) => (
          <button type="button" key={cmd} onClick={() => run(cmd)} title={'运行 ' + cmd}>
            {seen.includes(i) ? <Check className="green" /> : <ChevronRight />}
            <span>{label}</span>
            <code>{cmd}</code>
          </button>
        ))}
      </div>
      <div className="op-screen" ref={scroll} role="log" aria-label="现场命令输出" tabIndex={0}>
        {log.length === 0 && (
          <div className="op-hint">
            # 点击上方命令或在下方输入，查看故障现场。
            <br /># Tab 补全 · ↑ ↓ 历史 · Ctrl + L 清屏
          </div>
        )}
        {log.map(({ cmd, output }, i) => (
          <div key={i}>
            <code>
              <b>$</b> {cmd}
            </code>
            <pre>{output}</pre>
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
