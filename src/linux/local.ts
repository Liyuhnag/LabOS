import type { Command } from './catalog'
import {
  entries,
  exists,
  fail,
  home,
  base,
  writeFile,
  metaFor,
  modeOf,
  parent,
  permissions,
  requireAccess,
  resolvePath,
  within,
  type FS,
  type ShellResult,
} from './fs'
import { fileSize } from './fileTools'

function doc(
  name: string,
  label: string,
  usage: string,
  body: string,
  example: string,
  flags?: string[],
): Command {
  return { name, label, usage, body, example, flags }
}
export const localCommands: Command[] = [
  doc(
    'ln',
    '创建符号链接',
    'ln -s 目标 链接名',
    '链接记录目标路径。相对目标从链接所在的目录开始解析，删除链接会保留目标。本实验只模拟符号链接。',
    'ln -s ~/notes/plan.txt ~/work/plan-link',
  ),
  doc(
    'readlink',
    '查看链接目标',
    'readlink [-f] 链接',
    '显示符号链接记录的目标，-f 展开链接并输出绝对路径。',
    'ln -s ~/notes/plan.txt ~/work/shortcut && readlink ~/work/shortcut',
  ),
  doc(
    'xargs',
    '把输入转成参数',
    'xargs [-0] [-n 数量] 命令 [参数…]',
    '把管道文本分批作为下一条命令的参数。路径含空格时，配合 find -print0 和 xargs -0 保留完整文件名。',
    'find ~/notes -name "*.txt" -print0 | xargs -0 wc -l',
  ),
  doc(
    'echo',
    '输出文本',
    'echo [-n] 文本…',
    '默认在结尾加换行。> 覆盖写入，>> 追加到文件。双引号中的变量会展开，单引号保留原文。',
    'echo "hello $USER" > ~/work/hello.txt',
  ),
  doc(
    'printf',
    '格式化输出',
    'printf 格式 [参数…]',
    '%s 填入文本，%d 填入整数，\\n 换行，\\t 插入制表符。',
    "printf '%s\\n' alpha beta",
  ),
  doc('whoami', '查看当前用户', 'whoami', '显示执行当前命令的有效用户名。', 'whoami'),
  doc('hostname', '查看主机名', 'hostname [-I]', '显示模拟主机名称，-I 显示本机地址。', 'hostname'),
  doc(
    'id',
    '查看账号标识',
    'id [-u|-g|-G] [-n] [用户]',
    '查看用户 ID、主组和附加组。-n 以名字代替编号。',
    'id -un',
  ),
  doc('groups', '列出所属组', 'groups [用户…]', '不指定用户时，查看当前账号所属的组。', 'groups student'),
  doc('who', '查看登录用户', 'who', '列出当前登录会话和虚拟终端。', 'who'),
  doc('w', '查看在线会话', 'w', '查看登录用户及正在运行的命令。', 'w'),
  doc(
    'sudo',
    '用管理员身份执行',
    'sudo 命令 [参数…]',
    '仅在这条模拟命令中使用 root 身份。不会启动本机程序，也不需要输入密码。',
    'sudo whoami',
  ),
  doc(
    'stat',
    '查看文件元数据',
    'stat [-c 格式] 路径…',
    '检查大小、权限和所有者。-c 自定义显示，%a 输出八进制权限，%U 和 %G 输出属主与组。',
    "stat -c '%a %U %G %n' ~/notes/plan.txt",
  ),
  doc(
    'chmod',
    '改变访问权限',
    'chmod [-R] 模式 路径…',
    '按属主、组、其他用户依次设置。读 r 为 4，写 w 为 2，执行 x 为 1，目录的 x 允许进入。',
    'chmod 640 ~/notes/plan.txt',
    ['u+x 给文件属主增加执行权限', 'go-w 移除组和其他用户的写权限', '-R 对目录和下级内容一起生效'],
  ),
  doc(
    'chown',
    '修改文件属主',
    'chown [-R] 用户[:组] 路径…',
    '更换属主通常需要管理员权限。可以同时更换所属组。',
    'sudo chown root:root ~/drafts/old.txt',
  ),
  doc(
    'chgrp',
    '修改所属组',
    'chgrp [-R] 组 路径…',
    '修改文件的组归属。普通用户仅能将自己的文件交给自己所在的组。',
    'chgrp users ~/notes/plan.txt',
  ),
  doc(
    'umask',
    '默认权限掩码',
    'umask [八进制掩码]',
    '新文件从 666、目录从 777 中去掉掩码指定位。设置 027 后默认分别为 640 和 750。',
    'umask 027',
  ),
  doc(
    'useradd',
    '创建模拟用户',
    'sudo useradd [-m] 用户',
    '在当前实验中添加普通用户，-m 同时创建家目录。',
    'sudo useradd -m learner',
  ),
  doc('groupadd', '新建用户组', 'sudo groupadd 组', '添加可分配给用户或文件的组。', 'sudo groupadd editors'),
  doc(
    'usermod',
    '调整附加组',
    'sudo usermod -aG 组列表 用户',
    '-aG 追加成员关系，多个组用逗号分隔。用 id 查看结果。',
    'sudo usermod -aG users www-data',
  ),
  doc('env', '列出环境变量', 'env', '查看当前模拟会话的环境变量。', 'env'),
  doc(
    'printenv',
    '读取环境变量',
    'printenv [变量名…]',
    '按名称查看变量值，不写参数时列出全部变量。',
    'printenv HOME',
  ),
  doc(
    'export',
    '设置环境变量',
    'export 变量名=值…',
    '将变量保留到本实验的后续命令。通过 $变量名 读取。',
    'export APP_ENV=dev',
  ),
  doc('unset', '清除自定义变量', 'unset 变量名…', '删除本次练习中设置的变量。', 'unset APP_ENV'),
  doc(
    'alias',
    '定义命令别名',
    'alias [名称=命令]',
    '用短名称代替常用命令和参数。省略参数列出所有别名。',
    "alias ll='ls -lh'",
  ),
  doc('unalias', '删除命令别名', 'unalias 名称', '取消已设置的命令别名。', "alias ll='ls -lh' && unalias ll"),
  doc('which', '定位可执行命令', 'which 程序…', '查看模拟系统中程序的安装路径。', 'which grep'),
  doc('type', '辨别命令来源', 'type 命令…', '区分内建命令、别名和外部程序。', 'type cd ls'),
  doc('whereis', '查找程序与手册', 'whereis 程序…', '显示模拟的程序路径和手册路径。', 'whereis find'),
  doc('man', '阅读命令手册', 'man 命令', '打开本实验支持的用法和选项，按 q 返回。', 'man find'),
  doc(
    'help',
    '查看命令列表',
    'help [命令]',
    '不指定命令时列出所有可用命令，也可单独查看某条命令的用法。',
    'help find',
  ),
  doc('history', '命令历史', 'history [条数]', '查看本终端的历史命令，方向键可以快速调回。', 'history 10'),
  doc('clear', '清空屏幕', 'clear', '清除屏幕显示，保留文件与命令历史。', 'clear'),
  ...['nano', 'vi', 'vim'].map((name) =>
    doc(
      name,
      name === 'nano' ? '编辑文本' : '模态编辑文本',
      name + ' 文件',
      name === 'nano'
        ? '在简化编辑器中直接输入。Ctrl + O 保存，Ctrl + X 离开。'
        : '在简化编辑器中按 i 输入，Esc 返回普通模式，输入 :wq 保存并退出或 :q! 放弃修改。',
      name + ' ~/notes/plan.txt',
    ),
  ),
]

type Account = { uid: number; gid: number; group: string; extra: string[] }
export type Accounts = { users: Record<string, Account>; groups: Record<string, number> }
function accounts(fs: FS): Accounts {
  return (fs.accounts ??= {
    users: {
      student: { uid: 1000, gid: 1000, group: 'student', extra: ['sudo', 'users'] },
      root: { uid: 0, gid: 0, group: 'root', extra: [] },
      'www-data': { uid: 33, gid: 33, group: 'www-data', extra: [] },
    },
    groups: { root: 0, student: 1000, sudo: 27, users: 100, 'www-data': 33 },
  })
}

export function environment(fs: FS): Record<string, string> {
  return {
    SHELL: '/bin/bash',
    USER: fs.elevated ? 'root' : 'student',
    HOME: home,
    HOSTNAME: 'linuxlab',
    PATH: '/usr/local/bin:/usr/bin:/bin',
    PWD: fs.cwd,
    OLDPWD: fs.previous ?? '',
    ...fs.variables,
  }
}

function changeMode(old: number, mode: string) {
  if (/^[0-7]{3,4}$/.test(mode) && parseInt(mode, 8) <= 0o777) return parseInt(mode, 8)
  for (const clause of mode.split(',')) {
    const match = /^([ugoa]*)([-+=])([rwx]*)$/.exec(clause)
    if (!match) fail('invalid mode: ' + mode)
    const [, who, op, bits] = match
    let mask = 0,
      access = 0
    for (const [i, c] of [...'ugo'].entries())
      if (!who || who.includes('a') || who.includes(c)) {
        const shift = (2 - i) * 3
        mask |= 7 << shift
        access |=
          ((bits.includes('r') ? 4 : 0) | (bits.includes('w') ? 2 : 0) | (bits.includes('x') ? 1 : 0)) <<
          shift
      }
    old = op === '+' ? old | access : op === '-' ? old & ~access : (old & ~mask) | access
  }
  return old
}
function properties(fs: FS, cmd: string, args: string[]): ShellResult {
  const paths = new Set<string>()
  const output: string[] = []
  const recursive = args[0] === '-R'
  if (recursive) args.shift()
  const format = cmd === 'stat' && args[0] === '-c' ? args.splice(0, 2)[1] : undefined
  const mode = cmd === 'stat' ? '' : args.shift()
  if (mode === undefined || !args.length) fail('missing operand')
  for (const operand of args) {
    const path = resolvePath(fs, operand)
    if (!exists(fs, path)) fail(operand + ': No such file or directory')
    paths.add(path)
    if (recursive) for (const child of entries(fs)) if (within(child, path)) paths.add(child)
  }
  for (const path of paths) {
    const file = metaFor(fs, path)
    const owner = file.owner ?? 'student',
      group = file.group ?? 'student'
    if (cmd === 'stat') {
      const bits = modeOf(fs, path)
      const info: Record<string, string> = {
        a: bits.toString(8),
        U: owner,
        G: group,
        n: path,
        s: String(fileSize(fs, path)),
        A: (fs.dirs.includes(path) ? 'd' : '-') + permissions(bits),
      }
      output.push(
        format !== undefined
          ? format.replace(/%([aUGnsA])/g, (_, key) => info[key])
          : '  File: ' +
              path +
              '\n  Size: ' +
              info.s +
              '\nAccess: (' +
              info.a.padStart(4, '0') +
              '/' +
              info.A +
              ')  Uid: ' +
              owner +
              '  Gid: ' +
              group,
      )
      continue
    }
    if (!fs.elevated && owner !== 'student') fail(path + ': Operation not permitted')
    if (cmd === 'chmod') file.mode = changeMode(modeOf(fs, path), mode)
    else {
      const [user, team, ...extra] = cmd === 'chgrp' ? ['', mode] : mode.split(':')
      const db = accounts(fs)
      if (
        extra.length ||
        (!user && !team) ||
        (user && !Object.hasOwn(db.users, user)) ||
        (team && !Object.hasOwn(db.groups, team))
      )
        fail('invalid owner or group: ' + mode)
      if (
        !fs.elevated &&
        ((user && user !== owner) || (team && ![...db.users.student.extra, 'student'].includes(team)))
      )
        fail(path + ': Operation not permitted')
      if (user) file.owner = user
      if (team) file.group = team
    }
  }
  return { output: output.join('\n'), read: cmd === 'stat' ? [...paths].map((p) => '@stat:' + p) : [] }
}
function formatPrint(args: string[]) {
  const template = (args.shift() ?? '').replace(/\\([nt\\])/g, (_, c) =>
    c === 'n' ? '\n' : c === 't' ? '\t' : '\\',
  )
  let text = '',
    i = 0
  do {
    const start = i
    text += template.replace(/%([%sd])/g, (_, spec) => {
      if (spec === '%') return '%'
      const value = args[i++] ?? ''
      return spec === 's' ? value : String(parseInt(value, 10) || 0)
    })
    if (text.length > 524288) fail('输出过长')
    if (i === start) break
  } while (i < args.length)
  return text
}
const validName = (value: string) =>
  /^[a-zA-Z_][\w-]{0,31}$/.test(value) && !Object.hasOwn(Object.prototype, value)
export function runLocal(fs: FS, cmd: string, args: string[], names: string[]): ShellResult {
  const answer = (output = '', read: string[] = []): ShellResult => ({ output, read })
  const actor = fs.elevated ? 'root' : 'student'
  if (cmd === 'ln') {
    if (args.length !== 3 || !['-s', '-sf', '-fs'].includes(args[0])) fail('usage: ln -s TARGET LINK')
    const target = args[1].replace(/^~(?=\/|$)/, home)
    if (!target || target.length > 4096) fail('invalid link target')
    let path = resolvePath(fs, args[2], false)
    if (fs.dirs.includes(path)) path += '/' + base(target)
    if (exists(fs, path)) {
      if (!args[0].includes('f') || fs.dirs.includes(path)) fail(path + ': File exists')
      delete fs.files[path]
      if (fs.meta) delete fs.meta[path]
    }
    writeFile(fs, path, target)
    Object.assign(metaFor(fs, path), { link: target, mode: 0o777 })
    return answer()
  }
  if (cmd === 'readlink') {
    const physical = args[0] === '-f'
    if (physical) args.shift()
    if (!args.length) fail('missing operand')
    return answer(
      args
        .map((name) => {
          const path = resolvePath(fs, name, physical)
          if (physical) return path
          const link = fs.meta?.[path]?.link
          if (!link) fail(name + ': not a symbolic link')
          return link
        })
        .join('\n'),
    )
  }
  if (cmd === 'printf') return answer(formatPrint(args))
  if (cmd === 'whoami') return answer(actor, ['@whoami'])
  if (cmd === 'hostname') return answer(args[0] === '-I' ? '192.0.2.10' : 'linuxlab', ['@hostname'])
  if (cmd === 'who' || cmd === 'w')
    return answer(
      (cmd === 'w' ? 'USER     TTY     FROM       WHAT\n' : '') + 'student  pts/0   local      bash',
      ['@who'],
    )
  if (['vi', 'vim', 'nano'].includes(cmd)) {
    if (args.length !== 1) fail('请指定一个要编辑的文件')
    const path = resolvePath(fs, args[0])
    if (fs.dirs.includes(path)) fail('Is a directory')
    if (!fs.dirs.includes(parent(path))) fail('No such directory')
    if (exists(fs, path)) requireAccess(fs, path, 'r')
    return { output: '', editor: { program: cmd, path, content: fs.files[path] ?? '' } }
  }
  if (cmd === 'umask') {
    if (!args.length) return answer((fs.mask ?? 0o022).toString(8).padStart(4, '0'))
    if (!/^0?[0-7]{3}$/.test(args[0])) fail('invalid mask')
    fs.mask = parseInt(args[0], 8)
    return answer()
  }
  if (['stat', 'chmod', 'chown', 'chgrp'].includes(cmd)) return properties(fs, cmd, args)
  if (['env', 'printenv', 'export', 'unset'].includes(cmd)) {
    const env = environment(fs)
    if (cmd === 'printenv' && args.length)
      return answer(args.map((k) => (Object.hasOwn(env, k) ? env[k] : '')).join('\n'), ['@env'])
    if (cmd === 'env' || cmd === 'printenv' || !args.length)
      return answer(
        Object.entries(env)
          .map(([k, v]) => k + '=' + v)
          .join('\n'),
        ['@env'],
      )
    const vars = (fs.variables ??= {})
    for (const arg of args) {
      const [name, ...value] = arg.split('=')
      if (!validName(name) || name.includes('-') || Object.keys(vars).length > 128) fail('invalid variable')
      if (cmd === 'unset') delete vars[name]
      else {
        const text = value.join('=')
        if (text.length > 8192) fail('变量值过长')
        vars[name] = text
      }
    }
    return answer()
  }
  if (cmd === 'alias' || cmd === 'unalias') {
    const aliases = (fs.aliases ??= {})
    if (!args.length)
      return answer(
        Object.entries(aliases)
          .map(([k, v]) => 'alias ' + k + "='" + v + "'")
          .join('\n'),
      )
    for (const arg of args) {
      const [key, ...values] = arg.split('=')
      if (!validName(key) || Object.keys(aliases).length > 64) fail('invalid alias')
      if (cmd === 'unalias') delete aliases[key]
      else if (!values.length && Object.hasOwn(aliases, key)) return answer(key + '=' + aliases[key])
      else if (!values.length) fail('alias not found')
      else aliases[key] = values.join('=')
    }
    return answer()
  }
  if (['type', 'which', 'whereis'].includes(cmd)) {
    return answer(
      args
        .map((k) => {
          if (!names.includes(k) && !Object.hasOwn(fs.aliases ?? {}, k)) fail(k + ': not found')
          const path = '/usr/bin/' + k
          if (cmd === 'type')
            return (
              k +
              ' is ' +
              (fs.aliases?.[k]
                ? 'an alias for ' + fs.aliases[k]
                : [
                      'cd',
                      'pwd',
                      'alias',
                      'export',
                      'type',
                      'echo',
                      'history',
                      'help',
                      'umask',
                      'unset',
                      'printf',
                    ].includes(k)
                  ? 'a shell builtin'
                  : path)
            )
          return cmd === 'which' ? path : k + ': ' + path + ' /usr/share/man/man1/' + k + '.1.gz'
        })
        .join('\n'),
    )
  }
  const db = accounts(fs)
  if (cmd === 'id' || cmd === 'groups') {
    const flags = args.filter((a) => a.startsWith('-')).join('')
    const targets = args.filter((a) => !a.startsWith('-'))
    if (!targets.length) targets.push(actor)
    return answer(
      targets
        .map((user) => {
          if (!Object.hasOwn(db.users, user)) fail(user + ': no such user')
          const acct = db.users[user]
          const teams = [acct.group, ...acct.extra]
          if (cmd === 'groups') return (args.length ? user + ' : ' : '') + teams.join(' ')
          const names = flags.includes('n')
          if (flags.includes('u')) return names ? user : String(acct.uid)
          if (flags.includes('g')) return names ? acct.group : String(acct.gid)
          if (flags.includes('G')) return teams.map((g) => (names ? g : db.groups[g])).join(' ')
          return (
            'uid=' +
            acct.uid +
            '(' +
            user +
            ') gid=' +
            acct.gid +
            '(' +
            acct.group +
            ') groups=' +
            teams.map((g) => db.groups[g] + '(' + g + ')').join(',')
          )
        })
        .join('\n'),
      targets.map((t) => '@id:' + t),
    )
  }
  if (['useradd', 'groupadd', 'usermod'].includes(cmd)) {
    if (!fs.elevated) fail('Permission denied')
    const name = args.at(-1)
    if (!name || !validName(name) || Object.keys(db.groups).length > 256) fail('invalid name')
    if (cmd === 'usermod') {
      if (!Object.hasOwn(db.users, name) || args[0] !== '-aG' || args.length !== 3)
        fail('usage: usermod -aG GROUP USER')
      for (const team of args[1].split(',')) {
        if (!Object.hasOwn(db.groups, team)) fail('group does not exist')
        if (!db.users[name].extra.includes(team)) db.users[name].extra.push(team)
      }
    } else {
      if (Object.hasOwn(db.groups, name)) fail(name + ' already exists')
      const gid = 1000 + Object.keys(db.groups).length
      db.groups[name] = gid
      if (cmd === 'useradd') {
        db.users[name] = { uid: 1000 + Object.keys(db.users).length, gid, group: name, extra: [] }
        if (args.includes('-m')) {
          const dir = '/home/' + name
          if (!fs.dirs.includes(dir)) {
            fs.dirs.push(dir)
            Object.assign(metaFor(fs, dir), { owner: name, group: name, mode: 0o750 })
          }
        }
      }
    }
    return answer()
  }
  fail('command not found')
}
