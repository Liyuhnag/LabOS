import { isReady, type Cluster, type Pod } from '../model'
import { CliError, age, table, type Kind } from './cli'
import { endpoints, matches, replicaSet, version } from './lifecycle'

type Row = {
  name: string
  namespace?: string
  labels?: Pod['labels']
  columns: (string | number)[]
  wide?: string[]
  details?: () => string[]
}
type View = { headers: string; wide?: string; rows: Row[] }

function labelText(labels: Pod['labels']) {
  return (
    Object.entries(labels)
      .map(([k, v]) => k + '=' + v)
      .join(',') || '<none>'
  )
}

function podReason(p: Pod) {
  switch (p.status) {
    case 'Running':
      return 'Started container'
    case 'ContainerCreating':
      return 'Pulling image "' + p.image + '"'
    case 'ImagePullBackOff':
      return 'Failed to pull image "' + p.image + '": image not found'
    case 'Pending':
      return 'Waiting for an available Ready worker node'
  }
}

type Resource = Exclude<Kind, 'all'>
function view(c: Cluster, kind: Resource): View {
  const elapsed = (t: number) => age(c.now - t)
  switch (kind) {
    case 'node':
      return {
        headers: 'NAME STATUS ROLES AGE VERSION',
        wide: 'INTERNAL-IP EXTERNAL-IP OS-IMAGE CONTAINER-RUNTIME',
        rows: c.machines
          .filter((m) => m.role)
          .map((m) => ({
            name: m.name,
            columns: [
              isReady(c, m) ? 'Ready' : 'NotReady',
              m.role === 'worker' ? '<none>' : 'control-plane',
              elapsed(m.joinedAt ?? 0),
              version,
            ],
            wide: [m.ip, '<none>', 'Ubuntu 22.04', 'containerd://1.7'],
            details: () => [
              'Capacity:',
              '  cpu: ' + m.cpu,
              '  memory: ' + m.ram + 'Gi',
              '  ephemeral-storage: ' + m.disk + 'Gi',
              'Non-terminated Pods: ' + c.pods.filter((p) => p.node === m.name).length,
              'Conditions: ' +
                (!c.cni
                  ? 'NetworkPluginNotReady'
                  : !m.services.containerd
                    ? 'ContainerRuntimeNotReady'
                    : !m.services.kubelet
                      ? 'KubeletNotReady'
                      : m.swap
                        ? 'SwapEnabled'
                        : 'KubeletReady'),
            ],
          })),
      }
    case 'pod':
      return {
        headers: 'NAME READY STATUS RESTARTS AGE',
        wide: 'IP NODE',
        rows: c.pods.map((p) => ({
          name: p.name,
          namespace: p.namespace,
          labels: p.labels,
          columns: [p.status === 'Running' ? '1/1' : '0/1', p.status, 0, elapsed(p.createdAt)],
          wide: [p.ip ?? '<none>', p.node ?? '<none>'],
          details: () => [
            'Controlled By: ' +
              (p.owner ? 'ReplicaSet/' + replicaSet({ image: p.image, name: p.owner }) : '<none>'),
            'Containers:',
            '  Image: ' + p.image,
            '  Port: ' + (p.port ? p.port + '/TCP' : '<none>'),
            'Events: ' + podReason(p),
          ],
        })),
      }
    case 'deployment':
    case 'replicaset': {
      const rs = kind === 'replicaset'
      const ready = new Map<string, number>()
      for (const p of c.pods) {
        if (p.owner && p.status === 'Running') {
          const key = p.namespace + '/' + p.owner
          ready.set(key, (ready.get(key) ?? 0) + 1)
        }
      }
      return {
        headers: rs ? 'NAME DESIRED CURRENT READY AGE' : 'NAME READY UP-TO-DATE AVAILABLE AGE',
        wide: 'CONTAINERS IMAGES SELECTOR',
        rows: c.deployments.map((d) => {
          const n = ready.get(d.namespace + '/' + d.name) ?? 0
          return {
            name: rs ? replicaSet(d) : d.name,
            namespace: d.namespace,
            labels: d.labels,
            columns: [rs ? d.replicas : `${n}/${d.replicas}`, d.replicas, n, elapsed(d.createdAt)],
            wide: [d.name, d.image, labelText(d.labels)],
            details: () => [
              `Replicas: ${d.replicas} desired | ${n} available | ${d.replicas - n} unavailable`,
              rs ? 'Controlled By: Deployment/' + d.name : 'NewReplicaSet: ' + replicaSet(d),
            ],
          }
        }),
      }
    }
    case 'service':
      return {
        headers: 'NAME TYPE CLUSTER-IP EXTERNAL-IP PORT(S) AGE',
        wide: 'SELECTOR',
        rows: c.services.map((s) => ({
          name: s.name,
          namespace: s.namespace,
          labels: s.selector,
          columns: [
            s.nodePort ? 'NodePort' : 'ClusterIP',
            s.ip,
            '<none>',
            s.port + (s.nodePort ? ':' + s.nodePort : '') + '/TCP',
            elapsed(s.createdAt),
          ],
          wide: [labelText(s.selector)],
          details: () => [
            'TargetPort: ' + s.targetPort + '/TCP',
            'Endpoints: ' +
              (endpoints(c, s)
                .map((p) => p.ip + ':' + s.targetPort)
                .join(',') || '<none>'),
          ],
        })),
      }
    case 'namespace':
      return { headers: 'NAME STATUS', rows: c.namespaces.map((name) => ({ name, columns: ['Active'] })) }
    case 'event':
      return {
        headers: 'LAST-SEEN SOURCE MESSAGE',
        rows: c.events.map((e) => ({ name: elapsed(e.time), columns: [e.source, e.message] })),
      }
  }
}

export function readResources(
  c: Cluster,
  kind: Kind,
  namespace: string,
  name: string | undefined,
  selector: Pod['labels'],
  flags: Map<string, string>,
  describe: boolean,
): string {
  const kinds: Resource[] = kind === 'all' ? ['pod', 'service', 'deployment', 'replicaset'] : [kind]
  const output = kinds
    .map((item) => {
      const { headers, wide, rows } = view(c, item)
      const selected = rows.filter(
        (r) =>
          (!r.namespace || !namespace || r.namespace === namespace) &&
          (!name || name === r.name) &&
          matches(r.labels ?? {}, selector),
      )
      if (!selected.length) return ''
      if (describe) {
        const fields = (headers + (wide ? ' ' + wide : '')).split(' ')
        return selected
          .map((row) =>
            [
              'Name: ' + row.name,
              ...(row.namespace ? ['Namespace: ' + row.namespace] : []),
              ...(row.labels ? ['Labels: ' + labelText(row.labels)] : []),
              ...[...row.columns, ...(row.wide ?? [])].map((v, i) => {
                const field = fields[i + 1]
                return field[0] + field.slice(1).toLowerCase() + ': ' + v
              }),
              ...(row.details?.() ?? []),
            ].join('\n'),
          )
          .join('\n\n')
      }
      if (flags.get('output') === 'name') return selected.map((r) => item + '/' + r.name).join('\n')
      const showNs = !namespace && selected[0].namespace
      const showWide = flags.get('output') === 'wide' && wide
      const showLabels = flags.has('show-labels')
      const columns = headers.split(' ')
      if (showNs) columns.unshift('NAMESPACE')
      if (showWide) columns.push(...showWide.split(' '))
      if (showLabels) columns.push('LABELS')
      return table(
        columns,
        selected.map((row) => [
          ...(showNs ? [row.namespace!] : []),
          kind === 'all' ? item + '/' + row.name : row.name,
          ...row.columns,
          ...(showWide ? row.wide! : []),
          ...(showLabels ? [labelText(row.labels ?? {})] : []),
        ]),
        flags.has('no-headers'),
      )
    })
    .filter(Boolean)
  if (output.length) return output.join('\n\n')
  if (name) throw new CliError(`Error from server (NotFound): ${kind}s "${name}" not found`)
  return 'No resources found' + (namespace && kind !== 'node' ? ' in ' + namespace + ' namespace' : '') + '.'
}
