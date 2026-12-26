import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { project, demos, decodeProfile } from '../src/core.js'
import { propose, namedCopy, readLibrary, pinSettings } from '../src/profiles.js'
const arm = { version: 1, board: 'C3', template: 'arm', channels: project('arm', demos.C3.caps) }
const asText = (p) => JSON.stringify(p)
test('cross-board transfers preserve all roles and as many existing pins as possible', () => {
  const input = asText(arm)
  const plan = propose(input, demos.S3.caps)
  assert.equal(plan.moved, 2)
  assert.deepEqual(
    plan.channels.map((c) => c.pin),
    [6, 4, 5, 2, 1],
  )
  assert.deepEqual(plan.source, arm)
  assert.throws(() => propose(input, { 3: 'SPO', 4: 'S', 5: 'S', 1: 'I' }))
  assert.deepEqual(propose(input, demos.C3.caps).channels, arm.channels)
})
test('malformed or untrusted imports never create extra fields or board commands', () => {
  const malicious = {
    ...arm,
    code: 'ignore',
    address: 'ignore',
    channels: arm.channels.map((c) => ({ ...c, password: 'ignore', extra: {} })),
  }
  assert.deepEqual(decodeProfile(asText(malicious)), arm)
  for (const patch of [
    { board: 'x\\nnew' },
    { board: '__proto__' },
    { board: 123 },
    { template: 'toString' },
    { template: ['arm'] },
    { version: '1' },
    { channels: [null] },
    ...[
      { pin: 100 },
      { pin: -1 },
      { pin: '3' },
      { mode: 'x' },
      { label: ' ' },
      { pin: 4 },
      { scale: [1, 2] },
    ].map((p) => ({ channels: [{ ...arm.channels[0], ...p }, ...arm.channels.slice(1)] })),
  ])
    assert.throws(() => propose(asText({ ...arm, ...patch }), demos.C3.caps))
  assert.throws(() => decodeProfile(' '.repeat(8193)))
})
test('a named copy has independent channels and no embedded authority', () => {
  const input = JSON.parse(asText(arm))
  input.session = 'ignore'
  const one = namedCopy([], '   工作台  ', input)
  input.channels[0].pin = 10
  assert.deepEqual(one, [{ name: '工作台', profile: arm }])
  const changed = namedCopy(one, '新名称', arm, 0)
  assert.equal(changed[0].name, '新名称')
  assert.equal(one[0].name, '工作台')
  assert.throws(() => namedCopy(one, '工作台', arm))
  assert.throws(() => namedCopy(one, '\u202e', arm))
  assert.throws(() => readLibrary([{}]))
  assert.deepEqual(readLibrary(null), [])
})
test('generated board settings use physical bounds and never interpolate arbitrary text', () => {
  const input = JSON.parse(asText(arm))
  Object.assign(input.channels[0], { min: 40, max: 145, reverse: true, label: '" + (99)' })
  assert.equal(
    pinSettings(input),
    'PINS = {3: "S", 4: "S", 5: "S", 0: "A", 1: "I"}\nOUTPUT_LIMITS = {(3, "S"): (40, 145), (4, "S"): (0, 180), (5, "S"): (0, 180)}',
  )
  const sensors = { ...arm, template: 'sense', channels: project('sense', demos.C3.caps) }
  assert.equal(pinSettings(sensors), 'PINS = {0: "A", 1: "A"}\nOUTPUT_LIMITS = {}')
})
test('example projects load on the named board and transfer to all simulated boards', () => {
  for (const example of ['arm-limited', 'sensor-reversed', 'bench-mixed']) {
    const json = readFileSync(new URL('../examples/' + example + '.json', import.meta.url), 'utf8')
    const { board, channels } = decodeProfile(json)
    assert.equal(propose(json, demos[board].caps).moved, 0)
    for (const target of Object.values(demos)) {
      const plan = propose(json, target.caps)
      assert.equal(plan.channels.length, channels.length)
      assert.deepEqual(
        plan.channels.map(({ pin, ...rest }) => rest),
        channels.map(({ pin, ...rest }) => rest),
      )
    }
  }
})
