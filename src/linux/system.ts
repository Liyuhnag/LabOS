import type { Command } from './catalog'
import { exists, resolvePath, type FS, type ShellResult, writeFile } from './fs'

// Entirely virtual. Process, service, socket and HTTP views share one host.
type Job = { pid: number; name: string; cpu: number; mb: number }
type Service = { active: boolean; enabled: boolean; pid: number }
export type SystemState = {
  jobs: Job[]
  services: Record<string, Service>
  journal: { service: string; message: string }[]
  nextPid: number
}

export function system(fs: FS): SystemState {
  return (fs.system ??= {
    jobs: [{ pid: 742, name: 'report-worker', cpu: 86, mb: 1024 }],
    services: {
      nginx: { active: true, enabled: true, pid: 391 },
      cron: { active: true, enabled: true, pid: 288 },
    },
    journal: [
      { service: 'cron', message: 'Started cron.service.' },
      { service: 'nginx', message: 'Started nginx.service.' },
    ],
    nextPid: 1024,
  })
}

function doc(
  name: string,
  label: string,
  usage: string,
  body: string,
  example: string,
  ...flags: string[]
): Command {
  return { name, label, usage, body, example, flags }
}

export const systemCommands: Command[] = [
  doc(
    'ps',
    '查看进程',
    'ps [aux | -ef]',
    '查看当前进程快照。PID 是进程号，%CPU 表示处理器占用，RSS 是实际驻留内存。',
    'ps aux',
    'aux 显示所有用户的进程与资源占用',
    '-ef 显示完整列表，包含父进程号',
    '--sort=-%cpu 按 CPU 占用降序排列',
  ),
  doc(
    'top',
    '查看资源热点',
    'top [-b] [-n 1]',
    '按 CPU 占用排序查看进程。模拟器每次展示一帧，重新执行可查看最新状态。',
    'top -b -n 1',
    '-b 输出文本快照',
    '-n 1 只取一帧',
  ),
  doc(
    'pgrep',
    '按名称找进程',
    'pgrep [-ax] 名称',
    '按名称中的文本查找进程，默认输出进程号。',
    'pgrep -a nginx',
    '-a 显示进程号和命令',
    '-x 完整名称匹配',
  ),
  doc(
    'kill',
    '按进程号发送信号',
    'kill [-TERM | -KILL] PID…',
    '先查清进程身份。默认发送 TERM，请求进程退出。',
    'kill -TERM 742',
    '-0 仅检查进程是否存在',
    '-9 强制退出，进程无法在退出前清理资源',
  ),
  doc(
    'pkill',
    '按名称结束进程',
    'pkill [-x] 名称',
    '向匹配的进程发送 TERM。先用 pgrep 核对目标，避免同名误操作。',
    'pkill -x report-worker',
    '-x 要求进程名完全匹配',
  ),
  doc(
    'free',
    '查看内存',
    'free [-h | -m | -g]',
    '查看物理内存和交换空间。available 估算无需交换即可供新程序使用的容量。',
    'free -h',
    '-h 使用易读单位',
    '-m 以 MiB 显示',
  ),
  doc(
    'uptime',
    '查看运行时间',
    'uptime [-p]',
    '查看连续运行时长与过去 1、5、15 分钟的平均负载。',
    'uptime',
    '-p 仅显示运行时长',
  ),
  doc(
    'uname',
    '查看内核信息',
    'uname [-asrnm]',
    '查看内核名称、主机名、内核版本和机器架构。',
    'uname -a',
    '-r 打印内核版本',
    '-m 打印机器架构',
  ),
  doc(
    'date',
    '显示时间',
    'date [-u] [+格式]',
    '模拟主机按 UTC 显示时间。用引号把包含空格的格式作为一个参数。',
    "date '+%F %T'",
    '%F 年月日',
    '%T 时分秒',
    '%s Unix 时间戳',
  ),
  doc('lscpu', '查看处理器信息', 'lscpu', '列出模拟主机的架构、逻辑 CPU 数量和核心布局。', 'lscpu'),
  doc('nproc', '查看逻辑 CPU 数量', 'nproc [--all]', '显示当前可用的逻辑处理器数量。', 'nproc'),
  doc(
    'vmstat',
    '查看系统负载',
    'vmstat [间隔 [次数]]',
    '查看运行队列、内存和 CPU 指标。模拟器只取一次快照。',
    'vmstat',
    'r 等待或正在执行的任务数',
    'id 空闲 CPU 百分比',
  ),
  doc(
    'df',
    '查看文件系统容量',
    'df [-hT] [路径]',
    '查看挂载的文件系统、容量和使用率。模拟卷中包含系统预留数据与实验文件。',
    'df -h',
    '-h 使用易读单位',
    '-T 显示文件系统类型',
  ),
  doc('lsblk', '查看块设备', 'lsblk [-f]', '核对虚拟磁盘、分区和挂载点。', 'lsblk -f', '-f 显示文件系统类型'),
  doc('dmesg', '查看内核消息', 'dmesg [-T]', '读取模拟内核的启动与设备消息。', 'dmesg', '-T 使用易读时间'),
  doc(
    'ip',
    '查看网卡和路由',
    'ip [选项] addr | link | route',
    'addr 查看 IP 地址，link 查看链路状态，route 查看路由表。',
    'ip addr',
    '-br 使用紧凑格式',
    '-4 仅显示 IPv4 信息',
  ),
  doc(
    'ifconfig',
    '查看网卡配置',
    'ifconfig [接口]',
    '查看接口、IPv4 地址和子网掩码。也可以使用 ip addr。',
    'ifconfig eth0',
  ),
  doc(
    'route',
    '查看路由表',
    'route [-n]',
    '查看默认网关与网络路由。也可以使用 ip route。',
    'route -n',
    '-n 使用数字地址',
  ),
  doc(
    'ping',
    '检查连通性',
    'ping [-c 次数] 主机',
    '通过模拟回显报文检查本机或虚拟网关的连通性。此操作不验证 Web 服务是否可用。',
    'ping -c 2 localhost',
    '-c 指定发送次数，实验限 1 到 10 次',
  ),
  doc(
    'ss',
    '检查监听套接字',
    'ss [-lntup]',
    '查看模拟主机上的监听套接字和相关进程。',
    'ss -lntp',
    '-l 监听套接字',
    '-n 数字地址和端口',
    '-t TCP 套接字',
    '-u UDP 套接字',
    '-p 显示相关进程',
  ),
  doc(
    'netstat',
    '查看网络状态',
    'netstat [-lntup | -rn]',
    '查看本机的模拟监听端口或路由表。也可以使用 ss 和 ip route。',
    'netstat -lntp',
    '-p 显示相关进程',
    '-rn 以数字形式显示路由表',
  ),
  doc(
    'lsof',
    '查看网络文件',
    'lsof -i[:端口]',
    '把本机监听端口与占用该端口的进程对应起来。实验仅模拟网络文件。',
    'lsof -i :80',
    '-iTCP:80 只看 80 端口的 TCP 套接字',
  ),
  doc(
    'getent',
    '查询主机记录',
    'getent hosts 名称',
    '读取模拟主机的地址记录，检查名称与地址的对应关系。',
    'getent hosts linuxlab',
  ),
  doc(
    'nslookup',
    '检查名称解析',
    'nslookup 主机',
    '查看模拟 DNS 服务器返回的地址。支持 localhost 和 linuxlab。',
    'nslookup linuxlab',
  ),
  doc(
    'dig',
    '查询 DNS 记录',
    'dig [+short] 名称 [A]',
    '查看实验环境中的 IPv4 地址记录。',
    'dig +short linuxlab',
    '+short 仅显示地址',
  ),
  doc(
    'curl',
    '请求本机网页',
    'curl [-siIf] URL',
    '向虚拟主机请求 HTTP 响应。首页为 http://localhost/，健康检查路径为 /health。',
    'curl -i http://localhost/health',
    '-i 包含响应头',
    '-I 只查看响应头',
    '-f 将 HTTP 错误状态视为失败',
  ),
  doc(
    'wget',
    '下载模拟页面',
    'wget [-q] [-O 文件] URL',
    '把模拟 Web 服务的响应写入文件。默认首页保存在当前目录的 index.html。',
    'wget -qO- http://localhost/',
    '-O - 输出到终端',
    '-q 隐藏下载信息',
  ),
  doc(
    'systemctl',
    '管理服务',
    'systemctl 操作 [服务名]',
    '模拟服务包括 nginx 和 cron。运行状态和开机自启是两个独立的设置。实验已授权管理这些服务，其他系统可能需要 sudo。',
    'systemctl status nginx',
    'status / is-active 检查运行状态',
    'start / stop / restart 启动、停止、重启',
    'enable / disable 设置或取消开机自启',
    'enable --now 设置自启并立即启动',
  ),
  doc(
    'service',
    '操作系统服务',
    'service 服务名 操作',
    '查看、启动、停止或重启已有服务。操作与 systemctl 共用同一套模拟服务状态。',
    'service nginx status',
  ),
  doc(
    'journalctl',
    '查看服务日志',
    'journalctl [-u 服务名] [-n 行数] [-r]',
    '按服务和数量筛选模拟日志，结合服务状态定位启动或停止的原因。实验仅显示当前快照。',
    'journalctl -u nginx -n 5',
    '-u 指定服务',
    '-n 仅显示最后若干条',
    '-r 从新到旧排列',
  ),
]

const ipv4 = '192.0.2.10'
const gateway = '192.0.2.1'
const kernel = '6.8.0-lab'
const ram = 4096

function check(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message)
}
function value(n: number) {
  return String(n).padStart(5)
}
function response(output: string, ...markers: string[]): ShellResult {
  return { output: output ? output + '\n' : '', read: [...new Set(markers)].map((s) => '@' + s) }
}

function processes(s: SystemState) {
  return [
    { pid: 1, user: 'root', name: 'systemd', cpu: 0.2, mb: 12 },
    ...Object.entries(s.services)
      .filter(([, v]) => v.active)
      .map(([name, service]) => ({
        pid: service.pid,
        user: 'root',
        name,
        cpu: 0.1,
        mb: 16,
      })),
    { pid: 612, user: 'student', name: 'bash', cpu: 0.1, mb: 4 },
    ...s.jobs.map((job) => ({ ...job, user: 'student' })),
  ]
}

function lookup(s: SystemState, unit: string) {
  const name = unit.replace(/\.service$/, '')
  check(Object.hasOwn(s.services, name), 'Unit ' + unit + ' not found.')
  return { name, unit: s.services[name] }
}

function record(s: SystemState, service: string, message: string) {
  s.journal.push({ service, message })
  if (s.journal.length > 100) s.journal.shift()
}

function serviceCommand(s: SystemState, cmd: string, args: string[]): ShellResult {
  const quiet = args.includes('--quiet') || args.includes('-q')
  let [action, unitName, ...extra] = args.filter(
    (v) => !['--now', '--no-pager', '--full', '-l', '--type=service', '--all', '--quiet', '-q'].includes(v),
  )
  if (cmd === 'service') [unitName, action] = [action, unitName]
  check(!extra.length, 'too many arguments')
  if (
    !unitName &&
    cmd === 'systemctl' &&
    (!action || ['list-units', 'list-unit-files', 'status'].includes(action))
  ) {
    const files = action === 'list-unit-files'
    return response(
      (files ? 'UNIT FILE        STATE' : 'UNIT             LOAD    ACTIVE     SUB') +
        '\n' +
        Object.entries(s.services)
          .map(
            ([name, u]) =>
              (name + '.service').padEnd(17) +
              (files
                ? u.enabled
                  ? 'enabled'
                  : 'disabled'
                : 'loaded  ' + (u.active ? 'active     running' : 'inactive   dead')),
          )
          .join('\n'),
      'systemctl',
    )
  }
  check(unitName && action, '需要服务名及操作')
  const { name, unit } = lookup(s, unitName)
  const active = unit.active ? 'active' : 'inactive'
  const enabled = unit.enabled ? 'enabled' : 'disabled'
  if (action === 'status') {
    const lines = [
      (unit.active ? '● ' : '○ ') + name + '.service',
      '     Loaded: loaded (/lib/systemd/system/' + name + '.service; ' + enabled + ')',
      '     Active: ' + active + (unit.active ? ' (running)' : ' (dead)'),
    ]
    if (unit.active) lines.push('   Main PID: ' + unit.pid + ' (' + name + ')')
    return { ...response(lines.join('\n'), 'systemctl', 'systemctl:' + name), status: unit.active ? 0 : 3 }
  }
  if (action === 'is-active' || action === 'is-enabled') {
    const output = action === 'is-active' ? active : enabled
    const status = action === 'is-active' ? (unit.active ? 0 : 3) : unit.enabled ? 0 : 1
    return { ...response(quiet ? '' : output, 'systemctl', 'systemctl:' + name), status }
  }
  if (action === 'enable' || action === 'disable') {
    unit.enabled = action === 'enable'
    if (!args.includes('--now')) return response('')
    action = unit.enabled ? 'start' : 'stop'
  }
  check(['start', 'stop', 'restart', 'reload'].includes(action), 'Unknown operation ' + action)
  if (action === 'reload') {
    check(unit.active, 'Unit ' + name + '.service is not active.')
    record(s, name, 'Reloaded ' + name + '.service.')
  } else {
    if (unit.active && action !== 'start') {
      unit.active = false
      record(s, name, 'Stopped ' + name + '.service.')
    }
    if (!unit.active && action !== 'stop') {
      while (processes(s).some((p) => p.pid === s.nextPid)) s.nextPid++
      unit.active = true
      unit.pid = s.nextPid++
      record(s, name, 'Started ' + name + '.service.')
    }
  }
  return response('')
}

function journal(s: SystemState, args: string[]) {
  let service = '',
    count = Infinity,
    reverse = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '-u' || arg === '--unit' || arg.startsWith('--unit='))
      service = lookup(s, arg.split('=')[1] ?? args[++i] ?? '').name
    else if (arg.startsWith('-n') || arg === '--lines') {
      count = Number(arg === '--lines' || arg === '-n' ? (args[++i] ?? 10) : arg.slice(2))
      check(Number.isInteger(count) && count >= 0, 'invalid line count')
    } else if (arg === '-r') reverse = true
    else check(['--no-pager', '-b', '-e', '-f', '-xe'].includes(arg), 'unsupported option ' + arg)
  }
  const logs = s.journal.filter((l) => !service || l.service === service)
  const selected = count ? logs.slice(-count) : []
  if (reverse) selected.reverse()
  return response(
    selected.map((l) => 'linuxlab ' + l.service + ': ' + l.message).join('\n') || '-- No entries --',
    'journalctl',
    ...selected.map((l) => 'journalctl:' + l.service),
  )
}

function tasks(s: SystemState, cmd: string, args: string[]) {
  const all = processes(s)
  if (cmd === 'ps' || cmd === 'top') {
    const top = cmd === 'top'
    const opts = args.join(' ')
    check(
      top
        ? /^(?:(?:-[bc]|-n\s*1|-bn\s*1)\s*)*$/.test(opts)
        : args.every(
            (a) => /^-?[aefuxA]+$/.test(a) || ['--sort=-%cpu', '--sort=-pcpu', '--sort=-%mem'].includes(a),
          ),
      'unsupported option',
    )
    if (top || opts.includes('--sort='))
      all.sort((a, b) => (opts.includes('%mem') ? b.mb - a.mb : b.cpu - a.cpu))
    const full = opts.includes('f')
    const header = top
      ? '  PID USER        RES   %CPU   %MEM COMMAND'
      : full
        ? 'UID        PID  PPID  C STIME TTY          TIME CMD'
        : 'USER       PID %CPU %MEM    RSS STAT COMMAND'
    return response(
      header +
        '\n' +
        all
          .map((p) => {
            const usage = ((p.mb / ram) * 100).toFixed(1)
            if (top)
              return [
                value(p.pid),
                p.user.padEnd(8),
                String(p.mb * 1024).padStart(7),
                p.cpu.toFixed(1).padStart(6),
                usage.padStart(6),
                p.name,
              ].join(' ')
            const prefix = p.user.padEnd(9) + value(p.pid) + ' '
            if (full)
              return (
                prefix +
                value(p.pid === 1 ? 0 : p.user === 'student' && p.pid !== 612 ? 612 : 1) +
                '  0 09:00 ?        00:00:00 ' +
                p.name
              )
            return (
              prefix +
              p.cpu.toFixed(1).padStart(4) +
              ' ' +
              usage.padStart(4) +
              ' ' +
              String(p.mb * 1024).padStart(6) +
              (p.cpu > 5 ? ' R    ' : ' S    ') +
              p.name
            )
          })
          .join('\n'),
      'ps',
      ...(top ? ['top'] : []),
    )
  }

  const options = args.filter((v) => v.startsWith('-'))
  const keys = args.filter((v) => !v.startsWith('-'))
  let targets: typeof all
  if (cmd === 'kill') {
    check(
      options.every((v) => /^-(?:0|9|15|(?:SIG)?(?:KILL|TERM))$/i.test(v)) && options.length <= 1,
      'invalid signal',
    )
    check(keys.length > 0 && keys.every((v) => /^\d+$/.test(v)), '需要数字 PID')
    targets = Array.from(new Set(keys)).map((id) => {
      const job = all.find((p) => p.pid === Number(id))
      check(job, id + ': No such process')
      return job
    })
    if (options.includes('-0')) return response('')
  } else {
    check(options.every((v) => /^-[alxf]+$/.test(v)) && keys.length === 1, '请输入单个进程名')
    const flags = options.join('')
    targets = all.filter((p) => (flags.includes('x') ? p.name === keys[0] : p.name.includes(keys[0])))
    if (cmd === 'pgrep') {
      const rows = targets.map((p) => p.pid + (/[al]/.test(flags) ? ' ' + p.name : ''))
      return { ...response(rows.join('\n'), 'ps', 'pgrep'), status: rows.length ? 0 : 1 }
    }
    check(targets.length, 'No such process')
  }
  check(
    targets.every((t) => t.pid !== 1 && t.pid !== 612),
    'Operation not permitted',
  )
  for (const target of targets) {
    const entry = Object.entries(s.services).find(([, u]) => u.active && u.pid === target.pid)
    if (entry) {
      entry[1].active = false
      record(s, entry[0], 'Process ' + target.pid + ' terminated.')
    } else s.jobs = s.jobs.filter((p) => p.pid !== target.pid)
  }
  return response('')
}

function disk(fs: FS, args: string[]) {
  let flags = ''
  for (const a of args) {
    if (a.startsWith('-')) {
      check(/^-[hTk]+$/.test(a), 'unsupported option ' + a)
      flags += a
    } else check(exists(fs, resolvePath(fs, a)), a + ': No such file or directory')
  }
  const total = 32 * 1024 ** 3
  const bytes = Object.entries(fs.files).reduce(
    (sum, [path, data]) => sum + (fs.meta?.[path]?.size ?? new TextEncoder().encode(data).length),
    6 * 1024 ** 3,
  )
  const used = Math.min(total, bytes)
  const type = flags.includes('T')
  const human = flags.includes('h')
  const format = (n: number) =>
    (human ? (n / 1024 ** 3).toFixed(1) + 'G' : String(Math.ceil(n / 1024))).padStart(10)
  return response(
    'Filesystem' +
      (type ? ' Type' : '') +
      (human ? '       Size' : '  1K-blocks') +
      '       Used      Avail Use% Mounted on\n/dev/vda1 ' +
      (type ? ' ext4' : '') +
      ' ' +
      [format(total), format(used), format(total - used), Math.ceil((100 * used) / total) + '% /'].join(' '),
    'df',
  )
}

function date(args: string[]) {
  const format = args.find((v) => v.startsWith('+'))
  check(
    args.every((a) => a === format || a === '-u'),
    '只支持读取模拟主机时间。',
  )
  const date = new Date()
  if (!format) return date.toUTCString()
  const datePart = date.toISOString().slice(0, 10),
    clock = date.toISOString().slice(11, 19)
  const values: Record<string, string> = {
    F: datePart,
    T: clock,
    Y: datePart.slice(0, 4),
    m: datePart.slice(5, 7),
    d: datePart.slice(8),
    H: clock.slice(0, 2),
    M: clock.slice(3, 5),
    S: clock.slice(6),
    s: String(Math.floor(date.getTime() / 1000)),
    z: '+0000',
    Z: 'UTC',
    '%': '%',
  }
  return format.slice(1).replace(/%(.)/g, (match, key: string) => values[key] ?? match)
}

function info(fs: FS, s: SystemState, cmd: string, args: string[]): ShellResult {
  const jobs = processes(s)
  const load = jobs.reduce((a, j) => a + j.cpu / 100, 0)
  const used = 256 + jobs.reduce((a, j) => a + j.mb, 0)
  const free = Math.max(0, ram - used - 512)
  const flags = args.join('')
  const out = (text: string, ...also: string[]) => response(text, cmd, ...also)
  function options(allowed: string) {
    check(
      args.every(
        (a) =>
          a.startsWith('-') &&
          a.length > 1 &&
          a
            .slice(1)
            .split('')
            .every((f) => allowed.includes(f)),
      ),
      'unsupported option',
    )
  }
  switch (cmd) {
    case 'free': {
      options('hmgbk')
      const units = flags.includes('b')
        ? 1024 ** 2
        : flags.includes('m')
          ? 1
          : flags.includes('g')
            ? 1 / 1024
            : 1024
      const size = (mb: number) =>
        (flags.includes('h')
          ? mb >= 1024
            ? (mb / 1024).toFixed(1) + 'Gi'
            : mb + 'Mi'
          : String(Math.floor(mb * units))
        ).padStart(11)
      return out(
        '              total       used       free     shared buff/cache  available\nMem:    ' +
          [ram, used, free, 24, 512, free + 512].map(size).join('') +
          '\nSwap:   ' +
          [1024, 0, 1024].map(size).join(''),
      )
    }
    case 'uptime':
      options('p')
      return out(
        flags.includes('p')
          ? 'up 2 hours, 18 minutes'
          : date(['+%T']) + ' up 2:18, 1 user, load average: ' + load.toFixed(2) + ', 0.42, 0.20',
        ...(flags.includes('p') ? [] : ['load']),
      )
    case 'uname': {
      options('asrnmovip')
      const fields = {
        s: 'Linux',
        n: 'linuxlab',
        r: kernel,
        v: '#1 SMP',
        m: 'x86_64',
        p: 'x86_64',
        i: 'x86_64',
        o: 'GNU/Linux',
      }
      return out(
        !flags
          ? 'Linux'
          : Object.entries(fields)
              .filter(([k]) => flags.includes('a') || flags.includes(k))
              .map(([, v]) => v)
              .join(' '),
      )
    }
    case 'date':
      return out(date(args))
    case 'lscpu':
      options('')
      return out(
        'Architecture:         x86_64\nCPU(s):               2\nThread(s) per core:   1\nCore(s) per socket:   2\nSocket(s):            1\nModel name:           LinuxLab Virtual CPU',
        'cpu',
      )
    case 'nproc':
      check(!args.length || flags === '--all', 'unsupported option')
      return out('2', 'cpu')
    case 'vmstat': {
      check(args.length <= 2 && args.every((a) => /^[1-9]\d*$/.test(a)), 'invalid interval or count')
      const busy = Math.min(99, Math.round(load * 50))
      return out(
        'procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----\n r  b   swpd    free   buff  cache   si   so    bi    bo   in   cs us sy id wa st\n 1  0      0 ' +
          String(free * 1024).padStart(7) +
          '  65536 458752    0    0    10    14   87   98 ' +
          busy +
          '  1 ' +
          (99 - busy) +
          '  0  0',
      )
    }
    case 'df':
      return disk(fs, args)
    case 'lsblk':
      options('f')
      return out(
        flags.includes('f')
          ? 'NAME    FSTYPE   MOUNTPOINTS\nvda\n└─vda1  ext4     /'
          : 'NAME    MAJ:MIN RM SIZE RO TYPE MOUNTPOINTS\nvda     252:0    0  32G  0 disk\n└─vda1  252:1    0  32G  0 part /',
      )
    case 'dmesg':
      options('T')
      return out(
        ['Linux version ' + kernel, 'EXT4-fs (vda1): mounted filesystem', 'eth0: link up']
          .map((text, i) => (flags.includes('T') ? '[09:00:0' + i + '] ' : '[    ' + i + '.000000] ') + text)
          .join('\n'),
      )
  }
  throw new Error('command not found')
}

// Synthetic addresses only. No network requests, sockets, or DNS lookups.
function host(name: string) {
  const id = name.toLowerCase().replace(/\.$/, '')
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(id)) return '127.0.0.1'
  if (['linuxlab', 'linuxlab.local', ipv4].includes(id)) return ipv4
  if (id === gateway) return gateway
  throw new Error(name + ': Name or service not known（仅支持虚拟主机）')
}

function names(cmd: string, args: string[]) {
  if (cmd === 'ping') {
    let count = 3,
      name = ''
    for (let i = 0; i < args.length; i++) {
      const v = args[i]
      if (v.startsWith('-c')) count = Number(v.slice(2) || args[++i])
      else if (!['-4', '-n'].includes(v)) {
        check(!name && !v.startsWith('-'), 'usage: ping [-c 次数] 主机')
        name = v
      }
    }
    check(Number.isInteger(count) && count >= 1 && count <= 10, 'count must be 1-10')
    const addr = host(name)
    const replies = Array.from(
      { length: count },
      (_, i) => '64 bytes from ' + addr + ': icmp_seq=' + (i + 1) + ' ttl=64 time=0.035 ms',
    )
    return response(
      'PING ' +
        name +
        ' (' +
        addr +
        ') 56(84) bytes of data.\n' +
        replies.join('\n') +
        '\n\n--- ' +
        name +
        ' ping statistics ---\n' +
        count +
        ' packets transmitted, ' +
        count +
        ' received, 0% packet loss',
      'ping',
      'ping:' + addr,
    )
  }
  if (cmd === 'getent') {
    check(args[0] === 'hosts' && args.length === 2, 'usage: getent hosts 主机')
    return response(
      host(args[1]) + '   ' + args[1],
      'getent',
      'resolve:' + args[1].toLowerCase().replace(/\.$/, ''),
    )
  }
  const query = args.filter((t) => t !== '+short' && t !== 'A')
  check(query.length === 1, '需要一个主机名')
  const addr = host(query[0])
  const marker = 'resolve:' + query[0].toLowerCase().replace(/\.$/, '')
  if (cmd === 'nslookup')
    return response(
      'Server: 127.0.0.53\nAddress: 127.0.0.53#53\n\nName: ' + query[0] + '\nAddress: ' + addr,
      cmd,
      marker,
    )
  return response(
    args.includes('+short') ? addr : ';; ANSWER SECTION:\n' + query[0] + '.  60  IN  A  ' + addr,
    cmd,
    marker,
  )
}

function network(cmd: string, args: string[]) {
  if (cmd === 'route' || cmd === 'netstat') {
    check(
      args.every((a) => /^-[nr]+$/.test(a)),
      'unsupported option',
    )
    return response(
      'Kernel IP routing table\nDestination     Gateway         Genmask         Flags Iface\n0.0.0.0         ' +
        gateway +
        '       0.0.0.0         UG    eth0\n192.0.2.0       0.0.0.0         255.255.255.0   U     eth0',
      'ip',
      'route',
      'ip:route',
    )
  }
  const brief = args.includes('-br') || args.includes('-brief')
  const parts = args.filter((a) => !['-br', '-brief', '-4', '-o', 'show', 'dev'].includes(a))
  const mode = cmd === 'ip' ? parts.shift() : 'addr'
  if (mode === 'r' || mode === 'route')
    return response(
      'default via ' + gateway + ' dev eth0\n192.0.2.0/24 dev eth0 proto kernel scope link src ' + ipv4,
      'ip',
      'ip:route',
    )
  check(mode && ['a', 'addr', 'address', 'l', 'link'].includes(mode), 'usage: ip addr | link | route')
  const links = mode === 'l' || mode === 'link'
  const devices = [
    { name: 'lo', ip: '127.0.0.1', prefix: 8, mtu: 65536, mac: '00:00:00:00:00:00' },
    { name: 'eth0', ip: ipv4, prefix: 24, mtu: 1500, mac: '02:00:00:00:00:01' },
  ]
  check(
    !parts.length || (parts.length === 1 && devices.some((d) => d.name === parts[0])),
    'unknown interface',
  )
  const output = devices
    .map((d, i) => {
      if (parts.length && parts[0] !== d.name) return ''
      if (cmd === 'ifconfig')
        return (
          d.name +
          ': flags=UP,RUNNING  mtu ' +
          d.mtu +
          '\n    inet ' +
          d.ip +
          '  netmask ' +
          (i ? '255.255.255.0' : '255.0.0.0')
        )
      const addr = d.ip + '/' + d.prefix
      if (brief) return d.name.padEnd(12) + 'UP      ' + (links ? d.mac : addr)
      return (
        i +
        1 +
        ': ' +
        d.name +
        ': <UP,LOWER_UP> mtu ' +
        d.mtu +
        ' state UP\n    link/' +
        (i ? 'ether' : 'loopback') +
        ' ' +
        d.mac +
        (links ? '' : '\n    inet ' + addr + ' scope ' + (i ? 'global' : 'host') + ' ' + d.name)
      )
    })
    .filter(Boolean)
    .join('\n')
  return response(output, 'ip', ...(!links && parts[0] !== 'lo' ? ['ip:addr'] : []))
}

function sockets(s: SystemState, cmd: string, args: string[]) {
  const nginx = s.services.nginx
  if (cmd === 'lsof') {
    const flags = args.join('')
    const match = flags.match(/^-?[nP]*-?i(?:TCP)?(?::(\d+))?$/i)
    check(match, 'usage: lsof -i[:端口]')
    const show = nginx.active && (!match[1] || match[1] === '80')
    return response(
      !show
        ? ''
        : 'COMMAND   PID USER   FD   TYPE NAME\nnginx   ' + nginx.pid + ' root    6u  IPv4 TCP *:80 (LISTEN)',
      'ss',
      'lsof',
      ...(show ? ['ss:80'] : []),
    )
  }
  check(
    args.every((a) => /^-[lnutap46H]+$/.test(a)),
    'unsupported option',
  )
  const flags = args.join('')
  const show = nginx.active && (!flags.includes('u') || flags.includes('t')) && !flags.includes('6')
  const proc = flags.includes('p')
  const rows: string[] = []
  if (cmd === 'ss') {
    if (!flags.includes('H'))
      rows.push('Netid State  Recv-Q Send-Q Local Address:Port Peer Address:Port' + (proc ? ' Process' : ''))
    if (show)
      rows.push(
        'tcp   LISTEN 0      511    0.0.0.0:80        0.0.0.0:*' +
          (proc ? '       users:(("nginx",pid=' + nginx.pid + ',fd=6))' : ''),
      )
  } else {
    rows.push(
      'Proto Recv-Q Send-Q Local Address      Foreign Address    State' +
        (proc ? '       PID/Program name' : ''),
    )
    if (show)
      rows.push(
        'tcp        0      0 0.0.0.0:80         0.0.0.0:*          LISTEN' +
          (proc ? '      ' + nginx.pid + '/nginx' : ''),
      )
  }
  return response(rows.join('\n'), 'ss', cmd, ...(show ? ['ss:80'] : []))
}

function http(fs: FS, s: SystemState, cmd: string, args: string[]): ShellResult {
  let url = '',
    target: string | undefined,
    flags = ''
  const wget = cmd === 'wget'
  const option = wget ? '-O' : '-o'
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === option || (wget && arg.startsWith('-O')) || (wget && arg.startsWith('-qO'))) {
      const pos = arg.indexOf(option[1])
      flags += arg.slice(1, pos)
      target = arg.slice(pos + 1) || args[++i]
      check(target, 'missing output file')
    } else if (arg.startsWith('-')) {
      check(wget ? /^-[q]+$/.test(arg) : /^-[sSLfiI]+$/.test(arg), 'unsupported option ' + arg)
      flags += arg
    } else {
      check(!url, '仅支持一个模拟地址')
      url = arg
    }
  }
  check(url, 'URL required')
  // Only the in-memory nginx endpoint exists. Never send requests outside the lab.
  const parsed = /^(?:http:\/\/)?([a-zA-Z0-9.-]+|\[::1\])(?::(\d+))?(\/[^?#]*)?(?:[?#].*)?$/.exec(url)
  check(parsed, '实验仅支持本机 HTTP 服务')
  const addr = host(parsed[1])
  const port = parsed[2] ?? '80'
  check(
    addr !== gateway && s.services.nginx.active && port === '80',
    'Failed to connect to ' + parsed[1] + ' port ' + port + ': Connection refused',
  )
  const path = parsed[3] || '/'
  const ok = ['/', '/index.html', '/health', '/healthz'].includes(path)
  const body = !ok ? 'Not Found\n' : path.startsWith('/health') ? 'OK\n' : 'Welcome to LinuxLab nginx!\n'
  const header =
    'HTTP/1.1 ' +
    (ok ? '200 OK' : '404 Not Found') +
    '\r\nServer: nginx\r\nContent-Type: text/plain\r\nContent-Length: ' +
    body.length +
    '\r\n\r\n'
  check(ok || (!wget && !flags.includes('f')), 'HTTP 404 Not Found')
  const content = flags.includes('I') ? header : flags.includes('i') ? header + body : body
  if (wget && !target) target = path.slice(path.lastIndexOf('/') + 1) || 'index.html'
  let output = content
  if (target && target !== '-') {
    writeFile(fs, resolvePath(fs, target), content)
    output = wget && !flags.includes('q') ? "Saved '" + target + "'\n" : ''
  }
  return { output, read: [ok ? '@curl:ok' : '@curl:404', '@' + cmd] }
}

export function runSystem(fs: FS, cmd: string, args: string[], _stdin?: string): ShellResult {
  const s = system(fs)
  switch (cmd) {
    case 'ps':
    case 'top':
    case 'pgrep':
    case 'pkill':
    case 'kill':
      return tasks(s, cmd, args)
    case 'systemctl':
    case 'service':
      return serviceCommand(s, cmd, args)
    case 'journalctl':
      return journal(s, args)
    case 'ip':
    case 'ifconfig':
    case 'route':
      return network(cmd, args)
    case 'ping':
    case 'getent':
    case 'dig':
    case 'nslookup':
      return names(cmd, args)
    case 'netstat':
    case 'ss':
    case 'lsof':
      if (cmd === 'netstat' && args.join('').includes('r')) return network(cmd, args)
      return sockets(s, cmd, args)
    case 'curl':
    case 'wget':
      return http(fs, s, cmd, args)
    default:
      return info(fs, s, cmd, args)
  }
}
