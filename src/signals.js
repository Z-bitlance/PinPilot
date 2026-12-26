// A template owns roles, the board owns capabilities, a project binds the two.
export const modes = {
  S: { name: '位置舵机', max: 180, unit: '°', protocol: 'PWM · 50 Hz' },
  P: { name: '占空比', max: 100, unit: '%', protocol: 'PWM · 1 kHz' },
  O: { name: '数字输出', max: 1, unit: '', protocol: '数字输出' },
  I: { name: '数字输入', max: 1, unit: '', protocol: '数字输入', read: true },
  A: { name: '模拟采样', max: 65535, unit: '', protocol: 'ADC · u16', read: true },
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const palette = [
  '#2474ff',
  '#00b69e',
  '#ff903a',
  '#9761e9',
  '#ed5978',
  '#019bbd',
  '#caa325',
  '#74b242',
]
export function translate(c, value) {
  if (!Number.isInteger(value) || value < c.min || value > c.max) throw Error('数值超出范围')
  return c.reverse ? c.max + c.min - value : value
}
export function stickDelta(x, y, speed, dt, { dead = 10, curve = 'normal', axis = 'xy' } = {}) {
  if (axis === 'y') x = 0
  if (axis === 'x') y = 0
  const length = Math.hypot(x, y)
  const zero = clamp(dead, 0, 35) / 100
  if (length <= zero) return [0, 0]
  const amount = (Math.min(length, 1) - zero) / (1 - zero)
  const k = ((curve === 'fine' ? amount * amount : amount) * speed * dt) / length
  return [x * k, y === 0 ? 0 : -y * k]
}

// Local bounds define the reversal pivot. Constrain the physical side first,
// then project that intersection back into UI coordinates without recentering.
export function effective(c, limits = {}) {
  const board = limits[c.pin + ':' + c.mode]
  const wireMin = board ? Math.max(c.min, board[0]) : c.min
  const wireMax = board ? Math.min(c.max, board[1]) : c.max
  const conflict = wireMax <= wireMin
  return {
    wireMin,
    wireMax,
    board,
    conflict,
    min: conflict ? c.min : translate(c, c.reverse ? wireMax : wireMin),
    max: conflict ? c.max : translate(c, c.reverse ? wireMin : wireMax),
  }
}
