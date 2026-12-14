import { isReady, recordEvent, type Cluster, type Machine, type Result } from './model'
import { kubectl, curl, reconcile } from './engine'
import { shell } from './machines'

export type Entry = Result & { host: string; cwd: string; cmd: string; time: number }
export type Lab = {
  cluster: Cluster
  demo: boolean
  initialCount: number
  startTime: number
  tabs: string[]
  entries: Entry[]
  cleared: Record<string, number>
  speed: number
  paused: boolean
  progress: string[]
  watch?: { args: string[]; host: string }
  replacement?: string
}
export type Action =
  | { type: 'command'; cmd: string; host?: string }
  | { type: 'switch' | 'close'; host: string }
  | { type: 'pause' | 'stop-watch' }
  | { type: 'speed'; value: number }
  | { type: 'add'; machine: Machine }

export const HELP = `KubeLab  /  命令速查

基础操作    help · clear · history · exit · ssh root@worker-01
系统信息    hostname · ip addr · nproc · free -h · df -h · uname -a
文件操作    pwd · ls · cd · cat /etc/hosts · echo
安装集群    swapoff -a
            apt install -y containerd kubelet kubeadm kubectl
            systemctl status kubelet
            kubeadm init
            kubectl apply -f calico.yaml
            kubeadm token create --print-join-command
查询资源    kubectl get nodes
            kubectl get pods -A -o wide
            kubectl get pods -w    (动态刷新，Ctrl + C 停止)
            kubectl get all
            kubectl get events
部署应用    kubectl create deployment nginx --image=nginx --replicas=2
            kubectl scale deployment nginx --replicas=3
            kubectl expose deployment nginx --port=80
            kubectl run busybox --image=busybox
            kubectl create namespace dev
排查问题    kubectl describe pod <名称>
            kubectl logs <名称>
            kubectl delete pod <名称>

按 Tab 补全，↑ ↓ 浏览历史。输入 k 可代替 kubectl。
这是浏览器中的教学模拟器，命令不会在你的电脑上运行。`

export function machine(i: number, ready = false): Machine {
  return {
    name: i ? 'worker-' + String(i).padStart(2, '0') : 'master',
    ip: '192.168.1.' + (10 + i),
    cpu: i ? 2 : 4,
    ram: i ? 4 : 8,
    disk: 50,
    swap: !ready,
    files: {},
    cwd: '/root',
    packages: ready ? ['containerd', 'kubeadm', 'kubelet', 'kubectl'] : [],
    services: ready ? { containerd: true, kubelet: true } : {},
    role: ready ? (i ? 'worker' : 'control-plane') : null,
    joinedAt: ready ? i * 60_000 : undefined,
  }
}

export function newLab(name = 'lab-cluster', demo = true, count = 3): Lab {
  const machines = Array.from({ length: count }, (_, i) => machine(i, demo))
  const c: Cluster = {
    name,
    machines,
    active: machines[0].name,
    now: 0,
    counter: 0,
    cni: demo,
    token: Array.from(crypto.getRandomValues(new Uint8Array(11)), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .replace(/^(.{6})/, '$1.'),
    namespaces: ['default', 'kube-system', 'kube-public', 'kube-node-lease'],
    namespace: 'default',
    pods: [],
    deployments: [],
    services: [],
    events: [],
  }
  if (demo) {
    recordEvent(c, 'kubeadm', '控制平面 master 初始化完成')
    for (const m of machines.slice(1)) {
      c.now = m.joinedAt!
      recordEvent(c, 'Kubelet', '节点 ' + m.name + ' 已加入集群')
    }
    c.now = Math.max(c.now, 480_000)
    kubectl(c, ['create', 'deployment', 'web', '--image=nginx', '--replicas=3'])
    c.now += 1000
    reconcile(c)
    c.now += 2000
    reconcile(c)
    c.now += 3000
    kubectl(c, ['expose', 'deployment', 'web', '--port=80'])
    c.now = Math.max(c.now, 720_000)
  } else recordEvent(c, 'System', '已创建 ' + count + ' 台 Ubuntu 服务器，等待初始化')
  const lab: Lab = {
    cluster: c,
    demo,
    initialCount: count,
    startTime: Date.now() - c.now,
    tabs: machines.map((m) => m.name),
    entries: [],
    cleared: {},
    speed: 1,
    paused: false,
    progress: [],
  }
  if (demo) run(lab, 'kubectl get nodes')
  return lab
}

function dispatch(lab: Lab, tokens: string[]): Result {
  const c = lab.cluster
  const m = c.machines.find((n) => n.name === c.active)!
  if (tokens[0] === 'sudo') tokens.shift()
  if (tokens[0] === 'k') tokens[0] = 'kubectl'
  const [cmd, ...args] = tokens
  switch (cmd) {
    case 'help':
      return { output: HELP }
    case 'history':
      return {
        output: lab.entries
          .filter((e) => e.host === m.name)
          .map((e, i) => '  ' + (i + 1) + '  ' + e.cmd)
          .join('\n'),
      }
    case 'clear':
      lab.cleared[m.name] = lab.entries.length + 1
      return { output: '' }
    case 'exit':
      if (lab.tabs.length > 1) close(lab, c.active)
      return { output: 'logout' }
    case 'curl':
      return curl(c, args)
    case 'kubectl': {
      if (!m.packages.includes(cmd))
        return { output: 'kubectl: command not found\n请先执行 apt install -y kubectl', error: true }
      if (m.role !== 'control-plane')
        return {
          output: '当前节点没有配置 kubeconfig。请在控制平面执行命令，或先使用 kubeadm init 初始化。',
          error: true,
        }
      if (args[0] === 'apply') return shell(c, tokens)!
      if (args[0] === 'get' && (args.includes('-w') || args.includes('--watch'))) {
        const query = args.filter((t) => t !== '-w' && t !== '--watch')
        const result = kubectl(c, query)
        if (!result.error) lab.watch = { host: c.active, args: query }
        return result
      }
      const before = args[0] === 'delete' ? c.pods.filter(isLessonPod) : []
      const result = kubectl(c, args)
      if (!result.error && before.some((p) => p.status === 'Running' && !c.pods.includes(p))) {
        // Credit recovery only after a newly created replacement actually starts.
        const next = c.pods.find((p) => isLessonPod(p) && !before.includes(p))
        if (next) {
          lab.replacement = next.name
          if (!lab.progress.includes('deleted')) lab.progress.push('deleted')
        }
      }
      return result
    }
    default:
      return (
        shell(c, tokens) || {
          output: (cmd ?? 'sudo') + ': command not found  ·  输入 help 查看支持的命令',
          error: true,
        }
      )
  }
}

function run(lab: Lab, cmd: string) {
  const c = lab.cluster
  const host = c.active,
    cwd = c.machines.find((m) => m.name === host)!.cwd
  const output: string[] = []
  let error = false
  const lines = cmd.split(/&&|\n/)
  if (lines.length > 1 && /(?:^|\s)(-w|--watch)(?:$|\s)/.test(cmd) && cmd.includes('get')) {
    output.push('请单独运行观察命令。')
    error = true
    lines.length = 0
  }
  for (const text of lines) {
    const tokens = text.match(/"[^"]*"|'[^']*'|>>?|[^\s>]+/g)?.map((t) => t.replace(/^(['"])(.*)\1$/, '$2'))
    if (!tokens) continue

    const result = dispatch(lab, tokens)
    if (result.output) output.push(result.output)
    if (!lab.paused && tokens[0] !== 'kubectl') reconcile(c)
    checkProgress(lab)
    if (result.error) {
      error = true
      break
    }
  }
  if (!lab.tabs.includes(c.active)) lab.tabs.push(c.active)
  lab.entries.push({ host, cmd, cwd, time: c.now, output: output.join('\n').slice(0, 120000), error })
  if (lab.entries.length > 150) {
    lab.entries.shift()
    for (const key of Object.keys(lab.cleared)) lab.cleared[key] = Math.max(0, lab.cleared[key] - 1)
  }
}

function close(lab: Lab, name: string) {
  if (lab.tabs.length === 1) return
  const pos = lab.tabs.indexOf(name)
  lab.tabs = lab.tabs.filter((t) => t !== name)
  if (lab.cluster.active === name) lab.cluster.active = lab.tabs[Math.max(0, pos - 1)]
}

function isLessonPod(p: Cluster['pods'][number]) {
  return p.namespace === 'default' && p.owner === 'nginx'
}

function checkProgress(lab: Lab) {
  const c = lab.cluster
  const d = c.deployments.find(
    (d) => d.name === 'nginx' && d.namespace === 'default' && /^nginx([:@]|$)/.test(d.image),
  )
  if (!d) return
  const mark = (item: string) => {
    if (!lab.progress.includes(item)) lab.progress.push(item)
  }
  mark('create')
  if (d.replicas === 3) mark('scale')
  const running = c.pods.filter((p) => isLessonPod(p) && p.status === 'Running')
  if (running.length === d.replicas && running.some((p) => p.name === lab.replacement)) mark('heal')
  if (
    c.services.some(
      (s) =>
        s.namespace === 'default' &&
        s.name === 'nginx' &&
        s.port === 80 &&
        s.targetPort === 80 &&
        s.selector.app === 'nginx',
    )
  )
    mark('expose')
}

export function transition(lab: Lab, action: Action) {
  const c = lab.cluster
  if (action.type === 'command' || (action.type === 'close' && action.host === lab.watch?.host))
    delete lab.watch
  switch (action.type) {
    case 'stop-watch':
      delete lab.watch
      break
    case 'switch':
    case 'command':
      if (action.host && c.machines.some((m) => m.name === action.host)) {
        c.active = action.host
        if (!lab.tabs.includes(c.active)) lab.tabs.push(c.active)
      }
      if (action.type === 'command') run(lab, action.cmd)
      break
    case 'close':
      close(lab, action.host)
      break
    case 'speed':
      lab.speed = action.value
      break
    case 'pause':
      lab.paused = !lab.paused
      break
    case 'add':
      c.machines.push(action.machine)
      recordEvent(c, 'System', '已创建服务器 ' + action.machine.name + ' · ' + action.machine.ip)
      transition(lab, { type: 'switch', host: action.machine.name })
      break
  }
}

export function advance(lab: Lab, ms: number) {
  if (lab.paused) return
  lab.cluster.now += Math.round(ms * lab.speed)
  reconcile(lab.cluster)
  checkProgress(lab)
  // A watch owns just the last terminal entry. Reuse the cluster clock to
  // refresh its table when resources change, without a per-query timer.
  const entry = lab.entries.at(-1)
  if (entry && lab.watch) entry.output = kubectl(lab.cluster, lab.watch.args).output.slice(0, 120000)
}

export function settling(lab: Lab) {
  const c = lab.cluster
  return (
    !lab.paused &&
    c.machines.some((m) => m.role === 'worker' && isReady(c, m)) &&
    c.pods.some((p) => p.status === 'ContainerCreating' || p.status === 'Pending')
  )
}
