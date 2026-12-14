import { Fragment, useRef } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleCheck, CircleX, RotateCcw } from 'lucide-react'
import { Scene } from './Scene'
import {
  initialAttempt,
  levels,
  missingEvidence,
  order,
  questions,
  topicOf,
  topics,
  type Choice,
  type Incident,
} from './model'
import type { OpsController } from './useOps'

function Review({ title, choices, pick }: { title: string; choices: Choice[]; pick: number }) {
  return (
    <div className="op-review">
      <h3>
        <Check className="green" />
        {title} · {choices[0][0]}
      </h3>
      <p>{choices[0][1]}</p>
      {pick !== 0 && (
        <div className="op-miss">
          <strong>误选「{choices[pick][0]}」</strong>
          <p>{choices[pick][1]}</p>
        </div>
      )}
    </div>
  )
}

export function Case({
  item,
  ops,
  back,
  next,
}: {
  item: Incident
  ops: OpsController
  back: string
  next?: () => void
}) {
  const a = ops.data![item.id] ?? initialAttempt(item)
  const { stage, round } = a
  const solved = a.last === 'solved'
  const steps = questions(item)
  const index = steps.findIndex((q) => q.key === stage)
  const current = steps[index]
  const missing = stage === 'result' ? [] : missingEvidence(item, stage, a.seen, a.requestId)
  const panel = useRef<HTMLDivElement>(null)
  function step(type: 'back' | 'next' | 'submit' | 'retry') {
    ops.move(item, { type })
    if (type === 'retry') window.scrollTo(0, 0)
    else if (panel.current && panel.current.getBoundingClientRect().top < 0)
      panel.current.scrollIntoView({ block: 'start' })
  }
  return (
    <>
      <div className="op-crumb">
        <a href={back}>
          <ArrowLeft />
          返回题库
        </a>
        <ChevronRight />
        {topics[topicOf(item)]}
        <ChevronRight />
        <span>{item.id.toUpperCase()}</span>
        <div className="spacer" />
        <small>第 {round} 次作答</small>
      </div>
      <div className="op-intro">
        <h1>
          {item.title}
          <span className={'op-level op-l' + item.level}>{levels[item.level]}</span>
        </h1>
        <p>{item.report}</p>
      </div>
      <div className="op-columns">
        <Scene
          key={round}
          item={item}
          seen={a.seen}
          requestId={a.requestId}
          onTrace={(requestId) => ops.move(item, { type: 'trace', requestId })}
          onRun={(index) => ops.move(item, { type: 'probe', index })}
        />
        <div className="op-sheet" ref={panel}>
          {stage !== 'result' ? (
            <>
              <div className={'op-steps' + (item.signal ? ' op-three' : '')}>
                {steps.map((q, i) => (
                  <Fragment key={q.key}>
                    {i > 0 && <ChevronRight />}
                    <span
                      aria-current={i === index ? 'step' : undefined}
                      className={i === index ? 'current' : i < index ? 'done' : ''}
                    >
                      {i < index ? <Check /> : '0' + (i + 1)} {q.label}
                    </span>
                  </Fragment>
                ))}
              </div>
              <div className="op-sheet-body" key={stage}>
                <fieldset className="op-choices">
                  <legend>{current.prompt}</legend>
                  {item.signal && stage !== 'action' && (
                    <p role="status" className="op-requirement">
                      {stage === 'signal'
                        ? missing.length
                          ? '请先运行监控命令，查看指标变化'
                          : '对照异常前后的指标，选出最符合数据的一项'
                        : missing.length
                          ? '还需核对 ' + missing.join('、') + ' 的输出'
                          : '已查看三类证据，核对时间和对象是否一致'}
                    </p>
                  )}
                  {stage === 'action' && <p>你的判断 · {item.causes[a.cause!][0]}</p>}
                  {order(item, stage, round).map((index, pos) => (
                    <label key={index} className={a[stage] === index ? 'selected' : ''}>
                      <input
                        type="radio"
                        name={stage}
                        checked={a[stage] === index}
                        onChange={() => ops.move(item, { type: stage, index })}
                      />
                      <b>{'ABCD'[pos]}</b>
                      <span>{current.choices[index][0]}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="op-buttons">
                {index === 0 ? (
                  <small>
                    {item.signal
                      ? '三步完成后查看解析'
                      : missing.length
                        ? '请先运行至少一条排查命令'
                        : '两步完成后查看解析'}
                  </small>
                ) : (
                  <button className="secondary" onClick={() => step('back')}>
                    上一步
                  </button>
                )}
                <span className="spacer" />
                <button
                  className="primary"
                  disabled={missing.length > 0 || a[stage] === undefined}
                  onClick={() => step(stage === 'action' ? 'submit' : 'next')}
                >
                  {stage === 'action' ? '提交答案' : '下一步'}
                  <ArrowRight />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={'op-result ' + (solved ? 'green' : 'warning')} role="status">
                {solved ? <CircleCheck /> : <CircleX />}
                {solved ? '已解决' : '已加入错题本'}
                <span className="spacer" />
                <small>
                  答对 {steps.filter((q) => a[q.key] === 0).length} / {steps.length}
                </small>
              </div>
              <div className="op-sheet-body" key={stage} tabIndex={0} aria-label="本题解析">
                {steps.map((q) => (
                  <Review key={q.key} title={q.title} choices={q.choices} pick={a[q.key]!} />
                ))}
                <div className="op-review">
                  <h3>恢复验证</h3>
                  <p>{item.verify}</p>
                </div>
                <details className="op-more">
                  <summary>其他选项解析</summary>
                  {steps.map((q) =>
                    q.choices.map(
                      ([name, why], n) =>
                        n > 0 &&
                        n !== a[q.key] && (
                          <div key={name}>
                            <strong>{name}</strong>
                            <p>{why}</p>
                          </div>
                        ),
                    ),
                  )}
                </details>
              </div>
              <div className="op-buttons">
                <button className="secondary" onClick={() => step('retry')}>
                  <RotateCcw />
                  重新作答
                </button>
                <span className="spacer" />
                {next ? (
                  <button className="primary" onClick={next}>
                    下一题
                    <ArrowRight />
                  </button>
                ) : (
                  <a className="primary" href={back}>
                    返回题库 <ArrowRight />
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
