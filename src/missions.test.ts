import { expect, it } from 'vitest'
import { curl } from './engine'
import { joinCommand } from './machines'
import { missionLab, missions } from './missions'
import { advance, machine, transition, type Lab } from './session'

function run(lab: Lab, host: string, cmd: string) {
  transition(lab, { type: 'command', host, cmd })
  const entry = lab.entries.at(-1)!
  expect(entry.error, host + ' / ' + cmd + ' / ' + entry.output).toBeFalsy()
}

const passed = (id: number, lab: Lab) => missions[id - 1].objectives(lab).every((task) => task.done)

it.each(missions)('solves $title through the same teaching steps shown in the UI', (mission) => {
  const lab = missionLab(mission.id)
  const initial = mission.objectives(lab)
  expect(passed(mission.id, lab)).toBe(false)
  expect(initial.length).toBeGreaterThan(0)
  if (mission.id === 2) {
    expect(initial[0].cmd).toBe('')
    transition(lab, { type: 'add', machine: { ...machine(3), name: 'north' } })
    expect(mission.objectives(lab)[0].done).toBe(false)
    transition(lab, { type: 'add', machine: { ...machine(4), name: 'south' } })
    expect(mission.objectives(lab)[0].done).toBe(true)
  }
  // Fetch after every state change so the command reflects the control-plane
  // token and the new server names, including user-provided hostnames.
  for (let i = 0; i < initial.length; i++) {
    const task = mission.objectives(lab)[i]
    expect(task.hints.every((s) => s.length > 0)).toBe(true)
    if (!task.done) {
      expect(task.cmd, task.title).toBeTruthy()
      run(lab, task.host, task.cmd)
      advance(lab, 3000)
      expect(mission.objectives(lab)[i].done, task.title).toBe(true)
    }
  }
  expect(mission.objectives(lab)).toHaveLength(initial.length)
  expect(passed(mission.id, lab)).toBe(true)
  expect(passed(mission.id, structuredClone(lab))).toBe(true)
  expect(passed(mission.id, missionLab(mission.id))).toBe(false)
  run(lab, 'worker-02', 'systemctl stop containerd')
  expect(passed(mission.id, lab)).toBe(false)
})

it('accepts joining in a different order and waiting to configure the network', () => {
  const lab = missionLab(1)
  for (const node of lab.cluster.machines) {
    run(lab, node.name, 'apt-get install containerd kubeadm kubelet kubectl -y')
    run(lab, node.name, 'swapoff --all')
  }
  run(lab, 'master', 'sudo kubeadm init')
  run(lab, 'worker-02', joinCommand(lab.cluster))
  run(lab, 'worker-01', joinCommand(lab.cluster))
  expect(passed(1, lab)).toBe(false)
  run(lab, 'master', 'k apply --filename=/root/calico.yaml')
  expect(passed(1, lab)).toBe(true)
})

it('checks real incident conditions and waits for web to recover before awarding completion', () => {
  const single = missionLab(3)
  expect(single.entries[0].output.match(/NotReady/g)).toHaveLength(1)
  advance(single, 4000)
  // Other healthy nodes can carry web even before the offline worker returns.
  expect(curl(single.cluster, ['web']).error).toBeFalsy()
  expect(passed(3, single)).toBe(false)
  run(single, 'worker-01', 'systemctl restart kubelet')
  expect(passed(3, single)).toBe(true)
  const network = missionLab(4)
  expect(network.entries[0].output.match(/NotReady/g)).toHaveLength(3)
  expect(curl(network.cluster, ['web']).error).toBe(true)
  run(network, 'master', 'kubectl apply -f calico.yaml')
  expect(passed(4, network)).toBe(false)
  advance(network, 3000)
  expect(passed(4, network)).toBe(true)
})

it('checks the final service selector, port and actual readiness, not a matching service name', () => {
  const lab = missionLab(5)
  for (let i = 0; i < 8; i++) {
    const task = missions[4].objectives(lab)[i]
    if (!task.done) run(lab, task.host, task.cmd)
  }
  const k = (cmd: string) => run(lab, 'master', 'kubectl ' + cmd)
  k('create deployment nginx --image=nginx:alpine --replicas=2')
  k('expose deploy nginx --port=80 --target-port=8080')
  advance(lab, 3000)
  expect(passed(5, lab)).toBe(false)
  k('delete svc nginx')
  k('run other --image=nginx')
  k('expose pod other --name=nginx --port=80')
  advance(lab, 3000)
  expect(passed(5, lab)).toBe(false)
  k('delete svc nginx')
  k('expose deployment/nginx --port=80')
  expect(passed(5, lab)).toBe(true)
  k('delete pods -l app=nginx')
  expect(passed(5, lab)).toBe(false)
  advance(lab, 3000)
  expect(passed(5, lab)).toBe(true)
})
