import { useState } from 'react'
import { Check, CircleCheck, BookOpen, Copy, Play, X, Plus } from 'lucide-react'
import type { Lab } from './session'
import { joinCommand } from './machines'
import { isReady } from './model'

export function stepsFor(lab: Lab) {
  const c = lab.cluster
  const host = c.machines.find((m) => m.role === 'control-plane') ?? c.machines[0]
  const workers = c.machines.filter((m) => m !== host)
  const target = c.pods.find(
    (p) => p.owner === 'nginx' && p.namespace === 'default' && p.status === 'Running',
  )
  const setup = (m: typeof host) => ({
    title: '准备 ' + m.name,
    host: m.name,
    done: !m.swap && ['containerd', 'kubeadm', 'kubelet', 'kubectl'].every((p) => m.packages.includes(p)),
    body: '关闭 Swap 并安装容器运行时和集群工具。本实验已配置软件源。',
    cmd: 'swapoff -a && apt install -y containerd kubeadm kubelet kubectl',
  })
  const init = [
    setup(host),
    {
      title: '初始化控制平面',
      host: host.name,
      done: !!host.role,
      cmd: 'kubeadm init',
      body: '初始化 API Server 等控制平面组件。模拟器会自动为 root 配置 kubeconfig。',
    },
    {
      title: '安装网络插件',
      host: host.name,
      done: c.cni,
      cmd: 'kubectl apply -f calico.yaml',
      body: '使用预置的 Calico 清单配置 Pod 网络，让节点进入 Ready 状态。',
    },
    ...workers.flatMap((m) => [
      setup(m),
      {
        title: '加入工作节点 ' + m.name,
        host: m.name,
        done: !!m.role,
        cmd: joinCommand(c),
        body: '使用控制平面生成的令牌加入集群。完成后在控制平面运行 kubectl get nodes。',
      },
    ]),
  ]
  const has = (key: string) => lab.progress.includes(key)
  const app = [
    {
      title: '部署 Nginx',
      done: has('create'),
      cmd: 'kubectl create deployment nginx --image=nginx --replicas=2',
      body: '在 default 命名空间创建一个 Deployment，控制器会为它维护两个 Pod。',
    },
    {
      title: '扩容到 3 个副本',
      done: has('scale'),
      cmd: 'kubectl scale deployment nginx --replicas=3',
      body: '修改期望副本数。留意集群事件中 ReplicaSet 如何补足副本。',
    },
    {
      title: '删除一个运行中的 Pod',
      done: has('deleted'),
      cmd: target ? 'kubectl delete pod ' + target.name : '',
      body: '等 Pod 进入 Running 后，删除其中一个。Deployment 的期望副本数保持不变。',
    },
    {
      title: '观察自动恢复',
      done: has('heal'),
      cmd: 'kubectl get pods -l app=nginx -o wide -w',
      body: '用 -w 动态观察新 Pod 的名称、节点与状态。等副本恢复后，按 Ctrl + C 结束观察。',
    },
    {
      title: '通过 Service 暴露应用',
      done: has('expose'),
      cmd: 'kubectl expose deployment nginx --port=80',
      body: '给这组 Pod 一个稳定的访问地址，随后可以输入 curl nginx 测试模拟响应。',
    },
  ].map((s) => ({
    ...s,
    host: host.name,
    cmd: s.cmd && c.namespace !== 'default' ? s.cmd + ' -n default' : s.cmd,
  }))
  return { init, app, ready: workers.some((m) => m.role === 'worker' && isReady(c, m)) && isReady(c, host) }
}

export function Guide({
  lab,
  run,
  close,
  add,
  create,
}: {
  lab: Lab
  run: (cmd: string, host: string) => void
  close: () => void
  add: () => void
  create: () => void
}) {
  const { init, app, ready } = stepsFor(lab)
  const [section, set] = useState(ready && init.every((s) => s.done) ? 'app' : 'init')
  const [copied, copy] = useState('')
  const setup = section === 'init'
  const steps = setup ? init : app
  const done = steps.filter((s) => s.done).length
  const all = done === steps.length
  return (
    <aside className="guide">
      <div className="guide-title">
        <BookOpen /> 实验手册
        <div className="spacer" />
        <button className="icon" title="关闭手册" onClick={close}>
          <X />
        </button>
      </div>
      <div className="switcher">
        <button className={setup ? 'chosen' : ''} onClick={() => set('init')}>
          搭建集群
        </button>
        <button className={!setup ? 'chosen' : ''} onClick={() => set('app')}>
          应用与自愈
        </button>
      </div>
      <div className="guide-content" key={section}>
        <div className="heading">
          {setup ? '从零搭建 Kubernetes' : '部署与维护 Nginx'}
          <span>
            {done} / {steps.length}
          </span>
        </div>
        <progress max={steps.length} value={done} />
        {setup && lab.demo && (
          <p>
            示例集群已完成初始化。
            <button className="link" onClick={create}>
              新建空白集群
            </button>{' '}
            可以亲手搭建。
          </p>
        )}
        {!setup && !ready && (
          <p className="warning">
            请先确保控制平面和至少一个工作节点就绪。
            <button className="link" onClick={() => set('init')}>
              查看搭建步骤
            </button>
          </p>
        )}
        <p>点击运行按钮可在指定节点执行模拟命令。也可以在终端自己输入。</p>
        {steps.map((s, i) => (
          <div className={'step' + (s.done ? ' done' : '')} key={i}>
            <div className="step-title">
              {s.done ? <CircleCheck /> : <span>{i + 1}</span>}
              {s.title}
            </div>
            <p>{s.body}</p>
            {s.cmd && (
              <div className="snippet">
                <code>{s.cmd}</code>
                <div>
                  <span>@{s.host}</span>
                  <div className="spacer" />
                  <button
                    className="icon"
                    title="复制命令"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(s.cmd)
                        copy(s.cmd)
                        setTimeout(() => copy(''), 1300)
                      } catch {
                        window.alert('请选中命令文本并复制。')
                      }
                    }}
                  >
                    {copied === s.cmd ? <Check /> : <Copy />}
                  </button>
                  <button
                    className="icon green"
                    title={'运行命令 · ' + s.title}
                    onClick={() => run(s.cmd, s.host)}
                  >
                    <Play />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {setup && lab.cluster.machines.length === 1 && (
          <button className="primary" onClick={add}>
            <Plus />
            添加工作节点
          </button>
        )}
        {setup && ready && (
          <button className="primary" onClick={() => set('app')}>
            练习应用部署
          </button>
        )}
        {!setup && all && (
          <div className="congrats">
            <Check /> 已完成全部应用实验
          </div>
        )}
      </div>
    </aside>
  )
}
