import { clamp } from './signals.js'

// Store a view per rig only in this page. A camera gesture never writes GPIO.
const views = new Map()
export function orbit(canvas, id, request) {
  const initial = () => ({
    az: id === 'bench' ? 0.27 : 0.51,
    alt: id === 'bench' ? 0.69 : 0.34,
    zoom: 1,
  })
  let view = views.get(id) || initial()
  const fingers = new Map()
  let start
  const distance = () => {
    const [a, b] = fingers.values()
    return Math.max(8, Math.hypot(b.x - a.x, b.y - a.y))
  }
  const anchor = () => {
    const [first] = fingers.values()
    start = { ...view, ...first, length: fingers.size === 2 ? distance() : 1 }
  }
  const change = (next) => {
    const { az, alt, zoom } = { ...view, ...next }
    view = { az, alt: clamp(alt, 0.07, 1.42), zoom: clamp(zoom, 0.65, 2.2) }
    views.set(id, view)
    request()
  }
  const reset = () => {
    fingers.clear()
    change(initial())
  }
  const cancel = () => {
    if (fingers.size) {
      fingers.clear()
      request()
    }
  }
  const handlers = {
    pointerdown(e) {
      if (e.button !== 0 || fingers.size >= 2) return
      canvas.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      anchor()
      request()
    },
    pointermove(e) {
      if (!fingers.has(e.pointerId)) return
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (fingers.size === 2) change({ zoom: (start.zoom * distance()) / start.length })
      else
        change({
          az: start.az - (e.clientX - start.x) * 0.012,
          alt: start.alt + (e.clientY - start.y) * 0.008,
        })
    },
    wheel(e) {
      e.preventDefault()
      change({ zoom: view.zoom * Math.exp(-e.deltaY * 0.001) })
      anchor()
    },
    keydown(e) {
      const update = {
        ArrowLeft: { az: view.az - 0.12 },
        ArrowRight: { az: view.az + 0.12 },
        ArrowUp: { alt: view.alt + 0.1 },
        ArrowDown: { alt: view.alt - 0.1 },
        '+': { zoom: view.zoom * 1.12 },
        '=': { zoom: view.zoom * 1.12 },
        '-': { zoom: view.zoom / 1.12 },
        Home: initial(),
      }
      if (Object.hasOwn(update, e.key)) {
        e.preventDefault()
        change(update[e.key])
      }
    },
    dblclick: reset,
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    handlers[event] = (e) => {
      if (!fingers.delete(e.pointerId)) return
      anchor()
      request()
    }
  }
  canvas.tabIndex = 0
  canvas.setAttribute(
    'aria-label',
    '三维视图。拖动旋转，双指缩放。键盘方向键旋转，加减键缩放，Home 复位。',
  )
  for (const [name, fn] of Object.entries(handlers))
    canvas.addEventListener(name, fn, { passive: false })
  window.addEventListener('blur', cancel)
  return {
    reset,
    cancel,
    get view() {
      return view
    },
    get moving() {
      return fingers.size > 0
    },
    destroy() {
      for (const [name, fn] of Object.entries(handlers)) canvas.removeEventListener(name, fn)
      window.removeEventListener('blur', cancel)
    },
  }
}

export function axes() {
  return `<svg aria-hidden="true" width="50" height="50" viewBox="0 0 50 50">${['#f26b55', '#3875f5', '#1ab996'].map((c, i) => `<g fill="${c}"><line x1="25" y1="25" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><text text-anchor="middle">${'XYZ'[i]}</text></g>`).join('')}<circle cx="25" cy="25" r="3" fill="currentColor"/></svg>`
}
export function projectAxes(axis, e) {
  if (!axis) return
  axis.querySelectorAll('g').forEach((g, i) => {
    const dx = e[i * 4],
      dy = -e[i * 4 + 1]
    const [line, text] = g.children
    line.setAttribute('x2', 25 + dx * 15)
    line.setAttribute('y2', 25 + dy * 15)
    text.setAttribute('x', 25 + dx * 20)
    text.setAttribute('y', 28 + dy * 20)
    text.style.opacity = Math.hypot(dx, dy) < 0.28 ? '0' : '1'
  })
}

// Fit callouts around the header, axes, reset button and other pin labels.
// Measure in CSS pixels so the same clearances work across pixel densities.
export function placeLabel(id, i, x, y, w, h, used) {
  const width = clamp(w * (i === 0 ? 0.25 : 0.215), 49, 98)
  const sign = i === 0 ? 1 : i === 1 || id === 'arm' ? -1 : 1
  const targetX = x + sign * width,
    targetY = y + [-4, -11, 6][i]
  let best = null
  for (const xx of [targetX, x - sign * width, 37, w - 37, w / 2]) {
    const bx = clamp(xx, 37, w - 37)
    const bottom = bx < 88 || bx > w - 88 ? h - 64 : h - 18
    for (const yy of [targetY, 69, bottom, ...used.flatMap(([, v]) => [v - 31, v + 31])]) {
      const by = clamp(yy, 69, Math.max(69, bottom))
      const overlap = used.some(([u, v]) => Math.abs(u - bx) < 72 && Math.abs(v - by) < 29)
      const score =
        (overlap ? 10000 : 0) +
        (Math.hypot(bx - x, by - y) < 45 ? 300 : 0) +
        Math.hypot(bx - targetX, by - targetY)
      if (!best || score < best.score) best = { bx, by, score }
    }
  }
  used.push([best.bx, best.by])
  return best
}
