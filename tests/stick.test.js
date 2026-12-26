import test from 'node:test'
import assert from 'node:assert/strict'
import { settings } from '../src/joystick.js'
import { stickDelta } from '../src/signals.js'
test('tuning accepts bounded numbers and known modes only', () => {
  assert.deepEqual(settings({ axis: 'toString', curve: [], speed: 91, dead: NaN }), settings())
  assert.deepEqual(settings({ axis: 'x', curve: 'fine', speed: 15, dead: 22 }), {
    axis: 'x',
    curve: 'fine',
    speed: 15,
    dead: 22,
  })
})
test('fine response, neutral and one-axis movement', () => {
  assert.deepEqual(stickDelta(0, 0, 90, 0.05, { dead: 0 }), [0, 0])
  assert.deepEqual(stickDelta(0.3, 0.9, 45, 1, { axis: 'x', dead: 30 }), [0, 0])
  assert.deepEqual(stickDelta(0.5, 1, 40, 1, { axis: 'x', curve: 'fine', dead: 0 }), [10, 0])
  assert.deepEqual(stickDelta(-0.7, -0.5, 40, 1, { axis: 'y', dead: 0 }), [0, 20])
  assert.ok(Math.abs(Math.hypot(...stickDelta(1, 1, 30, 0.1, { curve: 'fine' })) - 3) < 1e-6)
})
