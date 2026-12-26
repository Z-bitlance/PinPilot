import test from 'node:test'
import assert from 'node:assert/strict'
import {
  project,
  templates,
  validate,
  demos,
  translate,
  candidates,
  importProject,
  Session,
  stickDelta,
} from '../src/core.js'
const caps = demos.C3.caps
const role = project('arm', caps)[0]
test('all demo board/template combinations have unique pins', () => {
  for (const { caps } of Object.values(demos))
    for (const id of Object.keys(templates)) {
      const list = project(id, caps)
      assert.equal(new Set(list.map((x) => x.pin)).size, list.length)
    }
})
test('partial boards can omit optional inputs or use only ADC', () => {
  assert.deepEqual(
    project('arm', { 1: 'I', 3: 'S', 4: 'S', 5: 'S' }).map((x) => x.mode),
    ['S', 'S', 'S', 'I'],
  )
  assert.equal(project('bench', { 2: 'A' })[0].pin, 2)
  assert.throws(() => project('arm', { 7: 'SP' }))
})
test('bounded, reversible command map and stick dead zone', () => {
  const c = { ...role, min: 20, max: 130, reverse: true }
  assert.equal(translate(c, 40), 110)
  assert.equal(translate(c, translate(c, 98)), 98)
  assert.throws(() => translate(c, 131))
  assert.deepEqual(stickDelta(0.05, 0.01, 60, 1), [0, 0])
  assert.ok(Math.abs(Math.hypot(...stickDelta(1, 1, 40, 0.5)) - 20) < 0.001)
})
test('occupied but compatible pins can swap. Reject collisions, invalid bounds and modes', () => {
  const list = project('arm', caps)
  assert.deepEqual(candidates(list, caps, 0, false), [3, 4, 5, 6, 7, 10])
  for (const patch of [
    { pin: 4 },
    { pin: 0 },
    { max: 202 },
    { min: 100 },
    { start: NaN },
    { mode: 'P' },
  ])
    assert.throws(() => validate('arm', [{ ...role, ...patch }, ...list.slice(1)], caps))
})
test('import enforces board, template and allowed fields', () => {
  const data = {
    version: 1,
    board: 'C3',
    template: 'bench',
    channels: [{ ...role, extra: 'ignore' }],
  }
  const parse = () => importProject(JSON.stringify(data), 'C3', 'bench', caps)
  assert.deepEqual(parse(), [role])
  data.board = 'S3'
  assert.throws(parse)
  assert.throws(() => importProject('invalid', 'C3', 'arm', caps))
})
function fixture() {
  const sent = [],
    log = []
  let time = 0
  const events = {
    ready: (id, caps) => log.push([id, caps]),
    armed: (v) => log.push(v),
    error: (e) => log.push('fail ' + e),
    sample: (c, v) => log.push([c.pin, v]),
  }
  const s = new Session(
    (msg) => sent.push(msg),
    events,
    () => time,
  )
  s.start('TestOnly')
  s.receive('P1 C3 2')
  s.receive('C3 SPO')
  s.receive('C0 AI')
  return {
    s,
    sent,
    log,
    advance: (n) => {
      time += n
      s.tick()
    },
  }
}
test('handshake locks outputs. Coalesce drags, await exact ack and discard on stop', () => {
  const { s, sent, log } = fixture()
  assert.equal(s.phase, 'locked')
  assert.equal(s.write(role, 50), false)
  s.arm()
  s.receive('+')
  s.write(role, 60)
  s.write(role, 70)
  s.tick()
  s.write(role, 80)
  s.stop()
  s.receive('V3 S 70')
  assert.equal(sent.at(-1), '!')
  s.receive('!')
  s.tick()
  assert.equal(log.at(-1), false)
  assert.deepEqual(sent, ['HTestOnly', 'C0', 'C1', '+', 'W3 S 70', '!'])
})
test('stop during arm cannot re-enable', () => {
  const { s, sent, log } = fixture()
  s.arm()
  s.stop()
  s.receive('+')
  assert.equal(sent.at(-1), '!')
  assert.ok(!log.includes(true))
})
test('ADC while locked and timeout drops the session', () => {
  const { s, sent, log, advance } = fixture()
  s.watch([{ ...role, pin: 0, mode: 'A', max: 65535 }])
  s.tick()
  assert.equal(sent.at(-1), 'R0 A')
  s.receive('V0 A 32123')
  assert.deepEqual(log.at(-1), [0, 32123])
  advance(120)
  advance(751)
  assert.equal(s.phase, 'offline')
  assert.equal(s.write(role, 90), false)
})
test('deny mismatched pin/value and invalid capability replies', () => {
  for (const line of ['V3 S 100', 'V4 S 80', 'E LOCK']) {
    const { s } = fixture()
    s.arm()
    s.receive('+')
    s.write(role, 80)
    s.tick()
    s.receive(line)
    assert.equal(s.phase, 'offline')
  }
})
test('slow inputs do not starve pending writes', () => {
  const { s, sent, advance } = fixture()
  s.watch([role, { ...role, pin: 0, mode: 'I', max: 1 }])
  s.arm()
  s.receive('+')
  s.tick()
  s.write(role, 88)
  advance(280)
  s.receive('V0 I 1')
  s.tick()
  assert.equal(sent.at(-1), 'W3 S 88')
})
