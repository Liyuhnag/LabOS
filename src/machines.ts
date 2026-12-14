import { recordEvent, type Cluster, type Machine, type Result } from './model'

const ok = (output = ''): Result => ({ output })
const fail = (output: string): Result => ({ output, error: true })
const version = 'v1.30.2'
const packages = [
  'containerd',
  'kubeadm',
  'kubelet',
  'kubectl',
  'apt-transport-https',
  'ca-certificates',
  'curl',
  'gnupg',
]
const units = ['containerd', 'kubelet']
const master = (c: Cluster) => c.machines.find((m) => m.role === 'control-plane')
// A placeholder for teaching the join command's syntax. No certificate is generated.
const caHash = 'sha256:7b51008af29881bdf35b9f2aa7fcb22efcbb11b8942f9cb321785280d349a0e1'

export function joinCommand(c: Cluster) {
  const host = master(c)
  return host
    ? `kubeadm join ${host.ip}:6443 --token ${c.token} --discovery-token-ca-cert-hash ${caHash}`
    : ''
}

function apt(m: Machine, args: string[]) {
  const flag = args.find((a) => a.startsWith('-') && !['-y', '--yes', '--assume-yes'].includes(a))
  if (flag) return fail(`当前实验不支持 apt 参数 ${flag}`)
  const [op, ...names] = args.filter((arg) => !arg.startsWith('-'))
  if (op === 'update') return ok('Reading package lists... Done')
  if (op !== 'install' || !names.length) return fail(`用法: apt install -y ${packages.slice(0, 4).join(' ')}`)
  const unknown = names.find((name) => !packages.includes(name))
  if (unknown) return fail(`E: Unable to locate package ${unknown}`)
  const lines = names.map((name) => {
    if (m.packages.includes(name)) return `${name} is already the newest version.`
    m.packages.push(name)
    if (name === 'containerd') m.services.containerd = true
    return `Setting up ${name} ...`
  })
  return ok(lines.join('\n'))
}

function systemctl(c: Cluster, m: Machine, args: string[]) {
  const flag = args.find((a) => a.startsWith('-') && !['--now', '--no-pager', '-l'].includes(a))
  if (flag) return fail(`当前实验不支持 systemctl 参数 ${flag}`)
  const [op, ...names] = args.filter((a) => !a.startsWith('-')).map((a) => a.replace(/\.service$/, ''))
  if (op === 'daemon-reload') return ok()
  if (!['start', 'stop', 'restart', 'status', 'is-active', 'enable'].includes(op) || !names.length) {
    return fail('用法: systemctl status|start|stop|restart|enable --now containerd|kubelet')
  }
  const unknown = names.find((name) => !units.includes(name) || !m.packages.includes(name))
  if (unknown) return fail(`Unit ${unknown}.service could not be found.`)
  if (op === 'status' || op === 'is-active') {
    const lines = names.map((name) => {
      const status = m.services[name] ? 'active' : 'inactive'
      if (op === 'is-active') return status
      return `● ${name}.service\n   Loaded: loaded\n   Active: ${status} (${m.services[name] ? 'running' : 'dead'})`
    })
    return { output: lines.join('\n'), error: names.some((name) => !m.services[name]) }
  }
  if (op === 'enable' && !args.includes('--now'))
    return ok('本实验不模拟开机自启。立即启动请使用 systemctl start。')
  for (const name of names) {
    m.services[name] = op !== 'stop'
    recordEvent(c, m.name, `${name}.service ${m.services[name] ? '已启动' : '已停止'}`)
  }
  return ok()
}

function option(args: string[], flag: string) {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : args.find((arg) => arg.startsWith(flag + '='))?.slice(flag.length + 1)
}

function kubeadm(c: Cluster, m: Machine, args: string[]) {
  const [op, endpoint] = args
  if (!m.packages.includes('kubeadm'))
    return fail('kubeadm: command not found\n请先执行 apt install -y containerd kubeadm kubelet kubectl')
  if (op === 'version') return ok(`kubeadm version: ${version}`)
  if (op === 'token' && endpoint === 'create' && args.includes('--print-join-command')) {
    return m.role === 'control-plane' ? ok(joinCommand(c)) : fail('请在已初始化的控制平面上执行此命令。')
  }
  if (op !== 'init' && op !== 'join')
    return fail('用法: kubeadm init | join | token create --print-join-command | version')
  const flags =
    op === 'init'
      ? ['--pod-network-cidr', '--apiserver-advertise-address']
      : ['--token', '--discovery-token-ca-cert-hash']
  const flag = args.find((a) => a.startsWith('-') && !flags.includes(a.split('=')[0]))
  if (flag) return fail(`当前实验不支持 kubeadm ${op} 参数 ${flag}`)
  if (m.role) return fail(`[preflight] ${m.name} 已加入集群，无法重复执行 ${op}。`)
  if (!m.packages.includes('kubelet')) return fail('[ERROR KubeletVersion]: 请先安装 kubelet。')
  if (!m.services.containerd) return fail('[ERROR CRI]: 请先安装并启动 containerd。')
  if (m.swap) return fail('[ERROR Swap]: 本实验要求关闭交换空间。请执行 swapoff -a')
  const host = master(c)
  if (op === 'init') {
    if (host) return fail(`本实验仅支持一个控制平面，${host.name} 已初始化。请使用 kubeadm join 加入集群。`)
    if (m.cpu < 2 || m.ram < 2) return fail('[preflight] 控制平面至少需要 2 核 CPU 和 2 GiB 内存。')
    const address = option(args, '--apiserver-advertise-address')
    if (address && address !== m.ip) return fail(`[preflight] 控制平面 IP 应为 ${m.ip}。`)
    m.role = 'control-plane'
  } else {
    if (!host) return fail('请先在控制平面执行 kubeadm init。')
    if (
      ![host.ip, host.name].some((id) => endpoint === id + ':6443') ||
      option(args, '--token') !== c.token ||
      option(args, '--discovery-token-ca-cert-hash') !== caHash
    ) {
      return fail(
        '[discovery] 地址、令牌或 CA 哈希不匹配。请在控制平面执行 kubeadm token create --print-join-command 获取加入命令。',
      )
    }
    m.role = 'worker'
  }
  m.joinedAt = c.now
  m.services.kubelet = true
  recordEvent(c, 'kubeadm', `${m.name} 已${op === 'init' ? '初始化控制平面' : '作为工作节点加入集群'}`)
  if (op === 'join')
    return ok('This node has joined the cluster!\n切回控制平面，执行 kubectl get nodes 查看节点。')
  return ok(
    [
      `[init] Using Kubernetes version: ${version}`,
      '[preflight] Running pre-flight checks',
      '[control-plane] Creating static Pod manifests',
      'Your Kubernetes control-plane has initialized successfully!',
      '',
      '本实验已自动配置 ~/.kube/config。请安装预置的网络插件：',
      'kubectl apply -f calico.yaml',
      '',
      '在准备好的工作节点上执行：',
      joinCommand(c),
    ].join('\n'),
  )
}

function applyNetwork(c: Cluster, m: Machine, args: string[]) {
  if (!m.packages.includes('kubectl')) return fail('kubectl: command not found')
  if (m.role !== 'control-plane') return fail('请先在控制平面执行 kubeadm init。')
  const file = option(args, '-f') ?? option(args, '--filename') ?? ''
  if (args.length !== (args[1]?.includes('=') ? 2 : 3) || !/(^|\/)calico\.ya?ml$/.test(file)) {
    return fail('当前实验仅支持网络插件清单: kubectl apply -f calico.yaml')
  }
  if (c.cni) return ok('daemonset.apps/calico-node unchanged')
  c.cni = true
  recordEvent(c, 'CNI', 'Calico 网络插件已安装')
  return ok('daemonset.apps/calico-node created\ndeployment.apps/calico-kube-controllers created')
}

// Only the simulated machine's in-memory files are visible; no host I/O.
function path(m: Machine, input: string) {
  const expanded = input.replace(/^(~|\$HOME)(?=\/|$)/, '/root')
  const parts = expanded.startsWith('/') ? [] : m.cwd.split('/').filter(Boolean)
  for (const name of expanded.split('/')) {
    if (name === '..') parts.pop()
    else if (name && name !== '.') parts.push(name)
  }
  return '/' + parts.join('/')
}

function filesystem(c: Cluster, m: Machine, cmd: string, args: string[]) {
  const files: Record<string, string> = {
    '/etc/os-release': 'NAME="Ubuntu"\nVERSION="22.04 LTS"\nID=ubuntu\nVERSION_ID="22.04"',
    '/etc/hostname': m.name,
    '/etc/hosts': ['127.0.0.1 localhost', ...c.machines.map((n) => n.ip + ' ' + n.name)].join('\n'),
    '/proc/swaps':
      'Filename  Type  Size  Used  Priority' + (m.swap ? '\n/swap.img file  2097152  0  -2' : ''),
    ...m.files,
  }
  if (m.role === 'control-plane') {
    files['/root/calico.yaml'] = '# KubeLab 预置的 Calico 网络插件清单（模拟）'
    files['/etc/kubernetes/admin.conf'] = files['/root/.kube/config'] =
      `apiVersion: v1\nkind: Config\nclusters:\n- name: ${c.name}\n  cluster:\n    server: https://${m.ip}:6443`
  }
  const dirs = new Set(['/', '/root', '/home', '/tmp', '/usr', '/bin', '/var', '/var/log'])
  for (const file of Object.keys(files)) {
    let parent = file
    while (parent.lastIndexOf('/') > 0) {
      parent = parent.slice(0, parent.lastIndexOf('/'))
      dirs.add(parent)
    }
  }
  if (cmd === 'echo') {
    const i = args.findIndex((a) => a === '>' || a === '>>')
    if (i < 0) return ok(args.join(' '))
    if (!args[i + 1]) return fail('echo: missing destination')
    const dest = path(m, args[i + 1])
    if (dirs.has(dest) || !dirs.has(path(m, dest + '/..'))) return fail(`echo: ${dest}: invalid destination`)
    if (dest in files && !(dest in m.files)) return fail('此模拟系统文件为只读。')
    const previous = args[i] === '>>' ? (m.files[dest] ?? '') : ''
    m.files[dest] = previous + args.slice(0, i).join(' ') + '\n'
    return ok()
  }
  const name = args.find((a) => !a.startsWith('-')) ?? (cmd === 'cd' ? '~' : '.')
  const dest = path(m, name)
  if (cmd === 'ls' && dirs.has(dest)) {
    const prefix = dest === '/' ? '/' : dest + '/'
    const entries = [...dirs, ...Object.keys(files)]
      .filter((entry) => entry.startsWith(prefix))
      .map((entry) => entry.slice(prefix.length).split('/')[0])
      .filter((entry) => entry && (!entry.startsWith('.') || args.some((a) => /^-\w*a/.test(a))))
    return ok([...new Set(entries)].sort().join('  '))
  }
  if (cmd === 'cd' && dirs.has(dest)) {
    m.cwd = dest
    return ok()
  }
  if (cmd === 'ls' && dest in files) return ok(name)
  if (cmd === 'cat' && dest in files) return ok(files[dest].replace(/\n$/, ''))
  return fail(`${cmd}: ${name}: ${dirs.has(dest) ? 'Is a directory' : 'No such file or directory'}`)
}

export function shell(c: Cluster, [cmd, ...args]: string[]): Result | null {
  const m = c.machines.find((machine) => machine.name === c.active)
  if (!m) return fail('请先创建或选择一台服务器。')
  switch (cmd) {
    case 'ssh': {
      const target = args[0]?.replace(/^root@/, '')
      const remote = c.machines.find((n) => n.name === target || n.ip === target)
      if (!remote) return fail(`ssh: 找不到主机 ${target ?? ''}，请使用虚拟节点名称或 IP。`)
      c.active = remote.name
      return ok(`Welcome to Ubuntu 22.04 LTS (${remote.name})`)
    }
    case 'whoami':
      return ok('root')
    case 'pwd':
      return ok(m.cwd)
    case 'ls':
    case 'cat':
    case 'cd':
    case 'echo':
      return filesystem(c, m, cmd, args)
    case 'hostname':
      return ok(args.includes('-I') ? m.ip : m.name)
    case 'nproc':
      return ok(String(m.cpu))
    case 'uname':
      return ok(args.includes('-a') ? `Linux ${m.name} 5.15.0-generic x86_64 GNU/Linux` : 'Linux')
    case 'free':
      return ok(
        `          total     used      free\nMem:      ${m.ram}Gi      512Mi     ${m.ram - 0.5}Gi\nSwap:     ${m.swap ? 2 : 0}Gi       0B        ${m.swap ? 2 : 0}Gi`,
      )
    case 'df':
      return ok(
        `Filesystem   Size   Used   Avail   Mounted on\n/dev/vda1    ${m.disk}G    4G     ${m.disk - 4}G      /`,
      )
    case 'ip':
      return ['a', 'addr', 'address'].includes(args[0])
        ? ok(`2: eth0: <UP>\n    inet ${m.ip}/24 scope global eth0`)
        : fail('用法: ip addr')
    case 'swapoff':
      if (!args.includes('-a') && !args.includes('--all')) return fail('用法: swapoff -a')
      m.swap = false
      return ok()
    case 'apt':
    case 'apt-get':
      return apt(m, args)
    case 'kubelet':
      if (!m.packages.includes('kubelet')) return fail('kubelet: command not found')
      return args[0] === '--version' ? ok(`Kubernetes ${version}`) : fail('用法: kubelet --version')
    case 'systemctl':
      return systemctl(c, m, args)
    case 'kubeadm':
      return kubeadm(c, m, args)
    case 'kubectl':
      return args[0] === 'apply' ? applyNetwork(c, m, args) : null
    default:
      return null
  }
}
