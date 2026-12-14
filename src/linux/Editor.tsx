import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, Save, X } from 'lucide-react'
import type { Edit } from './state'

export function Editor({
  file,
  save,
  close,
}: {
  file: Edit
  save: (edit: Edit) => string | undefined
  close: () => void
}) {
  const nano = file.program === 'nano'
  const [text, update] = useState(file.content)
  const [saved, remember] = useState(file.content)
  const [insert, mode] = useState(nano)
  const [command, set] = useState('')
  const [status, notify] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const dirty = saved !== text
  useLayoutEffect(() => input.current?.focus(), [])
  function write(quit: boolean) {
    const content = text && !text.endsWith('\n') ? text + '\n' : text
    const error = save({ ...file, content })
    if (error) {
      notify(error)
      return
    }
    remember(text)
    notify('已写入')
    if (quit) close()
    else input.current?.focus()
  }
  function key(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return
    const k = e.key
    if (e.ctrlKey && (k === 's' || (nano && k === 'o'))) {
      e.preventDefault()
      write(false)
      return
    }
    if (nano) {
      if (e.ctrlKey && k === 'x') {
        e.preventDefault()
        if (!dirty) close()
        else notify('有未保存的修改，请选择保存或放弃。')
      }
      return
    }
    if (k === 'Escape') {
      e.preventDefault()
      mode(false)
      set('')
      notify('')
      return
    }
    if (insert || e.ctrlKey || e.metaKey) return
    if (
      !command &&
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'End',
        'Home',
        'PageUp',
        'PageDown',
        'Tab',
      ].includes(k)
    )
      return
    e.preventDefault()
    if (command) {
      if (k === 'Enter') {
        set('')
        if ([':wq', ':x', ':w'].includes(command)) write(command !== ':w')
        else if (command === ':q!' || (command === ':q' && !dirty)) close()
        else notify(command === ':q' ? '有未保存的修改。用 :wq 保存或 :q! 放弃。' : '支持 :w、:q、:wq 和 :q!')
      } else if (k === 'Backspace') set(command.slice(0, -1))
      else if (k.length === 1 && command.length < 24) set(command + k)
    } else if (k === ':') {
      set(':')
      notify('')
    } else if (k === 'i' || k === 'a') {
      mode(true)
      notify('')
    }
  }
  return (
    <div className="lx-editor">
      <div>
        <strong>{file.program}</strong>
        <code>
          {file.path}
          {dirty ? ' [+]' : ''}
        </code>
      </div>
      <textarea
        ref={input}
        aria-label="编辑文件"
        value={text}
        onChange={(e) => {
          update(e.target.value)
          notify('')
        }}
        onKeyDown={key}
        readOnly={!insert}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
      />
      <div className="lx-editor-status">
        {command ||
          status ||
          (nano
            ? 'Ctrl + O 保存 · Ctrl + X 退出'
            : insert
              ? '-- INSERT --   Esc 返回普通模式'
              : 'i 插入 · :wq 保存并退出 · :q! 放弃')}
      </div>
      <div className="lx-editor-buttons">
        {!nano && (
          <button
            onClick={() => {
              mode(!insert)
              set('')
              input.current?.focus()
            }}
          >
            {insert ? '普通模式' : '插入模式'}
          </button>
        )}
        <span className="spacer" />
        <button onClick={close}>
          <X />
          {dirty ? '放弃修改' : '退出'}
        </button>
        <button onClick={() => write(false)}>
          <Save />
          保存
        </button>
        <button className="green" onClick={() => write(true)}>
          <Check />
          保存并退出
        </button>
      </div>
    </div>
  )
}
