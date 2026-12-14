import { expect, it } from 'vitest'
import { advance, machine, newLab, settling, transition, type Lab } from './session'

// Exercise the same command actions a terminal or guided step sends to the worker.
function run(lab: Lab, cmd: string, host?: string) {
  transition(lab, { type: 'command', cmd, host })
  const entry = lab.entries.at(-1)!
  expect(entry.error, cmd + '\n' + entry.output).toBeFalsy()
  return entry.output
}

it('takes a fresh inventory through kubeadm, scaling, Pod replacement and service access', () => {
  const lab = newLab('from-scratch', false, 1)
  const c = lab.cluster
  const prepare = 'sudo swapoff -a && apt install -y containerd kubelet kubeadm kubectl'
  run(lab, prepare)
  run(lab, 'kubeadm init')
  expect(run(lab, 'k get nodes')).toContain('NotReady')
  run(lab, 'kubectl apply -f calico.yaml')
  const join = run(lab, 'kubeadm token create --print-join-command')
  for (const i of [1, 2]) {
    transition(lab, { type: 'add', machine: machine(i) })
    run(lab, prepare)
    run(lab, join)
  }
  const nodes = run(lab, 'kubectl get nodes -o wide', 'master')
  expect(nodes.match(/\bReady\b/g)).toHaveLength(3)

  run(lab, 'kubectl create deployment nginx --image=nginx --replicas=2')
  expect(c.pods).toHaveLength(2)
  expect(run(lab, 'k get pods')).toContain('Pending')
  advance(lab, 1000)
  expect(run(lab, 'k get pods')).toContain('ContainerCreating')
  advance(lab, 2000)
  expect(new Set(c.pods.map((p) => p.node))).toEqual(new Set(['worker-01', 'worker-02']))
  expect(run(lab, 'k get deploy nginx')).toContain('2/2')

  run(lab, 'kubectl scale deployment nginx --replicas=3')
  advance(lab, 3000)
  expect(run(lab, 'k get deploy nginx')).toContain('3/3')
  const removed = c.pods[0].name
  run(lab, 'kubectl delete pod ' + removed)
  expect(lab.progress).toContain('deleted')
  expect(lab.progress).not.toContain('heal')
  expect(run(lab, 'k get deploy nginx')).toContain('2/3')
  advance(lab, 3000)
  expect(run(lab, 'k get deploy nginx')).toContain('3/3')
  expect(run(lab, 'k get pods -o wide')).not.toContain(removed)

  run(lab, 'kubectl expose deployment nginx --port=80')
  expect(run(lab, 'curl http://nginx')).toContain('Welcome to nginx')
  expect(lab.progress).toEqual(expect.arrayContaining(['create', 'scale', 'deleted', 'heal', 'expose']))
})

it('boots the demo with a working web service without awarding exercise progress', () => {
  const lab = newLab()
  expect(lab.entries[0].cmd).toBe('kubectl get nodes')
  expect(lab.entries[0].output).toContain('worker-02')
  expect(run(lab, 'kubectl get deploy web')).toContain('3/3')
  expect(run(lab, 'curl http://web')).toContain('Welcome to nginx')
  expect(lab.progress).toEqual([])
  expect(settling(lab)).toBe(false)
})

it('freezes pending work when paused and applies speed on resume', () => {
  const lab = newLab()
  run(lab, 'k create deployment nginx --image=nginx')
  expect(settling(lab)).toBe(true)
  const time = lab.cluster.now
  transition(lab, { type: 'pause' })
  advance(lab, 20_000)
  expect(lab.cluster.now).toBe(time)
  expect(settling(lab)).toBe(false)
  expect(run(lab, 'k get deploy nginx')).toContain('0/1')
  transition(lab, { type: 'speed', value: 5 })
  transition(lab, { type: 'pause' })
  advance(lab, 600)
  expect(lab.cluster.now).toBe(time + 3000)
  expect(run(lab, 'k get deploy nginx')).toContain('1/1')
  expect(settling(lab)).toBe(false)
})

it('clears only the active terminal screen while preserving per-host history', () => {
  const lab = newLab()
  run(lab, 'hostname', 'worker-01')
  run(lab, 'clear')
  expect(lab.cleared['worker-01']).toBe(lab.entries.length)
  expect(lab.cleared.master).toBeUndefined()
  const history = run(lab, 'history')
  expect(history).toContain('hostname')
  expect(history).not.toContain('kubectl get nodes')
  expect(run(lab, 'history', 'master')).toContain('kubectl get nodes')
  expect(lab.cluster.pods).toHaveLength(3)
})

it('refreshes watched tables as the worker clock advances and stops on demand', () => {
  const lab = newLab('test')
  run(lab, 'kubectl create deployment nginx --image=nginx')
  run(lab, 'k get pods -l app=nginx -w')
  const table = lab.entries.at(-1)!
  expect(table.output).toContain('Pending')
  advance(lab, 1000)
  expect(table.output).toContain('ContainerCreating')
  advance(lab, 2000)
  expect(table.output).toContain('Running')
  transition(lab, { type: 'stop-watch' })
  expect(lab.watch).toBeUndefined()
  run(lab, 'k get pods --watch')
  run(lab, 'pwd')
  expect(lab.watch).toBeUndefined()
  advance(lab, 1000)
  expect(lab.entries.at(-1)?.output).toBe('/root')
})

it('does not credit shrinking a deployment in place of pod recovery', () => {
  const lab = newLab()
  run(lab, 'k create deploy nginx --image=nginx --replicas=3')
  advance(lab, 3000)
  run(lab, 'k delete pod ' + lab.cluster.pods.find((p) => p.owner === 'nginx')!.name)
  run(lab, 'k scale deploy nginx --replicas=2')
  advance(lab, 4000)
  expect(lab.progress).not.toContain('heal')
})
