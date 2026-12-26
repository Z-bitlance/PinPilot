import { modes, translate, clamp } from './signals.js'

export const spans = [2, 10, 30]
const retention = spans.at(-1) * 1000
const limit = 1500
const units = { S: 'degree', P: 'percent', O: 'level', I: 'level', A: 'u16' }

// Only events enter this buffer. Drawing a held setpoint does not add a sample.
export class Trace {
  constructor(channels, sim, now = () => performance.now()) {
    this.now = now
    this.channels = channels
    this.sim = sim
    this.series = channels.map(() => [])
    this.primary = Math.max(
      0,
      channels.findIndex((c) => c.mode === 'A'),
    )
    this.compare = null
    this.span = 10
    this.maxGap = sim ? 380 : Math.max(500, channels.filter((c) => modes[c.mode].read).length * 320)
    this.cursor = null
  }
  record(i, value, time = this.now()) {
    const c = this.channels[i],
      data = this.series[i]
    const last = data.at(-1)
    if (!Number.isFinite(time) || (last && time < last.t)) throw Error('时间次序错误')
    if (value === null && last?.value == null) return
    const source = value === null ? 'end' : this.sim ? 'sim' : modes[c.mode].read ? 'read' : 'ack'
    data.push({ t: time, value, wire: value === null ? null : translate(c, value), source })
    // Retain a predecessor for drawing a held output across the left edge.
    while (data.length > limit || (data.length > 1 && data[1].t < time - retention)) data.shift()
  }
  end(disconnect = false) {
    const t = this.now()
    this.channels.forEach((c, i) => {
      if (disconnect || !modes[c.mode].read) this.record(i, null, t)
    })
    if (disconnect) {
      if (!this.frozen) this.pause()
      this.ended = true
    }
  }
  pause() {
    if (this.ended) return
    this.cursor = null
    this.frozen = this.frozen ? null : { time: this.now(), data: this.series.map((a) => a.slice()) }
  }
  select(i) {
    if (this.compare === i) this.compare = this.primary
    this.primary = i
  }
  move(fraction) {
    if (!this.frozen) this.pause()
    this.cursor = clamp(fraction, 0, 1)
  }
  window() {
    const end = this.frozen?.time ?? this.now()
    const start = end - this.span * 1000
    const time = this.cursor === null ? end : start + this.cursor * this.span * 1000
    return { start, end, time, data: this.frozen?.data || this.series }
  }
  gap(i) {
    return modes[this.channels[i].mode].read ? this.maxGap : Infinity
  }
  stale(i) {
    const last = this.series[i].at(-1)
    return last?.wire == null || this.now() - last.t > this.gap(i)
  }
  reading(i, { data, time }) {
    const points = data[i]
    for (let p = points.length - 1; p >= 0; p--) {
      const point = points[p]
      if (point.t <= time) return time - point.t > this.gap(i) ? null : point.wire
    }
    return null
  }
  stats({ data, start, end }) {
    let count = 0,
      total = 0,
      min = Infinity,
      max = -Infinity
    for (const { t, wire } of data[this.primary]) {
      if (wire === null || t < start || t > end) continue
      count++
      total += wire
      min = Math.min(min, wire)
      max = Math.max(max, wire)
    }
    return [count, count ? min : '—', count ? +(total / count).toFixed(2) : '—', count ? max : '—']
  }
  csv() {
    const { start, end, data } = this.window()
    const rows = []
    data.forEach((series, i) => {
      const { mode, pin } = this.channels[i]
      for (const { t, value, wire, source } of series) {
        if (t < start || t > end) continue
        rows.push([+(t - start).toFixed(3), pin, mode, source, value, wire, units[mode]])
      }
    })
    if (!rows.length) throw Error('当前时窗内没有事件')
    rows.sort((a, b) => a[0] - b[0])
    // No user labels, board IDs, network addresses or credentials in the CSV.
    return (
      'elapsed_ms,gpio,mode,source,logical,wire,unit\r\n' +
      rows.map((r) => r.join(',')).join('\r\n') +
      '\r\n'
    )
  }
}
