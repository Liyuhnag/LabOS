import { incident, goal, file, type Scenario } from './course'
import { makeFS } from './fs'
import { system } from './system'

const observed = (text: string, marker: string) => goal(text, 'read', '@' + marker)
const stopped = (text: string, pid: number) => ({
  text,
  rule: { kind: 'stopped' as const, path: String(pid) },
})
const restored = (text: string, name: string) => ({
  text,
  rule: { kind: 'service' as const, path: name, active: true, enabled: true },
})

function capacity(seed: number) {
  const job = ['分析', '转码', '渲染'][seed % 3]
  const policy = '/etc/batch/limits'
  const files = { [policy]: 'cpu_min=2\navailable_min_mib=2048\nload_1m_max=0.80\n' }
  const fs = makeFS(files)
  const busy = seed % 3 === 1
  const low = seed % 3 === 2
  const worker = system(fs).jobs[0]
  worker.cpu = (busy ? 88 : 30) + (seed % 9)
  worker.mb = (low ? 2304 : 768) + (seed % 5) * 64
  const decision = busy || low ? 'HOLD' : 'PASS'
  const reason = low
    ? '可用内存不足 2048 MiB。'
    : busy
      ? '最近一分钟的平均负载超过了 0.80。'
      : '处理器数量、可用内存和负载均满足条件。'
  return incident(
    job + '任务排队',
    '调度程序需要确认新任务能否启动。至少要有 2 个逻辑 CPU 和 2048 MiB 可用内存，最近一分钟的平均负载不能超过 0.80。请根据当前读数作出判断，不要停止现有任务。',
    fs,
    [
      observed('核实逻辑处理器数量', 'cpu'),
      observed('查看内存的 available 列', 'free'),
      observed('检查最近一分钟的平均负载', 'load'),
      file(
        '在 ~/decision 中写一行，满足全部条件写 PASS，否则写 HOLD',
        '/home/student/decision',
        decision + '\n',
      ),
    ],
    reason + ' 负载取 load average 后的第一个数，内存要看 available 列。本次结论是 ' + decision + '。',
    ['nproc', 'free -m', 'uptime', 'echo ' + decision + ' > ~/decision'],
    files,
  )
}

function runaway(seed: number) {
  const pid = 800 + (seed % 117)
  const task = ['report', 'invoice', 'export'][seed % 3] + '-worker'
  const files = { '/etc/batch/current': 'current=' + task + '\n' }
  const fs = makeFS(files)
  const jobs = system(fs).jobs
  jobs[0] = { pid, name: task, cpu: 92 + (seed % 7), mb: 1600 }
  jobs.push({ pid: 1401 + (seed % 97), name: task + '-sync', cpu: 1, mb: 20 })
  return incident(
    '批处理任务占满 CPU',
    '告警指向一个占用超过 90% CPU 的批处理任务。它可以安全重跑。找出该进程并结束它，注意区分名称相近的同步任务。',
    fs,
    [observed('查看正在运行的进程', 'ps'), stopped('结束 CPU 占用超过 90% 的任务', pid)],
    task +
      ' 的进程号是 ' +
      pid +
      '。按进程号发送 TERM 可以保留同名前缀的同步任务。使用名称时应核对完整名称。',
    ['ps aux --sort=-%cpu', 'kill -TERM ' + pid],
    files,
  )
}

function routing(seed: number) {
  const stale = '192.0.2.' + (20 + (seed % 80))
  const files = { '/etc/network/previous': 'old_gateway=' + stale + '\n' }
  const fs = makeFS({ ...files, 'gateway.txt': stale + '\n' })
  return incident(
    '网关记录过期',
    '迁移后，巡检系统仍使用 ~/gateway.txt 中的旧地址 ' +
      stale +
      '。核对本机的网络接口和当前默认路由，确认新网关可达后更新记录。',
    fs,
    [
      observed('检查 eth0 的 IPv4 地址', 'ip:addr'),
      observed('查看默认路由', 'ip:route'),
      observed('收到默认网关的回显应答', 'ping:192.0.2.1'),
      file('将 ~/gateway.txt 替换为一行正确的网关 IP', '/home/student/gateway.txt', '192.0.2.1\n'),
    ],
    '默认路由的下一跳是 192.0.2.1。192.0.2.10 是本机的接口地址。旧记录 ' + stale + ' 与当前路由不符。',
    ['ip addr', 'ip route', 'ping -c 2 192.0.2.1', 'echo 192.0.2.1 > ~/gateway.txt'],
    files,
  )
}

function dns(seed: number) {
  const name = ['localhost', 'linuxlab', 'linuxlab.local'][seed % 3]
  const address = name === 'localhost' ? '127.0.0.1' : '192.0.2.10'
  const files = { '/etc/client/target': 'host=' + name + '\n' }
  const fs = makeFS({ ...files, 'client.ip': '192.0.2.' + (100 + (seed % 50)) + '\n' })
  return incident(
    '客户端地址缓存失效',
    '客户端重装后使用了旧的地址缓存。目标主机名记录在 /etc/client/target。请核对名称解析结果与连通性，修复本地缓存并保留原始配置。',
    fs,
    [
      goal('读取 /etc/client/target 中的目标名', 'read', '/etc/client/target'),
      observed('查询目标主机名对应的 IPv4 地址', 'resolve:' + name),
      observed('确认目标主机有回显应答', 'ping:' + address),
      file('在 ~/client.ip 中只保留一行正确的 IPv4 地址', '/home/student/client.ip', address + '\n'),
    ],
    '缓存中保存的是旧地址。当前 ' +
      name +
      ' 解析到 ' +
      address +
      '，恢复缓存后客户端即可使用正确的目标地址。',
    [
      'cat /etc/client/target',
      'dig +short ' + name,
      'ping -c 2 ' + name,
      'echo ' + address + ' > ~/client.ip',
    ],
    files,
  )
}

function site(seed: number) {
  const path = ['/health', '/', '/index.html'][seed % 3]
  const url = 'http://localhost' + path
  const files = { '/etc/probe/url': url + '\n' }
  const body = path === '/health' ? 'OK\n' : 'Welcome to LinuxLab nginx!\n'
  return incident(
    '巡检缺少响应样本',
    '本机站点的巡检结果缺失。先确认本机的 HTTP 端口正在监听，再按 /etc/probe/url 指定的地址重新采集响应。保留探针配置。',
    makeFS({ ...files, 'response.txt': 'missing\n' }),
    [
      goal('读取 /etc/probe/url', 'read', '/etc/probe/url'),
      observed('确认 80 端口正在监听', 'ss:80'),
      observed('获得成功的 HTTP 响应', 'curl:ok'),
      file('将响应正文原样保存到 ~/response.txt，去掉响应头', '/home/student/response.txt', body),
    ],
    '监听状态只能说明服务已绑定端口。本次 ' + url + ' 能返回成功响应，需要补齐的只是巡检样本。',
    ['cat /etc/probe/url', 'ss -lntp', 'wget -O ~/response.txt ' + url],
    files,
  )
}

function recovery(seed: number, integrated: boolean) {
  const name = integrated || seed % 2 === 0 ? 'nginx' : 'cron'
  const incidentId = 'INC-' + (1000 + (seed % 9000))
  const files = { '/etc/maintenance/ticket': incidentId + ' unit=' + name + '\n' }
  const fs = makeFS(files)
  const host = system(fs)
  host.services[name].active = false
  host.services[name].enabled = false
  host.journal.push({
    service: name,
    message: incidentId + ' maintenance: stopped and disabled ' + name + '.service',
  })
  if (!integrated) {
    return incident(
      '维护后服务没有恢复',
      '工单 ' +
        incidentId +
        ' 已关闭，但 ' +
        name +
        ' 仍未运行。核实该服务的当前状态与近期日志，恢复运行，并确保下次开机自动启动。',
      fs,
      [
        observed('核实 ' + name + ' 服务状态', 'systemctl:' + name),
        observed('查看 ' + name + ' 的服务日志', 'journalctl:' + name),
        restored('让 ' + name + ' 立即运行，并开启开机自启', name),
      ],
      '维护时服务被停止并禁用了开机自启。启动服务只改变本次运行状态，启用开机自启则改变后续启动策略。',
      [
        'systemctl status ' + name,
        'journalctl -u ' + name,
        'systemctl start ' + name,
        'systemctl enable ' + name,
      ],
      files,
    )
  }
  const pid = 1500 + (seed % 180)
  const job = ['cache-rebuild', 'stats-replay', 'asset-index'][seed % 3]
  host.jobs[0] = { pid, name: job, cpu: 96, mb: 2400 }
  return incident(
    '站点中断与资源告警',
    '工单 ' +
      incidentId +
      ' 涉及两条告警。维护结束后站点无法访问，还有一个可安全终止的遗留任务占用超过 90% CPU。要求恢复 nginx 并确保重启后仍可用，最后验证本机站点。',
    fs,
    [
      observed('核查进程负载', 'ps'),
      stopped('结束 CPU 占用超过 90% 的遗留任务', pid),
      observed('查看 nginx 的服务日志', 'journalctl:nginx'),
      restored('恢复 nginx 并开启开机自启', 'nginx'),
      observed('确认本机 80 端口已监听', 'ss:80'),
      observed('确认本机 HTTP 服务能正常响应', 'curl:ok'),
    ],
    '遗留进程 ' +
      job +
      ' 占用了大量 CPU。站点中断另有原因，维护时 nginx 被停止并禁用了开机自启。清理任务后仍需恢复服务并检查监听端口和 HTTP 响应。',
    [
      'top -b -n 1',
      'kill -TERM ' + pid,
      'journalctl -u nginx',
      'systemctl enable --now nginx',
      'ss -lntp',
      'curl http://localhost/health',
    ],
    files,
  )
}

export function hostScenario(id: number, seed: number): Scenario {
  switch (id) {
    case 19:
      return capacity(seed)
    case 20:
      return runaway(seed)
    case 21:
      return routing(seed)
    case 22:
      return dns(seed)
    case 23:
      return site(seed)
    case 24:
      return recovery(seed, false)
    case 25:
      return recovery(seed, true)
    default:
      throw new RangeError('未知的主机关卡')
  }
}
