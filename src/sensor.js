import { clamp, modes, translate, palette } from './signals.js'
import { esc } from './view.js'
import { icon } from './icons.js'

export const fullScale = [0, 65535]
export function checkScale(points) {
  if (
    !Array.isArray(points) ||
    points.length !== 2 ||
    points[0] === points[1] ||
    !points.every((n) => Number.isInteger(n) && n >= 0 && n <= 65535)
  )
    throw Error('请填写两个不同的 ADC 读数，范围 0–65535')
}
export function angle(c, raw) {
  if (raw == null) return null
  const [a, b] = c.scale ?? fullScale
  return Math.round(1800 * clamp((raw - a) / (b - a), 0, 1)) / 10
}
export function poseValues(template, channels, values, actual) {
  if (template.sense)
    return [angle(channels[0], actual[0]) ?? 90, angle(channels[1], actual[1]) ?? 90, 0]
  return channels.map((c, i) => {
    if (modes[c.mode].read) return actual[i] ?? 0
    if (template.flex) return actual[i] == null ? 0 : translate(c, actual[i])
    return translate(c, values[i])
  })
}

export function sensorRow(c, i) {
  return `<div class="ctrl sensor" style="--color:${palette[i]}">
  <div class="line">
    <button class="label" data-act="info:${i}"><i></i><strong>${esc(c.label)}</strong><code>GPIO ${c.pin}</code></button>
    <b id="angle${i}"></b>
  </div><div class="scaleRail"><div id="rail${i}"></div></div>
  <div class="line"><small>ADC · <span id="val${i}"></span></small><button data-act="calibrate:${i}">${icon('tune', 15)}两点标定</button></div>
  </div>`
}
export function calibrationForm(c, i) {
  const [a, b] = c.scale ?? fullScale
  return `<p>${esc(c.label)} · GPIO ${c.pin} · 当前读数 <strong id="sample${i}"></strong></p>
  <form id="calibration">
  ${[a, b]
    .map(
      (
        v,
        n,
      ) => `<label>${n * 180}° 对应 ADC 读数<div class="sampleField"><input name="mark${n}" type="number" min="0" max="65535" step="1" value="${v}" required>
    <button type="button" data-act="mark${n}:${i}">使用当前值</button></div></label>`,
    )
    .join('')}
  <p>按实际传感器行程手动填入或逐点采集。两端可反向，超出标定区间的姿态会限制在 0° 或 180°。原始采样不变。</p>
  <div class="actions"><button type="button" data-act="unscale">恢复全量程</button><button class="primary" type="submit">保存标定</button></div></form>`
}
