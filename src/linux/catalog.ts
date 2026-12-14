import { fileCommands } from './fileTools'
import { textCommands } from './text'
import { systemCommands } from './system'
import { localCommands } from './local'
export type Command = {
  name: string
  label: string
  usage: string
  body: string
  example: string
  extraExamples?: string[]
  flags?: string[]
}
export type Lesson = { id: number; title: string; summary: string; minutes: number; commands: Command[] }

const navigation: Command[] = [
  {
    name: 'pwd',
    label: '查看当前位置',
    usage: 'pwd',
    body: '输入 pwd 并按回车，终端会显示当前目录的完整路径。例如 /home/student，其中最前面的 / 代表根目录。',
    example: 'pwd',
  },
  {
    name: 'ls',
    label: '列出目录内容',
    usage: 'ls [选项] [路径…]',
    body: '省略路径时查看当前目录。多个路径之间用空格分隔。选项可以合并，例如 -la 等同于 -l -a。',
    example: 'ls -la ~/notes',
    flags: [
      '-a 显示以点开头的隐藏项',
      '-l 显示类型、权限和大小等详情',
      '-h 配合 -l 使用易读的容量单位',
      '-F 在目录名后加 /',
      '-t 按修改时间排序，-S 按大小排序，-r 反向排列',
    ],
  },
  {
    name: 'cd',
    label: '切换工作目录',
    usage: 'cd [目录]',
    body: '以 / 开头的路径从根目录出发，其他相对路径从当前位置出发。.. 代表上一级，. 代表当前目录，~ 代表主目录。路径含空格时用引号括起来。',
    example: 'cd ~/notes',
    flags: ['cd .. 返回上级目录', 'cd ~ 回到主目录（也可以只输入 cd）'],
  },
]
const creation: Command[] = [
  {
    name: 'mkdir',
    label: '创建目录',
    usage: 'mkdir [选项] 目录…',
    body: '创建一个或多个目录。默认要求父目录已经存在。',
    example: 'mkdir -p ~/work/2026/reports',
    flags: ['-p 自动补齐父目录，已有目录保持不变'],
  },
  {
    name: 'touch',
    label: '创建空文件',
    usage: 'touch [选项] 文件…',
    body: '在已有目录中创建空文件。对已有文件操作不会清空内容。也可刷新文件的模拟修改时间。',
    example: 'touch ~/notes/todo.txt',
    flags: ['-c 文件不存在时不创建', "-d '10 days ago' 将修改时间设置为十天前，也可以输入 YYYY-MM-DD"],
  },
]
const transfer: Command[] = [
  {
    name: 'cp',
    label: '复制文件',
    usage: 'cp [选项] 源 目标',
    body: '复制文件，源文件保留。目标是目录时沿用原名。目标是已有文件时可能覆盖内容。',
    example: 'cp ~/notes/plan.txt ~/copies/',
    flags: ['-r 递归复制目录及内容', '-v 显示复制过程'],
  },
  {
    name: 'mv',
    label: '移动或重命名',
    usage: 'mv [选项] 源 目标',
    body: '移动文件或目录，也可在原目录改名。先核对目标路径，避免覆盖同名文件。',
    example: 'mv ~/drafts/old.txt ~/drafts/new.txt',
    flags: ['-v 显示移动过程'],
  },
  {
    name: 'rm',
    label: '删除文件',
    usage: 'rm [选项] 文件…',
    body: '删除指定文件。删除不会经过回收站，先查看文件名和所在目录，确认只处理预期的文件。',
    example: 'rm ~/drafts/scratch.tmp',
    flags: ['-r 递归删除目录及内容，谨慎使用', '-f 忽略不存在的文件，不再询问'],
  },
]
const reading: Command[] = [
  {
    name: 'cat',
    label: '输出文件内容',
    usage: 'cat [选项] 文件…',
    body: '顺序输出一个或多个文件的内容，适合快速对照短文本。',
    example: 'cat -n ~/notes/plan.txt',
    flags: ['-n 为输出行编号'],
  },
  {
    name: 'less',
    label: '分页查看',
    usage: 'less [选项] 文件',
    body: '分页查看长文本，可以来回滚动。阅读结束后按 q 退出。',
    example: 'less -N ~/notes/journal.log',
    flags: ['-N 显示行号'],
  },
  {
    name: 'more',
    label: '按页阅读',
    usage: 'more 文件',
    body: '按页阅读文本，适合从头向后浏览。按空格翻页，按 q 退出。',
    example: 'more ~/notes/journal.log',
  },
]

const all = [
  ...navigation,
  ...creation,
  ...transfer,
  ...reading,
  ...fileCommands,
  ...localCommands,
  ...textCommands,
  ...systemCommands,
]
export const manual = new Map(all.map((c) => [c.name, c]))
export const commandNames = [...manual.keys()].sort()
export function commandsFor(names: string): Command[] {
  return names
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => {
      const entry = manual.get(name)
      if (!entry) throw Error('缺少命令说明 ' + name)
      return entry
    })
}

export const topics = [
  ['文件与目录', 'pwd ls cd find tree file mkdir rmdir touch cp mv rm basename dirname realpath ln readlink'],
  ['阅读与编辑', 'cat less more head tail nl nano vi vim echo printf'],
  ['文本与管道', 'grep wc sort uniq cut paste tr sed awk tee diff xargs'],
  ['用户与权限', 'whoami id groups who w sudo useradd groupadd usermod chmod chown chgrp umask stat'],
  ['终端与环境', 'man help history clear env printenv export unset alias unalias type which whereis'],
  ['空间与归档', 'du df lsblk tar gzip gunzip zip unzip'],
  ['系统与进程', 'hostname uname date uptime lscpu nproc free vmstat dmesg ps top pgrep kill pkill'],
  [
    '网络与服务',
    'ip ifconfig route ping ss netstat lsof getent dig nslookup curl wget systemctl service journalctl',
  ],
].map(([title, names]) => ({ title, commands: commandsFor(names) }))

export function help(name?: string) {
  if (!name)
    return (
      topics.map((t) => t.title + '\n  ' + t.commands.map((c) => c.name).join('  ')).join('\n\n') +
      '\n\nhelp 命令名  查看用法    man 命令名  分页阅读\n↑ ↓  历史命令    Tab  补全    Ctrl + L  清屏    q  退出分页阅读'
    )
  const c = manual.get(name)
  if (!c) throw Error('没有找到该命令的手册')
  return [
    c.name + '  ' + c.label,
    '用法  ' + c.usage,
    c.body,
    ...(c.flags ?? []),
    '示例  ' + c.example,
    ...(c.extraExamples ?? []),
  ].join('\n')
}
