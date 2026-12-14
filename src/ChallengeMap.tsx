import { Avatar } from './shared/Avatar'
import { useState } from 'react'
import { LabHome } from './shared/LabHome'
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Flag,
  Flame,
  Gamepad2,
  GraduationCap,
  LockKeyhole,
  Network,
  Server,
  ShieldCheck,
  Star,
  Trophy,
  Waypoints,
  Database,
  Boxes,
  ListChecks,
  Zap,
  SquareTerminal,
} from 'lucide-react'
import type { ChallengeState } from './useCampaign'
import { limit } from './campaign'
import { missions } from './missions'
import { formatTime, modes, profile, unlocked, type Mode } from './score'
import { Dialog } from './Dialogs'

const chapters = [
  { title: '集群诞生', icon: Server, levels: missions.map((m) => m.title) },
  {
    title: '第一个生产应用',
    icon: Boxes,
    levels: ['网站上线', '流量暴增', '意外删除', '版本升级', '紧急回滚'],
  },
  {
    title: '网络迷踪',
    icon: Waypoints,
    levels: ['服务发现', '对外开放', '消失的后端', '域名解析失败', '统一入口'],
  },
  {
    title: '数据守护',
    icon: Database,
    levels: ['配置分离', '敏感信息', '数据不能丢', '等待中的存储', '有状态应用'],
  },
  {
    title: '调度艺术',
    icon: Network,
    levels: ['资源分配', '专属服务器', '禁止通行', '分散风险', '节点维护'],
  },
  { title: '深夜救火', icon: Flame, levels: ['凌晨告警', '发布事故', '内存危机', '全站不可用', '生死时速'] },
]
const options = [
  { id: 'learn', icon: GraduationCap, note: '逐步讲解，可直接运行示例命令。' },
  { id: 'practice', icon: ListChecks, note: '自己输入命令，按需查看三级提示。' },
  { id: 'exam', icon: ShieldCheck, note: '限时独立完成。离开页面后继续计时。' },
] as const
export const num = (id: number) => String(id).padStart(2, '0')
export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" aria-label={count + ' 星'}>
      {[1, 2, 3].map((n) => (
        <Star key={n} className={n <= count ? 'lit' : ''} fill="currentColor" />
      ))}
    </span>
  )
}
export function ChallengeMap({
  game,
  leave,
}: {
  game: ChallengeState
  leave: (view: 'terminal' | 'topo' | 'guide') => void
}) {
  const { campaign, selected, select } = game
  const [chapter, choose] = useState(0)
  const [choice, setChoice] = useState<Mode>()
  const [replace, confirm] = useState(false)
  const [rules, details] = useState(false)
  if (!campaign) return <div className="loading">{game.status}</div>
  const { scores, attempts } = campaign
  const player = profile(scores)
  const done = Object.keys(scores).length
  const id = selected || Math.min(done + 1, 5)
  const m = missions[id - 1]
  const previous = attempts[id]
  const enabled = unlocked(scores, id)
  const ongoing = previous && !previous.outcome
  const expired = ongoing && previous.mode === 'exam' && Date.now() - previous.started >= limit(id)
  const mode = choice ?? previous?.mode ?? 'learn'
  const resume = ongoing && mode === previous.mode
  const start = () => {
    if (resume) game.resume(id)
    else if (ongoing) confirm(true)
    else game.start(id, mode)
  }
  const earned = Math.max(0, modes[mode].xp - (scores[id]?.xp ?? 0))
  const points = [10, 30, 50, 70, 90].map((x, i) => ({ x, y: i % 2 ? 32 : 55 }))
  return (
    <div className="app challenges">
      <header>
        <LabHome lab="KubeLab" />
        <nav>
          <button title="终端工作台" onClick={() => leave('terminal')}>
            <SquareTerminal />
            <span>终端工作台</span>
          </button>
          <button title="集群拓扑" onClick={() => leave('topo')}>
            <Network />
            <span>集群拓扑</span>
          </button>
          <button title="实验手册" onClick={() => leave('guide')}>
            <BookOpen />
            <span>实验手册</span>
          </button>
          <button
            title="关卡挑战"
            className="selected"
            onClick={() => {
              choose(0)
              select(0)
              setChoice(undefined)
            }}
          >
            <Gamepad2 />
            <span>关卡挑战</span>
          </button>
        </nav>
        <div className="spacer" />
        <button className="score-info" onClick={() => details(true)} title="查看星级和经验规则">
          <Avatar />
          <span>
            <strong>LV.{num(player.level)}</strong> {player.title}
          </span>
          <b>
            <Zap fill="currentColor" />
            {player.xp} XP
          </b>
        </button>
      </header>
      <div className="map-shell">
        <aside className="chapter-menu">
          <div className="section-title">
            <Flag />
            章节目录
          </div>
          {chapters.map((ch, i) => (
            <button key={ch.title} className={chapter === i ? 'active' : ''} onClick={() => choose(i)}>
              <ch.icon />
              <span>
                <small>CH. {num(i + 1)}</small>
                {ch.title}
              </span>
              {i === 0 ? <ChevronRight /> : <LockKeyhole />}
            </button>
          ))}
          <div className="spacer" />
          <button className="level" onClick={() => details(true)}>
            <span>
              距离下一级 <b>{player.next - player.xp} XP</b>
            </span>
            <progress value={player.xp % 100} max={100} />
            <small>
              <Award />
              星级与经验规则
              <ChevronRight />
            </small>
          </button>
        </aside>
        <div className="map-scroll" key={chapter}>
          <div className="map-base">
            <div className="chapter-heading">
              <div>
                <div className="eyebrow">CHAPTER {num(chapter + 1)}</div>
                <h1>{chapters[chapter].title}</h1>
              </div>
              <div className="spacer" />
              {chapter === 0 ? (
                <div className="map-count">
                  <Trophy />
                  已通关 <b>{done} / 5</b>
                  <i />
                  <Star fill="currentColor" />{' '}
                  <b>{Object.values(scores).reduce((sum, s) => sum + s.stars, 0)} / 15</b>
                </div>
              ) : (
                <div className="tag">章节预告</div>
              )}
            </div>
            {chapter !== 0 ? (
              <section className="preview">
                <div className="map-scene planned">
                  <LockKeyhole />
                  <h2>本章尚未开放</h2>
                  <p>第一章「集群诞生」的 5 个关卡已上线。</p>
                  <button className="primary" onClick={() => choose(0)}>
                    返回第一章
                  </button>
                </div>
                <div className="future">
                  {chapters[chapter].levels.map((l, n) => (
                    <div key={l}>
                      <span>{num(chapter * 5 + n + 1)}</span>
                      {l}
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <>
                <div className="map-scene">
                  <svg className="trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    {points.slice(1).map(({ x, y }, i) => (
                      <path
                        key={i}
                        d={'M' + points[i].x + ' ' + points[i].y + 'H' + (x - 10) + 'V' + y + 'H' + x}
                        vectorEffect="non-scaling-stroke"
                        strokeDasharray={scores[i + 1] ? undefined : '5 6'}
                        stroke={scores[i + 1] ? '#54ebb2' : '#8191b7'}
                        fill="none"
                        strokeWidth="2.5"
                      />
                    ))}
                  </svg>
                  {missions.map((item, i) => {
                    const active = item.id === id
                    const locked = !unlocked(scores, item.id)
                    const stars = scores[item.id]?.stars ?? 0
                    return (
                      <button
                        key={item.id}
                        className={
                          'checkpoint' +
                          (active ? ' marked' : '') +
                          (locked ? ' locked' : '') +
                          (stars ? ' cleared' : '')
                        }
                        aria-pressed={active}
                        aria-label={'第 ' + item.id + ' 关 ' + item.title}
                        style={{ left: points[i].x + '%', top: points[i].y + '%' }}
                        onClick={() => {
                          select(item.id)
                          setChoice(undefined)
                        }}
                      >
                        <span className="plate">
                          {locked ? (
                            <LockKeyhole />
                          ) : stars ? (
                            <Check />
                          ) : item.id === 5 ? (
                            <Trophy />
                          ) : (
                            <Flag fill="currentColor" />
                          )}
                        </span>
                        <span className="mission-caption">
                          <span>{num(item.id)}</span>
                          {item.title}
                        </span>
                        {stars > 0 && <Stars count={stars} />}
                      </button>
                    )
                  })}
                </div>
                <div className="briefing">
                  <div className="story">
                    <div className="mission-meta">
                      <span className="eyebrow">MISSION {num(id)}</span>
                      <Clock3 />
                      {mode === 'exam' ? '限时' : '预计'} {m.minutes} 分钟
                      {scores[id] && <Stars count={scores[id].stars} />}
                    </div>
                    <h2>{m.title}</h2>
                    <p>{m.story}</p>
                    <div className="goal">
                      <Flag />
                      {m.goal}
                    </div>
                  </div>
                  <div className="mode-panel">
                    <div className="modes">
                      {options.map((o) => (
                        <button
                          key={o.id}
                          aria-pressed={o.id === mode}
                          onClick={() => setChoice(o.id)}
                          disabled={!enabled}
                        >
                          <o.icon />
                          {modes[o.id].label.slice(0, 2)}
                        </button>
                      ))}
                    </div>
                    <p>
                      {enabled
                        ? options.find((o) => o.id === mode)!.note
                        : '通关第 ' + (id - 1) + ' 关后解锁本关。'}
                    </p>
                    {ongoing && (
                      <div className="in-progress">
                        {modes[previous.mode].label} · {expired ? '考核已超时' : '进度已保留'}
                      </div>
                    )}
                    <button className="primary launch" onClick={start} disabled={!enabled}>
                      {enabled ? (
                        <>
                          {resume ? (expired ? '查看结果' : '继续挑战') : previous ? '重新挑战' : '开始挑战'}
                          {!expired && earned > 0 && <span>+{earned} XP</span>}
                          <ArrowRight />
                        </>
                      ) : (
                        <>
                          <LockKeyhole />
                          尚未解锁
                        </>
                      )}
                    </button>
                    {scores[id] && (
                      <small>
                        最佳用时 {formatTime(scores[id].bestMs)} · 已获 {scores[id].xp} XP
                      </small>
                    )}
                  </div>
                </div>
              </>
            )}
            <div className="map-status">{game.status} · 挑战与自由练习独立存档</div>
          </div>
        </div>
      </div>
      {replace && (
        <Dialog title="切换挑战模式" close={() => confirm(false)}>
          <p>
            本关有未完成的{modes[previous.mode].label}进度。切换后会从本关的初始环境开始，保留已获得的星级和
            XP。
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => confirm(false)}>
              取消
            </button>
            <button className="primary" onClick={() => game.start(id, mode)}>
              重新开始
            </button>
          </div>
        </Dialog>
      )}
      {rules && (
        <Dialog title="星级与经验规则" close={() => details(false)}>
          <p>通过任意模式即可解锁下一关。每关只计最高奖励，进阶时会补发差额。每积累 100 XP 升一级。</p>
          {options.map((o, i) => (
            <div key={o.id} className="dialog-row">
              {modes[o.id].label}
              <Stars count={i + 1} />
              {modes[o.id].xp} XP
            </div>
          ))}
          <p>
            练习模式独立完成可得两星，使用提示得一星。考核模式不提供提示，离开页面后仍会倒计时。教学和练习模式不限时。
          </p>
        </Dialog>
      )}
    </div>
  )
}
