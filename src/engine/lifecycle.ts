import { isReady, recordEvent, type Cluster, type Deployment, type Pod, type Service } from '../model'

export const version = 'v1.30.2'
export const maxPods = 1000

export function matches(labels: Pod['labels'], selector: Service['selector']) {
  return Object.keys(selector).every((key) => labels[key] === selector[key])
}

export function endpoints(c: Cluster, service: Service) {
  return c.pods.filter(
    (p) => p.namespace === service.namespace && p.status === 'Running' && matches(p.labels, service.selector),
  )
}

export function replicaSet(d: Pick<Deployment, 'name' | 'image'>) {
  // Stable across scaling, deleting one pod, and restoring a saved lab.
  let hash = 2166136261
  for (const char of d.image) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return d.name + '-' + (hash >>> 0).toString(36).padStart(7, '0')
}

export function address(prefix: string, id: number) {
  return `${prefix}.${Math.floor(id / 254) % 256}.${(id % 254) + 1}`
}

function syncReplicas(c: Cluster, readyNodes: ReadonlyMap<string, number>) {
  const desired = new Map(c.deployments.map((d) => [d.namespace + '/' + d.name, d.replicas]))
  const names = new Set<string>()
  c.pods = c.pods.filter((pod) => {
    // Accelerate the eviction timeout for this lab. A Pod never migrates:
    // only a controller can replace an evicted Pod, under a fresh identity.
    if (pod.node && !readyNodes.has(pod.node)) {
      recordEvent(c, 'NodeController', `${pod.node} 不可用，模拟驱逐 Pod ${pod.name}`)
      return false
    }
    if (pod.owner) {
      const key = pod.namespace + '/' + pod.owner
      const left = desired.get(key) ?? 0
      if (!left) {
        recordEvent(c, 'ReplicaSet', `删除 Pod ${pod.name}`)
        return false
      }
      desired.set(key, left - 1)
    }
    names.add(pod.namespace + '/' + pod.name)
    return true
  })

  for (const d of c.deployments) {
    const missing = desired.get(d.namespace + '/' + d.name) ?? 0
    for (let i = 0; i < missing; i++) {
      let name: string
      do {
        name = replicaSet(d) + '-' + (++c.counter).toString(36).padStart(5, '0')
      } while (names.has(d.namespace + '/' + name))
      names.add(d.namespace + '/' + name)
      c.pods.push({
        name,
        namespace: d.namespace,
        image: d.image,
        port: d.port,
        owner: d.name,
        labels: { ...d.labels },
        status: 'Pending',
        createdAt: c.now,
      })
      recordEvent(c, 'ReplicaSet', `创建 Pod ${name}`)
    }
  }
}

// One virtual clock drives the entire cluster. No timers or network I/O here.
// The educational scheduler balances pod count and skips control-plane nodes.
export function reconcile(c: Cluster) {
  const workers = c.machines.filter((m) => m.role === 'worker' && isReady(c, m))
  const load = new Map(workers.map((m) => [m.name, 0]))
  syncReplicas(c, load)
  for (const pod of c.pods) {
    if (pod.node) load.set(pod.node, load.get(pod.node)! + 1)
  }
  for (const pod of c.pods) {
    if (!pod.node) {
      if (!workers.length || c.now - pod.createdAt < 700) continue
      const node = workers.reduce((a, b) => (load.get(a.name)! <= load.get(b.name)! ? a : b))
      pod.node = node.name
      load.set(node.name, load.get(node.name)! + 1)
      pod.scheduledAt = Math.max(pod.createdAt + 700, node.joinedAt ?? 0)
      pod.status = 'ContainerCreating'
      recordEvent(c, 'Scheduler', `${pod.name} → ${node.name}`)
    }
    if (pod.status !== 'ContainerCreating' || c.now - pod.scheduledAt! < 1800) continue
    // A few deliberate fault names stand in for an unreachable image registry.
    if (/(?:^|[/:._-])(invalid|bad|notfound|missing|nonexistent|doesnotexist|fake)/i.test(pod.image)) {
      pod.status = 'ImagePullBackOff'
      recordEvent(c, 'Kubelet', `${pod.name} 拉取镜像 ${pod.image} 失败`)
    } else {
      pod.ip = address('10.244', ++c.counter)
      pod.status = 'Running'
      recordEvent(c, 'Kubelet', `${pod.name} 已启动`)
    }
  }
}
