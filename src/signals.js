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
export function stickDelta(x, y, speed, dt) {
  const length = Math.hypot(x, y)
  if (length < 0.1) return [0, 0]
  const k = (((Math.min(length, 1) - 0.1) / 0.9) * speed * dt) / length
  return [x * k, -y * k]
}
