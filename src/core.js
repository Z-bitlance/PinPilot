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

export function project(id, caps) {
  const list = []
  for (const [label, mode, start = 0] of templates[id].roles) {
    const key = Object.keys(caps).find(
      (p) => caps[p].includes(mode) && !list.some((x) => x.pin === +p),
    )
    if (key === undefined) {
      if (modes[mode].read || templates[id].flex) continue
      throw Error('可用引脚不足，请选择 GPIO 实验台')
    }
    list.push({ label, mode, pin: +key, start, min: 0, max: modes[mode].max, reverse: false })
  }
  if (!list.length && templates[id].flex) {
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
export function validate(id, list, caps) {
  const t = templates[id],
    used = new Set()
  if (!t || !Array.isArray(list) || !list.length || list.length > 8)
    throw Error('通道数需为 1 到 8')
  if (!t.flex && list.length < t.roles.filter(([, m]) => !modes[m].read).length)
    throw Error('缺少关节')
  list.forEach(({ pin, mode, label, min, max, start, reverse }, i) => {
    if (!Number.isInteger(pin) || !modes[mode] || !caps[pin]?.includes(mode))
      throw Error('该引脚不支持所选模式')
    if (used.has(pin)) throw Error('GPIO ' + pin + ' 已被占用')
    if (!t.flex) {
      const required = t.roles.filter(([, m]) => !modes[m].read)
      if (
        i < required.length
          ? required[i][1] !== mode
          : !modes[mode].read || !t.roles.some(([, m]) => m === mode)
      )
        throw Error('模板信号不匹配')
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
  })
  return list
}
// A saved project carries no credentials, addresses, readings or runtime authority.
export function importProject(text, board, id, caps) {
  if (text.length > 8192) throw Error('方案过长')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw Error('请粘贴有效 JSON')
  }
  if (
    !data ||
    data.version !== 1 ||
    data.board !== board ||
    data.template !== id ||
    !Array.isArray(data.channels)
  )
    throw Error('版本、板卡或模板不匹配')
  const cleaned = data.channels.map(({ pin, mode, label, min, max, start, reverse }) => ({
    pin,
    mode,
    label,
    min,
    max,
    start,
    reverse,
  }))
  return validate(id, cleaned, caps)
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

// A single outstanding request keeps ordering identical on TCP and GATT.
// Coalesce continuous drags per pin. Never replay an output on a new link.
export class Session {
  constructor(send, events, now = () => performance.now()) {
    this.send = send
    this.events = events
    this.now = now
    this.queue = new Map()
    this.inputs = []
    this.caps = {}
    this.phase = 'offline'
  }
  request(frame, accept) {
    this.pending = { accept, time: this.now() }
    this.send(frame)
  }
  start(token) {
    if (this.phase !== 'offline' || !/^[A-Za-z0-9]{8,16}$/.test(token))
      throw Error('配对码应为 8–16 位字母或数字')
    this.phase = 'connecting'
    this.request('H' + token, (msg) => {
      const m = /^P1 ([A-Z0-9_-]{1,9}) ([1-9]|1[0-9]|2[0-4])$/.exec(msg)
      if (!m) throw Error('板卡标识错误')
      this.board = m[1]
      this.count = +m[2]
      this.cap(0)
    })
  }
  cap(i) {
    if (i === this.count) {
      this.phase = 'locked'
      this.last = this.now()
      this.events.ready(this.board, this.caps)
      return
    }
    this.request('C' + i, (line) => {
      const m = /^C(0|[1-9]\d?) ([ISPOA]{1,5})$/.exec(line)
      if (!m || this.caps[m[1]]) throw Error('引脚能力异常')
      this.caps[m[1]] = m[2]
      this.cap(i + 1)
    })
  }
  receive(msg) {
    if (this.phase === 'offline') return
    const p = this.pending
    this.pending = null
    try {
      if (!p || typeof msg !== 'string' || msg.length > 20) throw Error('收到无效回执')
      if (msg.startsWith('E')) throw Error(msg === 'E AUTH' ? '板卡拒绝配对码' : '板端拒绝请求')
      this.last = this.now()
      p.accept(msg)
      if (this.phase === 'stopping' && !this.pending) this.tick()
    } catch (e) {
      this.fail(e.message)
    }
  }
  fail(reason) {
    this.phase = 'offline'
    this.pending = null
    this.queue.clear()
    this.events.error(reason)
  }
  watch(channels) {
    this.inputs = channels.filter((c) => modes[c.mode].read)
    this.index = 0
    this.nextInput = 0
  }
  arm() {
    if (this.phase !== 'locked' || this.wantArm) return
    this.wantArm = true
    this.tick()
  }
  stop() {
    if (!['locked', 'armed', 'stopping'].includes(this.phase)) return
    this.queue.clear()
    this.wantArm = false
    this.phase = 'stopping'
    this.tick()
  }
  write(c, value) {
    if (this.phase !== 'armed' || modes[c.mode].read || !this.caps[c.pin]?.includes(c.mode))
      return false
    this.queue.set(c.pin, [c, translate(c, value)])
    return true
  }
  sample(c, v) {
    const prefix = c.pin + ' ' + c.mode
    this.request(v === undefined ? 'R' + prefix : 'W' + prefix + ' ' + v, (line) => {
      const m = /^V(\d+) ([ISPOA]) (\d{1,5})$/.exec(line)
      if (!m || +m[1] !== c.pin || m[2] !== c.mode || (v !== undefined && +m[3] !== v))
        throw Error('通道回执不匹配')
      const value = translate(c, +m[3])
      if (this.phase !== 'stopping') this.events.sample(c, value)
    })
  }
  tick() {
    const now = this.now()
    if (this.pending) {
      if (now - this.pending.time > (this.phase === 'connecting' ? 3000 : 750))
        this.fail('回执超时，连接已关闭')
      return
    }
    if (this.phase === 'stopping')
      return this.request('!', (msg) => {
        if (msg !== '!') throw Error('未收到停止回执')
        this.phase = 'locked'
        this.events.armed(false)
      })
    if (this.phase === 'locked' && this.wantArm) {
      this.wantArm = false
      return this.request('+', (msg) => {
        if (msg !== '+') throw Error('无法启用输出')
        if (this.phase === 'locked') {
          this.phase = 'armed'
          this.events.armed(true)
        }
      })
    }
    if (!['locked', 'armed'].includes(this.phase)) return
    if (this.inputs.length && now >= this.nextInput && (!this.queue.size || !this.justRead)) {
      this.justRead = true
      this.nextInput = now + 110
      return this.sample(this.inputs[this.index++ % this.inputs.length])
    }
    if (this.queue.size && this.phase === 'armed') {
      this.justRead = false
      const [c, v] = this.queue.values().next().value
      this.queue.delete(c.pin)
      return this.sample(c, v)
    }
    if (now - this.last >= 250)
      this.request('K', (msg) => {
        if (msg !== 'K') throw Error('心跳异常')
      })
  }
}
