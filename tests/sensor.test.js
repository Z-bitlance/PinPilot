import test from 'node:test'
import assert from 'node:assert/strict'
import { angle, poseValues } from '../src/sensor.js'
import { demos, project, templates, validate, importProject, Session } from '../src/core.js'
const caps = demos.C3.caps
const channels = project('sense', caps)
const first = { ...channels[0], scale: [50000, 10000] }
test('sensor rig needs two independent ADC inputs and accepts either direction', () => {
  assert.deepEqual(
    channels.map((c) => [c.pin, c.mode]),
    [
      [0, 'A'],
      [1, 'A'],
    ],
  )
  assert.throws(() => project('sense', { 1: 'A', 2: 'I' }))
  assert.throws(() => validate('sense', [first], caps))
  assert.equal(angle(first, 30000), 90)
  assert.equal(angle(first, 900), 180)
  assert.equal(angle(first, 53000), 0)
  assert.equal(angle(first, null), null)
  assert.deepEqual(poseValues(templates.sense, [first, channels[1]], [], [40000, 0]), [45, 0, 0])
  for (const scale of [
    null,
    [1, 1],
    [],
    [4],
    [9, 65536],
    [0.12, 4],
    [-1, 32],
    ['0', 4],
    {},
    [1, 2, 3],
  ])
    assert.throws(() => validate('sense', [{ ...first, scale }, channels[1]], caps))
  const arm = project('arm', caps)
  assert.throws(() => validate('arm', [{ ...arm[0], scale: [1, 2] }, ...arm.slice(1)], caps))
  const list = [first, channels[1]]
  assert.deepEqual(
    importProject(
      JSON.stringify({ version: 1, board: 'C3', template: 'sense', channels: list }),
      'C3',
      'sense',
      caps,
    ),
    list,
  )
})
test('a sensor-only session never produces a write', () => {
  let t = 0
  const sent = []
  const s = new Session(
    (frame) => sent.push(frame),
    { ready: () => {}, sample: () => {}, error: (e) => assert.fail(e) },
    () => t,
  )
  s.start('TestOnly')
  s.receive('P1 C3 2')
  s.receive('C0 AI')
  s.receive('C1 AI')
  s.watch(channels)
  s.arm()
  assert.equal(s.phase, 'locked')
  for (let i = 0; i < 12; i++) {
    t += 120
    s.tick()
    assert.equal(sent.at(-1), 'R' + (i % 2) + ' A')
    s.receive('V' + (i % 2) + ' A 30000')
    assert.equal(s.write(first, 10), false)
  }
  assert.equal(sent.length, 15)
})
test('a reversed servo and a locked bench reflect their physical mapping', () => {
  const list = project('arm', caps)
  list[0].reverse = true
  assert.equal(poseValues(templates.arm, list, [20, 100, 100], [])[0], 160)
  const bench = project('bench', caps)
  assert.deepEqual(poseValues(templates.bench, bench, [], [null, null, 1234, 1]), [0, 0, 1234, 1])
})
