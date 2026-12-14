export type Machine = {
  name: string
  ip: string
  cpu: number
  ram: number // GiB
  disk: number // GiB
  swap: boolean
  packages: string[]
  services: Record<string, boolean>
  files: Record<string, string>
  cwd: string
  role: 'control-plane' | 'worker' | null
  joinedAt?: number
}
export type Deployment = {
  name: string
  namespace: string
  image: string
  port?: number
  replicas: number
  createdAt: number
  labels: Record<string, string>
}
export type Pod = {
  name: string
  namespace: string
  image: string
  port?: number
  scheduledAt?: number
  createdAt: number
  owner?: string // deployment name
  labels: Record<string, string>
  node?: string
  ip?: string
  status: 'Pending' | 'ContainerCreating' | 'Running' | 'ImagePullBackOff'
}
export type Service = {
  name: string
  namespace: string
  selector: Record<string, string>
  port: number
  targetPort: number
  nodePort?: number
  ip: string
  createdAt: number
}
export type LabEvent = { time: number; source: string; message: string }
export type Cluster = {
  name: string
  now: number // virtual milliseconds elapsed since creation
  counter: number
  machines: Machine[]
  active: string // current machine name
  cni: boolean
  token: string // kubeadm join token
  namespaces: string[]
  namespace: string
  pods: Pod[]
  deployments: Deployment[]
  services: Service[]
  events: LabEvent[] // oldest first
}

export function recordEvent(c: Cluster, source: string, message: string) {
  c.events.push({ time: c.now, source, message })
  if (c.events.length > 150) c.events.shift()
}
export function isReady(c: Cluster, m: Machine) {
  return !!(m.role && c.cni && m.services.containerd && m.services.kubelet && !m.swap)
}

export type Result = { output: string; error?: boolean }
