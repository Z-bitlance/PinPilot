import { modes, translate, effective } from './signals.js'

const TIMEOUT = 750
const MAX_QUEUE_AGE = 500
const errors = {
  AUTH: '板卡拒绝配对码',
  IO: '板端 I/O 故障，请检查引脚和外设',
  LOCK: '板端已锁定或参数超出范围',
  TIME: '板端会话已超时',
  GUARD: '板端联锁未满足，输出已锁定',
  LIMIT: '超出板端限制，请检查映射与行程',
  PIN: '板端不允许使用此引脚',
  MODE: '板端不支持该模式',
}

// Each instance belongs to one physical link. At most one pending request.
// No timer in this module: fake clocks can exercise every transition.
export class Session {
  constructor(send, events, now = () => performance.now()) {
    this.send = send
    this.events = events
    this.now = now
    this.queue = new Map()
    this.inputs = []
    this.caps = {}
    this.limits = {}
    this.guarded = false
    this.limitCount = 0
    this.version = 1
    this.phase = 'offline'
    this.metrics = { rtt: null, frames: 0, reads: 0, writes: 0, coalesced: 0 }
  }
  request(frame, accept, writeChannel) {
    if (this.pending) throw Error('请求次序错误')
    const time = this.now()
    this.pending = {
      accept,
      time,
      writeChannel,
      deadline: time + (this.phase === 'connecting' ? 3000 : TIMEOUT),
    }
    try {
      this.send(frame)
    } catch {
      this.fail('无法发送，请检查连接')
    }
  }
  start(token) {
    if (this.phase !== 'offline' || this.used || !/^[A-Za-z0-9]{8,16}$/.test(token))
      throw Error('需要新连接和 8–16 位配对码')
    this.used = true
    this.phase = 'connecting'
    this.request('H' + token, (msg) => {
      const m =
        /^P([12]) ([A-Z0-9_-]{1,9}) ([1-9]|1[0-9]|2[0-4])(?: (0|[1-9]|[1-3][0-9]|4[0-8]) ([01]))?$/.exec(
          msg,
        )
      if (!m || (m[1] === '2') !== (m[4] !== undefined)) throw Error('板卡标识错误')
      this.version = +m[1]
      this.board = m[2]
      this.count = +m[3]
      this.limitCount = Number(m[4] || 0)
      this.guarded = m[5] === '1'
      if (this.limitCount > this.count * 2) throw Error('板端限幅数量错误')
      this.cap(0)
    })
  }
  cap(i) {
    if (i === this.count) return this.limit(0)
    this.request('C' + i, (line) => {
      const m = /^C(0|[1-9]\d?) ([ISPOA]{1,5})$/.exec(line)
      if (!m || this.caps[m[1]] || new Set(m[2]).size !== m[2].length) throw Error('引脚能力异常')
      this.caps[m[1]] = m[2]
      this.cap(i + 1)
    })
  }
  limit(i) {
    if (i === this.limitCount) {
      this.phase = 'locked'
      this.connectedAt = this.last
      this.events.ready(this.board, this.caps)
      return
    }
    this.request('L' + i, (line) => {
      const m = /^L(0|[1-9]\d?) ([SP]) (0|[1-9]\d{0,2}) ([1-9]\d{0,2})$/.exec(line)
      if (!m || !this.caps[m[1]]?.includes(m[2]) || +m[3] >= +m[4] || +m[4] > modes[m[2]].max)
        throw Error('板端限幅异常')
      const key = m[1] + ':' + m[2]
      if (this.limits[key]) throw Error('板端限幅重复')
      this.limits[key] = [+m[3], +m[4]]
      this.limit(i + 1)
    })
  }
  receive(msg) {
    if (this.phase === 'offline') return
    const p = this.pending
    this.pending = null
    try {
      if (typeof msg !== 'string' || !/^[ -~]{1,20}$/.test(msg)) throw Error('收到无效回执')
      if (msg.startsWith('E ')) throw Error(errors[msg.slice(2)] || '板端拒绝请求')
      if (!p) throw Error('收到意外回执')
      const time = this.now()
      // A stalled renderer may deliver the reply before its delayed timer.
      if (time >= p.deadline) throw Error('回执已过期，连接已关闭')
      this.last = time
      this.metrics.rtt = Math.round(time - p.time)
      this.metrics.frames++
      p.accept(msg)
      if (this.phase === 'stopping' && !this.pending) this.tick()
    } catch (e) {
      this.fail(e.message)
    }
  }
  close() {
    this.used = true
    this.phase = 'offline'
    this.wantArm = false
    this.pending = null
    this.queue.clear()
    this.inputs = []
    this.bindings = null
  }
  fail(reason) {
    this.close()
    this.events.error(reason)
  }
  watch(channels) {
    if (this.phase !== 'locked' || this.wantArm) throw Error('需先锁定输出')
    this.bindings = new Set(channels)
    this.inputs = channels.filter((c) => modes[c.mode].read)
    this.index = 0
    this.nextInput = 0
  }
  arm() {
    if (this.phase !== 'locked' || this.wantArm) return
    if (
      this.bindings &&
      (this.inputs.length === this.bindings.size ||
        [...this.bindings].some((c) => effective(c, this.limits).conflict))
    )
      return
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
    if (
      this.phase !== 'armed' ||
      modes[c.mode]?.read ||
      !this.caps[c.pin]?.includes(c.mode) ||
      (this.bindings && !this.bindings.has(c))
    )
      return false
    const { min, max, conflict } = effective(c, this.limits)
    if (conflict || !Number.isInteger(value) || value < min || value > max) return false
    if (this.queue.has(c.pin)) this.metrics.coalesced++
    this.queue.set(c.pin, [c, translate(c, value), this.now()])
    return true
  }
  writing(c) {
    return this.queue.has(c.pin) || this.pending?.writeChannel === c
  }
  sample(c, v) {
    const prefix = c.pin + ' ' + c.mode
    const reading = v === undefined
    this.request(
      reading ? 'R' + prefix : 'W' + prefix + ' ' + v,
      (line) => {
        const m = /^V(0|[1-9]\d?) ([ISPOA]) (0|[1-9]\d{0,4})$/.exec(line)
        if (!m || +m[1] !== c.pin || m[2] !== c.mode || (!reading && +m[3] !== v))
          throw Error('通道回执不匹配')
        const value = translate(c, +m[3])
        this.metrics[reading ? 'reads' : 'writes']++
        if (this.phase !== 'stopping' && (!this.bindings || this.bindings.has(c)))
          this.events.sample(c, value, this.last)
      },
      reading ? undefined : c,
    )
  }
  tick() {
    const now = this.now()
    if (this.pending) {
      if (now >= this.pending.deadline) this.fail('回执超时，连接已关闭')
      return
    }
    if (this.phase === 'stopping')
      return this.request('!', (msg) => {
        if (msg !== '!') throw Error('未收到停止回执')
        this.phase = 'locked'
        this.events.armed(false)
      })
    if (!['locked', 'armed'].includes(this.phase)) return
    if (now - this.last >= TIMEOUT) return this.fail('通信中断，已取消待发指令')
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
    if (this.queue.size && now - this.queue.values().next().value[2] > MAX_QUEUE_AGE)
      return this.fail('控制指令等待过久，已断开')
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
