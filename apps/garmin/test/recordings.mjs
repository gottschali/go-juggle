// Counts and times the runs of the recordings with the app's own counter, next to what
// was counted and timed by hand: make count
import { readFileSync } from 'node:fs'
import { makeWatch } from './watch.mjs'

const { Counter, Trick } = makeWatch({ log: '' })

// The button is pressed at `from` and at `to`, unless the run is over before that.
function count({ rate, gyro }, trick, from, to) {
  const counter = new Counter(rate)
  const [first, last] = [from, to].map((s) => Math.max(0, Math.round(s * rate)))
  let i = first
  for (; i < last && !counter.isOver(); i += rate) {
    const second = gyro.slice(i, Math.min(i + rate, last))
    counter.add(...[0, 1, 2].map((axis) => second.map((v) => v[axis])))
  }
  return {
    catches: new Trick({ name: trick, siteswap: trick }).catches(counter.swings()),
    seconds: (counter.length() ?? (last - first) * (1000 / rate)) / 1000,
    over: counter.isOver() && i / rate,
  }
}

const cell = (value, width) => String(value).padStart(width)
const catchesOff = []
const secondsOff = []
for (const recording of JSON.parse(readFileSync(0, 'utf8'))) {
  console.log(`\n${recording.name}
trick     catches  counted  seconds  timed  ends by itself after`)
  for (const [i, { trick, start, end, catches, dropped }] of recording.runs.entries()) {
    // Pressed a second too late. Not too early, since there was a clap before most runs.
    const pressed = count(recording, trick, start, end + 1)
    // Not pressed again before the next run.
    const next = recording.runs[i + 1]?.start ?? recording.gyro.length / recording.rate
    const { over } = count(recording, trick, start, next)
    if (!dropped) catchesOff.push(Math.abs(pressed.catches - catches))
    secondsOff.push(Math.abs(pressed.seconds - (end - start)))
    console.log(
      `${trick.padEnd(8)} ${cell(catches, 8)} ${cell(pressed.catches, 8)} ${cell((end - start).toFixed(1), 8)} ${cell(pressed.seconds.toFixed(1), 6)}  ${over ? (over - end).toFixed(1) : 'the next run came first'}${dropped ? ', dropped' : ''}`,
    )
  }
}
const within = (off, n) => `${off.filter((o) => o <= n).length} of ${off.length} within ${n}`
console.log(`
Ended a second too late:
catches without a drop: ${within(catchesOff, 1)}, ${within(catchesOff, 3)}
seconds: ${within(secondsOff, 0.5)}, ${within(secondsOff, 1)}`)
