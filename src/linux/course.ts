import { textScenario } from './textScenarios'
import { archiveScenario } from './archiveScenarios'
import { hostScenario } from './hostScenarios'
import { identityScenario } from './identityScenarios'
import { makeFS, type FS } from './fs'
import { commandsFor, type Lesson } from './catalog'
export type { Command, Lesson } from './catalog'

import { modeOf, within } from './fs'
import { runFileTool, fileSize } from './fileTools'

function lesson(id: number, title: string, summary: string, minutes: number, commands: string): Lesson {
  return { id, title, summary, minutes, commands: commandsFor(commands) }
}
export const lessons: Lesson[] = [
  lesson(1, '寻找遗失的配置', '查看当前位置，逐层浏览目录，或按名称递归查找文件。', 8, 'pwd ls cd find'),
  lesson(
    2,
    '搭建项目目录',
    '查看目录层级，创建目录、空文件，并安全移除空目录。',
    7,
    'mkdir touch tree rmdir',
  ),
  lesson(
    3,
    '恢复错放的文件',
    '确认文件类型和路径，再移动、备份和清理文件。',
    10,
    'cp mv rm file basename dirname realpath ln readlink',
  ),
  lesson(4, '排查配置异常', '阅读日志，对比多份配置并定位错误。', 12, 'cat less more'),
  lesson(
    5,
    '接管陌生服务器',
    '组合使用路径查找和文件操作，恢复中断的发布。',
    15,
    'find ls cd cat mkdir cp mv touch rm',
  ),
  lesson(
    6,
    '定位异常日志',
    '用 | 将上一个命令的输出传给下一条命令。用 > 写入结果，>> 追加内容。',
    10,
    'grep head tail wc nl echo',
  ),
  lesson(7, '清理重复名单', '按列取值，规范大小写，再排序和去重。', 10, 'cut tr sort uniq paste'),
  lesson(8, '修复路由表', '提取表格字段，替换文本，对比改动并保存。', 12, 'sed awk diff tee'),
  lesson(
    9,
    '重建应用配置',
    '按指定格式写入多行文本，或用简化的交互式编辑器修改文件。',
    10,
    'printf echo nano vi vim',
  ),
  lesson(
    10,
    '追查失败请求',
    '把筛选、字段提取和频次统计组合成一条管道。',
    15,
    'grep awk cut sort uniq wc tee xargs',
  ),
  lesson(11, '核对值班账号', '区分登录会话、当前用户、主组与附加组。', 6, 'whoami id groups who w hostname'),
  lesson(12, '修复脚本权限', '读懂数字和符号权限，确认新文件的默认权限。', 9, 'stat chmod umask'),
  lesson(13, '移交服务文件', '在模拟主机上调整文件的属主和所属组。', 9, 'sudo chown chgrp'),
  lesson(
    14,
    '修复运行环境',
    '检查环境变量、命令来源和别名。变量与别名随当前练习保存。',
    10,
    'env printenv export unset alias unalias type which whereis help man history clear',
  ),
  lesson(
    15,
    '配置协作目录',
    '为模拟用户分配组，设置团队可用的目录权限。',
    15,
    'groupadd useradd usermod id sudo chown chmod',
  ),
  lesson(16, '清理过期日志', '查看挂载和空间占用，按大小、修改时间定位文件。', 12, 'df du lsblk find'),
  lesson(17, '从归档恢复配置', '先查看归档成员，再指定目录还原文件。', 9, 'tar file tree'),
  lesson(18, '还原交付文件', '识别归档类型，分层还原打包和压缩的文件。', 12, 'zip unzip gzip gunzip'),
  lesson(
    19,
    '评估主机负载',
    '检查主机、CPU、内存和内核消息，区分不同的资源指标。',
    12,
    'uptime free uname date lscpu nproc vmstat dmesg',
  ),
  lesson(
    20,
    '处理失控进程',
    '从进程快照识别资源占用，核对进程号后再发送信号。',
    10,
    'ps top pgrep kill pkill',
  ),
  lesson(21, '排查网关连通性', '检查虚拟接口、默认路由和网关响应。', 9, 'ip ifconfig route ping'),
  lesson(
    22,
    '核对域名解析',
    '在模拟网络中查看主机名称对应的地址并验证连通性。',
    9,
    'getent nslookup dig ping',
  ),
  lesson(23, '验证网站响应', '核对监听端口、所属进程和本机 HTTP 响应。', 12, 'ss netstat lsof curl wget'),
  lesson(
    24,
    '恢复后台服务',
    '从日志识别服务状态，区分立即启动和开机自启。',
    12,
    'systemctl service journalctl',
  ),
  lesson(
    25,
    '接管故障主机',
    '综合检查主机进程、服务日志和网络响应，完成故障恢复。',
    15,
    'ps journalctl systemctl ss curl ip ping',
  ),
]
export const chapters = ['文件与目录', '文本与管道', '用户与权限', '存储与进程', '网络与服务'].map(
  (title, index) => ({
    title,
    number: index + 1,
    lessons: lessons.slice(index * 5, index * 5 + 5),
  }),
)
export const chapterOf = (id: number) => chapters[Math.floor((id - 1) / 5)]

export function practice(): FS {
  const lines = Array.from(
    { length: 60 },
    (_, i) =>
      '09:' +
      String(i).padStart(2, '0') +
      ':00  ' +
      (i === 34 ? 'WARN  sync delayed' : 'INFO  sync completed'),
  )
  const fs = makeFS(
    {
      'notes/access.log': '200 /index\n503 /api\n503 /api\n200 /home\n',
      'notes/hosts.csv': 'name,port\napi,8080\nweb,80\n',
      '/etc/nginx/nginx.conf': 'worker_processes auto;\n',
      '/etc/app/server.conf': 'port=8080\n',
      '/etc/hosts': '127.0.0.1 localhost\n192.0.2.10 linuxlab\n',
      '/etc/os-release': 'NAME="Ubuntu"\nVERSION_ID="24.04"\n',
      '/var/log/nginx/access.log': '200 /index\n503 /api\n',
      '/var/log/nginx/access.log.1': '200 /archive\n',
      '/var/log/nginx/error.log': 'WARN upstream timeout\n',
      'notes/plan.txt': '上午  整理资料\n下午  复习命令\n',
      'notes/.theme': 'dark\n',
      'notes/journal.log': lines.join('\n') + '\n',
      'drafts/old.txt': '这是一份草稿。\n',
      'drafts/scratch.tmp': '练习用临时文件。\n',
      'notes/meeting notes.txt': '明天上午十点开会。\n',
    },
    ['copies', 'work', '/tmp', '/usr/bin', '/opt', '/srv', '/var/cache', '/etc/systemd/system'],
  )
  runFileTool(fs, 'gzip', ['-k', '~/notes/plan.txt'])
  runFileTool(fs, 'zip', ['/tmp/notes.zip', '~/notes/plan.txt'])
  fs.meta = { '/var/log/nginx/access.log.1': { size: 150 * 1024 * 1024, mtime: Date.UTC(2020, 0, 1) } }
  return fs
}

// Use plain data for both evidence and goals so the browser can restore the
// exact incident after a reload without regenerating a random answer.
type Rule =
  | { kind: 'cwd' | 'directory' | 'missing' | 'read'; path: string }
  | { kind: 'service'; path: string; active: boolean; enabled: boolean }
  | { kind: 'space'; path: string; bytes: number }
  | { kind: 'stopped'; path: string }
  | { kind: 'mode'; path: string; mode: number }
  | { kind: 'owner'; path: string; user: string; group: string }
  | { kind: 'env'; path: string; value?: string }
  | { kind: 'member'; path: string; group: string }
  | { kind: 'directories'; path: string; names: string[] }
  | { kind: 'file'; path: string; content: string }
type Goal = { text: string; rule: Rule }

export type Scenario = {
  fs: FS
  title: string
  story: string
  goals: string[]
  rootCause: string
  solution: string[]
  rules: Rule[]
  protectedFiles: Record<string, string>
  protectedJobs?: number[]
  preserveContent?: string
}

export function incident(
  title: string,
  story: string,
  fs: FS,
  goals: Goal[],
  rootCause: string,
  solution: string[],
  protectedFiles: Record<string, string>,
  preserveContent?: string,
): Scenario {
  return {
    fs,
    title,
    story,
    goals: goals.map((g) => g.text),
    rules: goals.map((g) => g.rule),
    rootCause,
    solution,
    protectedFiles,
    preserveContent,
  }
}

export function file(text: string, path: string, content: string): Goal {
  return { text, rule: { kind: 'file', path, content } }
}
export function goal(text: string, kind: 'cwd' | 'directory' | 'missing' | 'read', path: string): Goal {
  return { text, rule: { kind, path } }
}

function locate(seed: number) {
  const base = ['/srv/agents', '/opt/monitors', '/srv/collectors'][Math.floor(seed / 3) % 3]
  const areas = ['east', 'north', 'west']
  const target = base + '/' + areas[seed % 3]
  const config = ['.agent.conf', '.monitor.ini', '.node.cfg'][Math.floor(seed / 9) % 3]
  const files: Record<string, string> = { [target + '/' + config]: 'mode=active\n' }
  for (const area of areas) {
    files[base + '/' + area + '/README'] = 'Agent workspace\n'
    files[base + '/' + area + '/.version'] = '1.3\n'
  }
  return incident(
    '采集器找不到配置',
    '采集器从错误的位置启动了。' +
      base +
      ' 下有三个区域目录，只有一个保留了配置文件 ' +
      config +
      '。请定位它，保持原有文件不变。',
    makeFS(files),
    [
      goal('找到配置文件 ' + config, 'read', target + '/' + config),
      goal('进入配置文件所在的目录并停留在其中', 'cwd', target),
    ],
    '采集器需要从 ' + target + ' 启动。文件名以点开头，默认列表不会显示它。',
    ['pwd', 'ls ' + base, 'find ' + base + ' -type f -name "' + config + '"', 'cd ' + target],
    files,
  )
}

function build(seed: number) {
  const base = '/var/spool/' + ['orders', 'reports', 'billing'][seed % 3]
  const names = ['incoming', 'done', 'failed']
  const present = names[Math.floor(seed / 3) % 3]
  const marker = ['.ready', '.enabled', '.online'][Math.floor(seed / 9) % 3]
  const protectedFiles = { [base + '/' + present + '/batch-01.csv']: 'id,count\n501,17\n' }
  const missing = names.filter((n) => n !== present)
  return incident(
    '批处理队列初始化失败',
    '批处理程序找不到工作目录。' +
      base +
      ' 下应有 incoming、done、failed 三个子目录，队列根目录还需要一个空的 ' +
      marker +
      ' 文件。保留已有批次数据。',
    makeFS(protectedFiles),
    [
      { text: '确保三个队列目录都已就绪', rule: { kind: 'directories', path: base, names } },
      file('创建空文件 ' + base + '/' + marker, base + '/' + marker, ''),
    ],
    '迁移只带回了 ' + present + ' 目录。缺失的队列目录和启动标记导致初始化失败。',
    ['cd ' + base, 'ls -la', 'mkdir ' + missing.join(' '), 'touch ' + marker],
    protectedFiles,
  )
}

function restore(seed: number) {
  const app = ['shop', 'news', 'docs'][seed % 3]
  const base = '/srv/' + app
  const page = ['home.html', 'index.html', 'welcome.html'][Math.floor(seed / 3) % 3]
  const folder = ['staging', 'drafts', 'incoming'][Math.floor(seed / 9) % 3]
  const content = '<h1>' + app + ' / release ' + ((seed % 97) + 1) + '</h1>\n'
  const marker = 'release-' + ((seed % 89) + 1) + '.tmp'
  const protectedFiles = {
    [base + '/public/logo.svg']: '<svg/>\n',
    [base + '/backup/previous.html']: '<h1>Previous</h1>\n',
  }
  const files = {
    ...protectedFiles,
    [base + '/' + folder + '/' + page]: content,
    [base + '/' + marker]: 'obsolete\n',
  }
  return incident(
    '网站首页丢失',
    '上线时 ' +
      page +
      ' 被移动到了 ' +
      base +
      ' 的某个子目录。恢复首页并保留一份独立备份。根目录的 ' +
      marker +
      ' 已废弃，保留原有图标和历史备份。',
    makeFS(files),
    [
      file('将原始首页恢复到 ' + base + '/public/' + page, base + '/public/' + page, content),
      file('在 ' + base + '/backup/ 下保留同名副本', base + '/backup/' + page, content),
      goal('移除错放位置的首页', 'missing', base + '/' + folder + '/' + page),
      goal('清理 ' + base + '/' + marker, 'missing', base + '/' + marker),
    ],
    '首页被误放在 ' + folder + ' 目录。恢复上线文件前保留一个副本，可以降低误操作造成的数据损失。',
    [
      'cd ' + base,
      'ls -F',
      'ls ' + folder + ' public backup',
      'cp ' + folder + '/' + page + ' backup/',
      'mv ' + folder + '/' + page + ' public/',
      'rm ' + marker,
    ],
    protectedFiles,
    content,
  )
}

function repair(seed: number) {
  const service = ['gateway', 'proxy', 'router'][Math.floor(seed / 3) % 3]
  const base = '/etc/' + service
  const log = '/var/log/' + service + '.log'
  const ports = [8100, 8200, 8300].map((p) => p + (Math.floor(seed / 9) % 77))
  const choices = ['blue.conf', 'green.conf', 'red.conf']
  const chosen = seed % 3
  const candidate = base + '/available/' + choices[chosen]
  const files: Record<string, string> = {
    [log]:
      Array.from(
        { length: 44 },
        (_, i) =>
          '08:' +
          String(i).padStart(2, '0') +
          ':00 ' +
          (i === 38 ? 'ERROR 连接失败，预期端口 ' + ports[chosen] + '，当前端口 8000' : 'INFO 检查上游连接'),
      ).join('\n') + '\n',
  }
  choices.forEach(
    (name, i) => (files[base + '/available/' + name] = 'upstream=localhost\nport=' + ports[i] + '\n'),
  )
  const active = base + '/active.conf'
  return incident(
    '网关连接失败',
    '网关日志报告端口不匹配。根据日志与候选配置定位正确版本，修复正在使用的配置。原始日志和候选文件都要保留。',
    makeFS({ ...files, [active]: 'upstream=localhost\nport=8000\n' }),
    [
      goal('阅读 ' + log + '，确认期望端口', 'read', log),
      goal('在 ' + base + '/available/ 中阅读匹配的候选配置', 'read', candidate),
      file('使 ' + active + ' 与正确候选配置完全一致', active, files[candidate]),
    ],
    '网关当前使用 8000 端口，但上游监听 ' +
      ports[chosen] +
      '。只有 ' +
      choices[chosen] +
      ' 与日志中的预期端口一致。',
    [
      'less ' + log,
      'cd ' + base,
      'cat active.conf',
      'ls available',
      'cat ' + choices.map((n) => 'available/' + n).join(' '),
      'cp available/' + choices[chosen] + ' active.conf',
    ],
    files,
  )
}

function handover(seed: number) {
  const service = ['atlas', 'river', 'orbit'][Math.floor(seed / 3) % 3]
  const base = '/opt/' + service
  const log = base + '/deploy.log'
  const release = ['v17', 'v18', 'v19'][seed % 3]
  const dir = ['.releases', '.packages', '.builds'][Math.floor(seed / 9) % 3]
  const files: Record<string, string> = {
    [log]: 'INFO 发布目标 ' + release + '\nERROR 缺少运行目录及配置，启动中止\nWARN 旧的发布锁已失效\n',
  }
  for (const version of ['v17', 'v18', 'v19'])
    files[base + '/' + dir + '/' + version + '.conf'] = 'app=' + service + '\nrelease=' + version + '\n'
  const config = base + '/runtime/app.conf'
  const target = dir + '/' + release + '.conf'
  return incident(
    '发布中断，应用无法启动',
    '你刚接管 ' +
      base +
      '。发布时运行目录丢失，服务器保留了多个版本的配置和一份部署日志。按本次发布要求恢复运行环境，保留日志与全部版本文件。',
    makeFS({ ...files, [base + '/deploy.lock']: 'stale\n' }),
    [
      goal('阅读 ' + log + '，确认本次发布的版本', 'read', log),
      goal('恢复 ' + base + '/runtime 目录', 'directory', base + '/runtime'),
      file('从本机版本库恢复目标版本到 ' + config, config, files[base + '/' + target]),
      file('在 runtime 下创建空标记 .ready', base + '/runtime/.ready', ''),
      goal('清理失效的 ' + base + '/deploy.lock', 'missing', base + '/deploy.lock'),
    ],
    '运行目录和启动标记被清空，发布进程留下了失效的锁。日志指定的是 ' +
      release +
      '，对应的配置保存在隐藏目录 ' +
      dir +
      ' 中。',
    [
      'cd ' + base,
      'ls -la',
      'cat deploy.log',
      'ls ' + dir,
      'cat ' + target,
      'mkdir runtime',
      'cp ' + target + ' runtime/app.conf',
      'touch runtime/.ready',
      'rm deploy.lock',
    ],
    files,
  )
}

export function challenge(id: number, seed: number): Scenario {
  seed = Math.abs(Math.trunc(seed))
  if (id >= 19) {
    const scene = hostScenario(id, seed)
    if (id === 19 || id === 20)
      scene.protectedJobs = scene.fs.system!.jobs.filter((j) => id === 19 || j.cpu < 90).map((j) => j.pid)
    return scene
  }
  if (id >= 16) return archiveScenario(id, seed)
  if (id >= 11) return identityScenario(id, seed)
  if (id >= 6) return textScenario(id, seed)
  const make = [locate, build, restore, repair, handover][id - 1]
  if (!make) throw new RangeError('未知的 Linux 关卡')
  return make(seed)
}

export function grade(s: Scenario, read: string[]): { checks: boolean[]; fatal?: string } {
  const { fs } = s
  const checks = s.rules.map((rule) => {
    const path = rule.path
    switch (rule.kind) {
      case 'service': {
        const service = fs.system?.services[path]
        return service?.active === rule.active && service?.enabled === rule.enabled
      }
      case 'space':
        return (
          Object.keys(fs.files)
            .filter((name) => within(name, path))
            .reduce((used, name) => used + fileSize(fs, name), 0) <= rule.bytes
        )
      case 'stopped':
        return !!fs.system && !fs.system.jobs.some((j) => String(j.pid) === path)
      case 'mode':
        return (fs.dirs.includes(path) || Object.hasOwn(fs.files, path)) && modeOf(fs, path) === rule.mode
      case 'owner':
        return fs.meta?.[path]?.owner === rule.user && fs.meta?.[path]?.group === rule.group
      case 'env':
        return fs.variables?.[path] === rule.value
      case 'member':
        return !!fs.accounts?.users[path]?.extra.includes(rule.group)
      case 'cwd':
        return fs.cwd === path
      case 'directory':
        return fs.dirs.includes(path)
      case 'directories':
        return rule.names.every((name) => fs.dirs.includes(path + '/' + name))
      case 'missing':
        return !Object.hasOwn(fs.files, path) && !fs.dirs.includes(path)
      case 'file':
        return fs.files[path] === rule.content
      case 'read':
        return read.includes(path)
    }
  })
  if (s.protectedJobs?.some((pid) => !fs.system?.jobs.some((j) => j.pid === pid)))
    return { checks, fatal: '已停止需要保留的任务，请重新核对进程号后再试。' }
  const damaged = Object.entries(s.protectedFiles).find(([path, content]) => fs.files[path] !== content)
  if (damaged) return { checks, fatal: '受保护的文件 ' + damaged[0] + ' 已被移走或改写，请重试本关。' }
  if (s.preserveContent && !Object.values(fs.files).includes(s.preserveContent))
    return { checks, fatal: '原始首页的最后一份副本已丢失，请重试本关。' }
  return { checks }
}
