import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { clamp, palette } from './signals.js'
import { orbit, projectAxes, placeLabel } from './orbit.js'
import { schematic } from './schematic.js'

const rad = Math.PI / 180
const steel = 0xadbcd0,
  white = 0xf5f8ff,
  dark = 0x1f2b42,
  rubber = 0x0d1728,
  blue = 0x1959ec
function kit(scene) {
  const materials = new Map(),
    geos = new Map()
  function mesh(p, key, make, col, x, y, z) {
    if (!geos.has(key)) geos.set(key, make())
    if (!materials.has(col))
      materials.set(
        col,
        new T.MeshPhongMaterial({
          color: col,
          shininess: col === rubber ? 12 : 44,
          specular: col === rubber ? 0x121212 : 0x495569,
        }),
      )
    const o = new T.Mesh(geos.get(key), materials.get(col))
    o.position.set(x, y, z)
    p.add(o)
    return o
  }
  function group(p, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    p.add(g)
    g.position.set(x, y, z)
    return g
  }
  function box(p, c, x, y, z, w, h, d, r = 0.02) {
    return mesh(
      p,
      'b' + [w, h, d, r],
      () => (r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d)),
      c,
      x,
      y,
      z,
    )
  }
  function cyl(p, c, x, y, z, r, h, top = r, side = false, n = 48) {
    const o = mesh(p, 'c' + [r, h, top, n], () => new T.CylinderGeometry(top, r, h, n), c, x, y, z)
    if (side) o.rotation.x = Math.PI / 2
    return o
  }
  function cable(p, pts, size, c) {
    return mesh(
      p,
      't' + [pts, size],
      () =>
        new T.TubeGeometry(
          new T.CatmullRomCurve3(pts.map((v) => new T.Vector3(...v))),
          28,
          size,
          8,
        ),
      c,
      0,
      0,
      0,
    )
  }
  function plate(p, x, y, z, r) {
    const a = group(p, x, y, z)
    a.scale.setScalar(r)
    cyl(a, dark, 0, 0, 0, 1, 0.88, 1, true)
    for (const sign of [-1, 1]) {
      for (const [depth, r, col] of [
        [0.46, 1, white],
        [0.58, 0.97, white],
        [0.68, 0.85, steel],
        [0.72, 0.77, dark],
        [0.77, 0.64, blue],
        [0.83, 0.47, 0x103bab],
        [0.86, 0.4, blue],
        [0.91, 0.17, steel],
        [0.93, 0.1, dark],
      ]) {
        cyl(a, col, 0, 0, sign * depth, r, 0.125, r, true)
      }
      for (let i = 0; i < 6; i++) {
        const t = (i * Math.PI) / 3
        cyl(
          a,
          rubber,
          0.908 * Math.cos(t),
          0.908 * Math.sin(t),
          sign * 0.66,
          0.046,
          0.08,
          0.046,
          true,
          6,
        )
      }
    }
    return a
  }
  function floor() {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 128
    const ctx = cv.getContext('2d'),
      fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    fade.addColorStop(0, '#0d2048')
    fade.addColorStop(0.45, '#0e2049a8')
    fade.addColorStop(0.8, '#1223502c')
    fade.addColorStop(1, '#13255400')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 128, 128)
    const texture = new T.CanvasTexture(cv)
    const grid = new T.GridHelper(30, 75, 0x809dbc, 0x809dbc)
    grid.material.opacity = 0.19
    grid.material.transparent = true
    grid.material.depthWrite = false
    grid.position.y = -0.03
    scene.add(grid)
    return (x, z, w, h, opacity) => {
      const m = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false }),
      )
      scene.add(m)
      m.rotation.x = -Math.PI / 2
      m.position.set(x, 0.001, z)
    }
  }
  return { mesh, box, group, cyl, cable, plate, shadow: floor() }
}

function turntable(k, root, x) {
  const { cyl, group, shadow } = k,
    b = group(root, x)
  shadow(x, 0.04, 2.6, 2.15, 0.41)
  shadow(x - 0.46, -0.48, 3.4, 2, 0.17)
  for (const [y, r, h, t, c] of [
    [0.065, 0.82, 0.12, 0.82, rubber],
    [0.15, 0.83, 0.08, 0.81, steel],
    [0.215, 0.81, 0.07, 0.8, white],
    [0.286, 0.777, 0.08, 0.72, dark],
    [0.359, 0.72, 0.075, 0.72, blue],
    [0.42, 0.72, 0.05, 0.7, rubber],
    [0.52, 0.71, 0.16, 0.59, white],
    [0.61, 0.59, 0.04, 0.57, steel],
  ]) {
    cyl(b, c, 0, y, 0, r, h, t, false, 80)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    cyl(b, dark, 0.755 * Math.cos(a), 0.254, 0.755 * Math.sin(a), 0.031, 0.023, 0.031, false, 6)
  }
  const top = group(b, 0, 0.63, 0)
  cyl(top, dark, 0, 0.022, 0, 0.54, 0.04)
  return top
}
function arm(k, root) {
  const { group, box, cyl, plate, cable, shadow } = k
  const base = turntable(k, root, -0.46)
  shadow(0.84, 0.12, 2, 1.5, 0.15)
  for (const z of [-0.28, 0.28]) box(base, white, 0, 0.205, z, 0.75, 0.48, 0.19, 0.09)
  plate(base, 0, 0.4, 0, 0.426)
  const shoulder = group(base, 0, 0.4)
  function link(p, len, w) {
    box(p, dark, 0, len / 2, 0, w * 0.93, len - 0.2, 0.44, 0.1)
    box(p, white, 0, len / 2, 0, w, len - 0.28, 0.5, 0.13)
    for (const side of [-1, 1]) {
      box(p, steel, 0.016, len * 0.5, side * 0.246, w * 0.5, len - 0.56, 0.028, 0.014)
      box(p, white, 0.016, len * 0.5, side * 0.26, w * 0.47, len - 0.58, 0.026, 0.013)
      box(p, blue, -w * 0.24, len * 0.5, side * 0.27, 0.04, len - 0.57, 0.033, 0.013)
      for (let i = -1; i < 2; i++)
        box(
          p,
          dark,
          w * 0.045,
          len * 0.39 + i * 0.082,
          side * 0.276,
          w * 0.222,
          0.035,
          0.012,
          0.006,
        ).rotation.z = -0.24
    }
    box(p, blue, 0, len - 0.38, 0, w + 0.035, 0.092, 0.545, 0.034)
    cable(
      p,
      [
        [-0.17, 0.11, -0.14],
        [-w * 0.78, 0.33, -0.13],
        [-w * 0.74, len - 0.38, -0.13],
        [-0.14, len - 0.06, -0.14],
      ],
      0.051,
      rubber,
    )
  }
  link(shoulder, 1.58, 0.61)
  plate(shoulder, 0, 1.58, 0, 0.374)
  const elbow = group(shoulder, 0, 1.58)
  link(elbow, 1.79, 0.494)
  plate(elbow, 0, 1.79, 0, 0.291)
  const wrist = group(elbow, 0, 1.79)
  wrist.rotation.z = -0.54
  cyl(wrist, dark, 0, 0.29, 0, 0.203, 0.34)
  cyl(wrist, blue, 0, 0.355, 0, 0.215, 0.09)
  cyl(wrist, steel, 0, 0.45, 0, 0.23, 0.1)
  box(wrist, dark, 0, 0.552, 0, 0.64, 0.152, 0.365, 0.04)
  for (const s of [-1, 1]) {
    const jaw = group(wrist, s * 0.22, 0.574)
    cyl(jaw, steel, 0, 0, 0, 0.07, 0.39, 0.07, true)
    cyl(jaw, rubber, 0, 0, 0, 0.035, 0.4, 0.035, true, 6)
    box(jaw, steel, s * 0.05, 0.142, 0, 0.113, 0.34, 0.2, 0.024).rotation.z = -s * 0.35
    box(jaw, dark, s * 0.076, 0.416, 0, 0.11, 0.354, 0.194, 0.018).rotation.z = s * 0.18
    box(jaw, rubber, 0, 0.553, 0, 0.12, 0.177, 0.183, 0.012)
    for (let i = 0; i < 3; i++)
      box(jaw, steel, s * 0.04, 0.49 + i * 0.046, 0.093, 0.079, 0.019, 0.01, 0.003)
  }
  return {
    points: [group(base, 0.22, -0.27, 0.65), group(shoulder, 0, 0, 0.41), group(elbow, 0, 0, 0.36)],
    pose: ([pan, tilt, bend]) => {
      base.rotation.y = (pan - 90) * rad
      shoulder.rotation.z = (28 + (tilt - 108) * 0.45) * rad
      elbow.rotation.z = (-127 + (bend - 68) * 0.46) * rad
    },
    center: [-0.26, 1.64, 0],
    height: 4.19,
  }
}
function head(k, root, list) {
  const { box, group, cyl, plate } = k,
    base = turntable(k, root, 0)
  for (const s of [-1, 1]) {
    box(base, white, 0, 0.62, 0.69 * s, 0.38, 1.28, 0.18, 0.09)
    plate(base, 0, 1.21, 0.706 * s, 0.266)
  }
  box(base, dark, 0, 0.07, 0, 0.55, 0.18, 1.56, 0.084)
  const camera = group(base, 0, 1.21)
  box(camera, white, 0, 0, 0, 1.42, 1.11, 1.18, 0.23)
  const lens = group(camera, 0.67, 0)
  lens.rotation.y = Math.PI / 2
  for (const [depth, r, c] of [
    [0.01, 0.5, dark],
    [0.13, 0.421, blue],
    [0.21, 0.4, rubber],
    [0.32, 0.345, dark],
    [0.36, 0.294, steel],
    [0.37, 0.27, rubber],
    [0.4, 0.172, 0x0a265c],
    [0.41, 0.104, blue],
  ])
    cyl(lens, c, 0, 0, depth, r, 0.135, r, true)
  cyl(lens, white, -0.061, 0.058, 0.48, 0.053, 0.01, 0.053, true)
  const light = box(camera, white, 0.24, 0.567, 0, 0.44, 0.077, 0.74, 0.03)
  light.material = light.material.clone()
  return {
    points: [group(base, 0, -0.25, 0.71), group(base, 0, 1.21, 0.98), light],
    pose: ([pan, tilt, power]) => {
      base.rotation.y = (pan - 120) * rad
      camera.rotation.z = (tilt - 90) * rad * (list[0].mode === 'A' ? 1 : 0.75)
      light.material.emissive.setRGB(power / 135, power / 150, 0)
    },
    center: [0, 1.24, 0],
    height: 3.6,
  }
}
function bench(k, root, list) {
  const { box, cyl, group, shadow } = k
  box(root, dark, 0, 0.16, 0, 3.8, 0.3, 2.35, 0.13)
  box(root, 0x194595, 0, 0.34, 0, 3.68, 0.11, 2.24, 0.04)
  shadow(0, 0, 6, 4, 0.54)
  for (const s of [-1, 1])
    for (const x of [-1, 1])
      cyl(root, steel, x * 1.62, 0.42, s * 0.9, 0.078, 0.074, 0.078, false, 6)
  const points = list.map((c, i) => {
    const columns = Math.ceil(list.length / (list.length > 4 ? 2 : 1)),
      n = i < columns ? columns : list.length - columns,
      p = group(
        root,
        ((i % columns) - (n - 1) / 2) * 0.818,
        0.43,
        list.length > 4 ? (i >= columns ? 0.48 : -0.48) : 0,
      )
    box(p, rubber, 0, 0.06, 0, 0.66, 0.152, 0.72, 0.053)
    for (let j = 0; j < 5; j++)
      box(p, 0xffcc76, j * 0.112 - 0.22, 0.023, 0.394, 0.042, 0.042, 0.15, 0.008)
    cyl(p, steel, 0, 0.174, 0, 0.283, 0.116)
    const lamp = cyl(p, palette[i], 0, 0.33, 0, 0.23, 0.26, 0.207)
    lamp.material = lamp.material.clone()
    return lamp
  })
  return {
    points,
    pose: (values) =>
      points.forEach((p, i) => {
        const v = (values[i] || 0) / list[i].max
        p.scale.y = 0.55 + v * 1.2
        p.material.color.set(palette[i]).multiplyScalar(0.14 + v * 0.85)
      }),
    center: [0, 0.57, 0],
    height: 3.27,
  }
}
const models = { arm, head, bench }
// Static devices draw only when the view or pose changes. Bound the retained
// color buffer even in full-screen mode on high-density tablets.
const MAX_PIXELS = 2048 * 1024
let renderer
export function mountScene(el, id, channels, initial, select) {
  // A context can also be lost while its canvas is detached on another tab.
  if (renderer?.getContext().isContextLost()) {
    renderer.dispose()
    renderer = null
  }
  if (!renderer) {
    try {
      const element = document.createElement('canvas')
      const context = element.getContext('webgl2', {
        alpha: true,
        antialias: true,
        // Some Android WebViews otherwise discard a still frame, leaving
        // only the DOM labels visible until another draw (or indefinitely).
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      })
      if (!context) return schematic(el, id, channels, initial)
      renderer = new T.WebGLRenderer({ canvas: element, context, alpha: true })
    } catch {
      return schematic(el, id, channels, initial)
    }
  }
  const canvas = renderer.domElement
  el.replaceChildren(canvas)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-3, 3, 2, -2, 0.01, 80)
  const lights = [
    [0xffffff, 2.04, 4, 7, 3],
    [0xe1ebff, 1.21, -4, 3, 2],
    [0xffffff, 1.55, 1, 4, -6],
  ]
  scene.add(new T.HemisphereLight(0xf7fbff, 0xa1acc7, 1.69))
  for (const [color, power, x, y, z] of lights) {
    const l = new T.DirectionalLight(color, power)
    l.position.set(x, y, z)
    scene.add(l)
  }
  const body = new T.Group()
  scene.add(body)
  const model = models[id](kit(scene), body, channels)
  const bounds = new T.Box3(),
    part = new T.Box3(),
    view = new T.Matrix4()
  const meshes = []
  body.traverse((obj) => {
    if (!obj.geometry) return
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox()
    meshes.push(obj)
  })
  let frame,
    values = initial,
    dead = false
  const target = new T.Vector3(...model.center)
  const controls = orbit(canvas, id, schedule)
  let axis = el.parentElement.querySelector('.axis')
  const labels = model.points.slice(0, channels.length).map((_, i) => {
    const b = document.createElement('button')
    b.className = 'tag'
    b.style.setProperty('--color', palette[i])
    b.innerHTML = '<i></i>GPIO ' + channels[i].pin
    b.setAttribute('aria-label', channels[i].label + ' · GPIO ' + channels[i].pin)
    b.onclick = () => select(i)
    el.append(b)
    return b
  })
  function render() {
    frame = 0
    const w = el.clientWidth,
      h = el.clientHeight
    if (!w || !h || dead) return
    const { az, alt, zoom } = controls.view
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h)))
    if (
      renderer.getPixelRatio() !== dpr ||
      canvas.width !== Math.floor(w * dpr) ||
      canvas.height !== Math.floor(h * dpr)
    )
      renderer.setDrawingBufferSize(w, h, dpr)
    camera.position
      .set(Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt))
      .multiplyScalar(10)
      .add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    projectAxes(axis, camera.matrixWorldInverse.elements)
    model.pose(values)
    // Project the moving parts, excluding the infinite floor and shadows.
    body.updateMatrixWorld(true)
    bounds.makeEmpty()
    for (const obj of meshes) {
      view.multiplyMatrices(camera.matrixWorldInverse, obj.matrixWorld)
      bounds.union(part.copy(obj.geometry.boundingBox).applyMatrix4(view))
    }
    const top = 60 / h,
      bottom = 16 / h,
      margin = 21 / w
    const size = Math.max(
      model.height,
      (bounds.max.y - bounds.min.y) / (1 - top - bottom),
      ((bounds.max.x - bounds.min.x) * h) / w / (1 - 2 * margin),
    )
    const cx = clamp(
      0,
      bounds.max.x - ((0.5 - margin) * size * w) / h,
      bounds.min.x + ((0.5 - margin) * size * w) / h,
    )
    const cy = clamp(0, bounds.max.y - (0.5 - top) * size, bounds.min.y + (0.5 - bottom) * size)
    camera.top = cy + size / 2 / zoom
    camera.bottom = cy - size / 2 / zoom
    camera.left = cx - (size * w) / h / 2 / zoom
    camera.right = cx + (size * w) / h / 2 / zoom
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    const used = []
    const anchors = labels.map((b, i) => {
      const pt = model.points[i].getWorldPosition(new T.Vector3()).project(camera)
      const x = ((pt.x + 1) * w) / 2,
        y = ((1 - pt.y) * h) / 2
      return { b, i, x, y }
    })
    // Layout the bench labels in two rows sorted by projected position.
    if (id === 'bench') {
      anchors.sort((a, b) => a.y - b.y)
      const split = Math.ceil(anchors.length / 2)
      for (const [index, row] of [anchors.slice(0, split), anchors.slice(split)].entries()) {
        row
          .sort((a, b) => a.x - b.x)
          .forEach((anchor, i) => {
            anchor.bx = (w * (i + 0.5)) / row.length
            anchor.by = index ? h - 69 : 75
          })
      }
    }
    anchors.forEach(({ b, i, x, y, bx, by }) => {
      if (id !== 'bench') ({ bx, by } = placeLabel(id, i, x, y, w, h, used))
      b.style.left = bx + 'px'
      b.style.top = by + 'px'
      const line = b.firstChild
      line.style.width = Math.hypot(x - bx, y - by) + 'px'
      line.style.transform = 'rotate(' + Math.atan2(y - by, x - bx) + 'rad)'
      b.hidden = x < 0 || y < 0 || x > w || y > h || controls.moving
    })
  }
  function schedule() {
    if (!frame && !dead) frame = requestAnimationFrame(render)
  }
  const ob = new ResizeObserver(schedule)
  ob.observe(el)
  schedule()
  let fallback
  function onLost() {
    if (dead) return
    release()
    renderer.dispose()
    renderer = null
    fallback = schematic(el, id, channels, values)
  }
  canvas.addEventListener('webglcontextlost', onLost)
  function release() {
    dead = true
    canvas.removeEventListener('webglcontextlost', onLost)
    controls.destroy()
    ob.disconnect()
    cancelAnimationFrame(frame)
    const assets = new Set()
    scene.traverse((m) => {
      if (m.geometry) assets.add(m.geometry)
      if (m.material) assets.add(m.material)
      if (m.material?.map) assets.add(m.material.map)
    })
    assets.forEach((item) => item.dispose())
    renderer.renderLists.dispose()
  }
  return {
    channels,
    attach(next) {
      if (fallback) return fallback.attach(next)
      controls.cancel()
      ob.disconnect()
      el = next
      el.replaceChildren(canvas, ...labels)
      axis = el.parentElement.querySelector('.axis')
      ob.observe(el)
      schedule()
    },
    reset: controls.reset,
    update(next) {
      if (fallback) return fallback.update(next)
      if (values.every((v, i) => v === next[i])) return
      values = next
      schedule()
    },
    destroy() {
      if (fallback) fallback.destroy()
      else release()
    },
  }
}
