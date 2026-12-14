import { Server, Cpu, Box, Unplug, Plus, Network, Terminal } from 'lucide-react'
import { isReady, type Machine, type Cluster } from './model'

export function Topology({
  c,
  connect,
  inspect,
  add,
}: {
  c: Cluster
  connect: (name: string) => void
  inspect: (cmd: string) => void
  add?: () => void
}) {
  const control = c.machines.find((m) => m.role === 'control-plane')
  const workers = c.machines.filter((m) => m.role === 'worker')
  const idle = c.machines.filter((m) => !m.role)
  const pending = c.pods.filter((p) => !p.node)
  function node(m: Machine) {
    const ready = isReady(c, m)
    const pods = c.pods.filter((p) => p.node === m.name)
    return (
      <article key={m.name} className="node-box">
        <button onClick={() => connect(m.name)} title="打开终端">
          {m.role === 'control-plane' ? <Cpu className="green" /> : <Server className="violet" />}
          <b>{m.name}</b>
          <span className={!m.role ? '' : ready ? 'green' : 'warning'}>
            {!m.role ? '未加入' : ready ? 'Ready' : 'NotReady'}
          </span>
          <Terminal />
        </button>
        <small>
          {m.role && <span className="role">{m.role}</span>}
          {m.ip} · {m.cpu}C / {m.ram} GiB / {m.disk} GB
        </small>
        {pods.map((p) => (
          <button
            className="pod"
            key={p.namespace + '/' + p.name}
            onClick={() => inspect('kubectl describe pod ' + p.name + ' -n ' + p.namespace)}
            title={p.status + ' · ' + p.namespace + ' · 查看详情'}
          >
            <Box />
            <b>{p.name}</b>
            <i className={p.status === 'Running' ? 'dot' : 'dot wait'} />
          </button>
        ))}
      </article>
    )
  }
  return (
    <section className="topology">
      <div className="top-title">
        <Network />
        {c.name}
        <span className="spacer" />
        {add && (
          <button className="secondary" onClick={add}>
            <Plus />
            添加服务器
          </button>
        )}
      </div>
      <p>点击节点进入终端，点击 Pod 在控制平面查看详细状态。</p>
      {control && <div className="control">{node(control)}</div>}
      {workers.length > 0 && (
        <div className="workers">
          {workers.map((m) => (
            <div className="branch" key={m.name}>
              {node(m)}
            </div>
          ))}
        </div>
      )}
      {!!pending.length && (
        <>
          <h3>等待调度</h3>
          <div className="pending">
            {pending.map((p) => (
              <span key={p.namespace + '/' + p.name}>{p.name}</span>
            ))}
          </div>
        </>
      )}
      {!!idle.length && (
        <>
          <h3>
            <Unplug /> 未加入集群
          </h3>
          <div className="workers idle">{idle.map(node)}</div>
        </>
      )}
    </section>
  )
}
