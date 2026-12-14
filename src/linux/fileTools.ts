import type { Command } from './catalog'
import {
  resolvePath,
  writeFile,
  requireAccess,
  type FS,
  type ShellResult,
  checkName,
  entries,
  maxEntries,
  metaFor,
  fail,
  exists,
  within as under,
  parent,
  maxText,
} from './fs'

export const fileCommands: Command[] = [
  {
    name: 'find',
    label: '按条件查找',
    usage: 'find [起点…] [条件…]',
    body: '从指定位置向下搜索，包括隐藏项。省略起点时从当前目录开始。给通配符加引号，让 find 在每层目录匹配。多个条件默认需要同时满足。',
    example: 'find ~/notes -type f -name "*.txt"',
    extraExamples: [
      'find /etc -type f -name "*.conf"',
      'find . -type d',
      'find /var/log -size +100M',
      'find . -type f -mtime -7',
      'find . -empty',
    ],
    flags: [
      '-name "*.conf" 按文件名匹配，-iname 忽略大小写',
      '-path "*/logs/*" 匹配完整路径',
      '-type f 查普通文件，-type d 查目录，-type l 查符号链接',
      '-print0 用空字符分隔路径，配合 xargs -0 处理空格',
      '-size +100M 大于 100 MiB，-size 0c 大小为零字节',
      '-mtime -7 最近 7 天内修改，-mmin -30 最近 30 分钟',
      '-empty 空文件或空目录',
      '-maxdepth 1 只检查起点及它的直接子项',
      '-user student 按属主筛选，-perm 644 按权限筛选',
      '-o 表示满足任意一侧，! 取反',
    ],
  },
  {
    name: 'tree',
    label: '查看目录树',
    usage: 'tree [-ad] [-L 层数] [目录…]',
    body: '按层级展示子目录与文件，默认从当前目录开始。',
    example: 'tree -a -L 2 ~/notes',
    flags: ['-a 包括隐藏项', '-d 仅列目录', '-L 2 最多向下显示两层'],
  },
  {
    name: 'file',
    label: '识别文件类型',
    usage: 'file [-b] 路径…',
    body: '检查目录、空文件、文本或模拟归档的类型。扩展名只能作为参考。',
    example: 'file ~/notes/plan.txt',
    flags: ['-b 省略文件名'],
  },
  {
    name: 'du',
    label: '统计空间占用',
    usage: 'du [-ahsc] [-d 层数] [路径…]',
    body: '累加目录下各文件的磁盘占用。默认按 KiB 显示，本实验按 4 KiB 分配块估算。',
    example: 'du -sh ~/notes',
    flags: [
      '-a 包括每个文件',
      '-h 使用易读单位',
      '-s 只输出每个起点的合计',
      '-c 最后显示总计',
      '-b 显示表观字节数',
    ],
  },
  {
    name: 'basename',
    label: '提取文件名',
    usage: 'basename 路径 [后缀]',
    body: '去掉前面的目录部分。如果指定后缀且恰好匹配，还会去掉后缀。',
    example: 'basename ~/notes/plan.txt .txt',
  },
  {
    name: 'dirname',
    label: '提取目录部分',
    usage: 'dirname 路径…',
    body: '去掉路径最后一部分。单独的文件名会得到一个点，表示当前目录。',
    example: 'dirname ~/notes/plan.txt',
  },
  {
    name: 'realpath',
    label: '展开绝对路径',
    usage: 'realpath [-e] 路径…',
    body: '将相对路径转成绝对路径，并整理其中的 . 和 ..。',
    example: 'realpath ~/notes/../work',
    flags: ['-e 要求目标存在'],
  },
  {
    name: 'rmdir',
    label: '移除空目录',
    usage: 'rmdir [-p] 目录…',
    body: '只删除空目录。目录里有文件时会报错，隐藏项也算在内。',
    example: 'mkdir ~/work/empty && rmdir ~/work/empty',
    flags: ['-p 继续尝试删除空的上层目录'],
  },
  {
    name: 'tar',
    label: '打包与还原',
    usage: 'tar -czf 包名 路径… | tar -tf 包名 | tar -xzf 包名 [-C 目录]',
    body: '把多个文件及目录结构存入一个归档。解包前可先核对成员名称，避免覆盖同名文件。实验使用模拟归档格式。',
    example: 'tar -czf ~/work/notes.tar.gz -C ~ notes',
    flags: [
      '-c 创建，-t 列表，-x 提取',
      '-f 指定归档文件，-z 使用 gzip 格式标记，-v 显示文件名',
      '-C 以指定目录为打包或解包位置',
    ],
  },
  {
    name: 'gzip',
    label: '压缩单个文件',
    usage: 'gzip [-kcf] 文件…',
    body: '生成扩展名为 .gz 的模拟压缩文件。默认移除原文件，练习时可用 -k 保留。实验不计算真实压缩率。',
    example: 'gzip -k ~/notes/journal.log',
    flags: ['-k 保留原文件', '-c 写到标准输出', '-d 解压，-f 允许覆盖目标文件'],
  },
  {
    name: 'gunzip',
    label: '解开压缩文件',
    usage: 'gunzip [-kcf] 文件.gz…',
    body: '还原模拟 gzip 文件。用 -c 直接查看内容并保留压缩文件。',
    example: 'gunzip -c ~/notes/plan.txt.gz',
  },
  {
    name: 'zip',
    label: '创建 ZIP 归档',
    usage: 'zip [-rj] 包名 路径…',
    body: '将指定文件写入模拟 ZIP 包。使用相对路径可以保留层级结构。',
    example: 'zip -r ~/work/drafts.zip drafts',
    flags: ['-r 递归打包目录', '-j 只保留文件名'],
  },
  {
    name: 'unzip',
    label: '查看和解开 ZIP',
    usage: 'unzip [-l] 包名 [-d 目录]',
    body: '先列出模拟归档的内容，确认后再解压到指定目录。',
    example: 'unzip -l /tmp/notes.zip',
    flags: ['-l 列出内容', '-d 指定解压目录', '-o 允许覆盖已有文件'],
  },
]

const base = (path: string) => (path === '/' ? '/' : path.slice(path.lastIndexOf('/') + 1))
const isDir = (fs: FS, path: string) => fs.dirs.includes(path)
const strip = (path: string) => path.replace(/\/+$/, '') || '/'
const join = (root: string, name: string) => (root === '/' ? '' : root) + '/' + name
const display = (fs: FS, name: string) =>
  /^(?:~|\$HOME|\$PWD)(?:\/|$)/.test(name) ? resolvePath(fs, name) : name
const encoder = new TextEncoder()
export const fileSize = (fs: FS, path: string) =>
  fs.meta?.[path]?.size ?? (isDir(fs, path) ? 4096 : encoder.encode(fs.files[path] ?? '').byteLength)
export const modified = (fs: FS, path: string) => fs.meta?.[path]?.mtime ?? Date.now()

function target(fs: FS, name: string) {
  const path = resolvePath(fs, name)
  if (!name || !exists(fs, path)) fail(name + ': No such file or directory')
  if (name.endsWith('/') && !isDir(fs, path)) fail(name + ': Not a directory')
  return path
}

function parseFlags(args: string[], allowed: string) {
  let flags = '',
    depth = Infinity,
    options = true
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    let arg = args[i]
    if (options && arg === '--') {
      options = false
      continue
    }
    if (!options || !arg.startsWith('-') || arg === '-') {
      rest.push(arg)
      continue
    }
    if (arg.startsWith('--max-depth=')) arg = '-d' + arg.slice(12)
    for (let j = 1; j < arg.length; j++) {
      const c = arg[j]
      if (!allowed.includes(c)) fail('invalid option -' + c)
      flags += c
      if (c === 'L' || (c === 'd' && allowed.includes('s'))) {
        const raw = arg.slice(j + 1) || args[++i]
        if (!/^\d+$/.test(raw) || (c === 'L' && Number(raw) < 1)) fail('invalid depth')
        depth = Number(raw)
        break
      }
    }
  }
  return { rest, depth, has: (flag: string) => flags.includes(flag) }
}

type Item = { path: string; label: string; dir: boolean; depth: number; empty: boolean; prefix: string }
function walk(fs: FS, roots: string[], maxDepth: number, tree?: { hidden: boolean; dirs: boolean }): Item[] {
  const folders = new Map(fs.dirs.map((path) => [path, [] as string[]]))
  for (const path of [...fs.dirs, ...Object.keys(fs.files)].sort()) {
    if (path !== '/') folders.get(parent(path))!.push(path)
  }
  const items: Item[] = []
  let length = 0
  function visit(path: string, label: string, depth: number, prefix: string, indent: string) {
    const paths = folders.get(path)
    length += label.length + prefix.length + 16
    if (length > maxText || items.length >= maxEntries * 2) fail('结果过多，请缩小范围')
    items.push({
      path,
      label,
      depth,
      dir: !!paths,
      empty: paths ? paths.length === 0 : fileSize(fs, path) === 0,
      prefix,
    })
    if (!paths || depth >= maxDepth) return
    requireAccess(fs, path, 'r')
    requireAccess(fs, path, 'x')
    const children = tree
      ? paths.filter((p) => (tree.hidden || !base(p).startsWith('.')) && (!tree.dirs || folders.has(p)))
      : paths
    children.forEach((child, i) => {
      const last = i === children.length - 1
      visit(
        child,
        join(label, base(child)),
        depth + 1,
        tree ? indent + (last ? '└── ' : '├── ') : '',
        tree ? indent + (last ? '    ' : '│   ') : '',
      )
    })
  }
  for (const root of roots.length ? roots : ['.'])
    visit(target(fs, root), strip(display(fs, root)), 0, '', '')
  return items
}

// Unlike shell expansion, find -name can match dotfiles. Token comparisons
// avoid interpreting learner-supplied strings as JavaScript regex programs.
function glob(pattern: string, value: string): boolean {
  let i = 0,
    j = 0,
    star = -1,
    start = 0
  while (j < value.length) {
    if (pattern[i] === '*') {
      star = i++
      start = j
      continue
    }
    if (pattern[i] === '?' || pattern[i] === value[j]) {
      i++
      j++
      continue
    }
    if (pattern[i] === '[') {
      const end = pattern.indexOf(']', i + 1)
      if (end > i + 1) {
        const invert = pattern[i + 1] === '!' || pattern[i + 1] === '^'
        let hit = false
        for (let k = i + (invert ? 2 : 1); k < end; k++) {
          if (k + 2 < end && pattern[k + 1] === '-') {
            hit ||= pattern[k] <= value[j] && value[j] <= pattern[k + 2]
            k += 2
          } else hit ||= pattern[k] === value[j]
        }
        if (hit !== invert) {
          i = end + 1
          j++
          continue
        }
      }
    }
    if (star < 0) return false
    i = star + 1
    j = ++start
  }
  while (pattern[i] === '*') i++
  return i === pattern.length
}

function numeric(spec: string, read: (item: Item) => number) {
  if (!/^[+-]?\d+$/.test(spec)) fail('invalid numeric argument ' + spec)
  const n = Math.abs(Number(spec))
  return (item: Item) =>
    spec[0] === '+' ? read(item) > n : spec[0] === '-' ? read(item) < n : read(item) === n
}

type Predicate = (item: Item) => boolean
function find(fs: FS, args: string[]): ShellResult {
  let i = 0,
    min = 0,
    max = Infinity,
    explicit = false
  const roots: string[] = [],
    listed: string[] = [],
    output: string[] = []
  let zero = false
  const now = Date.now()
  const print = (item: Item) => {
    listed.push(item.path)
    output.push(item.label)
    return true
  }
  while (i < args.length && !args[i].startsWith('-') && !['!', '(', ')'].includes(args[i]))
    roots.push(args[i++])
  if (args.length - i > 256) fail('表达式过长')
  function atom(): Predicate {
    const op = args[i++]
    if (!op) fail('missing expression')
    if (op === '!' || op === '-not') {
      const test = atom()
      return (item) => !test(item)
    }
    if (op === '(') {
      const test = or()
      if (args[i++] !== ')') fail('missing closing parenthesis')
      return test
    }
    if (op === '-empty') return (item) => item.empty
    if (op === '-print0') zero = true
    if (op === '-print' || op === '-print0') {
      explicit = true
      return print
    }
    if (op === '-true' || op === '-false') return () => op === '-true'
    const arg = args[i++]
    if (arg === undefined) fail('missing argument for ' + op)
    if (op === '-mindepth' || op === '-maxdepth') {
      if (!/^\d+$/.test(arg)) fail('invalid depth')
      if (op === '-mindepth') min = Number(arg)
      else max = Number(arg)
      return () => true
    }
    if (op === '-type') {
      if (!['f', 'd', 'l'].includes(arg)) fail('仅支持 -type f、d 或 l')
      return (item) => (item.dir ? 'd' : fs.meta?.[item.path]?.link ? 'l' : 'f') === arg
    }
    if (['-name', '-iname', '-path', '-ipath'].includes(op)) {
      const insensitive = op.startsWith('-i'),
        pattern = insensitive ? arg.toLowerCase() : arg
      return (item) => {
        const name = op.endsWith('path') ? item.label : base(item.label)
        return glob(pattern, insensitive ? name.toLowerCase() : name)
      }
    }
    if (op === '-size') {
      const parts = /^([+-]?\d+)([bcwkMG]?)$/.exec(arg)
      if (!parts) fail('invalid size ' + arg)
      const units: Record<string, number> = { b: 512, c: 1, w: 2, k: 1024, M: 1024 ** 2, G: 1024 ** 3 }
      const unit = units[parts[2] || 'b']
      return numeric(parts[1], (item) => Math.ceil(fileSize(fs, item.path) / unit))
    }
    if (op === '-mtime' || op === '-mmin') {
      const span = op === '-mtime' ? 86400000 : 60000
      return numeric(arg, (item) => Math.floor((now - (fs.meta?.[item.path]?.mtime ?? now)) / span))
    }
    if (op === '-user' || op === '-group')
      return (item) => (fs.meta?.[item.path]?.[op === '-user' ? 'owner' : 'group'] ?? 'student') === arg
    if (op === '-perm') {
      if (!/^[-/]?[0-7]{1,4}$/.test(arg)) fail('invalid mode ' + arg)
      const bits = parseInt(arg.replace(/^[-/]/, ''), 8)
      return (item) => {
        const mode = fs.meta?.[item.path]?.mode ?? (item.dir ? 0o755 : 0o644)
        return arg[0] === '-'
          ? (mode & bits) === bits
          : arg[0] === '/'
            ? bits === 0 || !!(mode & bits)
            : mode === bits
      }
    }
    fail('不支持的查找条件 ' + op)
  }
  function and(): Predicate {
    const tests = [atom()]
    while (i < args.length && !['-or', '-o', ')'].includes(args[i])) {
      if (args[i] === '-a' || args[i] === '-and') i++
      tests.push(atom())
    }
    return (item) => tests.every((t) => t(item))
  }
  function or(): Predicate {
    const tests = [and()]
    while (args[i] === '-o' || args[i] === '-or') {
      i++
      tests.push(and())
    }
    return (item) => tests.some((t) => t(item))
  }
  const test = i < args.length ? or() : () => true
  if (i !== args.length) fail('unexpected ' + args[i])
  for (const item of walk(fs, roots, max)) if (item.depth >= min && test(item) && !explicit) print(item)
  return { output: zero && output.length ? output.join('\x00') + '\x00' : output.join('\n'), listed }
}
function showTree(fs: FS, args: string[]): ShellResult {
  const { rest, has, depth } = parseFlags(args, 'adL')
  const items = walk(fs, rest, depth, { hidden: has('a'), dirs: has('d') })
  const dirs = items.filter((i) => i.dir && i.depth).length
  const files = items.filter((i) => !i.dir).length
  const lines = items.map((i) => (i.depth ? i.prefix + base(i.path) : i.label))
  lines.push(
    '',
    dirs +
      ' director' +
      (dirs === 1 ? 'y' : 'ies') +
      (has('d') ? '' : ', ' + files + ' file' + (files === 1 ? '' : 's')),
  )
  return { output: lines.join('\n'), listed: items.map((i) => i.path) }
}

function human(bytes: number) {
  if (bytes < 1024) return String(bytes)
  const units = 'KMGTPE'
  let index = -1
  while (bytes >= 1024 && index + 1 < units.length) {
    bytes /= 1024
    index++
  }
  return bytes.toFixed(bytes < 10 ? 1 : 0) + units[index]
}

function usage(fs: FS, args: string[]): ShellResult {
  const { rest, has, depth } = parseFlags(args, 'ahscbkdm')
  if (has('s') && depth !== Infinity) fail('cannot combine -s and -d')
  const listed: string[] = [],
    lines: string[] = []
  let sum = 0
  const format = (n: number) =>
    has('h') ? human(n) : String(has('b') ? n : Math.ceil(n / (has('m') ? 1024 ** 2 : 1024)))
  for (const root of rest.length ? rest : ['.']) {
    const items = walk(fs, [root], Infinity)
    const totals = new Map<string, number>()
    for (const i of items.slice().reverse()) {
      const bytes = fileSize(fs, i.path)
      const n = (totals.get(i.path) ?? 0) + (has('b') ? bytes : Math.ceil(bytes / 4096) * 4096)
      totals.set(i.path, n)
      if (i.depth) {
        const dir = parent(i.path)
        totals.set(dir, (totals.get(dir) ?? 0) + n)
      } else sum += n
    }
    // Directory summaries follow their contents, just as in GNU du.
    const pending: Item[] = []
    const flush = (at: number) => {
      while (pending.length && pending.at(-1)!.depth >= at) {
        const item = pending.pop()!
        listed.push(item.path)
        lines.push(format(totals.get(item.path)!) + '\t' + item.label)
      }
    }
    for (const i of items) {
      if (!i.depth || (!has('s') && (i.dir || has('a')) && i.depth <= depth)) {
        flush(i.depth)
        pending.push(i)
      }
    }
    flush(0)
  }
  if (has('c')) lines.push(format(sum) + '\ttotal')
  return { output: lines.join('\n'), listed }
}

function removeEmpty(fs: FS, args: string[]): ShellResult {
  const { rest, has } = parseFlags(args, 'pv')
  if (!rest.length) fail('missing operand')
  const lines: string[] = []
  for (const name of rest) {
    const raw = resolvePath(fs, name, false)
    if (fs.meta?.[raw]?.link) fail(name + ': Not a directory')
    let path = target(fs, name)
    while (true) {
      if (path === '/' || under(fs.cwd, path)) fail(path + ': 不能移除根目录、当前目录或其上级目录')
      if (!isDir(fs, path)) fail(path + ': Not a directory')
      if (entries(fs).some((p) => p !== '/' && parent(p) === path)) fail(path + ': Directory not empty')
      requireAccess(fs, parent(path), 'w')
      fs.dirs = fs.dirs.filter((p) => p !== path)
      if (fs.meta) delete fs.meta[path]
      if (has('v')) lines.push('removed directory ' + path)
      path = parent(path)
      if (!has('p') || path === '/' || under(fs.cwd, path)) break
    }
  }
  return { output: lines.join('\n') }
}

function pathTools(fs: FS, cmd: string, args: string[]): ShellResult {
  const { rest, has } = parseFlags(
    args,
    cmd === 'file' ? 'b' : cmd === 'realpath' ? 'e' : cmd === 'basename' ? 'a' : '',
  )
  if (!rest.length) fail('missing operand')
  const names = rest.map((n) => display(fs, n))
  if (cmd === 'basename' && !has('a')) {
    if (names.length > 2) fail('extra operand')
    const name = base(strip(names[0]))
    const suffix = names[1]
    return {
      output: suffix && suffix !== name && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name,
    }
  }
  const listed: string[] = []
  const output = names.map((name) => {
    if (cmd === 'basename') return base(strip(name))
    if (cmd === 'dirname') {
      const path = strip(name)
      return path.includes('/') ? strip(path.slice(0, path.lastIndexOf('/'))) : '.'
    }
    if (cmd === 'realpath') {
      const path = resolvePath(fs, name)
      if (has('e') || !isDir(fs, parent(path))) target(fs, name)
      return path
    }
    const path = target(fs, name)
    listed.push(path)
    const text = fs.files[path]
    let type = 'directory'
    if (!isDir(fs, path)) {
      requireAccess(fs, path, 'r')
      if (!fileSize(fs, path)) type = 'empty'
      else if (text.startsWith(magic)) {
        const archive = decode(text)
        type =
          archive.kind === 'zip'
            ? 'Zip archive data'
            : archive.kind === 'tar'
              ? 'POSIX tar archive'
              : 'gzip compressed data'
      } else if (text.startsWith('#!')) type = 'script text executable'
      else if (text.includes('\x00')) type = 'data'
      else type = /[^\x00-\x7F]/.test(text) ? 'Unicode text, UTF-8 text' : 'ASCII text'
    }
    return (has('b') ? '' : name + ': ') + type
  })
  return { output: output.join('\n'), listed }
}

// Archive files are plain simulation records. No browser APIs, host archives
// or real codecs are used. Reject forged paths before extracting any member.
type Member = { name: string; content?: string; mode?: number; mtime?: number; size?: number }
type Archive = { kind: 'tar' | 'tgz' | 'zip' | 'gzip'; items: Member[] }
const magic = 'LinuxLab:archive:v1:'
const encode = (archive: Archive) => magic + JSON.stringify(archive)
function validate(member: Member) {
  if (!member || typeof member.name !== 'string') fail('无效的归档成员')
  const { name, content, mode, size, mtime } = member
  checkName(name)
  if (name.includes('\\') || name.split('/').some((s) => !s || s === '..' || s === '.'))
    fail('归档中含有不安全的路径')
  if (content !== undefined && typeof content !== 'string') fail('无效的归档内容')
  if (mode !== undefined && (!Number.isInteger(mode) || mode < 0 || mode > 0o777)) fail('无效的权限')
  for (const n of [size, mtime])
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) fail('无效的归档属性')
}
function decode(text: string): Archive {
  if (!text?.startsWith(magic)) fail('无法读取该文件，请使用本实验生成的归档')
  let a: Archive
  try {
    a = JSON.parse(text.slice(magic.length))
  } catch {
    fail('无效的归档文件')
  }
  if (
    !a ||
    !['tar', 'zip', 'gzip', 'tgz'].includes(a.kind) ||
    !Array.isArray(a.items) ||
    a.items.length > maxEntries
  )
    fail('无效的归档文件')
  a.items.forEach(validate)
  if (a.kind === 'gzip' && (a.items.length !== 1 || a.items[0].content === undefined)) fail('无效的压缩文件')
  return a
}
const memberName = (m: Member) => m.name + (m.content === undefined ? '/' : '')
export function archiveNames(fs: FS, path: string): string[] {
  try {
    return decode(fs.files[resolvePath(fs, path)]).items.map(memberName)
  } catch {
    return []
  }
}
function collect(fs: FS, path: string, name: string): Member {
  requireAccess(fs, path, 'r')
  const { mode, mtime, size } = fs.meta?.[path] ?? {}
  const m = {
    name,
    content: fs.files[path],
    mode: mode === undefined ? undefined : mode & 0o777,
    mtime,
    size,
  }
  validate(m)
  return m
}
function createDirectory(fs: FS, path: string) {
  checkName(path)
  let at = ''
  for (const part of path.split('/').filter(Boolean)) {
    const next = at + '/' + part
    if (!isDir(fs, next)) {
      if (exists(fs, next)) fail(next + ': Not a directory')
      requireAccess(fs, at || '/', 'w')
      fs.dirs.push(next)
      if (fs.dirs.length > maxEntries) fail('目录数量过多')
    }
    requireAccess(fs, next, 'x')
    at = next
  }
}
function putMember(fs: FS, path: string, m: Member) {
  if (m.content === undefined) createDirectory(fs, path)
  else writeFile(fs, path, m.content)
  const meta = metaFor(fs, path)
  if (m.mode !== undefined) meta.mode = m.mode
  if (m.size !== undefined) meta.size = m.size
  if (m.mtime !== undefined) meta.mtime = m.mtime
}
function gzip(fs: FS, cmd: string, args: string[], stdin: string | undefined): ShellResult {
  const { rest, has } = parseFlags(args, 'kdfc')
  const extract = cmd === 'gunzip' || has('d')
  const read: string[] = [],
    out: string[] = []
  let bytes = 0
  if (!rest.length) {
    if (stdin === undefined) fail('missing operand')
    if (extract) {
      const a = decode(stdin.trimEnd())
      if (a.kind !== 'gzip') fail('not in gzip format')
      return { output: a.items[0].content! }
    }
    return { output: encode({ kind: 'gzip', items: [{ name: 'stdin', content: stdin }] }) }
  }
  for (const name of rest) {
    const path = target(fs, name)
    if (isDir(fs, path)) fail(name + ': Is a directory')
    const item = collect(fs, path, base(path))
    let m: Member, dest: string
    if (extract) {
      const a = decode(item.content!)
      if (a.kind !== 'gzip' && a.kind !== 'tgz') fail('not in gzip format')
      if (!has('c') && !/\.(?:gz|tgz)$/.test(path)) fail(name + ': unknown suffix')
      dest = path.endsWith('.tgz') ? path.slice(0, -4) + '.tar' : path.slice(0, -3)
      m =
        a.kind === 'tgz' ? { name: base(dest), content: encode({ kind: 'tar', items: a.items }) } : a.items[0]
    } else {
      if (path.endsWith('.gz') && !has('f')) fail(name + ': already has .gz suffix')
      dest = path + '.gz'
      m = { name: base(dest), content: encode({ kind: 'gzip', items: [item] }) }
    }
    bytes += m.content!.length
    if (bytes > maxText) fail('内容过长，请分批处理')
    if (has('c')) {
      out.push(m.content!)
      read.push(path)
    } else {
      if (exists(fs, dest) && !has('f')) fail(dest + ': already exists')
      putMember(fs, dest, m)
      if (!has('k')) {
        requireAccess(fs, parent(path), 'w')
        delete fs.files[path]
        if (fs.meta) delete fs.meta[path]
      }
    }
  }
  return { output: out.join(''), read }
}

function pack(fs: FS, cmd: string, args: string[]): ShellResult {
  const tar = cmd === 'tar'
  const inputs: string[] = []
  let flags = '',
    archive = '',
    folder = fs.cwd
  for (let i = 0; i < args.length; i++) {
    const token = args[i]
    if (!token.startsWith('-') && !(i === 0 && tar && /^[ctxzvf]+$/.test(token))) {
      if (!tar && !archive) archive = token
      else inputs.push(token)
      continue
    }
    const option = token.replace(/^-/, '')
    for (let j = 0; j < option.length; j++) {
      const flag = option[j]
      if (!(tar ? 'ctxzvfC' : cmd === 'zip' ? 'rjq' : 'lodq').includes(flag)) fail('invalid option ' + flag)
      flags += flag
      if ('fCd'.includes(flag)) {
        const value = option.slice(j + 1) || args[++i]
        if (!value) fail('missing argument for -' + flag)
        if (flag === 'f') archive = value
        else folder = resolvePath(fs, value)
        break
      }
    }
  }
  const has = (flag: string) => flags.includes(flag)
  if (tar && ['c', 'x', 't'].filter(has).length !== 1) fail('请选择一种操作 -c、-x 或 -t')
  if (!archive) fail('missing archive file')
  if (!tar && !base(archive).includes('.')) archive += '.zip'
  const path = resolvePath(fs, archive)
  const create = tar ? has('c') : cmd === 'zip'
  const list = tar ? has('t') : has('l')
  const zip = !tar
  if (!list && !isDir(fs, folder)) {
    if (cmd === 'unzip') createDirectory(fs, folder)
    else fail(folder + ': No such directory')
  }
  const lines: string[] = []
  if (create) {
    if (!inputs.length) fail('missing file operand')
    const source = { ...fs, cwd: folder }
    const all = new Map<string, Member>()
    if (zip && exists(fs, path)) {
      requireAccess(fs, path, 'r')
      const existing = decode(fs.files[path])
      if (existing.kind !== 'zip') fail('not a ZIP archive')
      existing.items.forEach((m) => all.set(m.name, m))
    }
    for (const entry of walk(source, inputs, zip && !has('r') ? 0 : Infinity)) {
      if (path === entry.path || (has('j') && entry.dir)) continue
      // Strip only the leading slash on absolute source paths, as tar does.
      const name = has('j')
        ? base(entry.path)
        : entry.label
            .split('/')
            .filter((n) => n && n !== '.')
            .join('/')
      if (!name) continue
      const member = collect(fs, entry.path, name)
      all.set(name, member)
      if (has('v') || (zip && !has('q'))) lines.push((zip ? 'adding: ' : '') + memberName(member))
    }
    const items = [...all.values()]
    writeFile(fs, path, encode({ kind: zip ? 'zip' : has('z') ? 'tgz' : 'tar', items }))
    return { output: lines.join('\n') }
  }
  const src = target(fs, archive)
  requireAccess(fs, src, 'r')
  let a = decode(fs.files[src])
  if (tar && a.kind === 'gzip') {
    const nested = decode(a.items[0].content!)
    if (nested.kind !== 'tar') fail('压缩包内不是 tar 归档')
    a = { kind: 'tgz', items: nested.items }
  }
  if (zip ? a.kind !== 'zip' : a.kind !== 'tar' && a.kind !== 'tgz') fail('归档类型不匹配')
  if (tar && has('z') && a.kind !== 'tgz') fail('not in gzip format')
  const chosen = inputs.map((n) => strip(n.replace(/^\.\//, '')))
  const items = chosen.length ? a.items.filter((m) => chosen.some((n) => under(m.name, n))) : a.items
  if (chosen.some((n) => !items.some((m) => under(m.name, n)))) fail('归档中找不到指定成员')
  for (const m of items) {
    if (list || has('v') || (zip && !has('q'))) lines.push(memberName(m))
    if (list) continue
    const dest = join(folder, m.name)
    if (dest === path) fail('不能覆盖正在读取的归档')
    if (zip && m.content !== undefined && exists(fs, dest) && !has('o')) fail(dest + ': already exists')
    createDirectory(fs, parent(dest))
    putMember(fs, dest, m)
  }
  return { output: lines.join('\n'), read: list ? ['@archive:' + src] : [] }
}

export function runFileTool(fs: FS, cmd: string, args: string[], stdin?: string): ShellResult {
  switch (cmd) {
    case 'find':
      return find(fs, args)
    case 'tree':
      return showTree(fs, args)
    case 'du':
      return usage(fs, args)
    case 'file':
    case 'basename':
    case 'dirname':
    case 'realpath':
      return pathTools(fs, cmd, args)
    case 'rmdir':
      return removeEmpty(fs, args)
    case 'tar':
    case 'zip':
    case 'unzip':
      return pack(fs, cmd, args)
    case 'gzip':
    case 'gunzip':
      return gzip(fs, cmd, args, stdin)
    default:
      fail('command not found')
  }
}
