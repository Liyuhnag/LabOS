import { describe, expect, test } from 'vitest'
import { newLab } from '../session'
import { curl, kubectl, reconcile } from './index'

function fixture() {
  const c = newLab('test', false).cluster
  c.machines.forEach((m, i) => {
    m.swap = false
    m.role = i === 0 ? 'control-plane' : 'worker'
    m.joinedAt = 0
    m.services = { containerd: true, kubelet: true }
  })
  c.cni = true
  const run = (cmd: string) => kubectl(c, cmd.split(' '))
  const step = (ms: number) => {
    c.now += ms
    reconcile(c)
  }
  return { c, run, step }
}

describe('virtual Kubernetes', () => {
  test('controls replicas over virtual time, load balances and repairs only managed pods', () => {
    const { c, run, step } = fixture()
    expect(run('create deployment nginx --image=nginx:alpine').output).toBe('deployment.apps/nginx created')
    expect(run('get pods').output).toContain('Pending')
    step(1000)
    expect(run('get po').output).toContain('ContainerCreating')
    step(2000)
    expect(run('get deploy').output).toContain('1/1')
    expect(run('scale deployment/nginx --replicas=3').error).toBeFalsy()
    step(3000)
    expect(c.pods.map((p) => p.node)).toEqual(['worker-01', 'worker-02', 'worker-01'])
    expect(run('get deployment nginx').output).toContain('3/3')
    expect(run('get rs').output).toContain('nginx-')
    const replaced = c.pods[0].name
    expect(run('delete pod/' + replaced).error).toBeFalsy()
    expect(c.pods.map((p) => p.name)).not.toContain(replaced)
    expect(run('get deploy nginx').output).toContain('2/3')
    step(3000)
    expect(c.pods.filter((p) => p.status === 'Running')).toHaveLength(3)
    expect(run('get pods -o wide').output).toContain('worker-02')
    run('run solo --image=nginx')
    run('delete pod solo')
    step(3000)
    expect(c.pods).toHaveLength(3)
    run('scale deployment nginx --replicas 1')
    expect(c.pods).toHaveLength(1)
    run('delete deployment nginx')
    expect(c.pods).toHaveLength(0)
  })

  test('service endpoints track readiness, ports and selectors', () => {
    const { c, run, step } = fixture()
    run('create deploy web --image nginx')
    run('expose deployment web --port=8080 --target-port=80 --type=NodePort')
    expect(curl(c, ['http://web:8080']).error).toBe(true)
    step(3000)
    expect(run('describe svc web').output).toContain(c.pods[0].ip + ':80')
    expect(curl(c, ['web.default.svc.cluster.local:8080']).output).toContain('Welcome to nginx!')
    expect(curl(c, [c.services[0].ip + ':8080']).error).toBeFalsy()
    expect(curl(c, [c.machines[1].ip + ':30080']).error).toBeFalsy()
    expect(curl(c, ['web']).error).toBe(true)
    expect(curl(c, ['https://example.org']).error).toBe(true)
    run('scale deploy/web --replicas=0')
    expect(curl(c, ['web:8080']).error).toBe(true)
  })

  test('evicts pods on an unavailable worker and replaces only controlled replicas', () => {
    const { c, run, step } = fixture()
    run('create deploy web --image=nginx --replicas=2')
    run('run solo --image=nginx')
    step(3000)
    const removed = c.pods.filter((p) => p.node === 'worker-01')
    c.machines[1].services.kubelet = false
    step(0)
    expect(c.pods.map((p) => p.name)).not.toContain('solo')
    expect(c.pods.some((p) => removed.some((old) => old.name === p.name))).toBe(false)
    expect(run('get deploy web').output).toContain('1/2')
    step(3000)
    expect(c.pods.map((p) => p.node)).toEqual(['worker-02', 'worker-02'])
  })

  test('isolates namespaced queries, selectors and cleanup', () => {
    const { c, run } = fixture()
    run('create namespace dev')
    run('create deploy nginx --image=nginx --replicas=2 -n dev')
    run('create deploy nginx --image=nginx')
    expect(run('get pods -n dev --no-headers -l app=nginx').output.split('\n')).toHaveLength(2)
    expect(run('get pods -A -o name').output.split('\n')).toHaveLength(3)
    expect(run('get pod --no-headers=true').output.split('\n')).toHaveLength(1)
    run('config set-context --current --namespace=dev')
    run('expose deploy nginx --port=80')
    expect(c.services[0].namespace).toBe('dev')
    run('delete ns dev')
    expect(c.namespace).toBe('default')
    expect(c.pods).toHaveLength(1)
    expect(c.services).toHaveLength(0)
    expect(c.deployments).toHaveLength(1)
  })

  test('keeps workloads pending without an available worker and simulates image errors', () => {
    const { c, run, step } = fixture()
    c.cni = false
    run('create deployment demo --image=invalid-image')
    step(4000)
    expect(c.pods[0].status).toBe('Pending')
    expect(run('get nodes').output).toContain('NotReady')
    c.cni = true
    step(4000)
    expect(c.pods[0].status).toBe('ImagePullBackOff')
    expect(run('describe po ' + c.pods[0].name).output).toContain('Failed to pull image')
    expect(run('logs deployment/demo').error).toBe(true)
  })

  test('invalid commands fail without changing the cluster or accidentally deleting all', () => {
    const { c, run } = fixture()
    run('create deploy web --image=nginx')
    const saved = JSON.stringify(c)
    for (const cmd of [
      'delete pods',
      'delete pods --all --bad=true',
      'delete pods web --all',
      'scale deployment web --replicas=1e9',
      'create deploy web --image=nginx',
      'run foo --image x -n unknown',
      'delete namespace default',
      'create deployment bar --image',
      'scale deploy web --replicas=-1',
      'delete deploy -l x',
      'expose deploy web --port=0',
    ]) {
      expect(run(cmd).error, cmd).toBe(true)
      expect(JSON.stringify(c), cmd).toBe(saved)
    }
  })
})
