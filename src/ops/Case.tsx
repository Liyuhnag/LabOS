import { useRef } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleCheck, CircleX, RotateCcw } from 'lucide-react'
import { Scene } from './Scene'
import { empty, levels, order, topicOf, topics, type Choice, type Incident } from './model'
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
  const a = ops.data![item.id] ?? empty
  const { stage, round } = a
  const solved = a.last === 'solved'
  const cause = stage === 'cause'
  const choices = cause ? item.causes : item.actions
  const choice = cause ? a.cause : a.action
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
          onRun={(index) => ops.move(item, { type: 'probe', index })}
        />
        <div className="op-sheet" ref={panel}>
          {stage !== 'result' ? (
            <>
              <div className="op-steps">
                <span className={cause ? 'current' : 'done'}>{cause ? '01' : <Check />} 定位原因</span>
                <ChevronRight />
                <span className={!cause ? 'current' : ''}>02 选择处置</span>
              </div>
              <div className="op-sheet-body" key={stage}>
                <fieldset className="op-choices">
                  <legend>{cause ? '最可能的故障原因是什么？' : '优先采取哪项措施？'}</legend>
                  {!cause && <p>你的判断 · {item.causes[a.cause!][0]}</p>}
                  {order(item, stage, round).map((index, pos) => (
                    <label key={index} className={choice === index ? 'selected' : ''}>
                      <input
                        type="radio"
                        name={stage}
                        checked={choice === index}
                        onChange={() => ops.move(item, { type: stage, index })}
                      />
                      <b>{'ABCD'[pos]}</b>
                      <span>{choices[index][0]}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
              <div className="op-buttons">
                {cause ? (
                  <small>{!a.seen.length ? '请先运行至少一条排查命令' : '两步完成后查看解析'}</small>
                ) : (
                  <button className="secondary" onClick={() => step('back')}>
                    上一步
                  </button>
                )}
                <span className="spacer" />
                <button
                  className="primary"
                  disabled={!a.seen.length || choice === undefined}
                  onClick={() => step(cause ? 'next' : 'submit')}
                >
                  {cause ? '下一步' : '提交答案'}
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
                <small>答对 {Number(a.cause === 0) + Number(a.action === 0)} / 2</small>
              </div>
              <div className="op-sheet-body" key={stage} tabIndex={0} aria-label="本题解析">
                <Review title="故障原因" choices={item.causes} pick={a.cause!} />
                <Review title="推荐处置" choices={item.actions} pick={a.action!} />
                <div className="op-review">
                  <h3>恢复验证</h3>
                  <p>{item.verify}</p>
                </div>
                <details className="op-more">
                  <summary>其他选项解析</summary>
                  {[item.causes, item.actions].map((group, i) =>
                    group.map(
                      ([name, why], n) =>
                        n > 0 &&
                        n !== (i === 0 ? a.cause : a.action) && (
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
