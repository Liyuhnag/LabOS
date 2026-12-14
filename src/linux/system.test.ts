import { it, expect } from 'vitest'
import { makeFS, type FS } from './shell'
import { runSystem, system, systemCommands } from './system'

function run(fs: FS, line: string) {
  const [cmd, ...args] = line.split(' ')
  return runSystem(fs, cmd, args)
}

it('runs all examples on an independent host', () => {
  for (const { name, example } of systemCommands) {
    const args = example.startsWith("date '") ? ['+%F %T'] : example.split(' ').slice(1)
    const result = runSystem(makeFS({}), name, args)
    expect(result.error, example).toBeFalsy()
  }
})

it('keeps service state, processes, sockets, HTTP responses and logs consistent', () => {
  const fs = makeFS({})
  const s = system(fs)
  const nginx = s.services.nginx
  const original = nginx.pid
  expect(run(fs, 'curl -I localhost').output).toContain('200 OK')
  expect(run(fs, 'curl -I localhost').output).not.toContain('Welcome')
  expect(run(fs, 'pgrep nginx').output.trim()).toBe(String(original))
  run(fs, 'systemctl disable --now nginx.service')
  expect(nginx.active).toBe(false)
  expect(nginx.enabled).toBe(false)
  expect(run(fs, 'ss -lntp').output).not.toContain(':80')
  expect(run(fs, 'ps aux').output).not.toContain('nginx')
  expect(run(fs, 'pgrep nginx').status).toBe(1)
  expect(run(fs, 'systemctl status nginx').status).toBe(3)
  expect(run(fs, 'systemctl is-active -q nginx')).toMatchObject({ output: '', status: 3 })
  expect(run(fs, 'ping -c 1 localhost').read).toContain('@ping')
  expect(() => run(fs, 'curl http://localhost')).toThrow('Connection refused')
  run(fs, 'systemctl enable nginx')
  expect(run(fs, 'systemctl is-active nginx').output.trim()).toBe('inactive')
  expect(run(fs, 'systemctl is-enabled nginx').output.trim()).toBe('enabled')
  run(fs, 'service nginx start')
  expect(run(fs, 'systemctl is-active --quiet nginx').status).toBe(0)
  expect(nginx.pid).not.toBe(original)
  expect(run(fs, 'ss -lntp').output).toContain('pid=' + nginx.pid)
  expect(run(fs, 'netstat -tunlp').output).toContain(nginx.pid + '/nginx')
  expect(run(fs, 'lsof -i :80').output).toContain(String(nginx.pid))
  expect(run(fs, 'curl -s http://localhost/health').output.trim()).toBe('OK')
  expect(run(fs, 'curl linuxlab').read).toContain('@curl:ok')
  const log = run(fs, 'journalctl -u nginx -n 1')
  expect(log.output).toContain('Started nginx')
  expect(log.output).not.toContain('Stopped nginx')
  expect(log.read).toContain('@journalctl')
  const before = nginx.pid
  run(fs, 'systemctl restart nginx')
  expect(nginx.pid).not.toBe(before)
  expect(system(JSON.parse(JSON.stringify(fs)))).toEqual(s)
})

it('observes custom high load jobs and validates targets before mutations', () => {
  const fs = makeFS({})
  const s = system(fs)
  s.jobs[0] = { pid: 991, name: 'render', cpu: 98, mb: 1250 }
  expect(run(fs, 'top -bn1').output.split('\n')[1]).toContain('render')
  expect(run(fs, 'ps -ef').output).toContain('991')
  expect(run(fs, 'pgrep -x render').output.trim()).toBe('991')
  expect(() => run(fs, 'kill 991 1')).toThrow('not permitted')
  expect(() => run(fs, 'kill 991 20000')).toThrow('No such process')
  run(fs, 'kill -0 991')
  const memory = run(fs, 'free -m').output
  expect(run(fs, 'ps aux --sort=-%cpu').output.split('\n')[1]).toContain('render')
  run(fs, 'kill -15 991')
  expect(run(fs, 'ps aux').output).not.toContain('render')
  expect(run(fs, 'free -m').output).not.toBe(memory)
  expect(system(makeFS({})).jobs[0].pid).toBe(742)
})

it('allows downloads only from the virtual service, preserving existing files on failure', () => {
  const fs = makeFS({})
  run(fs, 'wget -O sample http://localhost/')
  const path = '/home/student/sample'
  expect(fs.files[path]).toContain('Welcome')
  expect(() => run(fs, 'wget -O sample http://unconfigured.invalid/')).toThrow('not known')
  expect(() => run(fs, 'curl -o sample localhost:81')).toThrow('Connection refused')
  expect(() => run(fs, 'curl -f localhost/unknown')).toThrow('404')
  expect(run(fs, 'curl -i localhost/unknown').read).not.toContain('@curl:ok')
  expect(fs.files[path]).toContain('Welcome')
  const result = run(fs, 'wget -qO- http://localhost/health')
  expect(result.output).toBe('OK\n')
  expect(Object.keys(fs.files)).toEqual([path])
})

it('matches virtual names to the local address and reports resources and observation markers', () => {
  const fs = makeFS({})
  const ip = run(fs, 'dig +short linuxlab').output.trim()
  for (const line of [
    'ip -br addr',
    'ifconfig eth0',
    'getent hosts linuxlab',
    'nslookup linuxlab',
    'ping -c 3 linuxlab',
  ]) {
    expect(run(fs, line).output, line).toContain(ip)
  }
  expect(run(fs, 'ip route').output).toContain('default via')
  const df = run(fs, 'df -h /').output
  fs.files['/huge'] = 'x'
  fs.meta = { '/huge': { size: 10 * 1024 ** 3 } }
  expect(run(fs, 'df -h /').output).not.toBe(df)
  for (const line of [
    'ps aux',
    'free -h',
    'ip addr',
    'ping localhost',
    'ss -lntp',
    'systemctl status nginx',
    'df -h',
  ]) {
    expect(run(fs, line).read, line).toContain('@' + line.split(' ')[0])
  }
})

it('rejects invalid host operations and caps the simulated journal', () => {
  const fs = makeFS({})
  for (const cmd of [
    'systemctl start constructor',
    'systemctl enable missing',
    'systemctl status __proto__',
    'ping -c 20000 localhost',
    'ip nonsense',
    'kill -KILL 1',
    'curl file:///etc/hosts',
    'ps --bad-option',
    'journalctl -n -100',
  ]) {
    expect(() => run(fs, cmd), cmd).toThrow()
  }
  for (let i = 0; i < 80; i++) run(fs, 'systemctl restart nginx')
  expect(system(fs).journal.length).toBe(100)
})
