import test from 'node:test'
import assert from 'node:assert/strict'
import { Trace } from '../src/trace.js'
import { project, demos } from '../src/core.js'

const channels = project('bench', demos.C3.caps)
channels[0] = { ...channels[0], reverse: true, label: '=4+5' }
function fixture() {
  let now = 10000
  const trace = new Trace(channels, false, () => now)
  return { trace, advance: (ms) => (now += ms) }
}
test('only real events are counted, outputs hold while ADC expires', () => {
  const { trace, advance } = fixture()
  trace.record(0, 20)
  trace.record(2, 21)
  trace.record(2, 32)
  trace.record(2, 48)
  for (let i = 0; i < 10; i++) advance(100)
  const frame = trace.window()
  assert.deepEqual(trace.stats(frame), [3, 21, 33.67, 48])
  assert.equal(trace.reading(2, frame), null)
  trace.select(0)
  assert.equal(trace.reading(0, frame), 80)
  assert.deepEqual(trace.stats(frame), [1, 80, 80, 80])
  advance(10000)
  assert.equal(trace.reading(0, trace.window()), 80)
  assert.deepEqual(trace.stats(trace.window()), [0, '—', '—', '—'])
  assert.throws(() => trace.csv(), /没有事件/)
  trace.end()
  assert.equal(trace.reading(0, trace.window()), null)
})
test('freeze snapshots all channels and CSV contains validated fields only', () => {
  const { trace, advance } = fixture()
  trace.record(0, 20)
  advance(200)
  trace.record(2, 1255)
  trace.pause()
  const csv = trace.csv()
  assert.equal(
    csv,
    'elapsed_ms,gpio,mode,source,logical,wire,unit\r\n9800,3,P,ack,20,80,percent\r\n10000,0,A,read,1255,1255,u16\r\n',
  )
  advance(200)
  trace.record(0, 99)
  assert.equal(trace.csv(), csv)
  trace.move(0.99)
  const frame = trace.window()
  assert.equal(trace.reading(0, frame), 80)
  assert.equal(trace.reading(2, frame), null)
  trace.pause()
  assert.equal(trace.reading(0, trace.window()), 1)
  trace.end(true)
  advance(5000)
  trace.pause()
  assert.equal(trace.window().end, 10400)
  assert.equal(trace.reading(0, trace.window()), null)
  assert.match(trace.csv(), /10000,0,A,end,,,u16/)
})
test('retention, stale frames, gap markers and comparison selection', () => {
  const { trace, advance } = fixture()
  for (let i = 0; i < 5000; i++) {
    trace.record(2, i)
    advance(21)
  }
  assert.ok(trace.series[2].length <= 1500)
  assert.throws(() => trace.record(2, 0, 0))
  assert.throws(() => trace.record(2, 65536))
  trace.compare = 1
  trace.select(1)
  assert.equal(trace.compare, 2)
  trace.move(-1)
  assert.equal(trace.window().time, trace.window().start)
  trace.move(2)
  assert.equal(trace.window().time, trace.window().end)
  const len = trace.series[2].length
  trace.end(true)
  trace.end(true)
  assert.ok(trace.series[2].length <= len + 1)
})
