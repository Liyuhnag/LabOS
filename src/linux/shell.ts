import { commandNames, help } from './catalog'
import { fileCommands, fileSize, modified, runFileTool } from './fileTools'
import { textCommands, runText } from './text'
import { systemCommands, runSystem } from './system'
import { environment, runLocal } from './local'
import {
  type FS,
  type ShellResult,
  resolvePath,
  base,
  parent,
  within,
  exists,
  entries,
  fail,
  checkName,
  checkSpace,
  ensureDir,
  writeFile,
  metaFor,
  modeOf,
  permissions,
  requireAccess,
  home,
  maxEntries,
  maxText,
} from './fs'
export { makeFS, resolvePath, type FS, type ShellResult } from './fs'
type Word = { value: string; quoted: boolean; operator?: boolean }

// Tokenize before evaluating any command. This keeps a quoted '>' or '&&'
// literal, and malformed input cannot silently become a filesystem mutation.
type Unit = { words: Word[]; after?: string }
function tokenize(line: string): Unit[] {
  if (line.length > 4096) fail('命令过长，最多 4096 个字符。')
  const commands: Unit[] = [{ words: [] }]
  let value = '',
    quote = '',
    quoted = false
  const finish = () => {
    if (value || quoted) commands.at(-1)!.words.push({ value, quoted })
    value = ''
    quoted = false
  }
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '\\' && quote !== "'") {
      if (++i === line.length) fail('bash: 请补全转义字符')
      if (quote && !'$\"\\'.includes(line[i])) value += '\\'
      value += line[i] === '$' ? '\x00' : line[i]
      quoted = true
    } else if (quote) {
      if (c === quote) quote = ''
      else value += c === '$' && quote === "'" ? '\x00' : c
    } else if (c === '"' || c === "'") {
      quote = c
      quoted = true
    } else if (c === '#' && !value && !quoted) break
    else if (c === '|' || c === ';' || c === '\n' || (c === '&' && line[i + 1] === '&')) {
      finish()
      const unit = commands.at(-1)!
      if (!unit.words.length) {
        if (c === '\n') continue
        fail('bash: 操作符前缺少命令')
      }
      unit.after = c === '&' ? '&&' : c
      if (c === '&') i++
      commands.push({ words: [] })
    } else if (c === '>' || c === '<') {
      finish()
      const op = c === '>' && line[i + 1] === '>' ? '>>' : c
      if (op === '>>') i++
      commands.at(-1)!.words.push({ value: op, operator: true, quoted: false })
    } else if (c === '&') fail('bash: 暂不支持后台任务')
    else if (/\s/.test(c)) finish()
    else value += c
  }
  if (quote) fail('bash: 未闭合的引号')
  finish()
  if (!commands.at(-1)!.words.length) {
    commands.pop()
    if (['&&', '|'].includes(commands.at(-1)?.after ?? '')) fail('bash: 请补全命令')
  }
  return commands
}

// Wildcards match one component at a time; avoid dynamically compiled regexps.
function matches(pattern: string, name: string) {
  if (name.startsWith('.') && !pattern.startsWith('.')) return false
  let p = 0,
    n = 0,
    last = -1,
    next = 0
  while (n < name.length) {
    if (pattern[p] === '*') {
      last = p++
      next = n
    } else if (pattern[p] === '?' || pattern[p] === name[n]) {
      p++
      n++
    } else if (last >= 0) {
      p = last + 1
      n = ++next
    } else return false
  }
  while (pattern[p] === '*') p++
  return p === pattern.length
}
function expand(fs: FS, word: Word): string[] {
  const raw = word.value
  if (word.quoted || !/[?*]/.test(raw)) return [raw]
  const prefix = raw.slice(0, raw.lastIndexOf('/') + 1)
  if ((raw.match(/[*?]/g)?.length ?? 0) > 16) fail('too many wildcards')
  let paths = [prefix]
  if (/[?*]/.test(prefix)) {
    // Traverse each component, keeping the user's relative output paths.
    paths = ['']
    for (const item of prefix.split('/').slice(0, -1)) {
      const next: string[] = []
      for (const path of paths) {
        if (!/[?*]/.test(item)) next.push(path + item + '/')
        else {
          const dir = resolvePath(fs, path)
          for (const folder of fs.dirs) {
            if (next.length > maxEntries) fail('too many wildcard matches')
            if (folder !== '/' && parent(folder) === dir && matches(item, base(folder)))
              next.push(path + base(folder) + '/')
          }
        }
      }
      paths = next
    }
  }
  const results: string[] = []
  for (const path of paths) {
    const dir = resolvePath(fs, path)
    if (!base(raw) && fs.dirs.includes(dir)) results.push(path)
    else
      for (const entry of entries(fs)) {
        if (results.length > maxEntries) fail('too many wildcard matches')
        if (entry !== '/' && parent(entry) === dir && matches(base(raw), base(entry)))
          results.push(path + base(entry))
      }
  }
  return results.length ? results.sort() : [raw]
}

const options: Record<string, string> = {
  pwd: '',
  cd: '',
  ls: 'alhAd1FStr',
  mkdir: 'p',
  touch: 'c',
  cp: 'rRfv',
  mv: 'fv',
  rm: 'rfRv',
  cat: 'n',
  less: 'N',
  more: '',
  echo: 'n',
}
const longFlags: Record<string, string> = {
  '--parents': 'p',
  '--recursive': 'r',
  '--force': 'f',
  '--verbose': 'v',
  '--all': 'a',
  '--almost-all': 'A',
  '--human-readable': 'h',
  '--directory': 'd',
  '--number': 'n',
}
function parse(cmd: string, tokens: string[]) {
  let flags = '',
    enabled = true
  const args: string[] = []
  for (const value of tokens) {
    if (enabled && value === '--') {
      enabled = false
      continue
    }
    if (
      !enabled ||
      value === '-' ||
      !value.startsWith('-') ||
      cmd === 'cd' ||
      (cmd === 'echo' && value !== '-n')
    ) {
      args.push(value)
      if (cmd === 'echo') enabled = false
      continue
    }
    const chars = longFlags[value] ?? value.slice(1)
    if ([...chars].some((c) => !options[cmd].includes(c))) fail('invalid option ' + value)
    flags += chars
  }
  const has = (flag: string) => flags.includes(flag)
  return { args, has }
}

function list(fs: FS, args: string[], has: (flag: string) => boolean): ShellResult {
  let length = 0
  const listed = new Set<string>()
  function describe(path: string, label: string) {
    // Avoid constructing an unbounded listing for repeated directory operands.
    length += label.length + (has('l') ? 48 : 2)
    if (length > maxText) fail('输出过长，请分次查看。')
    if (label !== '.' && label !== '..') listed.add(path)
    const dir = fs.dirs.includes(path)
    const name = label + (dir && has('F') && !label.endsWith('/') ? '/' : '')
    if (!has('l')) return name
    const size = fileSize(fs, path)
    const info = fs.meta?.[path]
    const parts = new Date(modified(fs, path)).toUTCString().split(' ')
    const power = Math.min(4, Math.floor(Math.log2(Math.max(size, 1)) / 10))
    const shown = has('h') && power ? (size / 1024 ** power).toFixed(1) + ' KMGT'[power] : String(size)
    return [
      (info?.link ? 'l' : dir ? 'd' : '-') + permissions(modeOf(fs, path)),
      dir ? '2' : '1',
      (info?.owner ?? 'student') + ' ' + (info?.group ?? 'student'),
      shown.padStart(6),
      parts[2] + ' ' + parts[1] + ' ' + parts[4].slice(0, 5),
      info?.link ? name + ' -> ' + info.link : name,
    ].join(' ')
  }
  const output = (args.length ? args : ['.'])
    .map((name) => {
      const path = resolvePath(fs, name, false)
      if (!exists(fs, path)) fail(name + ': No such file or directory')
      if (!fs.dirs.includes(path) || has('d')) return describe(path, name)
      requireAccess(fs, path, 'r')
      const names = entries(fs)
        .filter((p) => p !== '/' && parent(p) === path)
        .sort((a, b) =>
          has('S')
            ? fileSize(fs, b) - fileSize(fs, a)
            : has('t')
              ? (fs.meta?.[b]?.mtime ?? 0) - (fs.meta?.[a]?.mtime ?? 0)
              : a.localeCompare(b),
        )
        .map(base)
        .filter((n) => !n.startsWith('.') || has('a') || has('A'))
      if (has('r')) names.reverse()
      if (has('a')) names.unshift('.', '..')
      const items = names.map((n) => describe(resolvePath(fs, path + '/' + n, false), n))
      return (args.length > 1 ? name + ':\n' : '') + items.join(has('l') || has('1') ? '\n' : '  ')
    })
    .join('\n')
  return { output, listed: [...listed] }
}

function removeTree(fs: FS, path: string) {
  for (const file of Object.keys(fs.files)) {
    if (within(file, path)) delete fs.files[file]
  }
  fs.dirs = fs.dirs.filter((folder) => !within(folder, path))
}

function transfer(fs: FS, cmd: 'cp' | 'mv', args: string[], has: (flag: string) => boolean) {
  if (args.length < 2) fail('missing destination file operand')
  const to = args.at(-1)!
  const destination = resolvePath(fs, to)
  const into = fs.dirs.includes(destination)
  if (!into && (args.length > 2 || to.endsWith('/'))) fail(to + ': Not a directory')
  const report: string[] = []
  for (const from of args.slice(0, -1)) {
    const src = resolvePath(fs, from, cmd !== 'mv')
    if (!exists(fs, src)) fail(from + ': No such file or directory')
    if (src === '/') fail('cannot copy or move the root directory')
    const dst = into ? resolvePath(fs, destination + '/' + base(src)) : destination
    const directory = fs.dirs.includes(src)
    requireAccess(fs, src, 'r')
    if (cmd === 'mv') requireAccess(fs, parent(src), 'w')
    const copyInfo = (source: string, target: string) => {
      const original = fs.meta?.[source]
      if (original)
        Object.assign(
          metaFor(fs, target),
          cmd === 'mv' ? original : { mode: original.mode ?? modeOf(fs, source), size: original.size },
        )
    }
    if (src === dst) fail(from + ' and ' + to + ' are the same file')
    if (directory) {
      if (cmd === 'cp' && !has('r') && !has('R')) fail('omitting directory ' + from + ' (use -r)')
      if (within(dst, src) || within(src, dst)) fail('cannot copy or move a directory into itself')
      if (Object.hasOwn(fs.files, dst)) fail(dst + ': Not a directory')
      ensureDir(fs, parent(dst))
      if (cmd === 'mv' && entries(fs).some((path) => path !== dst && within(path, dst)))
        fail(dst + ': Directory not empty')
      // Enumerate before creating the destination, so copying is finite.
      const directories = fs.dirs.filter((path) => within(path, src))
      const files = Object.entries(fs.files).filter(([path]) => within(path, src))
      for (const folder of directories) {
        const target = dst + folder.slice(src.length)
        checkName(target)
        ensureDir(fs, target, true)
        copyInfo(folder, target)
      }
      for (const [path, text] of files) {
        const dest = dst + path.slice(src.length)
        writeFile(fs, dest, text)
        copyInfo(path, dest)
      }
      if (cmd === 'mv') {
        removeTree(fs, src)
        if (within(fs.cwd, src)) fs.cwd = dst + fs.cwd.slice(src.length)
      }
    } else {
      writeFile(fs, dst, fs.files[src])
      copyInfo(src, dst)
      if (cmd === 'mv') delete fs.files[src]
    }
    if (has('v')) report.push("'" + from + "' -> '" + dst + "'")
    checkSpace(fs)
  }
  return report.join('\n')
}

function command(
  fs: FS,
  cmd: string,
  tokens: string[],
  stdin: string | undefined,
  context: ShellContext,
): ShellResult {
  if (cmd === 'xargs') return xargs(fs, tokens, stdin, context)
  if (cmd === 'history') {
    if (tokens.length && !/^\d+$/.test(tokens[0])) fail('expected a line count')
    const all = (context.history ?? []).map((line, i) => i + 1 + '  ' + line)
    return { output: all.slice(tokens.length ? Math.max(0, all.length - Number(tokens[0])) : 0).join('\n') }
  }
  if (cmd === 'clear') return { output: '' }
  if (cmd === 'help' || cmd === 'man' || tokens[0] === '--help') {
    if (context.incident) return { output: '排障期间请独立完成任务。可返回「命令学习」复习用法。' }
    if (cmd === 'man' && !tokens.length) fail('请指定命令名')
    return {
      output: help(cmd === 'help' || cmd === 'man' ? tokens[0] : cmd),
      page: cmd === 'man' ? 'less' : undefined,
    }
  }
  if (fileCommands.some((c) => c.name === cmd)) return runFileTool(fs, cmd, tokens, stdin)
  if (systemCommands.some((c) => c.name === cmd)) return runSystem(fs, cmd, tokens, stdin)
  if (textCommands.some((c) => c.name === cmd)) return runText(fs, cmd, tokens, stdin)
  if (!Object.hasOwn(options, cmd)) return runLocal(fs, cmd, tokens, commandNames)
  let touchTime = Date.now()
  if (cmd === 'touch' && tokens[0] === '-d') {
    const date = tokens[1] ?? ''
    const ago = /^(\d+) (day|hour|minute)s? ago$/.exec(date)
    touchTime = ago
      ? touchTime - Number(ago[1]) * { day: 86400000, hour: 3600000, minute: 60000 }[ago[2]]!
      : Date.parse(date)
    if (!Number.isFinite(touchTime) || Math.abs(touchTime) > 8.64e15) fail('invalid date')
    tokens = tokens.slice(2)
  }
  const { args, has } = parse(cmd, tokens)
  if (cmd === 'echo') return { output: args.join(' ') + (has('n') ? '' : '\n') }
  if (cmd === 'pwd') return { output: fs.cwd }

  for (const name of args) {
    checkName(name)
    const path = resolvePath(fs, name, !['ls', 'rm', 'mv'].includes(cmd))
    checkName(path)
    if (name.endsWith('/') && Object.hasOwn(fs.files, path)) fail(name + ': Not a directory')
  }
  if (cmd === 'ls') return list(fs, args, has)
  if (cmd === 'cd') {
    if (args.length > 1) fail('too many arguments')
    const dest = args[0] === '-' ? fs.previous : resolvePath(fs, args[0] ?? home)
    if (!dest) fail('OLDPWD not set')
    ensureDir(fs, dest)
    requireAccess(fs, dest, 'x')
    fs.previous = fs.cwd
    fs.cwd = dest
    return { output: args[0] === '-' ? dest : '' }
  }
  if (!args.length && stdin !== undefined && ['cat', 'less', 'more'].includes(cmd)) args.push('-')
  if (!args.length && !(cmd === 'rm' && has('f'))) fail('missing operand')
  if (cmd === 'mv' || cmd === 'cp') return { output: transfer(fs, cmd, args, has) }
  const paths = args.map((arg) => resolvePath(fs, arg, cmd !== 'rm'))
  if (cmd === 'cat' || cmd === 'more' || cmd === 'less') {
    let output = ''
    for (const [index, file] of paths.entries()) {
      if (args[index] === '-' && stdin !== undefined) {
        output += stdin
        continue
      }
      requireAccess(fs, file, 'r')
      if (fs.dirs.includes(file)) fail(file + ': Is a directory')
      if (!Object.hasOwn(fs.files, file)) fail(file + ': No such file or directory')
      output += fs.files[file]
      if (output.length > maxText) fail('输出过长，请分次查看。')
    }
    if (has('n') || has('N')) {
      let i = 0
      output = output.replace(/^(.+|(?=\n))/gm, (line) => String(++i).padStart(6) + '\t' + line)
    }
    return { output, read: paths, page: cmd === 'cat' ? undefined : cmd }
  }
  const report: string[] = []
  for (const [i, path] of paths.entries()) {
    const arg = args[i]
    if (cmd === 'mkdir') {
      if (has('p')) ensureDir(fs, path, true)
      else {
        if (exists(fs, path)) fail(arg + ': File exists')
        ensureDir(fs, parent(path))
        requireAccess(fs, parent(path), 'w')
        fs.dirs.push(path)
        if (fs.mask !== undefined) metaFor(fs, path).mode = 0o777 & ~fs.mask
      }
    } else if (cmd === 'touch') {
      if (exists(fs, path)) {
        requireAccess(fs, path, 'w')
        metaFor(fs, path).mtime = touchTime
      }
      if (!exists(fs, path) && !has('c')) {
        if (arg.endsWith('/')) fail(arg + ': Not a directory')
        writeFile(fs, path, '')
        metaFor(fs, path).mtime = touchTime
      }
    } else if (cmd === 'rm') {
      if (!exists(fs, path)) {
        if (has('f')) continue
        fail(arg + ': No such file or directory')
      }
      requireAccess(fs, parent(path), 'w')
      if (fs.dirs.includes(path)) {
        if (!has('r') && !has('R')) fail(arg + ': Is a directory')
        if (path === '/' || within(fs.cwd, path) || /(^|\/)\.{1,2}\/*$/.test(arg))
          fail('不能删除根目录、当前目录或上级目录。')
        removeTree(fs, path)
      } else delete fs.files[path]
      if (has('v')) report.push('removed ' + arg)
    }
  }
  return { output: report.join('\n') }
}

// Execute directly on virtual argv, so filenames never become shell code.
function xargs(fs: FS, args: string[], input: string | undefined, ctx: ShellContext): ShellResult {
  let zero = false,
    count = maxEntries,
    skip = false
  while (args[0]?.startsWith('-')) {
    const flag = args.shift()!
    if (flag === '-0') zero = true
    else if (flag === '-r') skip = true
    else if (flag.startsWith('-n')) {
      count = Number(flag.slice(2) || args.shift())
      if (!Number.isInteger(count) || count < 1) fail('invalid argument count')
    } else fail('unsupported option ' + flag)
  }
  if (input === undefined) fail('请用管道或输入重定向提供参数')
  const values = input.split(zero ? /\x00/ : /\s+/).filter(Boolean)
  const cmd = args.shift() ?? 'echo'
  if (['xargs', 'nano', 'vi', 'vim', 'less', 'more'].includes(cmd)) fail('不支持嵌套或交互命令')
  if (values.length > maxEntries || Math.ceil(values.length / count) > 128) fail('请缩小处理范围')
  const read: string[] = [],
    listed: string[] = []
  let output = ''
  if (skip && !values.length) return { output }
  for (let i = 0; i < Math.max(values.length, 1); i += count) {
    const r = command(fs, cmd, [...args, ...values.slice(i, i + count)], undefined, ctx)
    output += r.output
    if (r.output && !r.output.endsWith('\n')) output += '\n'
    if (output.length > maxText) fail('输出过长')
    read.push(...(r.read ?? []))
    listed.push(...(r.listed ?? []))
  }
  return { output, read, listed }
}

type ShellContext = { history?: string[]; incident?: boolean }
function runOne(fs: FS, words: Word[], stdin: string | undefined, ctx: ShellContext) {
  let [first, ...rest] = words
  if (fs.aliases && Object.hasOwn(fs.aliases, first.value)) {
    const alias = tokenize(fs.aliases[first.value])
    if (alias.length !== 1) fail('别名仅支持一条命令')
    ;[first, ...rest] = [...alias[0].words, ...rest]
  }
  const elevate = first.value === 'sudo'
  if (elevate) {
    if (!rest.length) fail('usage: sudo command')
    first = rest.shift()!
  }
  if (first.operator) fail('missing command')
  const vars = environment(fs)
  function expandWord(word: Word) {
    const value = word.value
      .replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g, (_, a, b) =>
        Object.hasOwn(vars, a ?? b) ? vars[a ?? b] : '',
      )
      .replaceAll('\x00', '$')
    if (value.length > maxText) fail('参数展开过长')
    return expand(fs, { ...word, value })
  }
  let redirect = '',
    append = false,
    inputPath = '',
    bytes = 0
  const tokens: string[] = []
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]
    if (word.operator) {
      const next = rest[++i]
      if (!next || next.operator) fail('missing redirection target')
      const targets = expandWord(next)
      if (targets.length !== 1) fail('ambiguous redirect')
      const raw = targets[0]
      checkName(raw)
      if (raw.endsWith('/')) fail('invalid redirection target')
      const target = resolvePath(fs, raw)
      if (word.value === '<') {
        if (inputPath || !Object.hasOwn(fs.files, target)) fail(raw + ': invalid input file')
        requireAccess(fs, target, 'r')
        inputPath = target
        stdin = fs.files[target]
      } else {
        if (redirect) fail('duplicate redirection')
        redirect = target
        append = word.value === '>>'
      }
    } else {
      for (const value of expandWord(word)) {
        bytes += value.length
        if (tokens.length >= maxEntries || bytes > maxText) fail('too many arguments')
        tokens.push(value)
      }
    }
  }
  if (elevate) fs.elevated = true
  const name = first.value
  const result = command(fs, name, tokens, stdin, ctx)
  if (elevate) delete fs.elevated
  if (result.editor && elevate) result.editor.elevated = true
  if (inputPath) result.read = [...(result.read ?? []), inputPath]
  // Text filters return the exact byte stream. Display-only commands supply lines.
  if (
    result.output &&
    !result.output.endsWith('\x00') &&
    !result.output.endsWith('\n') &&
    !['echo', 'printf', 'cat', 'less', 'more', 'gunzip', 'gzip'].includes(name) &&
    !textCommands.some((c) => c.name === name)
  )
    result.output += '\n'
  if (redirect) {
    if (result.editor) fail('不能重定向交互编辑器')
    writeFile(fs, redirect, (append ? (fs.files[redirect] ?? '') : '') + result.output)
    return { output: '', status: result.status, read: result.read?.filter((p) => p.startsWith('@')) }
  }
  return result
}

export function execute(fs: FS, line: string, context: ShellContext = {}): ShellResult {
  let cmd = ''
  const lines: string[] = []
  const read = new Set<string>(),
    listed = new Set<string>()
  let page: ShellResult['page'], editor: ShellResult['editor'], status: number | undefined
  let stdin: string | undefined
  try {
    const commands = tokenize(line)
    if (commands.length > 64) fail('单次执行的命令太多。')
    let total = 0
    for (const { words, after } of commands) {
      cmd = words[0].value
      const draft = structuredClone(fs)
      const result = runOne(draft, words, stdin, context)
      if (result.error) fail(result.output)
      if (result.editor && commands.length > 1) fail('请单独运行交互编辑器')
      if (draft.meta)
        for (const path of Object.keys(draft.meta)) if (!exists(draft, path)) delete draft.meta[path]
      checkSpace(draft)
      total += result.output.length
      if (total > maxText * 2 || result.output.length > maxText) fail('输出过长，请分次查看。')
      Object.assign(fs, draft)
      status = result.status
      stdin = after === '|' ? result.output : undefined
      if (after !== '|' && result.output) lines.push(result.output.replace(/\n$/, ''))
      for (const path of result.read ?? []) read.add(path)
      for (const path of result.listed ?? []) listed.add(path)
      if (result.page && after !== '|') page = result.page
      editor = result.editor
      if (status && after === '&&') break
    }
    return { output: lines.join('\n'), page, editor, status, read: [...read], listed: [...listed] }
  } catch (e) {
    lines.push((cmd ? cmd + ': ' : '') + (e instanceof Error ? e.message : '模拟命令执行失败'))
    return { output: lines.join('\n'), error: true, read: [...read], listed: [...listed] }
  }
}

export function complete(fs: FS, input: string): string[] {
  const chain = input.lastIndexOf('&&')
  const offset = Math.max(
    chain === -1 ? 0 : chain + 2,
    input.lastIndexOf('\n') + 1,
    input.lastIndexOf('|') + 1,
    input.lastIndexOf(';') + 1,
  )
  const line = input.slice(offset)
  const part = line.match(/(?:\\.|[^\s>\\])+$/)?.[0] ?? ''
  const prefix = input.slice(0, input.length - part.length)
  const head = line.slice(0, line.length - part.length).trimStart()
  if (!head || ['sudo', 'man', 'help', 'which', 'type'].includes(head.trim())) {
    return [...commandNames, ...Object.keys(fs.aliases ?? {})]
      .filter((name) => name.startsWith(part))
      .sort()
      .map((name) => prefix + name + ' ')
  }
  const word = part.replace(/\\(.)/g, '$1')
  const lead = word.slice(0, word.lastIndexOf('/') + 1)
  const dir = resolvePath(fs, lead)
  const start = base(word)
  const choices = head.startsWith('cd ') ? fs.dirs : entries(fs)
  return choices
    .filter(
      (path) =>
        path !== '/' &&
        parent(path) === dir &&
        base(path).startsWith(start) &&
        (!base(path).startsWith('.') || start.startsWith('.')),
    )
    .sort()
    .map(
      (path) =>
        prefix +
        (lead + base(path)).replace(/([\s#;&<>|*?'"\\])/g, '\\$1') +
        (fs.dirs.includes(path) ? '/' : ' '),
    )
}
