import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Eraser,
  Keyboard,
  RotateCcw,
  SquareTerminal,
  X,
} from 'lucide-react'
import { Dialog } from '../shared/Dialog'
import { complete, type ShellResult } from './shell'
import { Editor } from './Editor'
import { type Sandbox, type Stage, type Edit } from './state'

export type InputHandle = { fill: (example: string) => void }
type Props = {
  env: Sandbox
  stage: Stage
  title: string
  free: boolean
  finished: boolean
  enter: (line: string, edit?: Edit) => ShellResult | undefined
  reset: () => void
}

function Prompt({ cwd }: { cwd: string }) {
  return (
    <span className="prompt">
      <b>student@linuxlab</b>:<span>{cwd.replace(/^\/home\/student(?=\/|$)/, '~')}</span>${' '}
    </span>
  )
}

function Pager({ result, quit }: { result: ShellResult; quit: () => void }) {
  const ref = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), [])
  function move(step: number) {
    const el = ref.current!
    el.scrollTop += step * Math.max(el.clientHeight - 26, 26)
  }
  return (
    <div
      className="lx-pager"
      onKeyDown={(e) => {
        if (e.key === 'q' || e.key === 'Escape') {
          e.preventDefault()
          quit()
        }
        if (e.key === ' ' || e.key === 'PageDown') {
          e.preventDefault()
          move(1)
        }
        if (e.key === 'PageUp') {
          e.preventDefault()
          move(-1)
        }
      }}
    >
      <pre ref={ref} tabIndex={0}>
        {result.output}
      </pre>
      <div>
        <code>{result.page}</code>
        <span>空格翻页 · q 退出</span>
        <div className="spacer" />
        <button className="icon" title="上一页" onClick={() => move(-1)}>
          <ArrowUp />
        </button>
        <button className="icon" title="下一页" onClick={() => move(1)}>
          <ArrowDown />
        </button>
        <button className="icon" title="退出阅读" onClick={quit}>
          <X />
        </button>
      </div>
    </div>
  )
}

export const Console = forwardRef<InputHandle, Props>(function Console(
  { env, stage, free, title, finished, enter, reset },
  ref,
) {
  const input = useRef<HTMLTextAreaElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [line, set] = useState('')
  const [focused, focus] = useState(false)
  const [choices, suggest] = useState<string[]>([])
  const [editor, open] = useState<Edit>()
  const [pager, read] = useState<ShellResult>()
  const [shortcuts, toggle] = useState(false)
  const history = useRef({ index: 0, draft: '' })
  const { fs, log } = env
  const incident = stage === 'incident'
  useLayoutEffect(() => {
    if (!editor && !pager && matchMedia('(pointer:fine)').matches)
      input.current?.focus({ preventScroll: true })
  }, [editor, pager, stage])
  useLayoutEffect(() => {
    if (input.current) {
      input.current.style.height = 'auto'
      input.current.style.height = input.current.scrollHeight + 'px'
    }
    if (body.current) body.current.scrollTop = body.current.scrollHeight
  }, [line, log, choices, pager])
  function edit(value: string) {
    set(value)
    suggest([])
    history.current.index = 0
  }
  function fill(example: string) {
    if (editor) return
    read(undefined)
    edit(example)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(example.length, example.length)
    })
  }
  useImperativeHandle(ref, () => ({ fill }))
  function submit() {
    const command = line.trim()
    edit('')
    if (!command) return
    const result = enter(command)
    if (result?.editor) open(result.editor)
    if (result?.page) read(result)
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.ctrlKey && e.key === 'l') {
      e.preventDefault()
      enter('clear')
    } else if (
      (e.ctrlKey && e.key === 'c' && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) ||
      e.key === 'Escape'
    ) {
      e.preventDefault()
      edit('')
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      const matches = complete(fs, line)
      if (matches.length === 1) fill(matches[0])
      else suggest(matches)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const h = history.current
      if (!h.index) h.draft = line
      h.index = Math.max(0, Math.min(log.entries.length, h.index + (e.key === 'ArrowUp' ? 1 : -1)))
      suggest([])
      set(h.index ? log.entries.at(-h.index)!.line : h.draft)
    }
  }
  return (
    <div className="lx-shell">
      <div className="lx-shellbar">
        <SquareTerminal />
        <b>{free ? '自由终端' : incident ? '排障终端' : '练习终端'}</b>
        <span className="lx-host">student@linuxlab</span>
        <div className="spacer" />
        <button className="icon" title="键盘快捷键" onClick={() => toggle(true)}>
          <Keyboard />
        </button>
        <button
          className="icon"
          title="清屏"
          disabled={finished || !!pager || !!editor}
          onClick={() => {
            enter('clear')
            input.current?.focus()
          }}
        >
          <Eraser />
        </button>
        <button className="icon" title={incident ? '重新挑战' : '重置环境'} onClick={reset}>
          <RotateCcw />
        </button>
      </div>
      {editor && !finished ? (
        <Editor
          file={editor}
          close={() => open(undefined)}
          save={(file) => {
            const result = enter('', file)
            return result?.error ? result.output : undefined
          }}
        />
      ) : pager ? (
        <Pager result={pager} quit={() => read(undefined)} />
      ) : (
        <div
          ref={body}
          className="terminal"
          onClick={(e) => {
            if (!window.getSelection()?.toString() && !(e.target as HTMLElement).closest('button'))
              input.current?.focus()
          }}
        >
          {log.cleared === undefined && (
            <div className="lx-banner">
              <div>
                <strong>
                  Linux<span>Lab</span>
                </strong>
                <span>{title}</span>
              </div>
            </div>
          )}
          {log.cleared === undefined && (
            <div className="lx-greeting">
              {incident ? (
                '已连接到独立的故障环境，操作结果将自动检查。'
              ) : (
                <>
                  欢迎使用 Linux 模拟终端。输入 <code>help</code> 查看帮助。
                </>
              )}
            </div>
          )}
          <div role="log" aria-label="终端输出">
            {log.entries.slice(log.cleared).map((entry, i) => (
              <div className="entry" key={i}>
                <div className="cmd">
                  <Prompt cwd={entry.cwd} />
                  {entry.line}
                </div>
                {entry.output && <pre className={entry.error ? 'error' : ''}>{entry.output}</pre>}
              </div>
            ))}
          </div>
          {choices.length > 0 && (
            <div className="completions">
              {choices.map((item) => (
                <button key={item} onClick={() => fill(item)}>
                  {item}
                </button>
              ))}
            </div>
          )}
          {finished ? (
            <div className="lx-closed">本次挑战已结束，终端记录已保留。</div>
          ) : (
            <div className="input-row">
              <Prompt cwd={fs.cwd} />
              <div className="input-wrap">
                <textarea
                  ref={input}
                  aria-label="Linux 命令"
                  value={line}
                  onKeyDown={onKey}
                  rows={1}
                  maxLength={4096}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  onChange={(e) => edit(e.target.value)}
                  onBlur={() => focus(false)}
                  onFocus={() => focus(true)}
                />
                {!line && focused && <i className="block-cursor" />}
              </div>
              <button className="lx-send icon" title="执行命令" onClick={submit}>
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      )}
      <div className="lx-keybar">
        <span>
          <kbd>Tab</kbd> 补全
        </span>
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> 历史命令
        </span>
        <span>
          <kbd>Ctrl L</kbd> 清屏
        </span>
        <div className="spacer" />
        <span>{log.count} 条命令</span>
      </div>
      {shortcuts && (
        <Dialog title="终端快捷键" close={() => toggle(false)}>
          <div className="lx-keys">
            {[
              ['Enter', '执行命令'],
              ['Tab', '补全命令或路径'],
              ['↑ / ↓', '浏览历史命令'],
              ['Ctrl + L', '清空屏幕，保留命令历史'],
              ['Ctrl + C', '取消当前输入'],
              ['空格 / q', '翻页或退出分页阅读'],
            ].map(([key, desc]) => (
              <div key={key}>
                <kbd>{key}</kbd>
                {desc}
              </div>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  )
})
