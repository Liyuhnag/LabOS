import { recordEvent, type Cluster, type Result } from '../model'
import { CliError, kindOf, labels, numberFlag, parse, type Kind } from './cli'
import { address, endpoints, matches, maxPods, reconcile, version } from './lifecycle'
import { readResources } from './view'

export { reconcile }

const help = [
  'kubectl get nodes|pods|deploy|rs|svc|ns|events|all [-o wide] [-A] [-n NAME]',
  'kubectl create namespace NAME',
  'kubectl create deployment NAME --image=IMAGE [--replicas=N]',
  'kubectl run NAME --image=IMAGE [--port=80]',
  'kubectl scale deployment/NAME --replicas=N',
  'kubectl expose deployment NAME --port=80 [--type=NodePort]',
  'kubectl describe TYPE NAME   ·   kubectl logs POD',
  'kubectl delete pod|deployment|service|namespace NAME',
  'kubectl apply -f calico.yaml   ·   kubectl cluster-info',
].join('\n')

function checkName(name: string | undefined): asserts name is string {
  if (!name || name.length > 63 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name)) {
    throw new CliError('请输入资源名，使用小写字母、数字或中划线，以字母或数字开头和结尾，最多 63 个字符。')
  }
}

function notFound(kind: string, name: string): never {
  throw new CliError(`Error from server (NotFound): ${kind}s "${name}" not found`)
}

function available(kind: string, name: string, taken: boolean) {
  checkName(name)
  if (taken) throw new CliError(`Error from server (AlreadyExists): ${kind}s "${name}" already exists`)
}

function checkSize(c: Cluster, increment: number) {
  if (c.pods.length + increment > maxPods) throw new CliError(`每个模拟集群最多支持 ${maxPods} 个 Pod。`)
}

function remove(c: Cluster, kind: Kind, name: string | undefined, ns: string, flags: Map<string, string>) {
  if ([!!name, flags.has('all'), flags.has('selector')].filter(Boolean).length !== 1) {
    throw new CliError('指定一个名称、--all 或标签选择器 -l key=value。')
  }
  if (kind === 'namespace') {
    if (!name || ['default', 'kube-system', 'kube-public', 'kube-node-lease'].includes(name)) {
      throw new CliError('请指定一个自行创建的命名空间。')
    }
    if (!c.namespaces.includes(name)) notFound(kind, name)
    c.namespaces = c.namespaces.filter((n) => n !== name)
    c.deployments = c.deployments.filter((d) => d.namespace !== name)
    c.pods = c.pods.filter((p) => p.namespace !== name)
    c.services = c.services.filter((s) => s.namespace !== name)
    if (c.namespace === name) c.namespace = 'default'
    recordEvent(c, 'API Server', `删除命名空间 ${name}`)
    return `namespace "${name}" deleted`
  }

  const selector = labels(flags.get('selector'))
  const deleted: string[] = []
  const keep = (r: { name: string; namespace: string }, values: Record<string, string>) => {
    if (r.namespace !== ns || (name && name !== r.name) || !matches(values, selector)) return true
    deleted.push(`${kind === 'deployment' ? 'deployment.apps' : kind} "${r.name}" deleted`)
    recordEvent(c, 'API Server', `删除 ${kind}/${r.name}`)
    return false
  }
  if (kind === 'deployment') c.deployments = c.deployments.filter((d) => keep(d, d.labels))
  else if (kind === 'pod') c.pods = c.pods.filter((p) => keep(p, p.labels))
  else if (kind === 'service') c.services = c.services.filter((s) => keep(s, s.selector))
  else throw new CliError('支持删除 pod、deployment、service 和 namespace。')
  if (!deleted.length && name) notFound(kind, name)
  return deleted.join('\n') || 'No resources found'
}

function execute(c: Cluster, tokens: string[]) {
  const { args, flags, allow } = parse(tokens)
  const [verb, resource, target] = args
  if (!verb || flags.has('help') || verb === 'help') return help
  const ns = flags.get('namespace') ?? c.namespace
  if (verb === 'version') return `Client Version: ${version}\nServer Version: ${version}`
  if (verb === 'cluster-info') {
    const host = c.machines.find((m) => m.role === 'control-plane')
    return `Kubernetes control plane is running at https://${host?.ip}:6443`
  }
  if (verb === 'config' && resource === 'current-context') return c.name
  if (verb === 'config' && resource === 'set-context' && flags.has('current') && flags.has('namespace')) {
    if (!c.namespaces.includes(ns)) notFound('namespace', ns)
    c.namespace = ns
    return `Context "${c.name}" modified.`
  }
  if (!['get', 'describe', 'create', 'scale', 'expose', 'logs', 'run', 'delete'].includes(verb)) {
    throw new CliError(`暂不支持 kubectl ${verb}，输入 kubectl help 查看可用命令。`)
  }
  // "logs POD" and "run POD" omit the resource type.
  const parts = (resource ?? '').split('/')
  const plainPod = (verb === 'logs' || verb === 'run') && parts.length === 1
  if (args.length > 3 || (target && (parts.length > 1 || plainPod)) || parts.length > 2 || parts[1] === '') {
    throw new CliError('请一次指定一个资源，使用 TYPE NAME 或 TYPE/NAME。')
  }
  const kind = plainPod ? 'pod' : kindOf(parts[0])
  const name = plainPod ? resource : (parts[1] ?? target)
  if (verb === 'get' || verb === 'describe') {
    allow('all-namespaces', 'selector', 'output', 'no-headers', 'show-labels')
    if (!['wide', 'name'].includes(flags.get('output') ?? 'wide'))
      throw new CliError('当前支持 -o wide 或 -o name。')
    return readResources(
      c,
      kind,
      flags.has('all-namespaces') ? '' : ns,
      name,
      labels(flags.get('selector')),
      flags,
      verb === 'describe',
    )
  }
  if (verb === 'delete') {
    allow('all', 'selector')
    return remove(c, kind, name, ns, flags)
  }
  checkName(name)
  const same = (r: { namespace: string; name: string }) => r.namespace === ns && r.name === name
  const deployment = c.deployments.find(same)
  const pod = c.pods.find(same)
  if (verb === 'create' && kind === 'namespace') {
    allow()
    available(kind, name, c.namespaces.includes(name))
    c.namespaces.push(name)
    recordEvent(c, 'API Server', '创建命名空间 ' + name)
    return 'namespace/' + name + ' created'
  }
  if (!c.namespaces.includes(ns)) notFound('namespace', ns)
  if (verb === 'create' || verb === 'run') {
    const run = verb === 'run'
    if (run) allow('image', 'port', 'labels')
    else allow('image', 'port', 'replicas')
    if (!run && kind !== 'deployment')
      throw new CliError('请使用 kubectl create deployment、create namespace 或 run。')
    available(kind, name, run ? !!pod : !!deployment)
    const image = flags.get('image')
    if (!image || !/^[\w.:/@-]+$/.test(image)) throw new CliError('请提供镜像名，例如 --image=nginx。')
    const port = flags.has('port') ? numberFlag('port', flags.get('port'), 1, 65535) : undefined
    const replicas = numberFlag('replicas', flags.get('replicas') ?? '1', 0, maxPods)
    checkSize(c, replicas)
    const base = { name, image, port, namespace: ns, createdAt: c.now }
    if (run) {
      c.pods.push({
        ...base,
        status: 'Pending',
        labels: flags.has('labels') ? labels(flags.get('labels')) : { run: name },
      })
      recordEvent(c, 'API Server', '创建 Pod ' + name)
      return 'pod/' + name + ' created'
    }
    c.deployments.push({ ...base, replicas, labels: { app: name } })
    recordEvent(c, 'Deployment', `创建 ${name}，期望 ${replicas} 个副本`)
    return 'deployment.apps/' + name + ' created'
  }
  if (verb === 'scale') {
    allow('replicas')
    if (kind !== 'deployment') throw new CliError('当前仅支持扩缩容 deployment。')
    if (!deployment) notFound(kind, name)
    const replicas = numberFlag('replicas', flags.get('replicas'), 0, maxPods)
    checkSize(c, replicas - deployment.replicas)
    deployment.replicas = replicas
    recordEvent(c, 'Deployment', `${name} 的期望副本数调整为 ${replicas}`)
    return 'deployment.apps/' + name + ' scaled'
  }
  if (verb === 'expose') {
    allow('port', 'target-port', 'type', 'name')
    const source = kind === 'pod' ? pod : kind === 'deployment' ? deployment : undefined
    if (!source) notFound(kind, name)
    const serviceName = flags.get('name') ?? name
    available(
      'service',
      serviceName,
      c.services.some((s) => s.namespace === ns && s.name === serviceName),
    )
    const port = numberFlag('port', flags.get('port') ?? source.port?.toString(), 1, 65535)
    const targetPort = numberFlag('target-port', flags.get('target-port') ?? String(port), 1, 65535)
    const type = flags.get('type') ?? 'ClusterIP'
    if (type !== 'ClusterIP' && type !== 'NodePort') throw new CliError('当前支持 ClusterIP 和 NodePort。')
    let nodePort: number | undefined
    if (type === 'NodePort') {
      nodePort = 30080
      while (c.services.some((s) => s.nodePort === nodePort)) nodePort++
      if (nodePort > 32767) throw new CliError('没有可用的 NodePort。')
    }
    c.services.push({
      name: serviceName,
      namespace: ns,
      port,
      targetPort,
      nodePort,
      ip: address('10.96', ++c.counter),
      selector: { ...source.labels },
      createdAt: c.now,
    })
    recordEvent(c, 'Service', `创建 ${serviceName}，转发 ${port} → ${targetPort}`)
    return 'service/' + serviceName + ' exposed'
  }
  allow('tail')
  const p =
    kind === 'pod'
      ? pod
      : kind === 'deployment'
        ? c.pods.find((p) => p.namespace === ns && p.owner === name)
        : undefined
  if (!p) notFound(kind, name)
  if (p.status !== 'Running') throw new CliError(`pod "${p.name}" is waiting to start: ${p.status}`)
  const lines = [
    `Starting container ${p.image}`,
    /nginx/i.test(p.image) ? 'nginx: [notice] start worker processes' : 'Container started',
  ]
  const tail = numberFlag('tail', flags.get('tail') ?? '2', 0, 10000)
  return tail ? lines.slice(-tail).join('\n') : ''
}

export function kubectl(c: Cluster, args: string[]): Result {
  try {
    const output = execute(c, args)
    reconcile(c)
    return { output }
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    return {
      output: error.message.startsWith('Error from server') ? error.message : 'error: ' + error.message,
      error: true,
    }
  }
}

// Resolve only simulated cluster addresses. Never pass the input to fetch().
export function curl(c: Cluster, args: string[]): Result {
  const url = args.find((arg) => !arg.startsWith('-')) ?? ''
  const match = /^(?:http:\/\/)?([\w.-]+)(?::(\d+))?(?:\/.*)?$/.exec(url)
  if (!match) return { error: true, output: '用法: curl http://SERVICE[:PORT]' }
  const [, host, rawPort] = match
  const port = Number(rawPort ?? 80)
  const isNode = c.machines.some((m) => m.role && (m.ip === host || m.name === host))
  const service = c.services.find((s) => {
    if (isNode && s.nodePort === port) return true
    const fq = s.name + '.' + s.namespace
    return (
      s.port === port &&
      (host === s.ip ||
        (s.namespace === c.namespace && host === s.name) ||
        host === fq ||
        host === fq + '.svc' ||
        host === fq + '.svc.cluster.local')
    )
  })
  const pod = service ? endpoints(c, service)[0] : c.pods.find((p) => p.status === 'Running' && p.ip === host)
  const nginx = pod && /nginx/i.test(pod.image)
  if (!pod || (service?.targetPort ?? port) !== (nginx ? 80 : (pod.port ?? 80))) {
    return { error: true, output: `curl: (7) Failed to connect to ${host} port ${port}` }
  }
  return {
    output: nginx ? '<html><body><h1>Welcome to nginx!</h1></body></html>' : 'Response from ' + pod.name,
  }
}
