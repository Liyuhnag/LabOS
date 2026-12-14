import { curl, reconcile } from './engine'
import { endpoints } from './engine/lifecycle'
import { joinCommand } from './machines'
import { isReady, recordEvent, type Cluster, type Machine } from './model'
import { newLab, transition, type Lab } from './session'

export type Objective = {
  title: string
  done: boolean
  body: string
  host: string
  cmd: string
  hints: [string, string, string]
}
export type Mission = {
  id: number
  title: string
  minutes: number
  story: string
  goal: string
  objectives: (lab: Lab) => Objective[]
}

function prepare(m: Machine, control: boolean): Objective {
  const packages = ['containerd', 'kubeadm', 'kubelet']
  if (control) packages.push('kubectl')
  const install = 'swapoff -a && apt install -y ' + packages.join(' ')
  const stopped = m.packages.includes('containerd') && !m.services.containerd
  return {
    title: '准备 ' + m.name,
    host: m.name,
    done: !m.swap && !!m.services.containerd && packages.every((p) => m.packages.includes(p)),
    body: control
      ? '在 master 关闭 Swap，安装容器运行时、集群工具和客户端。本实验已配置软件源，安装 containerd 会自动启动服务。'
      : '每台服务器都要单独关闭 Swap 并安装组件。工作节点由 kubelet 管理容器，本实验只要求控制平面安装 kubectl。',
    cmd: install + (stopped ? ' && systemctl start containerd' : ''),
    hints: [
      '先用 hostname 确认当前服务器，检查它的交换空间和容器运行时。',
      '用 free -h 检查 Swap，再用 systemctl status containerd 检查服务。',
      '在 ' + m.name + ' 关闭 Swap，安装 ' + packages.join('、') + '，并确保 containerd 已启动。',
    ],
  }
}

function join(c: Cluster, m: Machine): Objective {
  return {
    title: '接入 ' + m.name,
    host: m.name,
    done: m.role === 'worker',
    body: '向现有控制平面注册这台机器。加入命令中的地址、令牌和证书哈希都来自本关的 master。',
    cmd: joinCommand(c),
    hints: [
      '工作节点需要注册到已有集群，无需另建控制平面。',
      '在 master 查看初始化输出，找到包含地址、令牌和证书哈希的那一行。',
      '在 master 运行 kubeadm token create --print-join-command，将完整输出复制到 ' + m.name + ' 执行。',
    ],
  }
}

function network(c: Cluster, repair = false): Objective {
  return {
    title: repair ? '恢复集群网络' : '安装 Pod 网络插件',
    host: 'master',
    done: c.cni,
    body: '用 kubectl describe node master 查看 Conditions。NetworkPluginNotReady 表示节点网络未就绪，应用预置的 Calico 清单即可恢复。',
    cmd: c.machines[0].role === 'control-plane' ? 'kubectl apply -f calico.yaml' : '',
    hints: [
      '如果多个节点同时异常，先比较它们的共同条件。',
      '在 master 执行 kubectl describe node master，查看 Conditions 中的网络状态。',
      '在 master 使用 kubectl apply -f calico.yaml 应用预置的网络插件清单。',
    ],
  }
}

function ready(c: Cluster, nodes: Machine[]): Objective {
  return {
    title: nodes.length + ' 个节点全部 Ready',
    host: 'master',
    done: nodes.every((m) => isReady(c, m)),
    body: '节点注册成功后还要确认状态为 Ready。缺失的节点尚未加入集群，NotReady 的节点则需要检查服务和网络。',
    cmd: c.machines[0].role === 'control-plane' ? 'kubectl get nodes' : '',
    hints: [
      '检查节点总数和每个节点的 STATUS。',
      '对异常节点运行 kubectl describe node 节点名，读取 Conditions。',
      '遇到 KubeletNotReady 或 ContainerRuntimeNotReady，切换到对应节点，使用 systemctl start 启动 kubelet 或 containerd。',
    ],
  }
}

function bootstrap({ cluster: c }: Lab): Objective[] {
  const nodes = c.machines.slice(0, 3)
  const [master, ...workers] = nodes
  return [
    prepare(master, true),
    {
      title: '初始化 master 控制平面',
      host: 'master',
      done: master.role === 'control-plane',
      body: '只在 master 上初始化一次。模拟器会为 root 写入 kubeconfig，并在终端中给出工作节点的加入命令。',
      cmd: 'kubeadm init',
      hints: [
        '控制平面负责管理整个集群，先在 master 完成初始化。',
        '用 kubeadm 创建控制平面。预检失败时检查 Swap、kubelet 和 containerd。',
        '在 master 执行 kubeadm init，保留输出末尾的加入命令。',
      ],
    },
    network(c),
    ...workers.flatMap((m) => [prepare(m, false), join(c, m)]),
    ready(c, nodes),
  ]
}

function expand({ cluster: c }: Lab): Objective[] {
  // Keep two stable slots even before the user creates the machines. This
  // prevents an empty inventory passing every() or reassigning revealed hints.
  const added = c.machines.slice(3, 5)
  const tasks: Objective[] = [
    {
      title: '新增两台服务器',
      host: '',
      cmd: '',
      done: added.length === 2,
      body: '点击节点列表旁的加号，两次创建 Ubuntu 服务器。保留默认配置即可，也可自行指定不重复的主机名和 IP。',
      hints: [
        '查看左侧节点列表，目前有一个控制平面和两个工作节点。',
        '每个新增工作节点都需要一台独立的虚拟服务器。',
        '使用节点列表旁的「+」添加服务器，保留默认值并创建。重复一次，共需 5 台。',
      ],
    },
  ]
  for (let i = 0; i < 2; i++) {
    const m = added[i]
    if (m) tasks.push(prepare(m, false), join(c, m))
    else
      for (const action of ['准备', '接入']) {
        tasks.push({
          ...tasks[0],
          title: action + '第 ' + (i + 1) + ' 台新增服务器',
          body: '创建服务器后，按实际主机名操作。',
        })
      }
  }
  const nodes = c.machines.slice(0, 5)
  tasks.push({
    ...ready(c, nodes),
    title: '原有和新增的 5 个节点全部 Ready',
    done: nodes.length === 5 && nodes.every((m) => isReady(c, m)),
  })
  return tasks
}

function appChecks(c: Cluster, name: string, replicas: number): Objective[] {
  const deploy = c.deployments.find((d) => d.namespace === 'default' && d.name === name)
  const svc = c.services.find((s) => s.namespace === 'default' && s.name === name)
  const nginx = !!deploy && /^(?:[\w.:-]+\/)*nginx(?:[:@]|$)/.test(deploy.image)
  const backend = svc ? endpoints(c, svc) : []
  const available =
    nginx &&
    deploy?.replicas === replicas &&
    c.pods.filter((p) => p.namespace === 'default' && p.owner === name && p.status === 'Running').length ===
      replicas
  const routes = !!svc && svc.port === 80 && svc.targetPort === 80 && svc.selector.app === name
  const http =
    routes &&
    available &&
    backend.length === replicas &&
    backend.every((p) => p.owner === name) &&
    !curl(c, [name + '.default']).error
  const canRun = c.machines[0].role === 'control-plane'
  const ns = c.namespace === 'default' ? '' : ' -n default'
  const create = 'kubectl create deployment ' + name + ' --image=nginx --replicas=' + replicas + ns
  const expose = 'kubectl expose deployment ' + name + ' --port=80' + ns
  const deployCmd = !deploy
    ? create
    : !nginx
      ? 'kubectl get deployment ' + name + ' -o wide' + ns
      : deploy.replicas !== replicas
        ? 'kubectl scale deployment ' + name + ' --replicas=' + replicas + ns
        : 'kubectl get pods -l app=' + name + ' -o wide' + ns
  const serviceCmd = !svc
    ? expose
    : routes && available
      ? 'curl ' + name + '.default'
      : 'kubectl describe service ' + name + ns
  return [
    {
      title: name + ' 的 ' + replicas + ' 个 Nginx 副本运行正常',
      host: 'master',
      done: available,
      body: !deploy
        ? '在 default 命名空间创建名为 ' + name + ' 的 Deployment，等待所有副本进入 Running。'
        : !nginx
          ? '镜像不符合要求，请在本关删除误建的 Deployment 后用 nginx 重新创建。'
          : '检查 Pod 的状态与分布。调度和启动需要几秒模拟时间，请确保时钟正在运行。',
      cmd: canRun ? deployCmd : '',
      hints: [
        '核对 default 命名空间里 Deployment 的期望副本数和就绪副本数。',
        'Pod 长时间处于 Pending 时先检查工作节点。副本不足时可以使用 kubectl scale 调整。',
        '若应用不存在，执行 ' + create + '。已创建时检查镜像、期望副本数和节点状态。',
      ],
    },
    {
      title: 'Service ' + name + ' 的 80 端口可访问',
      host: 'master',
      done: http,
      body: !svc
        ? '为 Deployment 创建同名 Service。模拟器会检测 80 端口、后端 Pod 和 HTTP 响应。'
        : routes
          ? '等待所有后端就绪。可在 master 运行 curl ' + name + '.default 查看模拟响应。'
          : '检查端口和选择器。请在本关删除误建的 Service 后按 Deployment 重新创建。',
      cmd: canRun && (deploy || svc) ? serviceCmd : '',
      hints: [
        '客户端需要一个稳定地址来访问多个副本。',
        '检查 Service 的 Selector、TargetPort 和 Endpoints 是否指向这组 Nginx Pod。',
        '如果还没有 Service，请执行 ' + expose + '。等待副本就绪后用 curl ' + name + '.default 验证。',
      ],
    },
  ]
}

export const missions: Mission[] = [
  {
    id: 1,
    title: '新员工入职',
    minutes: 20,
    story: '入职第一天，团队交给你三台全新的 Ubuntu 服务器。明天开发同事就要使用这套环境。',
    goal: '在 master 初始化控制平面，让 worker-01、worker-02 加入同一集群，三个节点都达到 Ready。',
    objectives: bootstrap,
  },
  {
    id: 2,
    title: '扩充服务器',
    minutes: 12,
    story: '周末促销即将开始，现有的两个工作节点难以承担高峰流量。团队批准新增两台服务器。',
    goal: '保留原有三个节点，新增两台服务器并加入现有集群，确保五个节点全部就绪。',
    objectives: expand,
  },
  {
    id: 3,
    title: '离线的节点',
    minutes: 8,
    story: '值班告警显示一个工作节点长时间没有上报状态。其他节点仍在线，网站的部分副本已被驱逐。',
    goal: '恢复离线节点，确保三个节点均为 Ready，让 default 中的 web 保持三个副本，80 端口可访问。',
    objectives: ({ cluster: c }) => [
      {
        title: '恢复离线节点的状态上报',
        host: 'worker-01',
        done: c.machines[1].services.kubelet,
        body: '在 master 检查 kubectl describe node worker-01。KubeletNotReady 表明该节点的 kubelet 未运行。切到该机器检查并启动服务。',
        cmd: 'systemctl start kubelet',
        hints: [
          '先找出哪个节点未就绪，再检查它自己的系统服务。',
          '在 master 上执行 kubectl describe node worker-01，根据 Conditions 到对应节点运行 systemctl status kubelet。',
          '在 worker-01 上执行 systemctl start kubelet，然后回到 master 复查节点状态。',
        ],
      },
      ready(c, c.machines.slice(0, 3)),
      ...appChecks(c, 'web', 3),
    ],
  },
  {
    id: 4,
    title: '失联的集群',
    minutes: 10,
    story: '一次变更之后，所有节点同时变为 NotReady，网站也无法访问。控制平面仍能响应查询。',
    goal: '排查集群级故障，让三个节点恢复 Ready，default 中的 web 恢复三个副本并通过 80 端口响应。',
    objectives: ({ cluster: c }) => [
      network(c, true),
      ready(c, c.machines.slice(0, 3)),
      ...appChecks(c, 'web', 3),
    ],
  },
  {
    id: 5,
    title: '集群健康检查',
    minutes: 25,
    story: '新机房交付了三台空白服务器。验收前，你需要证明它们既能组成集群，也能承载可访问的应用。',
    goal: '搭建 master 和两个工作节点。在 default 创建 nginx Deployment，运行两个 Nginx 副本，并用同名 Service 暴露 80 端口。',
    objectives: (lab) => [...bootstrap(lab), ...appChecks(lab.cluster, 'nginx', 2)],
  },
]

export function missionLab(id: number): Lab {
  if (!missions.some((m) => m.id === id)) throw new RangeError('未知关卡 ' + id)
  const lab = newLab('mission-' + String(id).padStart(2, '0'), id >= 2 && id <= 4)
  if (id === 3 || id === 4) {
    const c = lab.cluster
    if (id === 3) c.machines[1].services.kubelet = false
    else c.cni = false
    recordEvent(c, 'Monitor', id === 3 ? '节点 worker-01 状态上报中断' : '所有节点异常，web 服务不可用')
    reconcile(c)
    // The demo seeds a healthy table. Replace it with the actual incident state.
    lab.entries = []
    transition(lab, { type: 'command', cmd: 'kubectl get nodes' })
  }
  return lab
}
