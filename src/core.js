import { modes, translate, effective } from './signals.js'
import { checkScale } from './sensor.js'
export { modes, clamp, palette, translate, stickDelta } from './signals.js'
export { Session } from './session.js'

export const demos = {
  C3: {
    name: 'ESP32-C3',
    caps: { 0: 'AI', 1: 'IA', 3: 'SPO', 4: 'SPO', 5: 'SPO', 6: 'SPO', 7: 'SPO', 10: 'SPO' },
  },
  S3: {
    name: 'ESP32-S3',
    caps: { 1: 'AI', 2: 'IA', 4: 'SPO', 5: 'SPO', 6: 'SPO', 7: 'SPO', 15: 'SPO', 16: 'SPO' },
  },
  ESP: {
    name: 'ESP32',
    caps: { 32: 'AI', 33: 'IA', 18: 'SPO', 19: 'SPO', 21: 'SPO', 22: 'SPO', 25: 'SPO', 26: 'SPO' },
  },
}
export const templates = {
  arm: {
    name: '三轴机械臂',
    detail: '底座、肩部和肘部联动',
    model: 'arm',
    stick: [0, 1],
    roles: [
      ['底座旋转', 'S', 90],
      ['肩部俯仰', 'S', 108],
      ['肘部弯曲', 'S', 68],
      ['电位器', 'A'],
      ['限位开关', 'I'],
    ],
  },
  head: {
    name: '双轴云台',
    detail: '水平旋转与垂直俯仰',
    model: 'head',
    stick: [0, 1],
    roles: [
      ['水平旋转', 'S', 90],
      ['垂直俯仰', 'S', 100],
      ['补光亮度', 'P', 60],
      ['光敏输入', 'A'],
    ],
  },
  sense: {
    name: '传感云台',
    detail: '只读双 ADC · 两点标定与姿态显示',
    model: 'head',
    sense: true,
    required: 2,
    roles: [
      ['水平角', 'A'],
      ['俯仰角', 'A'],
    ],
  },
  bench: {
    name: 'GPIO 实验台',
    detail: '自定义数字量、PWM 和 ADC',
    model: 'bench',
    flex: true,
    roles: [
      ['调光灯', 'P', 56],
      ['指示灯', 'O', 1],
      ['电位器', 'A'],
      ['开关', 'I'],
    ],
  },
}

// Each DP state covers a subset of up to eight signal roles. A pin is processed
// only once. Prefer full coverage, then unchanged assignments, then lower pins.
// A greedy first fit can leave a PWM-only role stranded on mixed-mode boards.
export function matchPins(roles, caps, required = roles.length, limits = {}) {
  if (!roles.length || roles.length > 8) throw Error('通道数需为 1 到 8')
  const size = 1 << roles.length,
    dp = Array(size).fill(null)
  dp[0] = { score: 0, pins: Array(roles.length).fill(100) }
  const better = (a, b) => {
    if (!b || a.score !== b.score) return !b || a.score > b.score
    for (let j = 0; j < roles.length; j++) {
      if (a.pins[j] !== b.pins[j]) return a.pins[j] < b.pins[j]
    }
    return false
  }
  for (const key of Object.keys(caps)) {
    const n = Number(key)
    for (let mask = size - 1; mask >= 0; mask--) {
      const prev = dp[mask]
      if (!prev) continue
      roles.forEach(({ mode, pin }, i) => {
        const bit = 1 << i
        if (mask & bit || !caps[key].includes(mode)) return
        const bounds = limits[n + ':' + mode]
        if (bounds && Math.max(roles[i].min, bounds[0]) >= Math.min(roles[i].max, bounds[1])) return
        const next = { score: prev.score + 10 + Number(pin === n), pins: prev.pins.slice() }
        next.pins[i] = n
        if (better(next, dp[mask | bit])) dp[mask | bit] = next
      })
    }
  }
  const must = (1 << required) - 1
  let best = null
  for (let mask = 0; mask < size; mask++) {
    if (dp[mask] && (mask & must) === must && better(dp[mask], best)) best = dp[mask]
  }
  if (!best) throw Error('缺少互不冲突的引脚，请检查板端能力或选择 GPIO 实验台')
  return roles.flatMap((role, i) => (best.pins[i] === 100 ? [] : [{ ...role, pin: best.pins[i] }]))
}
function requiredCount(t) {
  return t.flex ? 0 : (t.required ?? t.roles.filter(([, m]) => !modes[m].read).length)
}

export function project(id, caps) {
  if (!Object.hasOwn(templates, id)) throw Error('未知模板')
  const t = templates[id]
  const roles = t.roles.map(([label, mode, start = 0]) => ({
    label,
    mode,
    start,
    min: 0,
    max: modes[mode].max,
    reverse: false,
  }))
  const list = matchPins(roles, caps, requiredCount(t))
  if (!list.length && t.flex && Object.keys(caps).length) {
    const pin = +Object.keys(caps)[0],
      mode = caps[pin][0]
    list.push({
      pin,
      mode,
      label: modes[mode].name,
      min: 0,
      max: modes[mode].max,
      start: 0,
      reverse: false,
    })
  }
  return validate(id, list, caps)
}

// Never infer a safe value from an example's initial pose. All values in this
// plan are UI coordinates. Physical zero is distinct on a reversed channel.
export function groupPlan(channels, bench, limits = {}) {
  const commands = []
  const skipped = []
  channels.forEach((c, i) => {
    const wire = bench ? 0 : 90
    if (bench ? !['P', 'O'].includes(c.mode) : c.mode !== 'S') return
    const bounds = effective(c, limits)
    if (bounds.conflict || wire < bounds.wireMin || wire > bounds.wireMax) {
      skipped.push(i)
      return
    }
    commands.push({ i, value: translate(c, wire), wire })
  })
  return { commands, skipped }
}

export function validate(id, list, caps) {
  const t = templates[id],
    used = new Set()
  if (!Object.hasOwn(templates, id) || !Array.isArray(list) || !list.length || list.length > 8)
    throw Error('通道数需为 1 到 8')
  const required = requiredCount(t)
  if (list.length < required) throw Error('缺少模板必需的通道')
  const remaining = t.roles.slice(required).map(([, m]) => m)
  for (const [i, channel] of list.entries()) {
    if (!channel || typeof channel !== 'object') throw Error('通道配置格式无效')
    const { pin, mode, label, min, max, start, reverse } = channel
    if (
      !Number.isInteger(pin) ||
      pin < 0 ||
      pin > 99 ||
      typeof mode !== 'string' ||
      !Object.hasOwn(modes, mode) ||
      !caps[pin]?.includes(mode)
    )
      throw Error('该引脚不支持所选模式')
    if (used.has(pin)) throw Error('GPIO ' + pin + ' 已被占用')
    if (!t.flex) {
      if (i < required ? t.roles[i][1] !== mode : !remaining.includes(mode))
        throw Error('模板信号不匹配')
      if (i >= required) remaining.splice(remaining.indexOf(mode), 1)
    }
    if (channel.scale !== undefined) {
      if (!t.sense || mode !== 'A') throw Error('此通道不允许角度标定')
      checkScale(channel.scale)
    }
    if (
      typeof mode !== 'string' ||
      mode.length !== 1 ||
      ((modes[mode].read || mode === 'O') && (min !== 0 || max !== modes[mode].max)) ||
      (modes[mode].read && reverse)
    )
      throw Error('信号参数无效')
    if (
      typeof label !== 'string' ||
      !label.trim() ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(label) ||
      label.length > 12 ||
      typeof reverse !== 'boolean'
    )
      throw Error('名称需为 1 到 12 个字符')
    if (
      ![min, max, start].every(Number.isInteger) ||
      min < 0 ||
      max > modes[mode].max ||
      min >= max ||
      start < min ||
      start > max
    )
      throw Error('请检查上下限和初始值')
    used.add(pin)
  }
  return list
}
// A saved project carries no credentials, addresses, readings or runtime authority.
export function decodeProfile(text) {
  if (typeof text !== 'string' || text.length > 8192) throw Error('方案过长')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw Error('请粘贴有效 JSON')
  }
  if (
    !data ||
    data.version !== 1 ||
    typeof data.board !== 'string' ||
    !/^[A-Z0-9_-]{1,9}$/.test(data.board) ||
    typeof data.template !== 'string' ||
    !Object.hasOwn(templates, data.template) ||
    !Array.isArray(data.channels) ||
    data.channels.length > 8
  )
    throw Error('版本、板卡或模板不匹配')
  const cleaned = data.channels.map((c) => {
    if (!c || typeof c !== 'object') throw Error('通道配置格式无效')
    const { pin, mode, label, min, max, start, reverse, scale } = c
    return {
      pin,
      mode,
      label,
      min,
      max,
      start,
      reverse,
      ...(scale === undefined ? {} : { scale }),
    }
  })
  const { board, template } = data
  // Check the shape without assuming the source board is still attached.
  const allowed = Object.fromEntries(
    cleaned.map(({ pin }) => {
      if (!Number.isInteger(pin)) throw Error('引脚编号无效')
      return [pin, 'SPOIA']
    }),
  )
  const channels = validate(template, cleaned, allowed)
  return { version: 1, board, template, channels }
}

export function importProject(text, board, id, caps) {
  const input = decodeProfile(text)
  if (input.board !== board || input.template !== id) throw Error('板卡或模板不匹配')
  return validate(id, input.channels, caps)
}
export function candidates(channels, caps, index, flex) {
  const old = channels[index]
  return Object.keys(caps)
    .map(Number)
    .filter((n) => {
      const other = channels.find((c, j) => c.pin === n && j !== index)
      if (other && (!old || !caps[old.pin].includes(other.mode))) return false
      return flex || caps[n].includes(old.mode)
    })
}
