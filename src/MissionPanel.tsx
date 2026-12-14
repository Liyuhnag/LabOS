import { useEffect, useState } from 'react'
import {
  ArrowRight,
  CircleCheck,
  ChevronDown,
  Clock3,
  Flag,
  Lightbulb,
  Play,
  Plus,
  RotateCcw,
  Trophy,
  X,
  Hourglass,
} from 'lucide-react'
import type { ChallengeState } from './useCampaign'
import { modes, formatTime } from './score'
import { missions } from './missions'
import { num, Stars } from './ChallengeMap'
import { Dialog } from './Dialogs'
import { limit, type Attempt } from './campaign'

export function AttemptClock({ attempt: a }: { attempt: Attempt }) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  const elapsed = a.outcome?.elapsed ?? now - a.started
  const time = a.mode === 'exam' ? Math.ceil((limit(a.id) - elapsed) / 1000) * 1000 : elapsed
  return (
    <span
      className={'attempt-clock' + (a.mode === 'exam' ? ' warning' : '')}
      title={a.mode === 'exam' ? '考核剩余时间' : '本次用时'}
    >
      <Clock3 />
      {formatTime(time)}
    </span>
  )
}

export function MissionPanel({
  game,
  run,
  close,
  add,
  retry,
}: {
  game: ChallengeState
  run: (cmd: string, host: string) => void
  close: () => void
  add: () => void
  retry: () => void
}) {
  const a = game.attempt!
  const m = missions[a.id - 1]
  const checks = m.objectives(a.lab)
  const total = checks.length
  const solved = checks.filter((s) => s.done).length
  const current = checks.findIndex((s) => !s.done)
  const [view, set] = useState<number>()
  const [was, setWas] = useState(current)
  const exam = a.mode === 'exam'
  const learn = a.mode === 'learn'
  const selected = was === current ? (view ?? current) : current
  useEffect(() => {
    setWas(current)
    set(undefined)
    const el = document.querySelector('.task-list .current')
    el?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <aside className="guide mission-guide">
      <div className="guide-title">
        <Flag />
        任务目标 <div className="spacer" />
        <button className="icon" title="重试本关" onClick={retry}>
          <RotateCcw />
        </button>
        <button className="icon" title="关闭任务目标" onClick={close}>
          <X />
        </button>
      </div>
      <div className="mission-summary">
        <span className="eyebrow">
          MISSION {num(a.id)} · {modes[a.mode].label}
        </span>
        <div className="heading">
          {m.title}
          <span>
            {solved} / {total}
          </span>
        </div>
        <progress max={total} value={solved} aria-label="任务进度" />
      </div>
      <div className="guide-content task-list">
        <p>{m.goal}</p>
        {exam ? (
          <div className="exam-note">
            <Hourglass />
            本关限时 {m.minutes} 分钟，所有目标满足后自动验收。离开后继续计时。
          </div>
        ) : (
          checks.map((task, n) => {
            const opened = selected === n
            const hints = a.hints[n] ?? 0
            const create = a.id === 2 && n === 0 && !task.done
            return (
              <div
                className={'objective' + (task.done ? ' done' : '') + (current === n ? ' current' : '')}
                key={n}
              >
                <button aria-expanded={opened} className="step-title" onClick={() => set(opened ? -1 : n)}>
                  {task.done ? <CircleCheck /> : <span>{n + 1}</span>}
                  {task.title}
                  <ChevronDown />
                </button>
                {opened && (
                  <div className="step-body">
                    {learn && <p>{task.body}</p>}
                    {task.host && !learn && <code className="host-tag">@{task.host}</code>}
                    {task.hints.slice(0, hints).map((h, i) => (
                      <div className="task-hint" key={i}>
                        <b>提示 {i + 1}</b>
                        {h}
                      </div>
                    ))}
                    {(learn || hints === 3) && task.cmd && (
                      <div className="snippet">
                        <code>{task.cmd}</code>
                        {learn && (
                          <div>
                            <span>@{task.host}</span>
                            <div className="spacer" />
                            <button
                              className="do-step"
                              onClick={() => run(task.cmd, task.host)}
                              title={'执行 · ' + task.title}
                            >
                              <Play />
                              执行
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {create && (
                      <button className="secondary" onClick={add}>
                        <Plus />
                        添加服务器
                      </button>
                    )}
                    {!task.done && hints < 3 && (
                      <button className="request-hint" onClick={() => game.hint(n)}>
                        <Lightbulb />
                        查看{['一级', '二级', '三级'][hints]}提示
                      </button>
                    )}
                    {task.done && !learn && !hints && <p className="green">已通过检查</p>}
                  </div>
                )}
              </div>
            )
          })
        )}
        {a.mode === 'practice' && <p>不使用提示完成可获得两星。查看提示后本次最高一星，XP 不变。</p>}
      </div>
    </aside>
  )
}

export function OutcomeDialog({ game }: { game: ChallengeState }) {
  const a = game.attempt!
  const m = missions[a.id - 1]
  const { passed, elapsed, stars, earned } = a.outcome!
  const last = a.id === missions.length
  const count = Object.values(a.hints).reduce((sum, v) => sum + v, 0)
  const back = () => game.openMap(a.id)
  const next = () => {
    const saved = game.campaign!.attempts[a.id + 1]
    if (saved && !saved.outcome) game.resume(a.id + 1)
    else game.start(a.id + 1, a.mode)
  }
  return (
    <Dialog title={'MISSION ' + num(a.id) + ' · ' + m.title} close={back}>
      <div className="outcome">
        {passed ? (
          <>
            <Trophy />
            <Stars count={stars} />
            <h2>{last ? '第一章已通关' : '挑战成功'}</h2>
            <p>
              全部验收条件已满足。
              {!last ? '下一关「' + missions[a.id].title + '」已开放。' : '你已完成本章的集群运维挑战。'}
            </p>
          </>
        ) : (
          <>
            <Hourglass />
            <h2>考核时间已到</h2>
            <p>未通过的目标</p>
            <ul>
              {m
                .objectives(a.lab)
                .filter((t) => !t.done)
                .map((t) => (
                  <li key={t.title}>{t.title}</li>
                ))}
            </ul>
          </>
        )}
        {passed && (
          <div className="verification">
            {a.lab.cluster.machines.length} 个节点 Ready
            {a.lab.cluster.pods.length > 0
              ? ' · ' + a.lab.cluster.pods.filter((p) => p.status === 'Running').length + ' 个 Pod 运行中'
              : ''}
          </div>
        )}
        <div className="summary-grid">
          <span>
            本次用时<b>{formatTime(elapsed)}</b>
          </span>
          <span>
            使用提示<b>{count} 次</b>
          </span>
          <span>
            新增经验<b className="green">+{earned} XP</b>
          </span>
        </div>
        {passed && !earned && <p>本关已获得同等或更高的 XP，保留最高成绩。</p>}
      </div>
      <div className="actions">
        <button className="secondary" onClick={back}>
          关卡地图
        </button>
        <button
          className={passed && !last ? 'secondary' : 'primary'}
          onClick={() => game.start(a.id, a.mode)}
        >
          重新挑战
        </button>
        {passed && !last && (
          <button className="primary" onClick={next}>
            下一关
            <ArrowRight />
          </button>
        )}
      </div>
    </Dialog>
  )
}
