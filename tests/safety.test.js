import test from 'node:test'
import assert from 'node:assert/strict'
import { project, groupPlan, matchPins, translate, demos, validate, Session } from '../src/core.js'
const bench = project('bench', demos.C3.caps)
const arm = project('arm', demos.C3.caps)

test('bench zero never sends template starts, touches a servo, or mistakes reverse for LOW', () => {
  for (const reverse of [false, true]) {
    const list = [...bench.map((c) => ({ ...c, reverse })), arm[0]]
    const plan = groupPlan(list, true)
    assert.deepEqual(
      plan.commands.map(({ i, value }) => [i, translate(list[i], value)]),
      [
        [0, 0],
        [1, 0],
      ],
    )
    assert.deepEqual(groupPlan([{ ...bench[0], min: 20 }], true), { commands: [], skipped: [0] })
  }
})
test('neutral targets board 90°, skipping excluded physical centers', () => {
  const list = [{ ...arm[0], reverse: true, max: 120 }, { ...arm[1], min: 110 }, bench[1]]
  assert.deepEqual(groupPlan(list, false), {
    commands: [{ i: 0, value: 30, wire: 90 }],
    skipped: [1],
  })
})
test('a flexible pin does not displace required PWM or optional ADC channels', () => {
  assert.deepEqual(
    project('head', { 3: 'SP', 4: 'S', 5: 'S' }).map((c) => c.pin),
    [4, 5, 3],
  )
  assert.deepEqual(
    project('bench', { 3: 'PO', 4: 'P', 5: 'IA', 6: 'A' }).map((c) => c.pin),
    [4, 3, 6, 5],
  )
  const list = matchPins(arm, { 0: 'AI', 1: 'IA', 2: 'S', 3: 'S', 4: 'S', 5: 'S' })
  assert.deepEqual(list, arm)
})
test('exhaustively compare the small-board assignments with a brute force oracle', () => {
  const kinds = ['P', 'O', 'PO', 'AI', 'SP', 'SA']
  const roles = [
    { pin: 2, mode: 'P' },
    { pin: 0, mode: 'O' },
    { pin: 1, mode: 'S' },
    { pin: 3, mode: 'A' },
  ]
  for (let i = 0; i < kinds.length ** 4; i++) {
    const caps = Array.from(
      { length: 4 },
      (_, p) => kinds[Math.floor(i / kinds.length ** p) % kinds.length],
    )
    const opts = (left, used) => {
      if (!left.length) return 0
      const [c, ...tail] = left
      let best = opts(tail, used)
      caps.forEach((m, p) => {
        if (m.includes(c.mode) && !(used & (1 << p)))
          best = Math.max(best, 10 + (c.pin === p) + opts(tail, used | (1 << p)))
      })
      return best
    }
    const result = matchPins(roles, caps, 0)
    assert.equal(
      result.reduce((a, x) => a + 10 + (x.pin === roles.find((r) => r.mode === x.mode).pin), 0),
      opts(roles, 0),
    )
    assert.equal(result.length, new Set(result.map((c) => c.pin)).size)
  }
})
test('untrusted maps cannot attach extra optional roles or disguise labels', () => {
  assert.throws(() => validate('arm', [...arm.slice(0, 4), { ...arm[3], pin: 1 }], demos.C3.caps))
  assert.throws(() => validate('bench', [{ ...bench[0], label: 'x\nhi' }], demos.C3.caps))
})
function live() {
  let t = 100
  const sent = [],
    failures = [],
    samples = []
  const s = new Session(
    (msg) => sent.push(msg),
    {
      ready: () => {},
      armed: () => {},
      error: (x) => failures.push(x),
      sample: (c, v) => samples.push(v),
    },
    () => t,
  )
  s.start('TestOnly')
  s.receive('P1 C3 2')
  s.receive('C3 SPO')
  s.receive('C0 AI')
  return {
    s,
    sent,
    failures,
    samples,
    elapse: (ms) => {
      t += ms
    },
  }
}
test('reject late responses even if the renderer could not run its timer', () => {
  const { s, elapse, failures } = live()
  s.arm()
  elapse(801)
  s.receive('+')
  assert.equal(s.phase, 'offline')
  assert.equal(failures.length, 1)
  assert.throws(() => s.start('TestOnly'))
})
test('do not dispatch stale commands on a slow link', () => {
  const { s, elapse, sent } = live()
  s.arm()
  s.receive('+')
  s.write(arm[0], 92)
  elapse(520)
  s.tick()
  assert.equal(s.phase, 'offline')
  assert.ok(!sent.some((m) => m.startsWith('W')))
})
test('do not forward an in-flight input reading into another binding', () => {
  const { s, samples } = live()
  s.watch([arm[3]])
  s.tick()
  s.watch([arm[0]])
  s.receive('V0 A 123')
  assert.deepEqual(samples, [])
  s.arm()
  s.receive('+')
  assert.ok(!s.write(bench[0], 42))
  assert.throws(() => s.watch([]))
})
test('telemetry excludes credentials and tracks actual completed requests', () => {
  const { s, elapse } = live()
  s.arm()
  s.receive('+')
  s.write(arm[0], 94)
  s.write(arm[0], 95)
  s.tick()
  elapse(45)
  s.receive('V3 S 95')
  assert.deepEqual(s.metrics, { rtt: 45, frames: 5, reads: 0, writes: 1, coalesced: 1 })
  s.close()
  s.receive('V3 S 95')
  assert.equal(s.metrics.writes, 1)
})
test('a channel stays pending across queued, in-flight and superseding writes only', () => {
  const { s } = live()
  s.arm()
  s.receive('+')
  const c = arm[0]
  assert.ok(!s.writing(c))
  s.write(c, 91)
  assert.ok(s.writing(c))
  assert.ok(!s.writing(arm[1]))
  s.tick()
  assert.ok(s.writing(c))
  s.write(c, 92)
  s.receive('V3 S 91')
  assert.ok(s.writing(c))
  s.tick()
  s.receive('V3 S 92')
  assert.ok(!s.writing(c))
  s.write(c, 93)
  s.tick()
  s.close()
  assert.ok(!s.writing(c))
})
