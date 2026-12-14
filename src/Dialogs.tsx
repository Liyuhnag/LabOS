import { useState } from 'react'
import { Minus, Plus, Server, Boxes } from 'lucide-react'
import { machine } from './session'
import type { Cluster, Machine } from './model'

export { Dialog } from './shared/Dialog'
function Counter({ n, set, min, max }: { n: number; set: (n: number) => void; min: number; max: number }) {
  return (
    <div className="counter">
      <button type="button" className="icon" title="减少" onClick={() => set(n - 1)} disabled={n <= min}>
        <Minus />
      </button>
      {n}
      <button type="button" className="icon" title="增加" disabled={n >= max} onClick={() => set(n + 1)}>
        <Plus />
      </button>
    </div>
  )
}
const validName = (s: string) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(s)
export function Create({
  close,
  names,
  create,
}: {
  close: () => void
  names: string[]
  create: (name: string, demo: boolean, count: number) => void
}) {
  let n = 1
  while (names.includes('cluster-' + n)) n++
  const [name, setName] = useState('cluster-' + n)
  const [demo, setDemo] = useState(false)
  const [count, setCount] = useState(3)
  const err = names.includes(name)
    ? '集群名称已存在'
    : !validName(name)
      ? '请输入小写字母或数字，可用短横线连接。'
      : ''
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!err) create(name, demo, demo ? 3 : count)
      }}
    >
      <label>
        集群名称
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          onFocus={(e) => e.target.select()}
          autoFocus
        />
      </label>
      {err && <p className="error">{err}</p>}
      <label>初始环境</label>
      <div className="templates">
        {['空白环境', '示例集群'].map((title, i) => (
          <button key={i} type="button" className={demo === !!i ? 'chosen' : ''} onClick={() => setDemo(!!i)}>
            {i ? <Boxes /> : <Server />}
            {title}
          </button>
        ))}
      </div>
      <p>
        {demo
          ? '一个控制平面、两个工作节点和示例应用 web，打开即可练习 kubectl。'
          : '从 Ubuntu 22.04 开始，跟随实验手册安装组件、初始化控制平面并添加工作节点。'}
      </p>
      {!demo && (
        <div className="dialog-row">
          虚拟服务器数量
          <Counter n={count} set={setCount} min={1} max={10} />
        </div>
      )}
      <div className="actions">
        <button className="secondary" type="button" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={!!err}>
          创建集群
        </button>
      </div>
    </form>
  )
}

export function Add({ c, add, close }: { c: Cluster; add: (m: Machine) => void; close: () => void }) {
  const [m, set] = useState(() => {
    const m = machine(c.machines.length)
    let id = c.machines.length
    while (c.machines.some((n) => n.ip === m.ip || n.name === m.name)) {
      id++
      m.ip = '192.168.' + (1 + Math.floor(id / 240)) + '.' + (10 + (id % 240))
      m.name = 'worker-' + String(id).padStart(2, '0')
    }
    return m
  })
  const err = !validName(m.name)
    ? '主机名仅支持小写字母和数字，可用短横线连接。'
    : !/^(\d{1,3}\.){3}\d{1,3}$/.test(m.ip) || m.ip.split('.').some((v) => +v > 255 || v !== String(+v))
      ? '请输入有效的 IPv4 地址。'
      : c.machines.some((a) => a.ip === m.ip || a.name === m.name)
        ? '主机名或 IP 已被占用。'
        : ''
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!err) add(m)
      }}
    >
      <p>添加一台独立的 Ubuntu 22.04 虚拟服务器。创建后请安装组件，再加入集群。</p>
      <label>
        主机名
        <input
          value={m.name}
          onChange={(e) => set({ ...m, name: e.target.value })}
          maxLength={24}
          autoFocus
        />
      </label>
      <label>
        IPv4 地址
        <input value={m.ip} maxLength={15} onChange={(e) => set({ ...m, ip: e.target.value })} />
      </label>
      {err && <p className="error">{err}</p>}
      <div className="specs">
        {(['cpu', 'ram', 'disk'] as const).map((key, i) => (
          <label key={key}>
            {['CPU', '内存', '磁盘'][i]}
            <select value={m[key]} onChange={(e) => set({ ...m, [key]: Number(e.target.value) })}>
              {[
                [2, 4, 8, 16, 32],
                [2, 4, 8, 16, 32, 64],
                [20, 50, 100, 200, 500],
              ][i].map((n) => (
                <option key={n} value={n}>
                  {n} {['核', 'GiB', 'GB'][i]}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={!!err}>
          创建服务器
        </button>
      </div>
    </form>
  )
}
export function Settings({
  size,
  banner,
  save,
}: {
  size: number
  banner: boolean
  save: (n: number, b: boolean) => void
}) {
  return (
    <>
      <div className="dialog-row">
        终端字号 (px)
        <Counter min={12} max={21} n={size} set={(n) => save(n, banner)} />
      </div>
      <div className="dialog-row">
        展示终端欢迎图
        <button
          role="switch"
          aria-label="展示终端欢迎图"
          aria-checked={banner}
          className="toggle"
          onClick={() => save(size, !banner)}
        >
          <i />
        </button>
      </div>
      <p>模拟数据保存在当前浏览器中。所有命令只作用于虚拟环境，不会执行本机命令或连接外部服务。</p>
    </>
  )
}
export function Shortcuts() {
  return (
    <>
      {[
        ['命令补全', 'Tab'],
        ['历史命令', '↑ / ↓'],
        ['清空输入或结束观察', 'Ctrl + C'],
        ['清屏', 'Ctrl + L'],
        ['聚焦终端', 'Ctrl + `'],
        ['关闭面板或退出专注模式', 'Esc'],
      ].map(([s, k]) => (
        <div className="dialog-row" key={k}>
          {s}
          <kbd>{k}</kbd>
        </div>
      ))}
    </>
  )
}
