import { icon } from './icons.js'
import { esc } from './view.js'

const labels = { xy: '双轴', x: '仅 X', y: '仅 Y' }
const curves = { normal: '线性', fine: '精细' }

export function settings(data) {
  const between = (x, a, b) => Number.isInteger(x) && x >= a && x <= b
  return {
    speed: between(data?.speed, 10, 90) ? data.speed : 36,
    dead: between(data?.dead, 0, 35) ? data.dead : 10,
    axis: typeof data?.axis === 'string' && Object.hasOwn(labels, data.axis) ? data.axis : 'xy',
    curve:
      typeof data?.curve === 'string' && Object.hasOwn(curves, data.curve) ? data.curve : 'normal',
  }
}
export function tuningButton(opts) {
  return `<button data-act="tuneStick" aria-label="调整摇杆手感">${icon('tune', 14)}${labels[opts.axis]} · ${curves[opts.curve]}</button>`
}
export function tuningForm(opts, x, y) {
  const select = (values, current) =>
    Object.entries(values)
      .map(
        ([key, label]) =>
          `<option value="${key}" ${current === key ? 'selected' : ''}>${label}</option>`,
      )
      .join('')
  return `<form id="tuning">
    <div class="curveRow"><svg viewBox="0 0 136 96" aria-hidden="true"><path d="M6 4v84h124M6 46h124M68 4v84" stroke="var(--rail)" fill="none"/><path d="M6 88L130 4" stroke="var(--muted)" stroke-dasharray="4 4" fill="none"/><path id="response" stroke="var(--blue)" fill="none" stroke-width="3" stroke-linecap="round"/></svg>
    <div><strong>速度响应</strong><small>横轴为偏移量，纵轴为速度。精细模式降低中心附近的灵敏度。</small></div></div>
    <div class="pair"><label>可动轴<select name="axis">${select(labels, opts.axis)}</select></label>
    <label>响应<select name="curve">${select(curves, opts.curve)}</select></label></div>
    <p>X · ${esc(x.label)}　Y · ${esc(y.label)}</p>
    <label>中心死区 <b id="deadLabel"></b><input name="dead" type="range" min="0" max="35" value="${opts.dead}"></label>
    <label>最大速度 <b id="rateLabel"></b><input name="speed" type="range" min="10" max="90" value="${opts.speed}"></label>
    <p>单轴模式锁住另一轴的目标值。松手后摇杆回中，输出保持最后的设定。</p>
    <div class="actions"><button type="button" data-act="resetStick">恢复默认</button><button class="primary" type="submit">应用手感</button></div></form>`
}
export function readTuning(f) {
  const e = f.elements
  return settings({
    axis: e.axis.value,
    curve: e.curve.value,
    dead: e.dead.valueAsNumber,
    speed: e.speed.valueAsNumber,
  })
}
export function previewTuning(f) {
  const opts = readTuning(f)
  f.querySelector('#deadLabel').textContent = opts.dead + '%'
  f.querySelector('#rateLabel').textContent = opts.speed + '°/s'
  const start = 6 + opts.dead * 1.24
  f.querySelector('#response').setAttribute(
    'd',
    'M6 88H' + start + (opts.curve === 'fine' ? ' Q' + (start + 130) / 2 + ' 88 ' : ' L') + '130 4',
  )
}
