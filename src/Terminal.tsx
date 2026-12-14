import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Activity, ChevronDown, ChevronUp, History, ArrowUpRight, ListFilter, Check } from 'lucide-react'
import type { Lab, Entry } from './session'
import { Banner } from './Banner'
import { completions } from './completion'

function Prompt({ host, cwd }: { host: string; cwd: string }) {
  return (
    <span className="prompt">
      <b>root@{host}</b>:<span>{cwd.replace(/^\/root(?=\/|$)/, '~')}</span>#{' '}
    </span>
  )
}
function Output({ entry: e }: { entry: Entry }) {
  const table = /^(NAME|NAMESPACE|LAST-SEEN)\s+/.test(e.output)
  const head = table ? e.output.slice(0, e.output.indexOf('\n') + 1) : ''
  const body = e.output.slice(head.length)
  return (
    <div className="entry">
      <div className="cmd">
        <Prompt host={e.host} cwd={e.cwd} />
        {e.cmd}
      </div>
      {e.output && (
        <pre className={e.error ? 'error' : table ? 'table-output' : ''}>
          {head && <span className="columns">{head}</span>}
          {!table
            ? body
            : body
                .split(/\b(Ready|Running|Active|Pending|NotReady|ContainerCreating|ImagePullBackOff)\b/g)
                .map((txt, i) =>
                  i % 2 ? (
                    <span
                      key={i}
                      className={['Ready', 'Running', 'Active'].includes(txt) ? 'green' : 'warning'}
                    >
                      {txt}
                    </span>
                  ) : (
                    txt
                  ),
                )}
        </pre>
      )}
    </div>
  )
}
export function Terminal({
  lab,
  run,
  input,
  size,
  guide,
  banner,
  stopWatch,
  briefing,
}: {
  lab: Lab
  briefing?: { title: string; story: string; id: number }
  stopWatch: () => void
  run: (cmd: string) => void
  input: RefObject<HTMLTextAreaElement>
  size: number
  guide: () => void
  banner: boolean
}) {
  const c = lab.cluster
  const host = c.active
  const m = c.machines.find((m) => m.name === host)!
  const watching = lab.watch?.host === host
  const cleared = Object.hasOwn(lab.cleared, host) ? lab.cleared[host] : 0
  const entries = lab.entries.slice(cleared).filter((e) => e.host === host)
  const [text, set] = useState('')
  const [hints, suggest] = useState<string[]>([])
  const scratch = useRef('')
  const pos = useRef(0)
  const screen = useRef<HTMLDivElement>(null)
  const scroll = () => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }
  useLayoutEffect(() => {
    if (matchMedia('(pointer:fine)').matches) input.current?.focus({ preventScroll: true })
    scroll()
  }, [host, lab.entries.length, lab.entries.at(-1)?.time])
  useLayoutEffect(() => {
    const el = input.current!
    el.style.height = '1px'
    el.style.height = el.scrollHeight + 'px'
    scroll()
  }, [text, hints, size])
  function write(s: string) {
    set(s)
    suggest([])
  }
  function key(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      run(text.trim())
      write('')
      pos.current = 0
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const previous = lab.entries.filter((t) => t.host === host && t.cmd)
      if (pos.current === 0) scratch.current = text
      pos.current = Math.min(previous.length, Math.max(0, pos.current + (e.key === 'ArrowUp' ? 1 : -1)))
      write(pos.current === 0 ? scratch.current : previous.at(-pos.current)!.cmd)
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      const list = completions(text, c)
      if (list.length === 1) write(text.replace(/\S*$/, list[0] + ' '))
      else suggest(list)
    } else if (e.ctrlKey && e.key === 'l') {
      e.preventDefault()
      run('clear')
    } else if (e.ctrlKey && e.key === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault()
      write('')
      pos.current = 0
      if (watching) stopWatch()
    } else if (e.key === 'Escape') suggest([])
  }
  const show = banner && !Object.hasOwn(lab.cleared, host) && host === c.machines[0].name
  return (
    <div
      className="terminal"
      ref={screen}
      style={{ fontSize: size }}
      onClick={(e) => {
        if (!window.getSelection()?.toString() && !(e.target as Element).closest('button'))
          input.current?.focus()
      }}
    >
      {briefing && host === c.machines[0].name && !Object.hasOwn(lab.cleared, host) && (
        <div className="order">
          <span className="eyebrow">CHAPTER 01 / MISSION {String(briefing.id).padStart(2, '0')}</span>
          <strong>{briefing.title}</strong>
          <p>{briefing.story}</p>
        </div>
      )}
      {show && (
        <>
          <Banner />
          <div className="welcome">
            输入 <button onClick={() => run('help')}>help</button> 查看可用命令，或打开{' '}
            <button onClick={guide}>
              实验手册 <ArrowUpRight size={14} />
            </button>{' '}
            开始练习。
          </div>
        </>
      )}
      {!show && !cleared && (
        <div className="welcome">
          Ubuntu 22.04 LTS · {m.ip} · {m.cpu} CPU / {m.ram} GiB RAM · 输入{' '}
          <button onClick={() => run('help')}>help</button> 查看命令
        </div>
      )}
      <div aria-live="polite">
        {entries.map((e, i) => (
          <Output key={i} entry={e} />
        ))}
      </div>
      {watching && (
        <div className="watch">
          <Activity /> 动态观察中 · 下一条命令将结束观察 <button onClick={stopWatch}>停止 (Ctrl + C)</button>
        </div>
      )}
      {hints.length > 0 && (
        <div className="completions">
          {hints.map((v) => (
            <button
              key={v}
              onClick={() => {
                write(text.replace(/\S*$/, v + ' '))
                input.current?.focus()
              }}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      <div className="input-row">
        <Prompt host={host} cwd={m.cwd} />
        <div className="input-wrap">
          <textarea
            rows={1}
            ref={input}
            value={text}
            aria-label="终端命令"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={4096}
            onKeyDown={key}
            onChange={(e) => {
              write(e.target.value)
              pos.current = 0
            }}
          />
          {!text && <span className="block-cursor" />}
        </div>
      </div>
    </div>
  )
}

export function localTime(n: number) {
  return new Date(n).toTimeString().slice(0, 8)
}
function sourceColor(source: string) {
  if (['Scheduler', 'CNI'].includes(source)) return 'violet'
  if (['Kubelet', 'kubeadm'].includes(source)) return 'green'
  if (source === 'ReplicaSet' || source === 'Deployment') return 'peach'
  return 'blue'
}
export function Timeline({ lab, run }: { lab: Lab; run: (cmd: string, host?: string) => void }) {
  const [history, setHistory] = useState(false)
  const [collapsed, toggle] = useState(false)
  const [filter, setFilter] = useState('')
  const [menu, show] = useState(false)
  // Fold simultaneous lifecycle messages so bursts do not bury the cause.
  const events = lab.cluster.events
    .slice()
    .reverse()
    .reduce<{ time: number; source: string; message: string; count: number }[]>((rows, item) => {
      const prev = rows.at(-1)
      if (
        prev &&
        prev.time === item.time &&
        prev.source === item.source &&
        ['Scheduler', 'ReplicaSet', 'Kubelet'].includes(item.source)
      ) {
        prev.count++
      } else rows.push({ ...item, count: 1 })
      return rows
    }, [])
  const sources = [...new Set(events.map((e) => e.source))]
  const stream = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (stream.current) stream.current.scrollTop = 0
  }, [events[0]?.time, history, lab.entries.at(-1)?.time])
  return (
    <section className={'timeline' + (collapsed ? ' folded' : '')}>
      <div className="timeline-bar">
        <button
          className={'time-tab' + (!history ? ' selected' : '')}
          onClick={() => {
            setHistory(false)
            toggle(false)
          }}
        >
          <Activity />
          集群事件
        </button>
        <button
          className={'time-tab' + (history ? ' selected' : '')}
          onClick={() => {
            setHistory(true)
            toggle(false)
            show(false)
          }}
        >
          <History />
          命令历史
        </button>
        <div className="spacer" />
        {!history && !collapsed && (
          <div
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) show(false)
            }}
          >
            <button
              className={'icon' + (filter ? ' green' : '')}
              title="筛选事件"
              onClick={() => show(!menu)}
            >
              <ListFilter />
            </button>
            {menu && (
              <div className="popover above">
                {['', ...sources].map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setFilter(s)
                      show(false)
                    }}
                  >
                    {s || '全部来源'}
                    {s === filter && <Check />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button
          className="icon"
          title={collapsed ? '展开面板' : '收起面板'}
          onClick={() => toggle(!collapsed)}
        >
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </button>
      </div>
      {!collapsed && (
        <div className="event-scroll" ref={stream}>
          {history ? (
            lab.entries.length === 0 ? (
              <div className="empty">执行命令后可在这里查看和再次运行。</div>
            ) : (
              lab.entries
                .slice()
                .reverse()
                .map((e, i) => (
                  <button
                    key={i}
                    className="event-row past"
                    title={'在 ' + e.host + ' 再次执行 ' + e.cmd}
                    onClick={() => run(e.cmd, e.host)}
                  >
                    <time>{localTime(lab.startTime + e.time)}</time>
                    <span className="green source">{e.host}</span>
                    <span className="detail">{e.cmd}</span>
                    <ArrowUpRight size={14} />
                  </button>
                ))
            )
          ) : (
            events
              .filter((e) => !filter || e.source === filter)
              .map((e, i) => (
                <div key={i} className="event-row">
                  <time>{localTime(lab.startTime + e.time)}</time>
                  <span className={'source ' + sourceColor(e.source)}>{e.source}</span>
                  <span className="detail">
                    {e.message}
                    {e.count > 1 && (
                      <small className="repeats" title="同一时刻的事件总数，可在 kubectl get events 查看全部">
                        共 {e.count} 条
                      </small>
                    )}
                  </span>
                </div>
              ))
          )}
        </div>
      )}
    </section>
  )
}
