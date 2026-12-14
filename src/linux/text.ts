import type { Command } from './catalog'
import {
  resolvePath,
  type FS,
  type ShellResult,
  writeFile,
  requireAccess,
  fail,
  maxText as outputLimit,
  within,
} from './fs'

export const textCommands: Command[] = [
  {
    name: 'head',
    label: '查看开头',
    usage: 'head [-n 行数] [文件…]',
    body: '默认显示前 10 行。省略文件时读取管道传来的文本。',
    example: 'head -n 2 ~/notes/access.log',
    flags: ['-n 3 显示前 3 行', '-n -2 省略末尾 2 行'],
  },
  {
    name: 'tail',
    label: '查看末尾',
    usage: 'tail [-n 行数] [文件…]',
    body: '默认显示最后 10 行，适合检查最近的日志。',
    example: 'tail -n 5 ~/notes/journal.log',
    flags: ['-n 5 显示最后 5 行', '-n +2 从第 2 行开始'],
  },
  {
    name: 'grep',
    label: '筛选匹配行',
    usage: 'grep [选项] 模式 [文件或目录…]',
    body: '筛选包含指定内容的行。用单引号包住模式，^ 和 $ 分别匹配行首和行尾。可以用管道 | 把结果交给下一个命令。',
    example: 'grep -n WARN ~/notes/journal.log',
    flags: [
      '-i 忽略大小写',
      '-n 显示原始行号',
      '-v 只显示不匹配的行',
      '-r 递归搜索目录',
      '-c 统计匹配行数',
      '-l 只显示匹配的文件名',
      '-F 按字面匹配',
      '-w 限定完整单词',
      '-C 2 同时显示匹配行的前后各 2 行，-B 和 -A 分别只取前文、后文',
      "-E 使用扩展模式，例如 'WARN|ERROR'",
    ],
  },
  {
    name: 'wc',
    label: '统计文本',
    usage: 'wc [选项] [文件…]',
    body: '默认依次显示换行符数、单词数和字节数。管道传入文本时，结果不带文件名。',
    example: 'wc -l ~/notes/access.log',
    flags: ['-l 统计换行符', '-w 按空白切分并统计单词', '-m 统计字符', '-c 统计字节'],
  },
  {
    name: 'sort',
    label: '按行排序',
    usage: 'sort [选项] [文件…]',
    body: '默认按文本顺序排序，输出到终端。可以先排序再交给 uniq 统计相同行。',
    example: 'sort ~/notes/access.log',
    flags: ['-n 按数值排序', '-r 倒序', '-u 去掉相同项', '-t, -k2,2 按逗号分隔的第 2 列排序'],
  },
  {
    name: 'uniq',
    label: '合并相邻重复行',
    usage: 'uniq [选项] [文件]',
    body: '只合并连续出现的相同行。统计整个文件时通常先用 sort 排序。',
    example: 'sort ~/notes/access.log | uniq -c',
    flags: ['-c 显示每组出现次数', '-d 只看重复组', '-u 只看出现一次的组'],
  },
  {
    name: 'cut',
    label: '截取指定列',
    usage: 'cut -d 分隔符 -f 列号 [文件…]',
    body: '列号从 1 开始。用逗号列出多列，用短横线写范围。默认分隔符是制表符。',
    example: 'cut -d, -f1 ~/notes/hosts.csv',
    flags: ['-f 2-4 取第 2 至第 4 列', '-c 1-3 取开头 3 个字符', '-s 跳过不含分隔符的行'],
  },
  {
    name: 'tr',
    label: '转换或删除字符',
    usage: 'tr [选项] 字符集 [替换集]',
    body: '从管道接收文本，按两个字符集的位置逐个转换字符。',
    example: 'echo hello | tr a-z A-Z',
    flags: ['-d 删除指定字符', '-s 合并连续重复的指定字符'],
  },
  {
    name: 'tee',
    label: '同时显示和写入',
    usage: 'tee [-a] 文件…',
    body: '把管道里的文本写入一个或多个文件，同时继续输出。默认覆盖目标文件。',
    example: 'echo hello | tee ~/work/test.txt',
    flags: ['-a 追加到文件末尾'],
  },
  {
    name: 'sed',
    label: '替换或选取文本',
    usage: "sed [选项] 's/模式/替换文本/g' [文件…]",
    body: '默认在每一行替换第一个匹配项，末尾加 g 可替换本行全部匹配项。先查看输出，再决定是否修改文件。',
    example: "sed 's/8080/9090/' ~/notes/hosts.csv",
    flags: [
      '-i 直接修改原文件',
      "-n '2,4p' 只打印第 2 至 4 行",
      "'1d' 跳过首行",
      "'/^#/d' 忽略以 # 开头的行",
    ],
  },
  {
    name: 'awk',
    label: '按字段处理文本',
    usage: "awk [-F 分隔符] '条件 {print 字段}' [文件…]",
    body: '默认按连续空白切分。$1 代表首列，$NF 代表末列，$0 代表整行。把表达式放在单引号内。',
    example: "awk -F, '{print $1}' ~/notes/hosts.csv",
    flags: [
      '-F, 按逗号切分',
      "'NR > 1 {print $2}' 跳过首行并输出第 2 列",
      "'$1 == 503 {print $2}' 只输出符合条件的行",
    ],
  },
  {
    name: 'diff',
    label: '比较文件',
    usage: 'diff [-u] 文件1 文件2',
    body: '对照两份文件的差异。相同时无输出，默认用 < 标出第一份内容，用 > 标出第二份内容。',
    example: 'diff ~/notes/plan.txt ~/drafts/old.txt',
    flags: ['-u 用减号和加号展示差异', '-q 只报告两个文件是否不同'],
  },
  {
    name: 'nl',
    label: '添加行号',
    usage: 'nl [-ba] [文件…]',
    body: '在文本前加上行号，默认跳过空行。',
    example: 'nl ~/notes/access.log',
    flags: ['-ba 为空行也编号'],
  },
  {
    name: 'paste',
    label: '逐行合并文件',
    usage: 'paste [-d 分隔符] 文件…',
    body: '把不同文件相同行号的内容拼成一行。默认用制表符分隔。',
    example: 'paste -d, ~/notes/plan.txt ~/notes/hosts.csv',
    flags: ['-d, 用逗号分隔', '-s 把同一文件中的行合并为一行'],
  },
]

const newline = (lines: string[]) => (lines.length ? lines.join('\n') + '\n' : '')
function rows(text: string) {
  if (!text) return []
  const result = text.split('\n')
  if (text.endsWith('\n')) result.pop()
  if (result.length > 100000) fail('行数过多，请分次处理')
  return result
}

function parse(cmd: string, args: string[]) {
  const allowed: Record<string, string> = {
    head: 'n',
    tail: 'n',
    grep: 'rRinvEclHFhxowABCe',
    wc: 'lwcm',
    sort: 'nrufkt',
    uniq: 'cdu',
    cut: 'dfcs',
    tr: 'ds',
    tee: 'a',
    sed: 'inEe',
    awk: 'F',
    diff: 'uq',
    nl: 'b',
    paste: 'ds',
  }
  const needsValue: Record<string, string> = {
    head: 'n',
    tail: 'n',
    grep: 'ABCe',
    sort: 'kt',
    cut: 'dfc',
    awk: 'F',
    sed: 'e',
    nl: 'b',
    paste: 'd',
  }
  const positional: string[] = []
  const flags = new Map<string, string>()
  let enabled = true
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (enabled && arg === '--') {
      enabled = false
      continue
    }
    if (!enabled || !arg.startsWith('-') || arg === '-') {
      positional.push(arg)
      continue
    }
    if ((cmd === 'head' || cmd === 'tail') && /^-\d+$/.test(arg)) {
      flags.set('n', arg.slice(1))
      continue
    }
    for (let j = 1; j < arg.length; j++) {
      const flag = arg[j]
      if (!allowed[cmd]?.includes(flag)) fail('invalid option ' + arg)
      if (needsValue[cmd]?.includes(flag)) {
        const val = arg.slice(j + 1) || args[++i]
        if (val === undefined) fail('option requires an argument -' + flag)
        flags.set(flag, val)
        break
      }
      flags.set(flag, '')
    }
  }
  return { files: positional, has: (k: string) => flags.has(k), value: (k: string) => flags.get(k) }
}

// Match a small, explicit subset of BRE/ERE. Work backwards through a row
// once per atom so the learner's pattern cannot trigger regex backtracking.
type Atom = { test: (c: string) => boolean; repeat: string }
function pattern(source: string, extended = false, fixed = false, fold = false) {
  if (source.length > 240) fail('模式最多 240 个字符')
  if (fold) source = source.toLowerCase()
  const branches: { start: boolean; end: boolean; atoms: Atom[] }[] = []
  let branch = { start: false, end: false, atoms: [] as Atom[] }
  branches.push(branch)
  if (!fixed)
    for (let i = 0; i < source.length; i++) {
      let c = source[i]
      if (c === '|' && extended) {
        branch = { start: false, end: false, atoms: [] }
        branches.push(branch)
        continue
      }
      if (c === '^' && !branch.atoms.length) {
        branch.start = true
        continue
      }
      if (c === '$' && (i === source.length - 1 || (extended && source[i + 1] === '|'))) {
        branch.end = true
        continue
      }
      if (c === '*' || (extended && (c === '?' || c === '+'))) {
        const prev = branch.atoms.at(-1)
        if (!prev || prev.repeat) fail('无效的重复符')
        prev.repeat = c
        continue
      }
      let test: (x: string) => boolean
      if (c === '.') test = () => true
      else if (c === '[') {
        let end = source.indexOf(']', i + 1)
        while (end > i && source[end - 1] === ':' && source.slice(i + 1, end).includes('[:')) {
          end = source.indexOf(']', end + 1)
        }
        if (end < 0) fail('未闭合的字符集合')
        let chars = source.slice(i + 1, end)
        const invert = chars.startsWith('^')
        if (invert) chars = chars.slice(1)
        const set = new Set(expandSet(chars))
        test = (x) => set.has(x) !== invert
        i = end
      } else {
        if (extended && '(){}'.includes(c)) fail('暂不支持分组与自定义重复次数')
        if (c === '\\') {
          if (++i === source.length) fail('模式末尾的转义符缺少字符')
          c = source[i]
        }
        test = (x) => x === c
      }
      branch.atoms.push({ test, repeat: '' })
    }
  let remaining = 12_000_000
  return (raw: string) => {
    const line = fold ? raw.toLowerCase() : raw
    if (fixed || !/[\\.*^$[|+?(){}]/.test(source)) {
      return (offset: number) => {
        const pos = line.indexOf(source, offset)
        return pos < 0 ? undefined : { pos, end: pos + source.length }
      }
    }
    remaining -= (line.length + 1) * (1 + source.length)
    if (remaining < 0) fail('匹配量过大，请简化模式或缩小范围')
    const result = new Int32Array(line.length + 1).fill(-1)
    let next = new Int32Array(line.length + 1),
      current = new Int32Array(line.length + 1)
    for (const { start, end, atoms } of branches) {
      for (let j = 0; j <= line.length; j++) next[j] = end && j !== line.length ? -1 : j
      for (let k = atoms.length - 1; k >= 0; k--) {
        const { test, repeat } = atoms[k]
        for (let j = line.length; j >= 0; j--) {
          const skip = repeat === '*' || repeat === '?' ? next[j] : -1
          const again = repeat === '*' || repeat === '+'
          current[j] =
            j < line.length && test(line[j]) ? Math.max(skip, next[j + 1], again ? current[j + 1] : -1) : skip
        }
        const swap = next
        next = current
        current = swap
      }
      for (let j = 0; j <= (start ? 0 : line.length); j++) result[j] = Math.max(result[j], next[j])
    }
    return (offset: number) => {
      for (let pos = offset; pos < result.length; pos++)
        if (result[pos] >= 0) return { pos, end: result[pos] }
      return undefined
    }
  }
}

function decode(arg: string) {
  return arg.replace(/\\([tnr\\])/g, (_, c: string) => ({ t: '\t', n: '\n', r: '\r', '\\': '\\' })[c]!)
}
function expandSet(source: string) {
  const input = decode(source)
    .replaceAll('[:lower:]', 'a-z')
    .replaceAll('[:upper:]', 'A-Z')
    .replaceAll('[:digit:]', '0-9')
    .replaceAll('[:space:]', ' \t\n\r\v\f')
  const result: string[] = []
  for (let i = 0; i < input.length; i++) {
    if (input[i + 1] === '-' && i + 2 < input.length) {
      const a = input.charCodeAt(i),
        b = input.charCodeAt(i + 2)
      if (a > b || b - a > 1024 || result.length + b - a > 4096) fail('字符范围无效或过长')
      for (let j = a; j <= b; j++) result.push(String.fromCharCode(j))
      i += 2
    } else result.push(input[i])
  }
  return result
}

type Options = ReturnType<typeof parse>
type Source = { name: string; path?: string; text: string }
function grep(inputs: Source[], expr: string, { has, value }: Options): ShellResult {
  const matches = pattern(expr, has('E'), has('F'), has('i'))
  const context = (key: string) => {
    const amount = value(key) ?? value('C') ?? '0'
    if (!/^\d+$/.test(amount)) fail('请指定上下文行数')
    return has('o') ? 0 : Number(amount)
  }
  const before = context('B'),
    after = context('A')
  function isWord(char: string) {
    return !!char && /[\p{L}\p{N}_]/u.test(char)
  }
  const printed: string[] = []
  const read: string[] = []
  let left = outputLimit,
    found = false
  const print = (row: string) => {
    left -= row.length + 1
    if (left < 0) fail('输出过长，请缩小匹配范围')
    printed.push(row)
  }
  const recursive = has('r') || has('R')
  for (const { name, text, path } of inputs) {
    let count = 0
    const filePrefix =
      !has('h') && (has('H') || recursive || inputs.length > 1) ? (name || '(standard input)') + ':' : ''
    const lines = rows(text)
    let next = 0,
      through = -1
    const printContext = (i: number) =>
      print(filePrefix.replace(/:$/, '-') + (has('n') ? i + 1 + '-' : '') + lines[i])
    for (const [index, line] of lines.entries()) {
      const scan = matches(line)
      const find = (offset: number) => {
        let found = scan(offset)
        while (has('w') && found && (isWord(line[found.pos - 1]) || isWord(line[found.end]))) {
          if (found.pos === line.length) return undefined
          found = scan(found.pos + 1)
        }
        return found
      }
      let match = find(0)
      const hit = !!match && (!has('x') || (match.pos === 0 && match.end === line.length))
      if (hit === has('v')) {
        if (index <= through) {
          printContext(index)
          next = index + 1
        }
        continue
      }
      count++
      if (has('l')) {
        print(name)
        break
      }
      if (has('c')) continue
      const first = Math.max(index - before, next)
      if ((before || after) && next > 0 && first > next) print('--')
      for (let n = first; n < index; n++) printContext(n)
      next = index + 1
      through = index + after
      const prefix = filePrefix + (has('n') ? index + 1 + ':' : '')
      if (!has('o')) print(prefix + line)
      else if (!has('v'))
        while (match) {
          if (match.end > match.pos) print(prefix + line.slice(match.pos, match.end))
          const offset = Math.max(match.pos + 1, match.end)
          match = offset < line.length ? find(offset) : undefined
        }
    }
    if (count) {
      found = true
      if (path && !has('l') && !has('c')) read.push(path)
    }
    if (has('c') && !has('l')) print(filePrefix + count)
  }
  return { output: newline(printed), read, status: found ? 0 : 1 }
}

function streamEditor(script: string, { has }: Options) {
  const address = script.match(/^(\d+)(?:,(\d+|\$))?([pd])$/)
  const byPattern = script.match(/^\/(.+)\/([pd])$/)
  if (address || byPattern) {
    const start = Number(address?.[1]),
      end = address?.[2] === '$' ? Infinity : Number(address?.[2] ?? address?.[1])
    const matches = byPattern ? pattern(byPattern[1], has('E')) : undefined
    const action = script.at(-1)
    return (line: string, index: number) => {
      const applies = matches ? !!matches(line)(0) : index + 1 >= start && index + 1 <= end
      if (action === 'd' && applies) return []
      return [...(applies && action === 'p' ? [line] : []), ...(has('n') ? [] : [line])]
    }
  }
  if (script[0] !== 's' || !script[1]) fail('本实验支持 s/模式/文本/ 及行号范围 p、d')
  const delimiter = script[1]
  const parts = ['']
  for (let i = 2; i < script.length; i++) {
    const c = script[i]
    if (c === delimiter) parts.push('')
    else if (c === '\\' && script[i + 1] === delimiter) parts[parts.length - 1] += script[++i]
    else parts[parts.length - 1] += c
  }
  const [expr, replacement, flags] = parts
  if (!expr || parts.length !== 3 || !/^[gpiI]*$/.test(flags)) fail('无效的替换表达式')
  const matches = pattern(expr, has('E'), false, /[iI]/.test(flags))
  let budget = outputLimit
  return (line: string) => {
    const scan = matches(line)
    let result = '',
      cursor = 0,
      changed = false
    let match = scan(0)
    while (match) {
      const { pos, end } = match
      const chunk = line.slice(pos, end)
      // Bound the replacement before V8 allocates a potentially huge string.
      let substitutions = 0
      const next = replacement.replace(/\\[&\\]|&/g, (s) => {
        if (s !== '&') return s.slice(1)
        substitutions += chunk.length
        if (substitutions > budget) fail('替换结果过长')
        return chunk
      })
      budget -= next.length
      if (budget < 0) fail('替换结果过长')
      result += line.slice(cursor, pos) + next
      cursor = end
      changed = true
      if (!flags.includes('g') || end === line.length) break
      match = scan(Math.max(end, pos + 1))
    }
    result += line.slice(cursor)
    return [...(changed && flags.includes('p') ? [result] : []), ...(has('n') ? [] : [result])]
  }
}

function awk(script: string, delimiter?: string) {
  const parsed = script.trim().match(/^([^{}]*)\{\s*print\b([^{};]*);?\s*\}$/)
  if (!parsed) fail("请使用 awk '条件 {print 字段}'，本实验只支持字段输出")
  const condition = parsed[1].trim()
  const tokens = (parsed[2].trim() || '$0').split(',').map((t) => t.trim())
  const isField = (token: string) => /^(?:\$(?:\d+|NF)|NF|NR)$/.test(token)
  if (tokens.some((t) => !isField(t) && !/^"[^"]*"$/.test(t))) fail('不支持的输出字段')
  const expr = condition.match(/^(\$(?:\d+|NF)|NF|NR)\s*(==|!=|>=|<=|>|<)\s*("[^"]*"|-?\d+(?:\.\d+)?)$/)
  const regex =
    condition.startsWith('/') && condition.endsWith('/') ? pattern(condition.slice(1, -1), true) : undefined
  if (condition && !expr && !regex && condition !== 'END') fail('不支持的筛选条件')
  const sep = delimiter === undefined ? ' ' : decode(delimiter)
  let left = outputLimit
  return (line: string, index: number, count: number) => {
    const columns = sep === ' ' ? (line.trim() ? line.trim().split(/\s+/) : []) : line.split(sep)
    const field = (t: string) => {
      if (t === 'NR') return String(index + 1)
      if (t === 'NF') return String(columns.length)
      if (t === '$0') return line
      if (t.startsWith('"')) return t.slice(1, -1)
      return columns[t === '$NF' ? columns.length - 1 : Number(t.slice(1)) - 1] ?? ''
    }
    if (regex && !regex(line)(0)) return []
    if (condition === 'END' && index !== count - 1) return []
    if (expr) {
      const [, key, op, expected] = expr
      const x = field(key),
        y = expected.startsWith('"') ? expected.slice(1, -1) : expected
      const delta = expected.startsWith('"') ? (x === y ? 0 : x < y ? -1 : 1) : Number(x) - Number(y)
      if (
        !{
          '==': delta === 0,
          '!=': delta !== 0,
          '>=': delta >= 0,
          '<=': delta <= 0,
          '>': delta > 0,
          '<': delta < 0,
        }[op]
      )
        return []
    }
    const values = tokens.map(field)
    for (const val of values) left -= val.length + 1
    if (left < 0) fail('输出过长，请减少字段或行数')
    return [values.join(' ')]
  }
}

function compare(inputs: Source[], { has }: Options) {
  const [a, b] = inputs
  if (a.text === b.text) return { output: '' }
  if (has('q')) return { output: 'Files ' + a.name + ' and ' + b.name + ' differ\n', status: 1 }
  const x = rows(a.text),
    y = rows(b.text)
  const same = (i: number, j: number) =>
    x[i] === y[j] &&
    (i < x.length - 1 || a.text.endsWith('\n')) === (j < y.length - 1 || b.text.endsWith('\n'))
  let prefix = 0,
    endX = x.length,
    endY = y.length
  while (prefix < Math.min(endX, endY) && same(prefix, prefix)) prefix++
  while (endX > prefix && endY > prefix && same(endX - 1, endY - 1)) {
    endX--
    endY--
  }
  const unified = has('u')
  const range = (end: number) => {
    const count = end - prefix
    const from = count ? prefix + 1 : prefix
    if (unified) return count === 1 ? String(from) : from + ',' + count
    return count > 1 ? from + ',' + end : String(from)
  }
  const op = endX === prefix ? 'a' : endY === prefix ? 'd' : 'c'
  const out = unified
    ? ['--- ' + a.name, '+++ ' + b.name, '@@ -' + range(endX) + ' +' + range(endY) + ' @@']
    : [range(endX) + op + range(endY)]
  for (const line of x.slice(prefix, endX)) out.push((unified ? '-' : '< ') + line)
  if (endX === x.length && endX > prefix && !a.text.endsWith('\n')) out.push('\\ No newline at end of file')
  if (!unified && op === 'c') out.push('---')
  for (const line of y.slice(prefix, endY)) out.push((unified ? '+' : '> ') + line)
  if (endY === y.length && endY > prefix && !b.text.endsWith('\n')) out.push('\\ No newline at end of file')
  return { output: newline(out), status: 1 }
}

function countWords(inputs: Source[], { has }: Options) {
  const any = ['l', 'w', 'm', 'c'].some(has)
  const counts = [0, 0, 0, 0]
  const format = (nums: number[], name: string) =>
    nums.filter((_, i) => (any ? has('lwmc'[i]) : i !== 2)).join(' ') + (name ? ' ' + name : '')
  const lines = inputs.map(({ text, name }) => {
    const n = [
      text.split('\n').length - 1,
      text.match(/\S+/g)?.length ?? 0,
      Array.from(text).length,
      new TextEncoder().encode(text).length,
    ]
    n.forEach((num, i) => (counts[i] += num))
    return format(n, name)
  })
  if (inputs.length > 1) lines.push(format(counts, 'total'))
  return newline(lines)
}

function sort(lines: string[], { value, has }: Options) {
  const fields = value('k')?.match(/^([1-9]\d*)(?:,([1-9]\d*))?([nr]*)$/)
  if (has('k') && !fields) fail('无效的排序字段')
  const sep = value('t')
  if (sep !== undefined && sep.length !== 1) fail('排序分隔符须为单个字符')
  const numeric = has('n') || fields?.[3].includes('n')
  const reverse = has('r') || fields?.[3].includes('r')
  const items = lines.map((line) => {
    let key = line
    if (fields) {
      const parts = sep ? line.split(sep) : line.trim().split(/\s+/)
      key = parts.slice(Number(fields[1]) - 1, fields[2] ? Number(fields[2]) : undefined).join(sep ?? ' ')
    }
    if (has('f')) key = key.toLowerCase()
    return { line, key: numeric ? parseFloat(key) || 0 : key }
  })
  items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) * (reverse ? -1 : 1))
  return items.filter((it, i) => !has('u') || !i || items[i - 1].key !== it.key).map((it) => it.line)
}

function cut(lines: string[], { has, value }: Options) {
  if (has('c') === has('f')) fail('请指定 -c 或 -f')
  const chars = has('c')
  const delimiter = decode(value('d') ?? '\t')
  if (delimiter.length !== 1) fail('分隔符须为单个字符')
  const spec = (value('c') ?? value('f')!).split(',')
  if (spec.length > 64) fail('选取列数过多')
  const ranges = spec.map((token) => {
    if (!/^(?:\d+|\d+-\d*|-\d+)$/.test(token)) fail('无效的字段范围')
    const [start, end] = token.split('-')
    const a = Number(start || 1),
      b = end === undefined ? a : end ? Number(end) : Infinity
    if (!a || b < a) fail('无效的字段范围')
    return [a, b]
  })
  return lines.flatMap((line) => {
    if (!chars && !line.includes(delimiter)) return has('s') ? [] : [line]
    const parts = chars ? Array.from(line) : line.split(delimiter)
    return [
      parts.filter((_, i) => ranges.some(([a, b]) => a <= i + 1 && i + 1 <= b)).join(chars ? '' : delimiter),
    ]
  })
}

function tr(input: string, { has, files }: Options) {
  if (
    !files.length ||
    files.length > 2 ||
    (!has('s') && !has('d') && files.length !== 2) ||
    (has('d') && !has('s') && files.length !== 1)
  )
    fail('字符集参数数量不正确')
  const from = expandSet(files[0]),
    to = files[1] !== undefined ? expandSet(files[1]) : []
  if (files.length === 2 && !to.length) fail('替换字符集不能为空')
  const map = new Map(from.map((c, i) => [c, to[Math.min(i, to.length - 1)] ?? c]))
  const squeeze = new Set(to.length ? to : from)
  let result = '',
    last = ''
  for (const c of input) {
    if (has('d') && map.has(c)) continue
    const mapped = map.get(c) ?? c
    if (has('s') && last === mapped && squeeze.has(mapped)) continue
    result += mapped
    last = mapped
  }
  return result
}

function paste(inputs: Source[], { has, value }: Options) {
  const sep = decode(value('d') ?? '\t')
  if (sep.length !== 1) fail('此实验支持单个分隔符')
  const lists = inputs.map((file) => rows(file.text))
  if (has('s')) return newline(lists.map((list) => list.join(sep)))
  const n = Math.max(0, ...lists.map((list) => list.length))
  if (n * lists.length > outputLimit) fail('输出过长，请分次查看')
  return newline(Array.from({ length: n }, (_, i) => lists.map((list) => list[i] ?? '').join(sep)))
}

function take(inputs: Source[], cmd: string, { value }: Options) {
  const n = value('n') ?? '10'
  if (!/^[+-]?\d+$/.test(n)) fail('无效的行数 ' + n)
  const count = Math.abs(Number(n))
  return inputs
    .map(({ name, text }) => {
      const lines = rows(text)
      const head = cmd === 'head'
      const start = head ? 0 : n.startsWith('+') ? Math.max(0, count - 1) : Math.max(0, lines.length - count)
      const end = !head
        ? lines.length
        : n.startsWith('-')
          ? Math.max(0, lines.length - count)
          : Math.min(lines.length, count)
      const selected = lines.slice(start, end)
      const tail = selected.length && (end < lines.length || text.endsWith('\n')) ? '\n' : ''
      return (inputs.length > 1 ? '==> ' + name + ' <==\n' : '') + selected.join('\n') + tail
    })
    .join('\n')
}

function sources(fs: FS, opts: Options, cmd: string, stdin?: string) {
  const { files, has } = opts
  const inputs: Source[] = []
  const recursive = cmd === 'grep' && (has('r') || has('R'))
  let left = outputLimit
  const add = (source: Source) => {
    left -= source.text.length + source.name.length
    if (left < 0 || inputs.length >= 2048) fail('输入过长，请分次处理')
    if (source.path) requireAccess(fs, source.path, 'r')
    inputs.push(source)
  }
  if (!files.length && recursive) files.push('.')
  if (!files.length) {
    if (stdin === undefined) fail('请指定文件或使用管道提供输入')
    add({ name: '', text: stdin })
  }
  for (const name of files) {
    if (name === '-') {
      if (stdin === undefined) fail('管道输入为空')
      add({ name, text: stdin })
      continue
    }
    const path = resolvePath(fs, name)
    if (fs.dirs.includes(path)) {
      if (!recursive) fail(name + ': Is a directory')
      requireAccess(fs, path, 'r')
      for (const file of Object.keys(fs.files).sort()) {
        if (within(file, path)) {
          const label = name.replace(/\/+$/, '') + (path === '/' ? file : file.slice(path.length))
          add({ name: label, path: file, text: fs.files[file] })
        }
      }
    } else {
      if (!Object.hasOwn(fs.files, path)) fail(name + ': No such file or directory')
      add({ name, path, text: fs.files[path] })
    }
  }
  return inputs
}

export function runText(fs: FS, cmd: string, args: string[], stdin?: string): ShellResult {
  const opts = parse(cmd, args)
  const { has, value, files } = opts
  if (cmd === 'tr' || cmd === 'tee') {
    if (stdin === undefined) fail('请使用管道提供输入')
    if (cmd === 'tr') return { output: tr(stdin, opts) }
    if (files.length * stdin.length > outputLimit) fail('文件内容过长')
    for (const name of files) {
      const path = resolvePath(fs, name)
      if (has('a') && Object.hasOwn(fs.files, path)) requireAccess(fs, path, 'w')
      writeFile(fs, path, (has('a') ? (fs.files[path] ?? '') : '') + stdin)
    }
    return { output: stdin }
  }
  const script =
    cmd === 'sed' || cmd === 'awk' || cmd === 'grep'
      ? (value('e') ?? files.shift() ?? fail('缺少表达式'))
      : ''
  if (cmd === 'diff' && files.length !== 2) fail('请指定两个文件')
  if (cmd === 'uniq' && files.length > 1) fail('请用重定向保存结果')
  const inputs = sources(fs, opts, cmd, stdin)
  const read = inputs.flatMap((file) => (file.path ? [file.path] : []))
  if (cmd === 'grep') return grep(inputs, script, opts)
  if (cmd === 'diff') return { ...compare(inputs, opts), read }
  if (cmd === 'wc') return { output: countWords(inputs, opts) }
  if (cmd === 'head' || cmd === 'tail') return { output: take(inputs, cmd, opts), read }
  if (cmd === 'paste') return { output: paste(inputs, opts), read }
  if (cmd === 'sed') {
    const edit = streamEditor(script, opts)
    let output = ''
    for (const { text, path } of inputs) {
      const edited = rows(text).flatMap(edit)
      const data = edited.join('\n') + (edited.length && text.endsWith('\n') ? '\n' : '')
      if (has('i')) {
        if (!path) fail('-i 需要提供文件名')
        writeFile(fs, path, data)
      } else output += data
    }
    return { output, read: has('i') ? [] : read }
  }
  const lines = inputs.flatMap((file) => rows(file.text))
  if (cmd === 'awk') {
    const print = awk(script, value('F'))
    const output = lines.flatMap((line, i) => print(line, i, lines.length))
    if (!lines.length && script.trim().startsWith('END')) output.push(...print('', -1, 0))
    return { output: newline(output), read }
  }
  if (cmd === 'cut') return { output: newline(cut(lines, opts)), read }
  if (cmd === 'sort') return { output: newline(sort(lines, opts)), read }
  if (cmd === 'uniq') {
    const out: string[] = []
    for (let i = 0; i < lines.length; ) {
      const first = i++
      while (i < lines.length && lines[i] === lines[first]) i++
      const n = i - first
      if ((has('d') && n === 1) || (has('u') && n > 1)) continue
      out.push((has('c') ? String(n).padStart(7) + ' ' : '') + lines[first])
    }
    return { output: newline(out), read }
  }
  if (cmd === 'nl') {
    let n = 0
    if (has('b') && !['a', 't'].includes(value('b')!)) fail('支持 -ba 和 -bt')
    return {
      output: newline(
        lines.map((line) => (line || value('b') === 'a' ? String(++n).padStart(6) + '\t' + line : '')),
      ),
      read,
    }
  }
  fail('command not found')
}
