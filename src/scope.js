import { spans } from './trace.js'
import { modes, palette } from './signals.js'
import { icon } from './icons.js'
import { esc } from './view.js'

const $ = (s) => document.querySelector(s)
const pad = 42
const pauseLabel = (trace) =>
  trace.ended ? '已断开' : trace.frozen ? icon('play', 16) + '继续' : icon('pause', 16) + '暂停'
const format = (c, v) =>
  v == null ? '—' : 'IO'.includes(c.mode) ? (v ? '高' : '低') : v + modes[c.mode].unit
export function scope(trace) {
  const { channels, primary, compare, span, sim, ended } = trace
  const c = channels[primary]
  const back = compare != null ? channels[compare] : null
  return `<div class="pageTop"><h1>信号监视</h1><div class="tools"><button data-act="csv">${icon('export', 17)}CSV</button><button data-act="pause" ${ended ? 'disabled' : ''}>${pauseLabel(trace)}</button></div></div>
  <article class="scope" style="--color:${palette[primary]}">
    <div class="line"><strong><i></i>${esc(c.label)}</strong><code>GPIO ${c.pin}</code></div>
    <div class="line meters"><div class="digits" id="meter"></div>
    ${back ? `<div class="second" style="--color:${palette[compare]}"><small><i></i>${esc(back.label)}</small><b id="second"></b></div>` : ''}</div>
    <small>${modes[c.mode].protocol} · ${sim ? '模拟信号' : modes[c.mode].read ? '输入采样' : '板端设定值'}${back ? ' · 各自量程 %' : ''}</small>
    <canvas id="trace" tabindex="0" role="slider" aria-label="波形时间游标" aria-valuemin="0" aria-valuemax="100"></canvas>
    <div class="line timebar"><div class="segment">${spans.map((s) => `<button data-act="span:${s}" class="${s === span ? 'on' : ''}">${s} s</button>`).join('')}</div><small id="position"></small></div>
    <div class="stats">${['事件数', '最小值', '平均值', '最大值'].map((n, i) => `<div><small>${n}</small><b id="stat${i}"></b></div>`).join('')}</div></article>
  <h3>通道 <small>点击选择主通道</small></h3><article class="list">${channels
    .map(
      (x, i) => `<div class="series" style="--color:${palette[i]}">
    <button class="choice" data-act="signal:${i}" aria-pressed="${primary === i}"><i></i><div>${esc(x.label)}<small>GPIO ${x.pin} · ${modes[x.mode].read ? '输入' : '输出'}</small></div><b id="reading${i}"></b></button>
    ${primary === i ? '<span class="channelFlag">主通道</span>' : `<button class="channelFlag" data-act="compare:${i}" aria-label="对照${esc(x.label)}" aria-pressed="${compare === i}">${compare === i ? '取消' : '对照'}</button>`}
    </div>`,
    )
    .join('')}</article>
  <p>${ended ? '已断开，当前显示冻结的历史记录。' : ''}拖动曲线可冻结读数并定位时间，采集仍会继续。统计只计算时窗内主通道的有效采样或设定事件。输出按映射后的板端值绘制，保持段不重复计数。</p>
  <p>CSV 包含所选时窗内所有通道的事件，时间从窗口左侧起算。</p>`
}
export function bindScope(trace) {
  const canvas = $('#trace')
  const move = (fraction) => {
    trace.move(fraction)
    $('[data-act="pause"]').innerHTML = pauseLabel(trace)
    plot(trace)
  }
  const drag = (e) => {
    const rect = canvas.getBoundingClientRect()
    move((e.clientX - rect.left - pad) / (rect.width - pad - 4))
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    drag(e)
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) drag(e)
  }
  canvas.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault()
      move(
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? 1
            : (trace.cursor ?? 1) + (e.key === 'ArrowLeft' ? -0.01 : 0.01),
      )
    }
  }
}
export function plot(trace) {
  const canvas = $('#trace')
  const frame = trace.window()
  const { primary, compare, channels, span, cursor } = trace
  const c = channels[primary],
    both = compare != null
  const { start, end, time } = frame
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const show = (i) => format(channels[i], trace.reading(i, frame))
  $('#meter').textContent = show(primary)
  if (both) $('#second').textContent = show(compare)
  channels.forEach((c, i) => ($('#reading' + i).textContent = show(i)))
  trace.stats(frame).forEach((v, i) => ($('#stat' + i).textContent = v))
  const position =
    cursor === null
      ? trace.ended
        ? '历史记录'
        : trace.frozen
          ? '已冻结'
          : '拖动查看'
      : ((time - end) / 1000).toFixed(2) + ' s'
  $('#position').textContent = position
  canvas.setAttribute('aria-valuenow', Math.round((cursor ?? 1) * 100))
  canvas.setAttribute('aria-valuetext', position + ' ' + show(primary))
  if (!w || !h) return
  const ctx = canvas.getContext('2d')
  const dpr = Math.min(devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const style = getComputedStyle(document.body)
  ctx.fillStyle = style.getPropertyValue('--muted')
  ctx.strokeStyle = style.getPropertyValue('--rail')
  ctx.font = '10px monospace'
  ctx.textAlign = 'right'
  ctx.lineWidth = 1
  const len = w - pad - 4
  const x = (t) => pad + len * ((t - start) / (end - start))
  for (let i = 0; i <= 4; i++) {
    const y = 10 + ((h - 34) * i) / 4
    ctx.beginPath()
    ctx.moveTo(pad, y)
    ctx.lineTo(w - 4, y)
    ctx.stroke()
    if (both || c.max > 1 || !(i % 4))
      ctx.fillText(
        both ? 100 - i * 25 + '%' : Math.round(c.max - ((c.max - c.min) * i) / 4),
        pad - 8,
        y + 3,
      )
  }
  const steps = w < 255 ? 4 : 5
  for (let i = 0; i <= steps; i++) {
    const xx = pad + (len * i) / steps
    ctx.beginPath()
    ctx.moveTo(xx, 10)
    ctx.lineTo(xx, h - 24)
    ctx.stroke()
    ctx.fillText(+((i / steps - 1) * span).toFixed(1) + 's', xx, h - 6)
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(pad - 1, 5, len + 5, h - 25)
  ctx.clip()
  for (const i of both ? [compare, primary] : [primary]) {
    const { min, max, mode } = channels[i]
    const y = (v) => 10 + ((max - v) / (max - min)) * (h - 34)
    const gap = trace.gap(i)
    const analog = mode === 'A'
    const data = frame.data[i]
    ctx.beginPath()
    ctx.strokeStyle = palette[i]
    ctx.lineWidth = i === primary ? 2.2 : 1.8
    ctx.setLineDash(i === primary ? [] : [5, 3])
    ctx.lineJoin = 'round'
    let prev = null
    for (const point of data) {
      if (point.t > end) break
      if (prev && !analog) ctx.lineTo(x(Math.min(prev.t + gap, point.t)), y(prev.wire))
      if (point.wire === null) {
        prev = null
        continue
      }
      if (prev && point.t - prev.t <= gap) ctx.lineTo(x(point.t), y(point.wire))
      else ctx.moveTo(x(point.t), y(point.wire))
      prev = point
    }
    if (prev && !analog) ctx.lineTo(x(Math.min(end, prev.t + gap)), y(prev.wire))
    ctx.stroke()
    ctx.fillStyle = palette[i]
    // Mark each isolated sample, including one-shot readings at the right edge.
    for (let j = 0; j < data.length; j++) {
      const p = data[j]
      if (p.t < start || p.t > end || p.wire === null) continue
      if (mode === 'A' && data[j + 1]?.wire != null && data[j + 1].t - p.t <= gap) continue
      ctx.beginPath()
      ctx.arc(x(p.t), y(p.wire), 2, 0, Math.PI * 2)
      ctx.fill()
    }
    if (cursor != null && trace.reading(i, frame) != null) {
      const last = data.findLast
        ? data.findLast((p) => p.t <= time)
        : [...data].reverse().find((p) => p.t <= time)
      ctx.beginPath()
      ctx.arc(x(last.t), y(last.wire), 4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (cursor !== null) {
    ctx.setLineDash([3, 4])
    ctx.lineWidth = 1
    ctx.strokeStyle = style.getPropertyValue('--ink')
    ctx.beginPath()
    ctx.moveTo(x(time), 5)
    ctx.lineTo(x(time), h - 24)
    ctx.stroke()
  }
  ctx.restore()
}
