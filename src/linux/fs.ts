// A serializable, local filesystem. Paths are absolute, normalized and unique.
// No terminal input is sent to a host shell or interpreted as JavaScript.
import type { SystemState } from './system'

export type FileMeta = {
  link?: string
  mode?: number
  owner?: string
  group?: string
  mtime?: number
  size?: number
}
export type FS = {
  meta?: Record<string, FileMeta>
  system?: SystemState
  accounts?: import('./local').Accounts
  variables?: Record<string, string>
  aliases?: Record<string, string>
  mask?: number
  elevated?: boolean
  cwd: string
  dirs: string[]
  files: Record<string, string>
  previous?: string
}

export type ShellResult = {
  output: string
  error?: boolean
  status?: number
  editor?: { path: string; program: string; content: string; elevated?: boolean }
  page?: 'less' | 'more'
  read?: string[]
  listed?: string[]
}

export const home = '/home/student'
export const maxEntries = 2048
export const maxText = 512 * 1024
export const base = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const parent = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
export const within = (path: string, dir: string) =>
  path === dir || path.startsWith(dir === '/' ? '/' : dir + '/')
export const exists = (fs: FS, path: string) => fs.dirs.includes(path) || Object.hasOwn(fs.files, path)
export const entries = (fs: FS) => [...fs.dirs, ...Object.keys(fs.files)]
export function fail(message: string): never {
  throw new Error(message)
}

// Resolve intermediate links while retaining the last component for ls,
// readlink, mv and rm. The hop limit also handles circular symbolic links.
export function resolvePath(fs: FS, path: string, followLast = true): string {
  path = path.replace(/^(?:~|\$HOME)(?=\/|$)/, home).replace(/^\$PWD(?=\/|$)/, () => fs.cwd)
  const parts = path.startsWith('/') ? [] : fs.cwd.split('/').filter(Boolean)
  const pending = path.split('/').filter(Boolean).reverse()
  let hops = 0
  while (pending.length) {
    const part = pending.pop()!
    if (part === '..') {
      parts.pop()
      continue
    }
    if (part === '.') continue
    parts.push(part)
    if (fs.meta && (pending.length || followLast)) {
      const link = fs.meta['/' + parts.join('/')]?.link
      if (link) {
        if (++hops > 40) fail('Too many levels of symbolic links')
        if (link.startsWith('/')) parts.length = 0
        else parts.pop()
        pending.push(...link.split('/').filter(Boolean).reverse())
      }
    }
  }
  return '/' + parts.join('/')
}

export function checkName(name: string) {
  if (!name || name.includes('\x00')) fail('Invalid file name')
  if (name.length > 4096 || name.split('/').some((part) => part.length > 255)) fail('File name too long')
}

export function checkSpace(fs: FS) {
  let total = 0
  const paths = entries(fs)
  if (paths.length > maxEntries) fail('模拟文件数量已达上限。')
  for (const path of paths) {
    total += path.length + (fs.files[path]?.length ?? 0)
    if (total > maxText) fail('模拟文件系统容量不足。')
  }
}

// Every operation checks all path prefixes, so a file cannot become a directory.
export function ensureDir(fs: FS, path: string, create = false) {
  if (fs.dirs.includes(path)) return
  let full = ''
  for (const name of path.split('/').filter(Boolean)) {
    full += '/' + name
    if (Object.hasOwn(fs.files, full)) fail(full + ': Not a directory')
    if (!fs.dirs.includes(full)) {
      if (!create) fail(full + ': No such file or directory')
      requireAccess(fs, parent(full), 'w')
      fs.dirs.push(full)
      if (fs.mask !== undefined) metaFor(fs, full).mode = 0o777 & ~fs.mask
    }
  }
}
export function makeFS(files: Record<string, string>, dirs: string[] = [], cwd = home): FS {
  const fs: FS = { cwd: '/', dirs: ['/'], files: {} }
  fs.cwd = resolvePath(fs, cwd)
  for (const dir of [home, fs.cwd, ...dirs]) ensureDir(fs, resolvePath(fs, dir), true)
  for (const [name, text] of Object.entries(files)) {
    const path = resolvePath(fs, name)
    if (fs.dirs.includes(path)) fail(path + ': Is a directory')
    ensureDir(fs, parent(path), true)
    fs.files[path] = text
  }
  checkSpace(fs)
  return fs
}

export function writeFile(fs: FS, path: string, contents: string) {
  checkName(path)
  ensureDir(fs, parent(path))
  if (fs.dirs.includes(path)) fail(path + ': Is a directory')
  if (exists(fs, path)) requireAccess(fs, path, 'w')
  else requireAccess(fs, parent(path), 'w')
  const info = metaFor(fs, path)
  if (!exists(fs, path)) info.mode = 0o666 & ~(fs.mask ?? 0o022)
  info.mtime = Date.now()
  delete info.size
  fs.files[path] = contents
}

export function metaFor(fs: FS, path: string) {
  fs.meta ??= {}
  return (fs.meta[path] ??= {})
}
export function modeOf(fs: FS, path: string) {
  return fs.meta?.[path]?.mode ?? (fs.dirs.includes(path) ? 0o755 : 0o644)
}
export function permissions(mode: number) {
  return 'rwxrwxrwx'
    .split('')
    .map((c, i) => (mode & (1 << (8 - i)) ? c : '-'))
    .join('')
}
export function requireAccess(fs: FS, path: string, kind: 'r' | 'w' | 'x') {
  if (fs.elevated) return
  let dir = parent(path)
  while (dir !== '/') {
    if (fs.meta?.[dir]?.mode !== undefined) checkAccess(fs, dir, 'x')
    dir = parent(dir)
  }
  checkAccess(fs, path, kind)
}
function checkAccess(fs: FS, path: string, kind: 'r' | 'w' | 'x') {
  const meta = fs.meta?.[path]
  const shift =
    (meta?.owner ?? 'student') === 'student'
      ? 6
      : ['student', 'sudo', 'users', ...(fs.accounts?.users.student.extra ?? [])].includes(
            meta?.group ?? 'student',
          )
        ? 3
        : 0
  if (!(modeOf(fs, path) & ({ r: 4, w: 2, x: 1 }[kind] << shift))) fail(path + ': Permission denied')
}
