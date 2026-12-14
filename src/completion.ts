import type { Cluster } from './model'

export function completions(input: string, c: Cluster) {
  const words = input.trimStart().split(/\s+/)
  const last = words.pop()!
  if (words[0] === 'sudo') words.shift()
  const [cmd, verb, kind] = words
  let options: string[] = []
  if (!cmd)
    options =
      'kubectl kubeadm ls cd pwd cat echo sudo clear history exit ssh help hostname whoami nproc uname free df ip swapoff apt systemctl curl'.split(
        ' ',
      )
  else if (cmd === 'kubectl' || cmd === 'k') {
    if (!verb) options = 'get create delete describe expose scale logs run apply'.split(' ')
    else if (!kind) {
      if (verb === 'logs') options = c.pods.map((p) => p.name)
      else if (verb === 'create') options = ['deployment', 'namespace']
      else if (verb === 'scale' || verb === 'expose') options = ['deployment']
      else if (verb === 'apply') options = ['-f calico.yaml']
      else
        options = [
          'pods',
          'pod',
          'deployments',
          'deployment',
          'nodes',
          'services',
          'namespaces',
          'replicasets',
          'events',
          'all',
        ]
    } else if (words.length === 3) {
      const resources = kind.startsWith('po')
        ? c.pods
        : kind.startsWith('dep')
          ? c.deployments
          : kind.startsWith('no')
            ? c.machines
            : c.services
      options = resources.map((r) => r.name)
    }
  } else if (cmd === 'kubeadm') options = ['init', 'join', 'token create --print-join-command']
  else if (cmd === 'ssh') options = c.machines.map((m) => m.name)
  else if (cmd === 'systemctl')
    options = verb ? ['kubelet', 'containerd'] : ['start', 'stop', 'restart', 'status']
  else if (cmd === 'apt')
    options = verb ? ['containerd', 'kubelet', 'kubeadm', 'kubectl'] : ['install', 'update']
  return options.filter((o) => o.startsWith(last))
}
