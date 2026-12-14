import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock3,
  CloudCheck,
  Folder,
  Layers,
  LockKeyhole,
  Play,
  RotateCcw,
  SquareTerminal,
  Search,
  Target,
  Trophy,
} from 'lucide-react'
import { Dialog } from '../shared/Dialog'
import { LabHome } from '../shared/LabHome'
import { KubeMark } from '../Mark'
import { formatTime } from '../shared/time'
import { topics, commandNames, type Command } from './catalog'
import { chapters, chapterOf, lessons, grade, type Lesson } from './course'
import { available, session, stageLabel, type Attempt, type Stage, type LinuxData } from './state'
import type { LinuxController } from './useLinux'
import { Console, type InputHandle } from './Console'

const stages: Stage[] = ['learn', 'practice', 'incident']
const number = (n: number) => String(n).padStart(2, '0')

function Chapters({ data, id }: { data: LinuxData; id: number }) {
  const count = Object.keys(data.passed).length
  const [expanded, expand] = useState(chapterOf(id).number)
  useEffect(() => expand(chapterOf(id).number), [id])
  return (
    <>
      <div className="lx-rail">
        <div className="lx-chapter">
          <div>
            <Layers />
            课程目录
            <span className="spacer" />
            <code>
              {count} / {lessons.length}
            </code>
          </div>
          <div className="segments">
            {chapters.map((ch) => (
              <i
                key={ch.number}
                style={{
                  background:
                    'linear-gradient(to right,var(--accent) ' +
                    ch.lessons.filter((l) => data.passed[l.id]).length * 20 +
                    '%,#2e384c 0)',
                }}
              />
            ))}
          </div>
        </div>
        <div className="lx-modules">
          {chapters.map((ch) => {
            const active = expanded === ch.number
            return (
              <div key={ch.number} className="lx-module">
                <button
                  className={active ? 'expanded' : ''}
                  aria-expanded={active}
                  onClick={() => expand(active ? 0 : ch.number)}
                >
                  <code>{number(ch.number)}</code>
                  {ch.title}
                  <span className="spacer" />
                  <small>
                    {ch.lessons.filter((l) => data.passed[l.id]).length}/{ch.lessons.length}
                  </small>
                  <ChevronDown />
                </button>
                {active && (
                  <div className="lx-list">
                    {ch.lessons.map((l) => {
                      const locked = !available(data, l.id)
                      return (
                        <a
                          key={l.id}
                          href={locked ? undefined : '#linux-' + l.id}
                          aria-current={id === l.id ? 'step' : undefined}
                          aria-disabled={locked}
                          title={locked ? '通过上一关后解锁' : l.summary}
                        >
                          <code>{data.passed[l.id] ? <Check className="green" /> : number(l.id)}</code>
                          <div>
                            {l.title}
                            <small>
                              {l.id === 5 || l.id === lessons.length
                                ? '综合挑战'
                                : l.commands
                                    .slice(0, 4)
                                    .map((c) => c.name)
                                    .join(' · ') + (l.commands.length > 4 ? ' …' : '')}
                            </small>
                          </div>
                          {locked && <LockKeyhole />}
                        </a>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <a className="lx-progress" href="#records">
          <ChartNoAxesColumn />
          学习记录
          <ArrowRight />
        </a>
      </div>
      <div className="lx-picker">
        <select
          aria-label="选择关卡"
          value={id}
          onChange={(e) => (location.hash = 'linux-' + e.target.value)}
        >
          {chapters.map((ch) => (
            <optgroup key={ch.number} label={number(ch.number) + ' ' + ch.title}>
              {ch.lessons.map((l) => (
                <option value={l.id} disabled={!available(data, l.id)} key={l.id}>
                  第 {number(l.id)} 关　{l.title} {data.passed[l.id] ? '✓' : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span>
          {count} / {lessons.length} 已通关
        </span>
      </div>
    </>
  )
}

function Handbook({ fill, back }: { fill: Fill; back?: () => void }) {
  const [search, update] = useState('')
  const [category, choose] = useState('')
  const query = search.toLowerCase().trim()
  const results = topics
    .filter((t) => !category || category === t.title)
    .map((t) => ({
      title: t.title,
      commands: t.commands.filter(
        (c) =>
          !query ||
          c.name.includes(query) ||
          c.label.includes(query) ||
          c.usage.toLowerCase().includes(query) ||
          c.flags?.some((flag) => flag.toLowerCase().includes(query)),
      ),
    }))
    .filter((t) => t.commands.length)
  const total = results.reduce((n, g) => n + g.commands.length, 0)
  return (
    <div className="lx-panel lx-handbook">
      <div className="lx-manual-controls">
        <div className="lx-manual-title">
          <BookOpen />
          命令速查
          <span className="spacer" />
          <code>
            {total} / {commandNames.length}
          </code>
        </div>
        <div className="lx-search">
          <label>
            <Search />
            <input
              type="search"
              placeholder="命令或用途"
              aria-label="搜索命令"
              value={search}
              onChange={(e) => update(e.target.value)}
            />
          </label>
          <select value={category} aria-label="命令分类" onChange={(e) => choose(e.target.value)}>
            <option value="">全部分类</option>
            {topics.map((t) => (
              <option key={t.title}>{t.title}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="lx-notes" key={category + query}>
        {!total ? (
          <p>没有找到匹配的命令。试试「查找」或「日志」，也可以切换到全部分类。</p>
        ) : (
          results.map((g, i) => (
            <div key={g.title}>
              <h3>
                {g.title}
                <small>{g.commands.length}</small>
              </h3>
              <Reference commands={g.commands} fill={fill} openFirst={!!query && i === 0} compact />
            </div>
          ))
        )}
      </div>
      <div className="lx-cta">
        {back ? (
          <button className="lx-next" onClick={back}>
            返回本关
            <ArrowRight />
          </button>
        ) : (
          <a className="lx-next" href="#linux">
            进入关卡学习
            <ArrowRight />
          </a>
        )}
      </div>
    </div>
  )
}

type Fill = (example: string) => void
function Reference({
  commands,
  fill,
  openFirst = true,
  compact = false,
}: {
  commands: Command[]
  fill: Fill
  openFirst?: boolean
  compact?: boolean
}) {
  return (
    <div className="lx-reference">
      {commands.map((c, i) => (
        <details key={c.name} open={openFirst && i === 0}>
          <summary>
            <code>{c.name}</code>
            {c.label}
            <ChevronDown />
          </summary>
          <div>
            {c.usage !== c.name && <code className="lx-syntax">{c.usage}</code>}
            <p>{c.body}</p>
            {c.flags?.map((f) => (
              <div className="lx-flag" key={f}>
                {f}
              </div>
            ))}
            {[c.example, ...(c.extraExamples ?? [])].map((example) => (
              <button
                className="lx-example"
                key={example}
                title="填入终端，按回车执行"
                onClick={() => fill(example)}
              >
                <code>{example}</code>
                <Play />
                <span>填入终端</span>
              </button>
            ))}
          </div>
        </details>
      ))}
      {!compact && (
        <div className="lx-notation">
          用法中的 [ ] 表示可选内容，… 表示可重复输入。输入命令时省略这些符号。
        </div>
      )}
    </div>
  )
}

function Practice({ lesson, fill }: { lesson: Lesson; fill: Fill }) {
  return (
    <>
      <p>点击命令填入终端，按回车执行。可以更换路径、选项或文件名，随时重置练习环境。</p>
      <h3>
        <Folder />
        初始练习目录
      </h3>
      <div className="lx-tree">
        <code>~/notes/</code>日志、CSV 与隐藏文件
        <br />
        <code>~/drafts/</code>草稿和临时文件
        <br />
        <code>~/work/</code>空目录
        <br />
        <code>~/copies/</code>空目录
        <br />
        <code>/etc/</code>系统与应用配置
        <br />
        <code>/var/log/</code>当前与历史日志
      </div>
      <h3>
        <SquareTerminal />
        试用命令
      </h3>
      {lesson.commands.map((c) => (
        <button
          className="lx-example"
          title="填入终端，按回车执行"
          key={c.name}
          onClick={() => fill(c.example)}
        >
          <code>{c.example}</code>
          <Play />
        </button>
      ))}
      <p className="lx-tip">练习进度会保留。挑战开始时，系统会分配一套独立的故障环境。</p>
    </>
  )
}

function Incident({ attempt }: { attempt: Attempt }) {
  const { scenario: s, log } = attempt
  const { checks } = grade(s, log.reads)
  return (
    <>
      <div className="lx-eyebrow">
        <CircleAlert />
        故障现场
      </div>
      <h2>{s.title}</h2>
      <p>{s.story}</p>
      <h3>
        <Target />
        排障目标 <span className="spacer" />
        <code>
          {checks.filter(Boolean).length} / {checks.length}
        </code>
      </h3>
      {s.goals.map((text, i) => (
        <div className={'lx-goal ' + (checks[i] ? 'done' : '')} key={text}>
          {checks[i] ? <CircleCheck /> : <Circle />}
          {text}
        </div>
      ))}
      <p className="lx-tip">独立排查，达到全部目标后自动通关。请保留现场中需要保护的文件。</p>
    </>
  )
}

function Review({ attempt, id }: { attempt: Attempt; id: number }) {
  const { log, started, finished, failed, scenario } = attempt
  return (
    <>
      <div className={'lx-result ' + (failed ? 'error' : 'green')} role="status">
        {failed ? <CircleAlert /> : <Trophy />}
        {failed
          ? '挑战未通过'
          : id === lessons.length
            ? '全部课程已通关'
            : id % 5 === 0
              ? '第 ' + chapterOf(id).number + ' 章已通关'
              : '排障成功'}
      </div>
      <div className="lx-stats">
        <Clock3 />
        {formatTime(finished! - started)}
        <SquareTerminal />
        {log.count} 条命令
      </div>
      {failed ? (
        <p>{failed}</p>
      ) : (
        <>
          <h3>故障原因</h3>
          <p>{scenario.rootCause}</p>
          <details className="lx-review">
            <summary>
              参考解法
              <ChevronDown />
            </summary>
            <pre>{scenario.solution.join('\n')}</pre>
            {scenario.solution.some((c) => /^(less|more) /.test(c)) && (
              <p>分页阅读时按 q 退出，再输入下一条命令。</p>
            )}
          </details>
        </>
      )}
      <details className="lx-review">
        <summary>
          我的操作记录
          <ChevronDown />
        </summary>
        {log.entries.map((e, i) => (
          <pre key={i} className={e.error ? 'error' : ''}>
            {e.line}
          </pre>
        ))}
      </details>
    </>
  )
}

function LessonPanel({
  id,
  linux,
  fill,
  retry,
}: {
  id: number
  linux: LinuxController
  fill: Fill
  retry: () => void
}) {
  const lesson = lessons[id - 1]
  const { stage, attempt } = linux.data!.runs[id]
  const incident = stage === 'incident'
  const done = incident && attempt?.finished !== undefined
  return (
    <div className="lx-panel">
      <div className="lx-tabs">
        {stages.map((s, i) => (
          <button
            className={stage === s ? 'here' : ''}
            key={s}
            aria-pressed={stage === s}
            onClick={() => linux.go(id, s)}
          >
            <b>{i + 1}</b>
            {stageLabel[s]}
          </button>
        ))}
      </div>
      <div className="lx-notes" key={stage + String(done)}>
        {!incident && (
          <>
            <div className="lx-eyebrow">
              第 {number(id)} 关<span className="spacer" />
              <Clock3 />
              {lesson.minutes} 分钟
            </div>
            <h2>{lesson.title}</h2>
            {stage === 'learn' ? (
              <>
                <p>{lesson.summary}</p>
                <Reference commands={lesson.commands} fill={fill} />
              </>
            ) : (
              <Practice lesson={lesson} fill={fill} />
            )}
          </>
        )}
        {incident && (done ? <Review attempt={attempt!} id={id} /> : <Incident attempt={attempt!} />)}
      </div>
      <div className="lx-cta">
        {!incident ? (
          <button
            className="lx-next"
            onClick={() => linux.go(id, stage === 'learn' ? 'practice' : 'incident')}
          >
            {stage === 'learn'
              ? '进入自由练习'
              : attempt?.finished
                ? '查看挑战结果'
                : attempt
                  ? '继续排障挑战'
                  : '开始排障挑战'}
            <ArrowRight />
          </button>
        ) : (
          <>
            {done && !attempt!.failed && (
              <a className="lx-next" href={id === lessons.length ? '#home' : '#linux-' + (id + 1)}>
                {id === lessons.length ? '回到工作台' : id % 5 === 0 ? '下一章' : '下一关'}
                <ArrowRight />
              </a>
            )}
            <button className={done && attempt!.failed ? 'lx-next' : 'lx-again'} onClick={retry}>
              <RotateCcw />
              {done ? '再次挑战' : '重新挑战'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

export function LinuxLab({ linux, route }: { linux: LinuxController; route: string }) {
  const data = linux.data!
  const free = route === 'linux-terminal'
  const requested = Number(route.split('-')[1])
  const id = free ? 0 : available(data, requested) ? requested : data.current
  const run = data.runs[id]
  const stage = run?.stage ?? 'practice'
  const incident = stage === 'incident'
  const finished = incident && run.attempt?.finished !== undefined
  const input = useRef<InputHandle>(null)
  const [confirm, ask] = useState(false)
  const [showManual, toggleManual] = useState(false)
  const [revision, bump] = useState(0)
  useEffect(() => {
    ask(false)
    toggleManual(false)
    if (id && id !== data.current) linux.go(id, run?.stage ?? 'learn')
  }, [id])
  if (!free && !run) return <div className="loading">正在准备实验环境…</div>
  function reset() {
    linux.reset(id, stage)
    bump((n) => n + 1)
    ask(false)
  }
  const retry = () => (finished ? reset() : ask(true))
  const title = free ? '自由终端 · 独立练习环境' : '第 ' + number(id) + ' 关 · ' + lessons[id - 1].title
  return (
    <div className={'linux-app' + (free ? ' lx-free' : '')}>
      <header>
        <LabHome lab="LinuxLab" />
        <nav>
          <a href="#linux" className={!free ? 'selected' : ''}>
            <BookOpen />
            关卡学习
          </a>
          <a href="#linux-terminal" className={free ? 'selected' : ''}>
            <SquareTerminal />
            自由终端
          </a>
        </nav>
        <div className="spacer" />
        {!free && !incident && (
          <button
            className="lx-dictionary"
            aria-label="命令速查"
            onClick={() => toggleManual(!showManual)}
            aria-pressed={showManual}
          >
            <Search />
            <span>命令速查</span>
          </button>
        )}
        <span className={'lx-storage ' + (linux.status !== '已本地保存' ? 'warning' : '')}>
          <CloudCheck />
          {linux.status}
        </span>
        <a className="lx-switch" href="#challenges">
          <KubeMark />
          KubeLab
          <ArrowRight />
        </a>
      </header>
      <div className="lx-body">
        {!free && <Chapters data={data} id={id} />}
        <Console
          ref={input}
          key={id + '-' + incident + '-' + revision}
          env={session(data, id, stage)}
          stage={stage}
          title={title}
          free={free}
          finished={finished}
          enter={(line, edit) => linux.enter(id, stage, line, edit)}
          reset={retry}
        />
        {free || (showManual && !incident) ? (
          <Handbook
            fill={(line) => input.current?.fill(line)}
            back={free ? undefined : () => toggleManual(false)}
          />
        ) : (
          <LessonPanel
            id={id}
            key={id}
            linux={linux}
            fill={(line) => input.current?.fill(line)}
            retry={retry}
          />
        )}
      </div>
      {confirm && (
        <Dialog title={incident ? '重新挑战' : '重置环境'} close={() => ask(false)}>
          <p>
            {incident
              ? '将重新生成本关故障，替换本次挑战记录。已获得的通关成绩会保留。'
              : free
                ? '自由终端的文件与命令记录将恢复到初始状态。'
                : '本关的练习文件与命令记录将恢复到初始状态。排障现场和通关成绩都会保留。'}
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => ask(false)}>
              取消
            </button>
            <button className="danger" onClick={reset}>
              {incident ? '重新挑战' : '确认重置'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
