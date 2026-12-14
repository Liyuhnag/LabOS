import { expect, it } from 'vitest'
import { joinCommand, shell } from './machines'
import { isReady, type Cluster, type Machine } from './model'

function lab() {
  const machines = ['master', 'worker'].map(
    (name, index): Machine => ({
      name,
      ip: '192.168.1.' + (10 + index),
      cpu: 2,
      ram: 4,
      disk: 40,
      packages: [],
      services: {},
      cwd: '/root',
      files: {},
      swap: true,
      role: null,
    }),
  )
  const cluster: Cluster = {
    machines,
    active: 'master',
    cni: false,
    now: 100,
    counter: 0,
    name: 'test',
    namespace: 'default',
    namespaces: ['default'],
    token: 'abcdef.0123456789abcdef',
    pods: [],
    deployments: [],
    services: [],
    events: [],
  }
  return { cluster, run: (input: string) => shell(cluster, input.split(' '))! }
}

const install = 'apt install -y containerd kubelet kubeadm kubectl'

it('requires installation, swapoff, active runtime and CNI before a control plane becomes Ready', () => {
  const { cluster, run } = lab()
  const [host] = cluster.machines
  expect(run('kubeadm init').error).toBe(true)
  run(install)
  expect(run('kubeadm init').output).toContain('swapoff -a')
  run('swapoff -a')
  run('systemctl stop containerd')
  expect(run('kubeadm init').error).toBe(true)
  expect(host.role).toBeNull()
  run('systemctl start containerd')
  expect(run('kubeadm init').output).toContain('kubeadm join')
  expect(isReady(cluster, host)).toBe(false)
  expect(run('kubectl apply -f invalid.yaml').error).toBe(true)
  run('kubectl apply -f calico.yaml')
  expect(isReady(cluster, host)).toBe(true)
  run('systemctl stop kubelet')
  expect(isReady(cluster, host)).toBe(false)
  run('systemctl restart kubelet')
  expect(isReady(cluster, host)).toBe(true)
})

it('joins only a prepared worker with the proper join command', () => {
  const { cluster, run } = lab()
  expect(joinCommand(cluster)).toBe('')
  run(install)
  run('swapoff -a')
  run('kubeadm init')
  const join = joinCommand(cluster)
  expect(run('kubeadm token create --print-join-command').output).toBe(join)
  const worker = cluster.machines[1]
  run('ssh root@' + worker.ip)
  expect(run(join).error).toBe(true)
  run(install)
  run('swapoff -a')
  expect(run('kubeadm init').error).toBe(true)
  expect(run(join.replace(cluster.token, 'invalid')).error).toBe(true)
  expect(worker.role).toBeNull()
  expect(run(join).error).toBeFalsy()
  expect(run(join).error).toBe(true)
  expect(worker.role).toBe('worker')
  expect(isReady(cluster, worker)).toBe(false)
  run('ssh master')
  run('kubectl apply -f calico.yaml')
  expect(isReady(cluster, worker)).toBe(true)
})

it('keeps paths, files, and packages local to their machine', () => {
  const { run } = lab()
  run('cd /tmp')
  run('echo first > note')
  run('echo second >> ./note')
  expect(run('cat /tmp/note').output).toBe('first\nsecond')
  run(install)
  run('ssh worker')
  expect(run('pwd').output).toBe('/root')
  expect(run('cat ../tmp/note').error).toBe(true)
  expect(run('systemctl status containerd').error).toBe(true)
  run('ssh master')
  expect(run('pwd').output).toBe('/tmp')
  expect(run('systemctl status containerd').output).toContain('active (running)')
})
