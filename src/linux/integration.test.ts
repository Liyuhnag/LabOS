import { expect, it } from 'vitest'
import { commandNames, help, topics } from './catalog'
import { lessons, practice, challenge, grade } from './course'
import { execute, complete, makeFS } from './shell'
import { apply, fresh, restoreData } from './state'

it('uses the same supported commands across lessons, lookup, completion and terminal help', () => {
  const index = topics.flatMap((g) => g.commands.map((c) => c.name)).sort()
  expect(index).toEqual(commandNames)
  expect([...new Set(lessons.flatMap((l) => l.commands.map((c) => c.name)))].sort()).toEqual(index)
  expect(complete(practice(), '').map((s) => s.trim())).toEqual(index)
  for (const name of index) {
    expect(help(name)).toContain('示例')
    expect(execute(practice(), 'man ' + name).page).toBe('less')
  }
  expect(complete(practice(), 'cat notes/access.log | gre')).toEqual(['cat notes/access.log | grep '])
  expect(execute(practice(), 'help find', { incident: true }).output).not.toContain('-name')
})

it('lets a learner solve the first challenge with find, or with directory listings', () => {
  const d = apply(fresh(), { type: 'lesson', stage: 'incident', id: 1, now: 1, seed: 0 }).data
  const start = d.runs[1].attempt!.scenario
  const file = start.rules[0].path
  const base = file.split('/').slice(0, -2).join('/')
  for (const query of ['find ' + base + ' -type f -name ".*conf"', 'ls -a ' + base + '/*']) {
    const seen = apply(d, { type: 'command', id: 1, stage: 'incident', now: 2, line: query })
    expect(seen.result?.listed).toContain(file)
    expect(seen.data.passed[1]).toBeUndefined()
    const solved = apply(seen.data, {
      type: 'command',
      id: 1,
      stage: 'incident',
      now: 3,
      line: 'cd ' + start.rules[1].path,
    })
    expect(solved.data.passed[1]).toBeDefined()
  }
})

it('supports the practice find examples, sizes and ages without allocating huge files', () => {
  const fs = practice()
  const run = (s: string) => execute(fs, s).output
  expect(run('find /etc -name "*.conf"')).toContain('/etc/nginx/nginx.conf')
  expect(run('find /var/log -size +100M')).toBe('/var/log/nginx/access.log.1')
  expect(run('find /var/log -mtime -7')).not.toContain('access.log.1')
  expect(run("touch -d '15 days ago' work/old && find work -type f -empty -mtime +7")).toBe('work/old')
  expect(run('ls -lhS /var/log/nginx')).toContain('150.0M')
  expect(run("find notes -type f -name '*.txt' -print0 | xargs -0 wc -l")).toContain('meeting notes.txt')
  expect(run("grep 503 notes/access.log | awk '{print $2}' | sort | uniq -c")).toMatch(/2\s+\/api/)
  expect(run('wc -l < notes/access.log')).toBe('4')
  expect(run('grep 404 notes/access.log && echo bad')).toBe('')
  expect(execute(fs, 'ls |').error).toBe(true)
})

it('keeps ownership, permissions, links and environment separate in each filesystem', () => {
  const fs = practice()
  const run = (s: string) => execute(fs, s)
  expect(run('umask 027 && mkdir work/pkg && touch work/pkg/a').error).toBeFalsy()
  expect(run('stat -c %a work/pkg work/pkg/a').output).toBe('750\n640')
  expect(run('chmod u+x,g+w work/pkg/a && stat -c %a work/pkg/a').output).toBe('760')
  run('sudo chown root:root work/pkg/a')
  expect(run('cat work/pkg/a').error).toBe(true)
  expect(run('sudo cat work/pkg/a').error).toBeFalsy()
  expect(run('whoami').output).toBe('student')
  expect(run('export ROLE=ops && echo "$ROLE"').output).toBe('ops')
  expect(run("echo '$ROLE'").output).toBe('$ROLE')
  expect(run("alias ll='ls -l' && ll work").output).toContain('drwxr-x---')
  expect(run('ln -s ../notes/plan.txt work/shortcut && cat work/shortcut').output).toContain('整理资料')
  expect(run('find work -type l').output).toBe('work/shortcut')
  expect(run('ls -l work').output).toContain('shortcut -> ../notes/plan.txt')
  expect(run('readlink work/shortcut').output).toBe('../notes/plan.txt')
  expect(run('rm work/shortcut && cat notes/plan.txt').output).toContain('整理资料')
  expect(run('ln -s loop loop && cat loop').error).toBeTruthy()
  expect(run('rm loop').error).toBeFalsy()
  expect(execute(practice(), 'printenv ROLE').output).toBe('')
})

it('only writes editor changes when saved and keeps failed saves atomic', () => {
  const opened = apply(fresh(), {
    id: 0,
    type: 'command',
    stage: 'practice',
    line: 'vim ~/work/test',
    now: 0,
  })
  const edit = opened.result!.editor!
  expect(opened.data.free.fs.files[edit.path]).toBeUndefined()
  const save = {
    id: 0,
    type: 'command',
    stage: 'practice',
    line: '',
    now: 1,
    edit: { ...edit, content: 'a\nb\n' },
  } as const
  const updated = apply(opened.data, save)
  expect(updated.data.free.fs.files[edit.path]).toBe('a\nb\n')
  const failed = apply(updated.data, { ...save, edit: { ...edit, content: 'x'.repeat(524289) } })
  expect(failed.result?.error).toBe(true)
  expect(failed.data.free.fs.files[edit.path]).toBe('a\nb\n')
})

it('adds new practice fixtures to older snapshots without replacing work or incident data', () => {
  const original = apply(fresh(), { type: 'lesson', id: 1, stage: 'incident', now: 123, seed: 2 }).data
  delete original.version
  original.free.fs = makeFS({ 'notes/access.log': 'mine\n', 'my.txt': 'saved' })
  const before = structuredClone(original.runs[1].attempt)
  const next = restoreData(structuredClone(original))
  expect(next.runs[1].attempt).toEqual(before)
  expect(next.free.fs.files['/home/student/notes/access.log']).toBe('mine\n')
  expect(next.free.fs.files['/home/student/my.txt']).toBe('saved')
  expect(execute(next.free.fs, 'find /etc -name "*.conf"').output).toContain('/etc/app/server.conf')
  expect(restoreData(next)).toEqual(next)
})

it('does not reward moving large files or stopping unrelated jobs', () => {
  const disk = challenge(16, 0)
  const stale = disk.rules.find((r) => r.kind === 'missing')!.path
  execute(disk.fs, 'mv ' + stale + ' ~/other')
  expect(grade(disk, ['@df', '@lsblk']).checks.every(Boolean)).toBe(false)
  const host = challenge(20, 0)
  execute(host.fs, 'pkill report-worker')
  expect(grade(host, ['@ps']).fatal).toBeTruthy()
})

it('accepts a redirected response as proof of a working service', () => {
  const s = challenge(23, 0)
  const read: string[] = []
  for (const cmd of ['cat /etc/probe/url', 'ss -lntp', 'curl -s http://localhost/health > ~/response.txt']) {
    read.push(...(execute(s.fs, cmd).read ?? []))
  }
  expect(grade(s, read).checks.every(Boolean)).toBe(true)
})
