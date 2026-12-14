import { expect, it } from 'vitest'
import { complete, execute, makeFS, resolvePath } from './shell'

function setup() {
  const fs = makeFS(
    {
      'docs/report.txt': 'first\nsecond\n',
      'docs/photo.jpg': 'image',
      '.notes': 'private',
      '/tmp/alice/logs/task.log': 'ok',
    },
    ['/archive'],
  )
  const run = (cmd: string) => execute(fs, cmd)
  return { fs, run }
}

it('resolves absolute, relative, home and previous directories', () => {
  const { fs, run } = setup()
  expect(run('pwd').output).toBe('/home/student')
  expect(run('cd /tmp/alice && cd logs && pwd').output).toBe('/tmp/alice/logs')
  expect(run('cd -').output).toBe('/tmp/alice')
  expect(run('cd ~/docs && cd .. && pwd').output).toBe('/home/student')
  expect(resolvePath(fs, '../../../../tmp/./alice')).toBe('/tmp/alice')
  expect(run('cd docs/photo.jpg').error).toBe(true)
  expect(run('cd $HOME && ls -F').output).toBe('docs/')
  expect(run('ls -alh').output).toMatch(/-rw-r--r--.*\.notes/)
  expect(run('ls -la docs').output).toMatch(/report.txt/)
  expect(run('ls docs/*.txt').output).toBe('docs/report.txt')
  expect(run('ls /tmp/*/logs/*.log').output).toBe('/tmp/alice/logs/task.log')
})

it('handles new directories, empty files and quoted paths unchanged by touch', () => {
  const { fs, run } = setup()
  expect(run('mkdir build/logs').error).toBeTruthy()
  run('mkdir -p build/logs && touch build/logs/.active')
  expect(fs.files['/home/student/build/logs/.active']).toBe('')
  run('touch -c not-created')
  expect(fs.files['/home/student/not-created']).toBeUndefined()
  run('echo "x > a && b" > "build/report file"')
  run('echo done >> build/report\\ file && touch "build/report file"')
  expect(run('cat "build/report file"').output).toBe('x > a && b\ndone')
  expect(run("echo 'one > two'").output).toBe('one > two')
})

it('allows file backup, restoration, nested copy, rename and removal', () => {
  const { fs, run } = setup()
  expect(run('cp docs /archive').error).toBeTruthy()
  expect(run('cp -rv docs /archive').output).toContain('/archive/docs')
  run('mv /archive/docs/report.txt /archive/main && rm -v docs/report.txt')
  expect(run('cat /archive/main').output).toContain('first')
  expect(run('cat docs/report.txt').error).toBeTruthy()
  run('cp /archive/main docs/report.txt && cd docs && mv ~/docs ~/guides')
  expect(fs.cwd).toBe('/home/student/guides')
  expect(run('cat report.txt').output).toContain('first')
  expect(run('rm ~/guides').error).toBe(true)
  expect(run('rm -f nonexistent').error).toBeFalsy()
  run('cd && rm -r guides')
  expect(run('ls guides').error).toBeTruthy()
  expect(run('ls /archive/docs').output).toContain('photo.jpg')
})

it('returns absolute read paths for pagers and cat, excluding failed and redirected reads', () => {
  const { run } = setup()
  const file = '/home/student/docs/report.txt'
  expect(run('cat -n docs/report.txt')).toMatchObject({
    output: '     1\tfirst\n     2\tsecond',
    read: [file],
  })
  expect(run('less -N docs/report.txt')).toMatchObject({ page: 'less', read: [file] })
  expect(run('more docs/report.txt')).toMatchObject({ page: 'more', read: [file] })
  expect(run('cat docs/report.txt > backup').read).toEqual([])
  expect(run('cat docs/report.txt && cat missing')).toMatchObject({ read: [file], error: true })
  expect(run('cat .notes docs/report.txt').read).toEqual(['/home/student/.notes', file])
})

it('tracks displayed directory entries separately from file reads', () => {
  const { run } = setup()
  const hidden = '/home/student/.notes'
  const visible = '/home/student/docs'
  expect(run('ls').listed).toEqual([visible])
  expect(run('ls -alF && cd docs')).toMatchObject({ listed: [hidden, visible], read: [] })
  expect(run('ls ../.notes && ls ~/.notes').listed).toEqual([hidden])
  expect(run('ls -A .. > inventory').listed).toEqual([])
  expect(run('ls ../.notes missing').listed).toEqual([])
  expect(run('ls ../.notes && ls missing')).toMatchObject({ listed: [hidden], error: true })
})

it('rejects invalid and unsupported syntax without leaving broken filesystems', () => {
  const { fs, run } = setup()
  const initial = structuredClone(fs)
  for (const cmd of [
    'rm -rf /',
    'rm -rf .',
    'rm -r ..',
    'rm -r /home',
    'rm -r docs/.',
    'cp -r docs docs/inside',
    'mv docs docs/inside',
    'mv docs docs',
    'cp docs/photo.jpg docs/photo.jpg',
    'touch not-made /missing/oops',
    'cat /etc/passwd',
    'echo "unterminated',
    'shutdown',
    'touch should-not-exist &&',
    'ls -X',
    'touch docs/photo.jpg/subfile',
    'cat docs >',
    'echo test > missing > duplicate',
    'rm /archive | pwd',
  ]) {
    expect(run(cmd).error, cmd).toBe(true)
    expect(fs, cmd).toEqual(initial)
  }
  run('touch before && cd missing && touch after')
  expect(run('ls').output).toBe('before  docs')
})

it('bounds expansion and output without committing oversized changes', () => {
  const fs = makeFS({ large: 'x'.repeat(300000) })
  expect(execute(fs, 'cp large second').error).toBe(true)
  expect(execute(fs, 'cat large large > joined').error).toBe(true)
  expect(execute(fs, 'touch ' + 'x'.repeat(4096)).error).toBe(true)
  expect(execute(fs, 'ls ' + '*'.repeat(17)).error).toBe(true)
  expect(execute(fs, 'ls').output).toBe('large')
})

it('offers full command or path completions and only directory suggestions after cd', () => {
  const { fs, run } = setup()
  run('touch "two words"')
  expect(complete(fs, 'ca')).toEqual(['cat '])
  expect(complete(fs, 'mk')).toEqual(['mkdir '])
  expect(complete(fs, 'cd ')).toEqual(['cd docs/'])
  expect(complete(fs, 'ls d')).toEqual(['ls docs/'])
  expect(complete(fs, 'cat docs/re')).toEqual(['cat docs/report.txt '])
  expect(complete(fs, 'cat .')).toEqual(['cat .notes '])
  expect(complete(fs, 'cat two')).toEqual(['cat two\\ words '])
  run('mkdir notes && touch notice.txt')
  expect(complete(fs, 'cd ~/no')).toEqual(['cd ~/notes/'])
  expect(complete(fs, 'pwd && cd /arc')).toEqual(['pwd && cd /archive/'])
})
