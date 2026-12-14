import { advance, newLab, settling, transition, type Lab, type Action } from './session'

export type Request =
  | Action
  | { type: 'load'; lab: Lab }
  | { type: 'new'; name: string; demo: boolean; count: number }
let lab: Lab
let lastTick = 0
let timer: number

// A sleeping cluster advances lazily on the next action. Only transient pod
// states need a wakeup. The main thread receives snapshots, never individual ticks.
function tick() {
  const now = performance.now()
  advance(lab, now - lastTick)
  lastTick = now
}
function publish() {
  postMessage(lab)
  clearTimeout(timer)
  if (settling(lab))
    timer = self.setTimeout(
      () => {
        tick()
        publish()
      },
      Math.max(50, 500 / lab.speed),
    )
}
self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'load' || data.type === 'new') {
    lab = data.type === 'load' ? data.lab : newLab(data.name, data.demo, data.count)
    lastTick = performance.now()
  } else {
    tick()
    transition(lab, data)
    if (data.type === 'pause' && !lab.paused) advance(lab, 0)
  }
  publish()
}
