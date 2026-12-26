import test from 'node:test'
import assert from 'node:assert/strict'
import { Session, project, groupPlan, demos, translate } from '../src/core.js'
import { effective } from '../src/signals.js'
import { pinSettings, propose } from '../src/profiles.js'

const motor = project('arm', demos.C3.caps)[0]
const limits = { '3:S': [60, 120] }
function link(frames = []) {
  const sent = [],
    events = []
  const session = new Session(
    (msg) => sent.push(msg),
    {
      ready: () => events.push('ready'),
      armed: (x) => events.push(x),
      sample: (c, v) => events.push(v),
      error: (msg) => events.push(msg),
    },
    () => 100,
  )
  session.start('TestOnly')
  frames.forEach((f) => session.receive(f))
  return { sent, events, session }
}
test('P2 discovers board limits before ready, arm or write', () => {
  const { sent, events, session: s } = link(['P2 C3 1 1 1', 'C3 SP'])
  assert.deepEqual(sent, ['HTestOnly', 'C0', 'L0'])
  assert.equal(s.phase, 'connecting')
  assert.equal(s.guarded, true)
  s.arm()
  assert.equal(sent.length, 3)
  s.receive('L3 S 60 120')
  assert.deepEqual(s.limits, limits)
  assert.deepEqual(events, ['ready'])
  s.watch([motor])
  s.arm()
  s.receive('+')
  assert.equal(s.write(motor, 121), false)
  assert.equal(s.write(motor, 59), false)
  assert.equal(s.queue.size, 0)
  assert.equal(s.write(motor, 120), true)
  s.tick()
  assert.equal(sent.at(-1), 'W3 S 120')
  s.receive('V3 S 120')
  assert.deepEqual(events, ['ready', true, 120])
})
test('untrusted, repeated and out-of-domain limits fail closed', () => {
  for (const frames of [
    ['P2 C3 1'],
    ['P1 C3 1 1 0'],
    ['P2 C3 1 3 0'],
    ['P2 C3 1 1 3'],
    ['P2 C3 24 49 0'],
    ...[
      'L3 S 0 181',
      'L3 P 2 101',
      'L3 S 0 0',
      'L3 S 1 1',
      'L3 S 15 9',
      'L7 P 0 50',
      'L3 O 0 1',
      'L3 S -1 89',
      'L3 S 01 45',
    ].map((f) => ['P2 C3 1 1 0', 'C3 SP', f]),
    ['P2 C3 1 1 0', 'C3 S', 'L3 P 0 50'],
    ['P2 C3 1 2 0', 'C3 SP', 'L3 S 0 100', 'L3 S 0 90'],
  ]) {
    const { session, events } = link(frames)
    assert.equal(session.phase, 'offline', frames.join(','))
    assert.ok(!events.includes('ready'))
  }
})
test('P2 guard without limits and maximum-sized discovery', () => {
  const { session: s } = link(['P2 LAB 1 0 1', 'C9 S'])
  assert.ok(s.guarded)
  assert.equal(s.phase, 'locked')
  const frames = ['P2 MAXBOARD9 24 48 1']
  for (let n = 76; n < 100; n++) frames.push('C' + n + ' SP')
  for (let n = 76; n < 100; n++) frames.push('L' + n + ' P 0 49', 'L' + n + ' S 10 140')
  const { session, sent } = link(frames)
  assert.equal(session.phase, 'locked')
  assert.equal(sent.at(-1), 'L47')
  assert.equal(Object.keys(session.limits).length, 48)
})
test('effective range keeps asymmetric reversal pivot and masks group actions', () => {
  const c = { ...motor, min: 10, max: 160, reverse: true }
  const b = effective(c, limits)
  assert.deepEqual([b.min, b.max], [50, 110])
  for (let v = c.min; v <= c.max; v++)
    assert.equal(v >= b.min && v <= b.max, translate(c, v) >= 60 && translate(c, v) <= 120)
  const narrow = { '3:S': [95, 150] }
  assert.deepEqual(groupPlan([c], false, narrow), { commands: [], skipped: [0] })
  const blocked = { ...motor, min: 125, max: 160, start: 145 }
  const { session: s, sent } = link(['P2 C3 1 1 0', 'C3 S', 'L3 S 60 120'])
  s.watch([blocked])
  s.arm()
  assert.ok(effective(blocked, limits).conflict)
  assert.equal(sent.at(-1), 'L0')
  assert.throws(() =>
    pinSettings({ version: 1, board: 'C3', template: 'bench', channels: [blocked] }, limits),
  )
})
test('profile preview honors wire limits when finding a new assignment', () => {
  const profile = {
    version: 1,
    board: 'C3',
    template: 'bench',
    channels: [{ ...motor, min: 110, max: 160, start: 120 }],
  }
  assert.match(pinSettings(profile, limits), /\(110, 120\)/)
  const text = JSON.stringify(profile),
    narrow = { '3:S': [40, 80] }
  assert.equal(propose(text, { 3: 'S', 4: 'S' }, narrow).channels[0].pin, 4)
  assert.throws(() => propose(text, { 3: 'S' }, narrow))
})
