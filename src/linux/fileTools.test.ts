import { expect, it } from 'vitest'
import { archiveNames, fileSize, runFileTool } from './fileTools'
import { makeFS } from './fs'

function setup() {
  const fs = makeFS(
    {
      'notes/todo.txt': 'task\n',
      'notes/sub folder/daily.TXT': '日记\n',
      'notes/sub folder/.user.conf': 'theme=dark\n',
      'notes/sub folder/x1.log': 'metadata-driven file size',
      'notes/.empty': '',
      '/tmp/short.log': 'sample',
    },
    ['work', 'empty/nested', '/out'],
  )
  const big = '/home/student/notes/sub folder/x1.log'
  fs.meta = {
    [big]: {
      size: 100 * 1024 ** 2 + 1,
      mode: 0o640,
      mtime: Date.now() - 8.5 * 86400000,
      owner: 'student',
      group: 'users',
    },
    '/tmp/short.log': { size: 100 * 1024 ** 2, mode: 0o600, mtime: Date.now() - 90 * 60000 },
  }
  const run = (cmd: string, ...args: string[]) => runFileTool(fs, cmd, args)
  const find = (...args: string[]) => run('find', ...args)
  return { fs, run, find, big }
}

it('searches recursively from the implicit current directory and records only printed results', () => {
  const { find } = setup()
  expect(find('-type', 'f', '-name', '*.conf')).toEqual({
    output: './notes/sub folder/.user.conf',
    listed: ['/home/student/notes/sub folder/.user.conf'],
  })
  expect(find('notes', '-iname', '*.txt').output.split('\n')).toEqual([
    'notes/sub folder/daily.TXT',
    'notes/todo.txt',
  ])
  expect(find('~', '-path', '*/sub folder/x[0-9].log').output).toBe('/home/student/notes/sub folder/x1.log')
  expect(find('notes', '-maxdepth', '1', '-mindepth', '1', '-type', 'd').output).toBe('notes/sub folder')
  expect(find('notes', '-empty').output).toBe('notes/.empty')
  expect(find('empty', 'work', '-type', 'd', '-empty').output).toBe('empty/nested\nwork')
  expect(find('/', '-type', 'f', '-name', 'missing*')).toEqual({ output: '', listed: [] })
})

it('combines size, age, permissions, ownership and negation without allocating large files', () => {
  const { fs, find, big } = setup()
  expect(fileSize(fs, big)).toBe(104857601)
  expect(fileSize(fs, '/home/student/notes/sub folder/daily.TXT')).toBe(7)
  expect(find('/', '-size', '+100M').output).toBe(big)
  expect(find('/', '-size', '100M', '-mtime', '-7').output).toBe('/tmp/short.log')
  expect(find('/', '-size', '+1G').output).toBe('')
  expect(
    find('/', '-size', '+100000k', '-mtime', '+7', '-perm', '640', '-user', 'student', '-group', 'users')
      .output,
  ).toBe(big)
  expect(find('/', '-mmin', '+60', '!', '-perm', '-040').output).toBe('/tmp/short.log')
  expect(find('/', '-type', 'f', '-size', '0c').output).toBe('/home/student/notes/.empty')
  expect(find('/', '-type', 'f', '-size', '-1048576c', '-not', '-empty').listed).toHaveLength(3)
})

it('handles grouped predicates, boolean precedence and explicit -print', () => {
  const { find } = setup()
  expect(
    find('notes', '(', '-name', '*.txt', '-o', '-iname', '*.log', ')', '-a', '-name', 'x?.log', '-print')
      .output,
  ).toBe('notes/sub folder/x1.log')
  expect(find('notes', '-name', '*.txt', '-o', '-name', '*.conf', '-print').output).toBe(
    'notes/sub folder/.user.conf',
  )
  expect(find('notes', '-name', '*.txt', '-or', '-name', '*.conf').listed).toHaveLength(2)
  for (const args of [
    ['-foo'],
    ['-type', 'z'],
    ['-size', '1Z'],
    ['-maxdepth', '-1'],
    ['-name'],
    ['-type', 'f', '-o'],
    ['-mtime', 'later'],
    ['('],
    [')'],
    ['missing'],
  ])
    expect(() => find(...args), args.join(' ')).toThrow()
})

it('renders a tree and sums allocated space for each directory with hidden entries', () => {
  const { run } = setup()
  expect(run('tree', '-L', '1', 'notes').output).toContain('1 directory, 1 file')
  expect(run('tree', '-a', 'notes').output).toContain('.user.conf')
  expect(run('tree', '-ad', 'notes').output).not.toContain('.empty')
  expect(run('du', '-sh', 'notes').output).toBe('100M\tnotes')
  expect(run('du', '-b', 'notes/todo.txt').output).toBe('5\tnotes/todo.txt')
  expect(run('du', '-d', '0', 'notes').output.split('\n')).toHaveLength(1)
  expect(run('du', '-ach', 'notes').output).toContain('100M\ttotal')
  expect(run('du', '-ab', 'notes').output).toContain('0\tnotes/.empty')
  expect(() => run('tree', '-L', '0')).toThrow()
})

it('handles path, file type and empty directory commands', () => {
  const { fs, run } = setup()
  expect(run('basename', '~/notes/todo.txt', '.txt').output).toBe('todo')
  expect(run('dirname', 'notes/todo.txt', 'one', '/one').output).toBe('notes\n.\n/')
  expect(run('realpath', 'notes/../work').output).toBe('/home/student/work')
  expect(() => run('realpath', '-e', 'missing')).toThrow()
  expect(run('file', '-b', 'notes', 'notes/.empty', 'notes/sub folder/daily.TXT').output).toBe(
    'directory\nempty\nUnicode text, UTF-8 text',
  )
  expect(() => run('rmdir', 'notes')).toThrow(/not empty/)
  expect(() => run('rmdir', '.')).toThrow()
  run('rmdir', '-p', 'empty/nested')
  expect(fs.dirs).not.toContain('/home/student/empty')
})

it('packs and restores hidden entries, empty directories and metadata through tar -C', () => {
  const { fs, run } = setup()
  run('tar', '-czf', 'work/backup.tar.gz', '-C', '~', 'notes', 'empty')
  expect(archiveNames(fs, 'work/backup.tar.gz')).toContain('empty/nested/')
  expect(run('tar', 'tzf', 'work/backup.tar.gz').output).toContain('notes/sub folder/.user.conf')
  expect(run('file', '-b', 'work/backup.tar.gz').output).toContain('gzip')
  run('tar', '-xzf', 'work/backup.tar.gz', '-C', '/out')
  expect(fs.dirs).toContain('/out/empty/nested')
  expect(fs.files['/out/notes/sub folder/.user.conf']).toBe('theme=dark\n')
  expect(fs.meta?.['/out/notes/sub folder/x1.log']?.mode).toBe(0o640)
  run('tar', '-cf', 'work/flat.tar', '-C', 'notes', '.')
  run('tar', '-xf', 'work/flat.tar', '-C', '/out', 'todo.txt')
  expect(fs.files['/out/todo.txt']).toBe('task\n')
  expect(fs.files['/out/.empty']).toBeUndefined()
})

it('roundtrips individual files and streams through simulated gzip', () => {
  const { fs, run } = setup()
  run('gzip', '-k', 'notes/todo.txt')
  expect(run('gunzip', '-c', 'notes/todo.txt.gz').output).toBe('task\n')
  expect(() => run('gunzip', 'notes/todo.txt.gz')).toThrow(/exists/)
  run('gunzip', '-f', 'notes/todo.txt.gz')
  expect(fs.files['/home/student/notes/todo.txt.gz']).toBeUndefined()
  run('gzip', 'notes/todo.txt')
  expect(fs.files['/home/student/notes/todo.txt']).toBeUndefined()
  run('gzip', '-d', 'notes/todo.txt.gz')
  expect(fs.files['/home/student/notes/todo.txt']).toBe('task\n')
  const compressed = runFileTool(fs, 'gzip', [], 'hello\n').output
  expect(runFileTool(fs, 'gunzip', [], compressed).output).toBe('hello\n')
})

it('updates zip archives and extracts only matching paths, with overwrite controls', () => {
  const { fs, run } = setup()
  run('zip', '-r', 'work/note', 'notes')
  run('zip', '-j', 'work/note.zip', '/tmp/short.log')
  expect(run('unzip', '-l', 'work/note.zip').output).toContain('notes/.empty')
  expect(archiveNames(fs, 'work/note.zip')).toContain('short.log')
  run('unzip', 'work/note.zip', 'notes/todo.txt', '-d', '/out/new')
  expect(fs.files['/out/new/notes/todo.txt']).toBe('task\n')
  expect(fs.files['/out/new/notes/.empty']).toBeUndefined()
  expect(() => run('unzip', 'work/note.zip', '-d', '/out/new')).toThrow(/already exists/)
  run('unzip', '-o', 'work/note.zip', '-d', '/out/new')
  expect(fs.files['/out/new/notes/.empty']).toBe('')
})

it('rejects forged archive names before extracting any content and respects read access', () => {
  const { fs, run } = setup()
  run('tar', '-cf', 'work/demo.tar', 'notes/todo.txt')
  const path = '/home/student/work/demo.tar'
  const original = fs.files[path]
  for (const bad of ['../x', '/tmp/x', 'a/../../b', 'x/./y', 'dir//name', '../../.']) {
    fs.files[path] = original.replace('notes/todo.txt', bad)
    expect(() => run('tar', '-xf', 'work/demo.tar', '-C', '/out')).toThrow()
    expect(archiveNames(fs, path)).toEqual([])
    expect(fs.files['/tmp/x']).toBeUndefined()
  }
  fs.meta!['/home/student/notes/todo.txt'] = { mode: 0o000 }
  expect(() => run('tar', '-cf', 'work/private.tar', 'notes/todo.txt')).toThrow(/Permission denied/)
})
