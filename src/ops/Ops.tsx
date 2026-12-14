import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Box,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  CircleX,
  ClipboardList,
  Container,
  Globe,
  GitMerge,
  Layers,
  ListTree,
  RotateCcw,
  Search,
  Server,
  Shuffle,
  Terminal,
  X,
} from 'lucide-react'
import { incidents } from './bank'
import {
  levels,
  matches,
  practiceTarget,
  readFilter,
  routeFor,
  states,
  topicOf,
  topics,
  type Progress,
  type Topic,
  type Filter,
  type Incident,
} from './model'
import type { OpsController } from './useOps'
import { Case } from './Case'
import { tracesByIncident } from './trace'

const topicKeys = Object.keys(topics) as Topic[]
const icons = {
  linux: Server,
  shell: Terminal,
  docker: Container,
  k8s: Box,
  monitor: Activity,
  web: Globe,
  mixed: GitMerge,
}
const statuses = Object.keys(states) as Filter['status'][]

export function OpsSummary({ progress, records }: { progress: Progress; records: boolean }) {
  const solved = incidents.filter((i) => progress[i.id]?.last === 'solved').length
  const wrong = incidents.filter((i) => progress[i.id]?.last === 'wrong').length
  const current = practiceTarget(incidents, progress)
  const resume = records && progress[current.id] && progress[current.id].stage !== 'result'
  return (
    <section className="ops-summary">
      <a href="#ops" className="os-link">
        <span className="os-symbol">
          <ClipboardList />
        </span>
        <div>
          <h2>
            运维题库 <small>{incidents.length} 题</small>
          </h2>
          <span>
            {records
              ? '答过 ' + (solved + wrong) + ' 题，已解决 ' + solved + ' 题'
              : 'Linux、Shell、Docker、K8s、监控、网络与综合排障'}
          </span>
        </div>
      </a>
      <div className="os-info">
        {!records && (
          <span>
            已解决 <b>{solved}</b> / {incidents.length}
          </span>
        )}
        {(records || wrong > 0) && (
          <a className="os-wrong" href="#ops?status=wrong">
            错题本 · {wrong}
          </a>
        )}
        <a className="os-enter" href={resume ? '#ops/' + current.id : '#ops'}>
          {resume ? '继续答题' : '进入题库'} <ArrowRight />
        </a>
      </div>
    </section>
  )
}

function TopicName({ topic }: { topic: Topic }) {
  const Icon = icons[topic]
  return (
    <span className={'op-topic op-' + topic}>
      <Icon />
      {topics[topic]}
    </span>
  )
}

function ListRow({ item, progress, filter }: { item: Incident; progress: Progress; filter: Filter }) {
  const a = progress[item.id]
  const status = a?.last
  const Icon = status === 'solved' ? CircleCheck : status === 'wrong' ? CircleX : CircleDashed
  return (
    <a className="op-row" href={routeFor(filter, item.id)}>
      <span className="op-code">{item.id.toUpperCase()}</span>
      <strong>
        {item.title}
        {tracesByIncident[item.id] && (
          <small className="tr-badge" title="支持查看调用链">
            <ListTree />
            Trace
          </small>
        )}
      </strong>
      <TopicName topic={topicOf(item)} />
      <span className={'op-level op-l' + item.level}>{levels[item.level]}</span>
      <span className={'op-mark op-' + (status || 'new')}>
        <Icon />
        {a && a.stage !== 'result'
          ? a.last
            ? '重练中'
            : '答题中'
          : status === 'solved'
            ? '已解决'
            : status === 'wrong'
              ? '待复习'
              : '未作答'}
      </span>
      <ChevronRight />
    </a>
  )
}

export function Ops({ route, ops }: { route: string; ops: OpsController }) {
  const [path, query] = route.split('?')
  const id = path.split('/')[1]
  const item = incidents.find((i) => i.id === id)
  const filter = readFilter(query)
  const [term, setTerm] = useState(filter.q)
  useEffect(() => {
    setTerm(filter.q)
  }, [filter.q])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  const progress = ops.data!
  const options = item ? filter : { ...filter, q: term }
  const filtered = incidents.filter((i) => matches(i, options))
  const byStatus = (key: Filter['status']) =>
    filtered.filter((i) => key === 'all' || (progress[i.id]?.last ?? 'new') === key)
  const visible = byStatus(filter.status)
  const target = practiceTarget(visible, progress)
  function start(i: Incident) {
    if (progress[i.id]?.stage === 'result') ops.move(i, { type: 'retry' })
    location.hash = routeFor(options, i.id)
  }
  function change(update: Partial<Filter>) {
    const next = { ...options, ...update }
    setTerm(next.q)
    location.replace(routeFor(next))
  }
  const warning = ops.status !== '已本地保存' && (
    <div className="op-alert" role="status">
      {ops.status} · 题库进度可能在刷新后丢失
    </div>
  )
  if (item) {
    const next = incidents
      .slice(incidents.indexOf(item) + 1)
      .find((i) => visible.includes(i) && (filter.status === 'solved' || progress[i.id]?.last !== 'solved'))
    return (
      <div className="op-page op-case portal-width">
        {warning}
        <Case
          key={item.id}
          item={item}
          ops={ops}
          back={routeFor(filter)}
          next={next ? () => start(next) : undefined}
        />
      </div>
    )
  }
  const targetState = target && progress[target.id]
  return (
    <div className="op-page portal-width">
      {warning}
      <div className="hub-title op-title">
        <div>
          <div className="hub-path">
            <span>student</span>@labos <b>~/ops</b> $
          </div>
          <h1>
            运维题库
            <i />
          </h1>
        </div>
        <div className="spacer" />
        <button
          className="secondary"
          disabled={!visible.length}
          onClick={() => start(visible[Math.floor(Math.random() * visible.length)])}
        >
          <Shuffle />
          随机一题
        </button>
        <button className="primary" disabled={!target} onClick={() => start(target)}>
          {targetState ? (targetState.stage === 'result' ? '重新练习' : '继续答题') : '开始练习'}{' '}
          <ArrowRight />
        </button>
      </div>
      <div className="op-categories" aria-label="题目分类">
        <button aria-pressed={!filter.topic} onClick={() => change({ topic: '' })}>
          <Layers />
          全部专题
        </button>
        {topicKeys.map((topic) => (
          <button key={topic} aria-pressed={filter.topic === topic} onClick={() => change({ topic })}>
            <TopicName topic={topic} />
          </button>
        ))}
      </div>
      <section className="op-list">
        <div className="op-tools">
          <div className="op-states">
            {statuses.map((key) => (
              <button key={key} aria-pressed={filter.status === key} onClick={() => change({ status: key })}>
                {states[key]}
                <b>{byStatus(key).length}</b>
              </button>
            ))}
          </div>
          <div className="spacer" />
          <select
            aria-label="题目难度"
            value={filter.level}
            onChange={(e) => change({ level: e.target.value })}
          >
            <option value="">全部难度</option>
            {Object.entries(levels).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <div className="op-search">
            <Search />
            <input
              aria-label="搜索题库"
              placeholder="搜索故障或命令"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            {term && (
              <button aria-label="清除搜索" onClick={() => change({ q: '' })}>
                <X />
              </button>
            )}
          </div>
        </div>
        <div className="op-row op-heading">
          <span>编号</span>
          <span>故障现象</span>
          <span>专题</span>
          <span>难度</span>
          <span>状态</span>
        </div>
        {visible.map((i) => (
          <ListRow key={i.id} item={i} progress={progress} filter={options} />
        ))}
        {!visible.length && (
          <div className="op-empty">
            {filter.status === 'wrong' && !progressHasErrors(progress) ? (
              <>
                <Check />
                还没有错题。提交后答错的题目会出现在这里。
              </>
            ) : (
              '没有匹配的题目'
            )}
            <button onClick={() => change(readFilter())}>
              <RotateCcw />
              查看全部题目
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function progressHasErrors(progress: Progress) {
  return Object.values(progress).some((a) => a.last === 'wrong')
}
