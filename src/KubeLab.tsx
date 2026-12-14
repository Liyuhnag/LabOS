import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LabHome } from './shared/LabHome'
import {
  BookOpen,
  Gamepad2,
  Flag,
  ArrowLeft,
  Box,
  Boxes,
  Check,
  ChevronDown,
  Clock3,
  CloudCheck,
  Eraser,
  Focus,
  Keyboard,
  Layers3,
  Maximize,
  Menu,
  Minimize,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Server,
  Settings as Gear,
  SquareTerminal,
  Terminal as Term,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import { isReady } from './model'
import { useLabs } from './store'
import { Guide } from './Guide'
import { Topology } from './Topology'
import { Add, Create, Dialog, Settings, Shortcuts } from './Dialogs'
import { KubeMark } from './Mark'
import { Terminal, Timeline, localTime } from './Terminal'
import './style.css'
import { useCampaign, type ChallengeState } from './useCampaign'
import { ChallengeMap, num } from './ChallengeMap'
import { MissionPanel, OutcomeDialog, AttemptClock } from './MissionPanel'
import { missions } from './missions'
import type { Request } from './simulator.worker'
import './challenges.css'

function MenuButton({
  id,
  active,
  set,
  children,
  content,
  label,
  title,
}: {
  id: string
  active: string
  set: (s: string) => void
  children: ReactNode
  content: ReactNode
  label: string
  title: string
}) {
  const open = active === id
  return (
    <div
      className={'relative ' + id}
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget)) set('')
      }}
    >
      <button className={label} title={title} aria-expanded={open} onClick={() => set(open ? '' : id)}>
        {children}
      </button>
      {open && (
        <div className="popover" onClick={() => set('')}>
          {content}
        </div>
      )}
    </div>
  )
}

function Clock({ base, speed }: { base: number; speed: number }) {
  const [elapsed, set] = useState(0)
  useEffect(() => {
    set(0)
    if (!speed) return
    const start = performance.now()
    const t = setInterval(() => set(performance.now() - start), 1000)
    return () => clearInterval(t)
  }, [base, speed])
  return (
    <span>
      <Clock3 />
      {localTime(base + elapsed * speed)}
    </span>
  )
}

const titles = {
  retry: '重新挑战',
  create: '新建集群',
  add: '添加服务器',
  settings: '设置',
  keys: '键盘快捷键',
  reset: '重置当前集群',
  remove: '删除集群',
}
type Modal = keyof typeof titles
function preference(name: string, value?: string) {
  try {
    const key = 'kubelab.' + name
    if (value !== undefined) localStorage.setItem(key, value)
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
type View = 'terminal' | 'topo' | 'guide'
export function KubeLab() {
  const sandbox = useLabs()
  const game = useCampaign()
  const [firstView, chooseView] = useState<View>('terminal')
  if (game.map)
    return (
      <ChallengeMap
        game={game}
        leave={(view) => {
          chooseView(view)
          game.free()
        }}
      />
    )
  return <Workspace key={game.attempt?.started ?? 'free'} sandbox={sandbox} game={game} view={firstView} />
}

function Workspace({
  sandbox,
  game,
  view,
}: {
  sandbox: ReturnType<typeof useLabs>
  game: ChallengeState
  view: View
}) {
  const a = game.attempt
  const { names, load, remove } = sandbox
  const status = a ? game.status : sandbox.status
  const snapshot = a?.lab ?? sandbox.lab
  // Render the new terminal synchronously. Otherwise a fast paste can land
  // in the old textarea before the worker acknowledges the node switch.
  const [pendingHost, setPendingHost] = useState<string>()
  const lab =
    pendingHost && snapshot && snapshot.cluster.machines.some((m) => m.name === pendingHost)
      ? { ...snapshot, cluster: { ...snapshot.cluster, active: pendingHost } }
      : snapshot
  useEffect(() => {
    if (pendingHost === snapshot?.cluster.active) setPendingHost(undefined)
  }, [snapshot?.cluster.active, pendingHost])
  const allowAdd = !a || (a.id === 2 && a.lab.cluster.machines.length < 5)
  function send(action: Request) {
    if (!a) sandbox.send(action)
    else if (action.type !== 'load' && action.type !== 'new') game.send(action)
  }
  const [modal, open] = useState<Modal>()
  const [resetKey, restart] = useState(0)
  const [target, toRemove] = useState('')
  const [menu, setMenu] = useState('')
  const [guide, showGuide] = useState(a ? true : view === 'guide')
  const [topo, showTopo] = useState(!a && view === 'topo')
  const [mobile, showSide] = useState(false)
  const [expanded, expand] = useState(false)
  const [size, resize] = useState(() => Number(preference('fontSize')) || 15)
  const [banner, setBanner] = useState(() => preference('banner') !== 'no')
  const input = useRef<HTMLTextAreaElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const c = lab?.cluster
  const focus = () =>
    requestAnimationFrame(() => {
      if (matchMedia('(pointer:fine)').matches) input.current?.focus()
    })
  useEffect(() => {
    const el = strip.current?.querySelector('.active')
    el?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [c?.active, topo])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal) return
      if (e.key === 'Escape') {
        if (menu) setMenu('')
        else if (mobile) showSide(false)
        else if (expanded) expand(false)
        else showGuide(false)
      }
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault()
        showTopo(false)
        focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [menu, modal, mobile, expanded])
  if (!lab || !c)
    return (
      <div className="loading">
        <img src="./logo.svg" />
        {status}
      </div>
    )
  const control = c.machines.find((m) => m.role === 'control-plane')
  const active = c.machines.find((m) => m.name === c.active)!
  const trigger = (m: Modal) => {
    setMenu('')
    showSide(false)
    if (a && (m === 'create' || m === 'remove' || m === 'reset' || (m === 'add' && !allowAdd))) return
    open(m)
  }
  const close = () => {
    open(undefined)
    focus()
  }
  function connect(host: string) {
    setPendingHost(host)
    send({ type: 'switch', host })
    showTopo(false)
    showSide(false)
    focus()
  }
  function run(cmd: string, host?: string) {
    setPendingHost(undefined)
    send({ type: 'command', cmd, host: host ?? pendingHost })
    showTopo(false)
    showSide(false)
    if (window.innerWidth < 970) showGuide(false)
    focus()
  }
  function selectLab(name: string, demo?: boolean, count = 3) {
    if (demo === undefined) load(name)
    else {
      restart((k) => k + 1)
      send({ type: 'new', name, demo, count })
    }
    showGuide(demo === false)
    showSide(false)
    showTopo(false)
    expand(false)
    close()
  }
  const menuProps = { active: menu, set: setMenu }
  const guideToggle = () => {
    showGuide(!guide)
    showTopo(false)
    expand(false)
    showSide(false)
  }
  const resources = [
    { icon: Box, label: 'Pods', count: c.pods.length },
    { icon: Boxes, label: 'Deployments', count: c.deployments.length },
    { icon: Waypoints, label: 'Services', count: c.services.length },
    { icon: Layers3, label: 'Namespaces', count: control ? c.namespaces.length : 0 },
  ]
  return (
    <div
      className={
        'app' +
        (a ? ' on-mission' : '') +
        (expanded ? ' expanded' : '') +
        (mobile ? ' with-side' : '') +
        (guide ? ' with-guide' : '')
      }
    >
      <header>
        <button
          className="icon mobile"
          title="集群菜单"
          onClick={() => {
            showSide(!mobile)
            showGuide(false)
          }}
        >
          <Menu />
        </button>
        <LabHome lab="KubeLab" />
        <nav>
          <button
            className={!topo ? 'selected' : ''}
            title="终端工作台"
            onClick={() => {
              showTopo(false)
              showGuide(false)
              focus()
            }}
          >
            <SquareTerminal />
            <span>终端工作台</span>
          </button>
          <button
            className={topo ? 'selected' : ''}
            title="集群拓扑"
            onClick={() => {
              showTopo(true)
              showGuide(false)
            }}
          >
            <Network />
            <span>集群拓扑</span>
          </button>
          <button className={guide ? 'green' : ''} title={a ? '任务目标' : '实验手册'} onClick={guideToggle}>
            {a ? <Flag /> : <BookOpen />}
            <span>{a ? '任务目标' : '实验手册'}</span>
          </button>
          <button title={a ? '关卡地图' : '关卡挑战'} onClick={() => game.openMap()}>
            <Gamepad2 />
            <span>{a ? '关卡地图' : '关卡挑战'}</span>
          </button>
        </nav>
        <div className="spacer" />
        {a && <AttemptClock key={a.started} attempt={a} />}
        {!a && (
          <div className={'running' + (lab.paused ? ' warning' : '')}>
            <i className={'dot' + (lab.paused ? ' wait' : '')} />
            {lab.paused ? '模拟已暂停' : '模拟运行中'}
          </div>
        )}
        {a?.mode !== 'exam' && (
          <div className="playback">
            <button
              className="icon"
              title={lab.paused ? '继续模拟' : '暂停模拟时钟'}
              onClick={() => send({ type: 'pause' })}
            >
              {lab.paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
            </button>
            <MenuButton
              id="speed"
              {...menuProps}
              label="speed-trigger"
              title="模拟速度"
              content={[1, 2, 5, 10].map((value) => (
                <button key={value} onClick={() => send({ type: 'speed', value })}>
                  {value}× {lab.speed === value && <Check />}
                </button>
              ))}
            >
              {lab.speed}× <ChevronDown />
            </MenuButton>
          </div>
        )}
        <div className="divider" />
        <button
          className="icon reset"
          title={a ? '重试本关' : '重置当前集群'}
          onClick={() => trigger(a ? 'retry' : 'reset')}
        >
          <RotateCcw />
        </button>
        <button className="icon" title="设置" onClick={() => trigger('settings')}>
          <Gear />
        </button>
      </header>
      <div className="workspace">
        {mobile && <button className="scrim" aria-label="关闭菜单" onClick={() => showSide(false)} />}
        <aside className="sidebar">
          {a ? (
            <div className="side-top run-marker">
              <button onClick={() => game.openMap()}>
                <ArrowLeft />
                关卡地图
              </button>
              <button className="run-badge" onClick={guideToggle}>
                <span className="eyebrow">MISSION {num(a.id)}</span>
                {missions[a.id - 1].title}
              </button>
            </div>
          ) : (
            <div className="side-top">
              <div className="section-title">当前集群</div>
              <MenuButton
                id="clusters"
                {...menuProps}
                label="cluster-switch"
                title="切换集群"
                content={
                  <>
                    {names.map((name) => (
                      <div key={name}>
                        <button onClick={() => selectLab(name)}>
                          <span>{name}</span>
                          {name === c.name && <Check className="green" />}
                        </button>
                        {name !== c.name && (
                          <button
                            className="icon"
                            title={'删除 ' + name}
                            onClick={() => {
                              toRemove(name)
                              trigger('remove')
                            }}
                          >
                            <Trash2 />
                          </button>
                        )}
                      </div>
                    ))}
                    <button onClick={() => trigger('create')}>
                      <Plus />
                      新建集群
                    </button>
                  </>
                }
              >
                <KubeMark />
                <b>{c.name}</b>
                <ChevronDown />
              </MenuButton>
            </div>
          )}
          <div className="side-scroll">
            <div className="section-title">
              节点列表 <span>{c.machines.length}</span>
              <div className="spacer" />
              {allowAdd && (
                <button className="icon" title="添加服务器" onClick={() => trigger('add')}>
                  <Plus />
                </button>
              )}
            </div>
            {c.machines.map((m) => (
              <button
                key={m.name}
                className={'machine' + (m.name === c.active && !topo ? ' current' : '')}
                onClick={() => connect(m.name)}
                title={
                  m.name +
                  ' · ' +
                  (m.role ?? '未加入') +
                  ' · ' +
                  m.cpu +
                  'C / ' +
                  m.ram +
                  ' GiB / ' +
                  m.disk +
                  ' GB'
                }
              >
                <Server />
                <span>
                  <b>{m.name}</b>
                  <small>{m.ip}</small>
                </span>
                <i
                  title={!m.role ? '未加入' : isReady(c, m) ? 'Ready' : 'NotReady'}
                  className={'dot' + (!m.role ? ' off' : isReady(c, m) ? '' : ' wait')}
                />
              </button>
            ))}
            <div className="line" />
            <div className="section-title">集群资源</div>
            {resources.map(({ icon: Icon, label, count }) => (
              <button
                className="resource"
                key={label}
                title={'在终端查看 ' + label}
                onClick={() =>
                  run(
                    'kubectl get ' + label.toLowerCase() + (label === 'Namespaces' ? '' : ' -A'),
                    control?.name,
                  )
                }
              >
                <Icon />
                {label}
                <span>{count}</span>
              </button>
            ))}
          </div>
          <div className="side-bottom">
            {a ? (
              <button className="create-btn" onClick={game.free}>
                <ArrowLeft />
                返回自由练习
              </button>
            ) : (
              <button className="create-btn" onClick={() => trigger('create')}>
                <Plus />
                新建集群
              </button>
            )}
          </div>
        </aside>
        <main>
          {topo ? (
            <Topology
              c={c}
              connect={connect}
              inspect={(cmd) => run(cmd, control?.name)}
              add={allowAdd ? () => trigger('add') : undefined}
            />
          ) : (
            <>
              <div className="tabs">
                <div className="tab-strip" ref={strip}>
                  {lab.tabs.map((t) => (
                    <div className={'tab' + (c.active === t ? ' active' : '')} key={t}>
                      <button onClick={() => connect(t)}>
                        <Term />
                        {t}
                      </button>
                      <button
                        disabled={lab.tabs.length === 1}
                        className="tab-close"
                        title={'关闭 ' + t}
                        onClick={() => send({ type: 'close', host: t })}
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
                <MenuButton
                  id="sessions"
                  {...menuProps}
                  label="icon"
                  title="打开终端"
                  content={
                    <>
                      {c.machines.map((m) => (
                        <button key={m.name} onClick={() => connect(m.name)}>
                          <Term />
                          {m.name}
                          {c.active === m.name && <Check />}
                        </button>
                      ))}
                      {allowAdd && (
                        <button onClick={() => trigger('add')}>
                          <Plus />
                          添加服务器
                        </button>
                      )}
                    </>
                  }
                >
                  <Plus />
                </MenuButton>
                <div className="spacer" />
                <button className="icon" title="清屏" onClick={() => run('clear')}>
                  <Eraser />
                </button>
                <button
                  className="icon"
                  title={expanded ? '退出专注模式' : '专注模式'}
                  onClick={() => {
                    expand(!expanded)
                    focus()
                  }}
                >
                  {expanded ? <Minimize /> : <Maximize />}
                </button>
              </div>
              <Terminal
                key={resetKey + '/' + c.name + '/' + c.active}
                input={input}
                stopWatch={() => send({ type: 'stop-watch' })}
                size={size}
                run={run}
                lab={lab}
                briefing={a && banner ? missions[a.id - 1] : undefined}
                banner={banner && !a}
                guide={guideToggle}
              />
            </>
          )}
          {!expanded && <Timeline key={resetKey + '/' + c.name} lab={lab} run={run} />}
        </main>
        {guide &&
          !expanded &&
          (a ? (
            <MissionPanel
              game={game}
              run={run}
              close={() => showGuide(false)}
              add={() => trigger('add')}
              retry={() => trigger('retry')}
            />
          ) : (
            <Guide
              key={resetKey + '/' + c.name + '/' + c.machines.length}
              lab={lab}
              run={run}
              close={() => showGuide(false)}
              add={() => trigger('add')}
              create={() => trigger('create')}
            />
          ))}
      </div>
      <footer>
        <span className="link-status">
          <Term />
          {active.name} <span className="muted">·</span> {active.ip}
        </span>
        <span className="foot-ns">
          <Focus />
          {c.namespace}
        </span>
        <span className="foot-version">Kubernetes v1.30.2</span>
        <div className="spacer" />
        <span className="save">
          <CloudCheck />
          {status}
        </span>
        <button onClick={() => trigger('keys')}>
          <Keyboard />
          快捷键
        </button>
        <Clock base={lab.startTime + c.now} speed={lab.paused ? 0 : lab.speed} />
      </footer>
      {a?.outcome && <OutcomeDialog game={game} />}
      {modal && !a?.outcome && (
        <Dialog title={titles[modal]} close={close}>
          {modal === 'retry' && a && (
            <>
              <p>本次挑战的操作和提示记录将清空，已获得的经验、星级和其他集群会保留。</p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  取消
                </button>
                <button className="danger" onClick={() => game.start(a.id, a.mode)}>
                  确认重试
                </button>
              </div>
            </>
          )}
          {modal === 'create' && <Create close={close} names={names} create={selectLab} />}
          {modal === 'add' && (
            <Add
              c={c}
              close={close}
              add={(machine) => {
                send({ type: 'add', machine })
                showGuide(true)
                showTopo(false)
                close()
              }}
            />
          )}
          {modal === 'settings' && (
            <Settings
              size={size}
              banner={banner}
              save={(n, b) => {
                resize(n)
                setBanner(b)
                preference('fontSize', String(n))
                preference('banner', b ? 'yes' : 'no')
              }}
            />
          )}
          {modal === 'keys' && <Shortcuts />}
          {(modal === 'reset' || modal === 'remove') && (
            <>
              <p>
                确定{modal === 'reset' ? '重置 ' + c.name + ' 至初始模板' : '删除 ' + target}
                ？该集群的练习进度、资源和命令历史将被清除，其他集群不受影响。
              </p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  取消
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (modal === 'remove') remove(target)
                    else selectLab(c.name, lab.demo, lab.initialCount ?? 3)
                    close()
                  }}
                >
                  确认{modal === 'reset' ? '重置' : '删除'}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
