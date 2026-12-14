import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  ClipboardList,
  ChevronRight,
  CircleHelp,
  CloudCheck,
  FolderOpen,
  Gamepad2,
  LayoutGrid,
  LockKeyhole,
  SquareTerminal,
  Terminal,
  Trophy,
} from 'lucide-react'
import { KubeMark } from './Mark'
import { Logo } from './shared/LabHome'
import { Avatar } from './shared/Avatar'
import { Dialog } from './shared/Dialog'
import { loadCampaign } from './campaignStorage'
import { limit, type Campaign } from './campaign'
import type { LinuxController } from './linux/useLinux'
import { commandNames } from './linux/catalog'
import { chapters, chapterOf, lessons } from './linux/course'
import { missions } from './missions'
import { available, stageLabel, type LinuxData } from './linux/state'
import { formatTime, unlocked } from './score'
import { Ops, OpsSummary } from './ops/Ops'
import type { OpsController } from './ops/useOps'

const labs = [
  {
    id: 'linux',
    name: 'LinuxLab',
    desc: '学习 ' + commandNames.length + ' 个常用命令，练习文件、权限、进程和网络排障。',
    course: '#linux',
    free: '#linux-terminal',
  },
  {
    id: 'kube',
    name: 'KubeLab',
    desc: '从零搭建 Kubernetes 集群，练习节点管理、应用部署与故障恢复。',
    course: '#challenges',
    free: '#workbench',
  },
] as const

function LabIcon({ id }: { id: string }) {
  return id === 'linux' ? (
    <span className="linux-icon">
      <Terminal />
    </span>
  ) : (
    <KubeMark />
  )
}

function linuxSummary(data: LinuxData, id: number) {
  const record = data.passed[id]
  if (record) return formatTime(record.duration) + ' · ' + record.count + ' 条命令'
  const run = data.runs[id]
  if (!run) return '待学习'
  if (run.stage === 'incident' && run.attempt?.failed) return '待重试'
  if (run.stage === 'learn' && !run.practice.log.count) return '待学习'
  return stageLabel[run.stage]
}

function kubeSummary(campaign: Campaign | undefined, id: number) {
  const score = campaign?.scores[id]
  if (score) return score.stars + ' 星 · ' + score.xp + ' XP'
  const attempt = campaign?.attempts[id]
  if (!attempt) return '待学习'
  const expired = attempt.mode === 'exam' && Date.now() - attempt.started >= limit(id)
  return expired || attempt.outcome ? '待重试' : '挑战中'
}

export function Workbench({
  linux,
  records,
  ops,
  opsRoute,
}: {
  linux: LinuxController
  records: boolean
  ops: OpsController
  opsRoute: string
}) {
  const [campaign, setCampaign] = useState<Campaign>()
  const [help, showHelp] = useState(false)
  const [storageUnavailable, setStorageUnavailable] = useState(false)
  useEffect(() => {
    let active = true
    void loadCampaign().then(({ db, campaign }) => {
      db?.close()
      if (active) {
        setCampaign(campaign)
        setStorageUnavailable(!db)
      }
    })
    return () => {
      active = false
    }
  }, [])
  const data = linux.data!
  const [section, changeSection] = useState(chapterOf(data.current).number)
  const scores = campaign?.scores ?? {}
  const counts = { linux: Object.keys(data.passed).length, kube: Object.keys(scores).length }
  const total = lessons.length + missions.length
  return (
    <div className="portal">
      <header className="portal-bar">
        <div className="portal-width">
          <a className="os-brand" href="#home">
            <Logo />
            Lab<span>OS</span>
          </a>
          <nav>
            <a href="#home" className={!records && !opsRoute ? 'here' : ''}>
              <LayoutGrid />
              工作台
            </a>
            <a href="#ops" className={opsRoute ? 'here' : ''}>
              <ClipboardList />
              运维题库
            </a>
            <a href="#records" className={records ? 'here' : ''}>
              <ChartNoAxesColumn />
              学习记录
            </a>
          </nav>
          <div className="spacer" />
          <span className="local">
            <i className="dot" />
            本地模式
          </span>
          <button className="icon" onClick={() => showHelp(true)} title="使用帮助">
            <CircleHelp />
          </button>
          <a className="profile" href="#records" title="我的学习记录">
            <Avatar />
            student
          </a>
        </div>
      </header>
      {opsRoute ? (
        <Ops route={opsRoute} ops={ops} />
      ) : (
        <div className="portal-content portal-width">
          <div className="hub-title">
            <div>
              <div className="hub-path">
                <span>student</span>@labos <b>~</b> $
              </div>
              <h1>
                {records ? '学习记录' : '实验工作台'}
                <i />
              </h1>
            </div>
            <div className="spacer" />
            <div className="hub-total">
              <Trophy />
              已通关 <strong>{counts.linux + counts.kube}</strong> / {total}
            </div>
          </div>
          <div className="lab-grid">
            {labs.map((lab) => {
              const isLinux = lab.id === 'linux'
              const levels = isLinux ? lessons : missions
              const count = counts[lab.id]
              const hasStarted = isLinux
                ? Boolean(
                    count ||
                      data.current !== 1 ||
                      data.runs[1].practice.log.count ||
                      data.runs[1].stage !== 'learn' ||
                      data.runs[1].attempt,
                  )
                : !!Object.keys(campaign?.attempts ?? {}).length
              return (
                <section className={'portal-card ' + lab.id} key={lab.id}>
                  {!records && <a className="lab-cover" href={lab.course} aria-label={'进入 ' + lab.name} />}
                  <div className="lab-details">
                    <div className="lab-titlerow">
                      <LabIcon id={lab.id} />
                      <h2>{lab.name}</h2>
                      <div className="spacer" />
                      <span className="lab-meta">
                        <Gamepad2 />
                        {levels.length} 个关卡
                      </span>
                    </div>
                    {!records && <p>{lab.desc}</p>}
                    <div className="lab-progress">
                      <span>学习进度</span>
                      <b>
                        {count} <em>/ {levels.length}</em>
                      </b>
                    </div>
                    <div className="segments">
                      {levels.map((l) => (
                        <i key={l.id} className={l.id <= count ? 'filled' : ''} />
                      ))}
                    </div>
                    {records && (
                      <div className="progress-log">
                        <div className="record-section">
                          {isLinux ? (
                            <select
                              aria-label="学习记录章节"
                              value={section}
                              onChange={(e) => changeSection(Number(e.target.value))}
                            >
                              {chapters.map((ch) => (
                                <option key={ch.number} value={ch.number}>
                                  第 {ch.number} 章　{ch.title}　
                                  {ch.lessons.filter((l) => data.passed[l.id]).length} / {ch.lessons.length}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span>第 1 章　集群诞生</span>
                          )}
                        </div>
                        {(isLinux ? chapters[section - 1].lessons : missions).map((l) => {
                          const passed = isLinux ? data.passed[l.id] : scores[l.id]
                          const locked = isLinux ? !available(data, l.id) : !unlocked(scores, l.id)
                          const attempt = campaign?.attempts[l.id]
                          const summary = isLinux ? linuxSummary(data, l.id) : kubeSummary(campaign, l.id)
                          const href = isLinux
                            ? '#linux-' + l.id
                            : attempt
                              ? '#mission-' + l.id
                              : '#challenges'
                          return (
                            <a
                              key={l.id}
                              href={locked ? undefined : href}
                              className={locked ? 'is-locked' : ''}
                            >
                              {passed ? <Check className="green" /> : locked ? <LockKeyhole /> : <BookOpen />}
                              {l.title}
                              <span className="spacer" />
                              <small>{locked ? '未解锁' : summary}</small>
                              {!locked && <ChevronRight />}
                            </a>
                          )
                        })}
                      </div>
                    )}
                    <div className="lab-buttons">
                      <a href={lab.course} className="enter-lab">
                        {records || count === levels.length
                          ? '进入实验室'
                          : hasStarted
                            ? '继续学习'
                            : '开始学习'}
                        <ArrowRight />
                      </a>
                      <a href={lab.free} className="free-shell">
                        <SquareTerminal />
                        自由终端
                      </a>
                    </div>
                  </div>
                </section>
              )
            })}
          </div>
          <OpsSummary progress={ops.data!} records={records} />
          <div className="hub-note">
            <CloudCheck />
            {storageUnavailable || linux.status !== '已本地保存' || ops.status !== '已本地保存'
              ? '部分存档不可用，请检查浏览器存储权限'
              : '实验室和题库进度分别保存在当前浏览器中'}
            <div className="spacer" />
            <button onClick={() => showHelp(true)}>
              <FolderOpen />
              使用指南
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      {help && (
        <Dialog title="工作台使用指南" close={() => showHelp(false)}>
          <p>
            从 LinuxLab
            学习命令用法，在练习环境试用命令，随后进入独立的故障现场。系统会检查文件与目录状态，通关后可查看你的操作记录和参考解法。
          </p>
          <p>
            KubeLab
            可以直接进入。选择教学、练习或考核模式，挑战集群搭建和运维任务。两个实验室都提供独立的自由终端。
          </p>
          <p>
            在运维题库中，运行命令查看现场输出，再判断原因和处置措施。综合排障题还需要先读监控指标，再结合
            Linux 和其他来源的证据定位故障。提交后可查看解析和恢复验证方法，全部答对后会移出错题本。
          </p>
          <p>所有操作都在浏览器里模拟。点击左上角的名称返回工作台。清除浏览器数据会删除本地存档。</p>
          <div className="actions">
            <button className="primary" onClick={() => showHelp(false)}>
              知道了
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
