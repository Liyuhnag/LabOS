import { expect, it } from 'vitest'
import { makeFS } from './fs'
import { runText } from './text'

function sample() {
  const fs = makeFS({
    'logs/access': '200 /index\n503 /api\n503 /api\n200 /home\n',
    'logs/job': 'error disk\nOK\nWARN disk\n',
    csv: 'name,port\napi,8080\nweb,80\n',
    cn: '中文\nabc',
    old: 'a\nb\nc\n',
    new: 'a\nd\nc\n',
  })
  const run = (cmd: string, args: string[], stdin?: string) => runText(fs, cmd, args, stdin)
  return { run, fs }
}

it('head, tail and nl preserve line boundaries and support counts and offsets', () => {
  const { run } = sample()
  expect(run('head', ['-n', '2', 'logs/access']).output).toBe('200 /index\n503 /api\n')
  expect(run('head', ['-n-2', 'logs/access']).output).toBe('200 /index\n503 /api\n')
  expect(run('tail', ['-2', 'logs/access']).output).toBe('503 /api\n200 /home\n')
  expect(run('tail', ['-n', '+2', 'cn']).output).toBe('abc')
  expect(run('tail', ['-n0', 'cn']).output).toBe('')
  expect(run('head', ['-1'], 'one\nmore').output).toBe('one\n')
  expect(run('nl', ['-ba'], '1\n\n2').output).toBe('     1\t1\n     2\t\n     3\t2\n')
  expect(() => run('head', ['-nA', 'cn'])).toThrow()
})

it('searches multiple directories with options, line numbers, and read evidence', () => {
  const { run } = sample()
  expect(run('grep', ['-rinE', '^ERROR|WARN$', 'logs'])).toMatchObject({
    output: 'logs/job:1:error disk\n',
    read: ['/home/student/logs/job'],
  })
  expect(run('grep', ['-c', '503', 'logs/access'])).toMatchObject({ output: '2\n', read: [] })
  expect(run('grep', ['-rl', 'WARN', 'logs']).output).toBe('logs/job\n')
  expect(run('grep', ['-iv', 'disk', 'logs/job']).output).toBe('OK\n')
  expect(run('grep', ['nothing', 'logs/job'])).toMatchObject({ output: '', read: [], status: 1 })
  expect(run('grep', ['-oE', '[0-9]+'], 'a14b42c').output).toBe('14\n42\n')
  expect(run('grep', ['-E', '^a.*b$'], 'aabc\naxxb\na b\n').output).toBe('axxb\na b\n')
  expect(run('grep', ['-F', 'a.'], 'a.\naa\n').output).toBe('a.\n')
  expect(run('grep', ['-w', 'ok'], 'token ok\nok_1\n ok\n').output).toBe('token ok\n ok\n')
  expect(run('grep', ['-nC1', 'hit'], 'a\nhit\nb\nhit\nc\n').output).toBe('1-a\n2:hit\n3-b\n4:hit\n5-c\n')
  expect(run('grep', ['-oE', '[[:digit:]]+'], 'n12abc').output).toBe('12\n')
  expect(() => run('grep', ['-E', '(a+)+$'], 'a'.repeat(80000))).toThrow()
  expect(() => run('grep', ['[invalid', 'logs/job'])).toThrow()
})

it('wc distinguishes newlines, code points and encoded bytes', () => {
  const { run } = sample()
  expect(run('wc', ['cn']).output).toBe('1 2 10 cn\n')
  expect(run('wc', ['-m', 'cn']).output).toBe('6 cn\n')
  expect(run('wc', ['-l', 'cn', 'logs/access']).output).toBe('1 cn\n4 logs/access\n5 total\n')
  expect(run('wc', ['-l'], 'abc\nxyz').output).toBe('1\n')
  expect(run('wc', ['-l'], '').output).toBe('0\n')
})

it('extracts fields and ranges before sorting and counting adjacent rows', () => {
  const { run } = sample()
  const values = run('cut', ['-d', ' ', '-f1', 'logs/access']).output
  expect(run('uniq', [], values).output).toBe('200\n503\n200\n')
  expect(run('uniq', ['-c'], run('sort', ['-r'], values).output).output).toBe('      2 503\n      2 200\n')
  expect(run('sort', ['-nr', '-k2,2', '-t,'], 'a,2\nb,10\n').output).toBe('b,10\na,2\n')
  expect(run('sort', ['-nu'], '4\n4\n10\n').output).toBe('4\n10\n')
  expect(run('cut', ['-c1-2,4'], 'abcd').output).toBe('abd\n')
  expect(run('cut', ['-s', '-d,', '-f2-'], 'abc\n1,2,3\n').output).toBe('2,3\n')
  expect(() => run('cut', ['-f3-1'], 'abc')).toThrow()
})

it('converts characters, handles standard classes, merges columns, and tees safely', () => {
  const { run, fs } = sample()
  expect(run('tr', ['a-z', 'A-Z'], 'Hello\n').output).toBe('HELLO\n')
  expect(run('tr', ['-s', ' '], '  abc   10\n').output).toBe(' abc 10\n')
  expect(run('tr', ['-d', '[:digit:]'], 'a12b3').output).toBe('ab')
  expect(run('paste', ['-d,', 'cn', 'logs/job']).output).toBe('中文,error disk\nabc,OK\n,WARN disk\n')
  expect(run('tee', ['out'], 'one\n').output).toBe('one\n')
  expect(run('tee', ['-a', 'out'], 'two\n').output).toBe('two\n')
  expect(fs.files['/home/student/out']).toBe('one\ntwo\n')
  expect(() => run('tee', ['missing/out'], 'x')).toThrow()
  fs.meta = { '/home/student/out': { mode: 0o000 } }
  expect(() => run('tee', ['out'], 'x')).toThrow('Permission denied')
  expect(() => run('head', ['out'])).toThrow('Permission denied')
})

it('sed previews, selects and edits virtual files while respecting the output limit', () => {
  const { run, fs } = sample()
  expect(run('sed', ['s/80/90/g', 'csv']).output).toBe('name,port\napi,9090\nweb,90\n')
  expect(run('sed', ['-n', '2,3p', 'csv']).output).toBe('api,8080\nweb,80\n')
  expect(run('sed', ['1d', 'csv']).output).toBe('api,8080\nweb,80\n')
  expect(run('sed', ['/^#/d'], '# skip\nvalue\n').output).toBe('value\n')
  expect(run('sed', ['s|^.|&.|'], 'abc\n').output).toBe('a.bc\n')
  expect(fs.files['/home/student/csv']).toContain('8080')
  expect(run('sed', ['-i', 's/8080/9090/', 'csv']).output).toBe('')
  expect(fs.files['/home/student/csv']).toBe('name,port\napi,9090\nweb,80\n')
  expect(() => run('sed', ['s/x/invalid', 'csv'])).toThrow()
  expect(() => run('sed', ['s/x/' + 'a'.repeat(600) + '/g'], 'x'.repeat(1000))).toThrow()
})

it('awk supports field delimiters, row and field selectors without evaluation', () => {
  const { run } = sample()
  expect(run('awk', ['-F,', 'NR > 1 {print $1, $NF}', 'csv']).output).toBe('api 8080\nweb 80\n')
  expect(run('awk', ['$1==503 {print $2}', 'logs/access']).output).toBe('/api\n/api\n')
  expect(run('awk', ['/disk/ {print NR, $1}', 'logs/job']).output).toBe('1 error\n3 WARN\n')
  expect(run('awk', ['END {print NR}'], '').output).toBe('0\n')
  expect(() => run('awk', ['{print system("x")}', 'csv'])).toThrow()
})

it('diff reports changes even if only the last newline differs', () => {
  const { run } = sample()
  expect(run('diff', ['old', 'old']).output).toBe('')
  expect(run('diff', ['old', 'new'])).toMatchObject({ output: '2c2\n< b\n---\n> d\n', status: 1 })
  expect(run('diff', ['-u', 'old', 'new']).output).toContain('-b\n+d')
  expect(run('diff', ['old', '-'], 'a\nb\nc').output).toContain('No newline at end of file')
})
