import {
  templates,
  demos,
  modes,
  palette,
  project,
  groupPlan,
  validate,
  candidates,
  translate,
  stickDelta,
  clamp,
  Session,
} from './core.js'
import { icon, logo } from './icons.js'
import { angle, poseValues, sensorRow, calibrationForm, fullScale } from './sensor.js'
import { Trace } from './trace.js'
import { scope, plot, bindScope } from './scope.js'
import { profileUI } from './profile-ui.js'
import { saveFile } from './files.js'
import { effective } from './signals.js'
import { settings, tuningButton, tuningForm, previewTuning, readTuning } from './joystick.js'
import { axes } from './orbit.js'
import { mountScene } from './scene.js'

const $ = (s) => document.querySelector(s)
import { esc } from './view.js'
import { connectionPage, updateMetrics, privateIPv4, linkNames } from './device.js'
const round = (name, label, act = name) =>
  `<button class="round" data-act="${act}" title="${label}" aria-label="${label}">${icon(name, 19)}</button>`
const noise = () => Math.random() - 0.5
const tabs = { console: '控制台', wave: '信号', map: '引脚映射', device: '设备' }
const host = window.PinHost
const load = (k) => {
  try {
    return JSON.parse(localStorage.getItem('pp1.' + k))
  } catch {
    return null
  }
}
const save = (k, v) => {
  try {
    localStorage.setItem('pp1.' + k, JSON.stringify(v))
    return true
  } catch {
    toast('本机存储不可用，未保存')
    return false
  }
}
let board = Object.hasOwn(demos, load('board')) ? load('board') : 'C3',
  caps = demos[board].caps
let id = Object.hasOwn(templates, load('template')) ? load('template') : 'arm'
let page = 'console',
  theme = load('theme') === 'dark' ? 'dark' : 'light',
  mode = 'fine',
  full = false
let limits = {}
const boundsFor = (c) => effective(c, limits)
const conflicted = () => channels.some((c) => boundsFor(c).conflict)
function limitText(c) {
  const { board, conflict } = boundsFor(c)
  if (!board) return ''
  return (conflict ? '范围冲突 · ' : '') + '板端 ' + format(c, board[0]) + '–' + format(c, board[1])
}
let channels = [],
  values = [],
  actual = [],
  trace,
  scene,
  joy = null,
  tuning = settings()
let sim = true,
  armed = true,
  busy = false,
  session,
  token = '',
  link = 'tls',
  cert = host?.certificate?.() || '',
  lastMetrics = null,
  addr = load('ip') || '192.168.4.1',
  message = '',
  normalClose = false,
  enablingRequested = false,
  stopUnknown = false,
  attempt = 0,
  devices = [],
  scanning = false
let focusBeforeSheet,
  notice,
  connectingTimer,
  disconnectAfterStop = false
const active = () => sim || session?.phase === 'locked' || session?.phase === 'armed'
const editable = () => sim || (!armed && !busy && session?.phase === 'locked')
const boardName = () => demos[board]?.name || board
const key = () =>
  [sim ? 'demo' : link === 'tls' ? 'board-' + cert : 'board', board, id, JSON.stringify(caps)].join(
    '.',
  )
const output = (c) => !modes[c.mode].read
const pose = () => poseValues(templates[id], channels, values, actual)
const receiving = () => templates[id].flex || templates[id].sense
const enabling = () => !sim && !armed && busy && session?.phase === 'locked'
const stopButton = () =>
  '<button class="danger quickStop" type="button" data-act="stop">' +
  icon('stop', 14) +
  '停止输出</button>'
function toast(s) {
  const o = $('#notice')
  o.textContent = s
  o.classList.add('show')
  clearTimeout(notice)
  notice = setTimeout(() => o.classList.remove('show'), 2550)
}
function init(list) {
  if (!list)
    try {
      list = validate(id, load(key()), caps)
    } catch {
      list = project(id, caps)
    }
  channels = list
  values = list.map((c) => {
    if (sim) return c.start
    const { wireMin, wireMax, conflict } = boundsFor(c)
    return conflict ? c.start : translate(c, clamp(c.mode === 'S' ? 90 : 0, wireMin, wireMax))
  })
  actual = list.map((c, i) => (sim && (armed || !output(c)) ? values[i] : null))
  tuning = settings(load('joystick.' + key()))
  trace = new Trace(channels, sim)
  if (sim) {
    const now = performance.now()
    if (armed)
      channels.forEach((c, i) => {
        if (output(c)) trace.record(i, values[i], now - 9900)
      })
    for (let j = 99; j >= 0; j--) simulate(now - j * 100)
  } else session?.watch(channels)
  mode = 'fine'
  full = false
}
function simulate(t) {
  channels.forEach((c, i) => {
    if (c.mode === 'A')
      values[i] = Math.round(
        32767 +
          14600 * Math.sin(t / (815 + i * 71) + i * 2) +
          5200 * Math.sin(t / (219 + 33 * i)) +
          noise() * 1600,
      )
    if (c.mode === 'I') values[i] = +(Math.sin(t / 870) > 0)
    if (!output(c)) {
      actual[i] = values[i]
      trace.record(i, actual[i], t)
    }
  })
}
function sheet(title, html) {
  if (!$('#overlay').childElementCount) focusBeforeSheet = document.activeElement
  releaseStick()
  $('#overlay').innerHTML =
    `<div class="shade" data-act="dismiss"></div><section role="dialog" aria-modal="true" aria-labelledby="dialogTitle" tabindex="-1"><div class="sheetTop"><h2 id="dialogTitle">${title}</h2>${!sim && (armed || enabling()) ? stopButton() : ''}${round('close', '关闭')}</div>${html}</section>`
  $('#root').inert = true
  const bar = $('.sheetTop'),
    dialog = $('#overlay section')
  dialog.focus({ preventScroll: true })
  let start
  bar.onpointerdown = (e) => {
    if (e.target.closest('button')) return
    start = e.clientY
    bar.setPointerCapture(e.pointerId)
  }
  bar.onpointermove = (e) => {
    if (start != null) dialog.style.translate = '0 ' + Math.max(0, e.clientY - start) + 'px'
  }
  bar.onpointerup = bar.onpointercancel = (e) => {
    if (start != null && e.clientY - start > 86 && e.type === 'pointerup') close()
    start = null
    dialog.style.translate = ''
  }
}
function close() {
  $('#root').inert = false
  $('#overlay').replaceChildren()
  focusBeforeSheet?.focus({ preventScroll: true })
  focusBeforeSheet = null
}
function cancelScan() {
  if (!scanning) return
  scanning = false
  ++attempt
  devices = []
  host?.disconnect()
}
function go(next) {
  cancelScan()
  releaseStick()
  full = false
  close()
  page = next
  $('#notice').classList.remove('show')
  render()
  window.scrollTo(0, 0)
}
function render() {
  releaseStick()
  if (page !== 'console' || scene?.channels !== channels) {
    scene?.destroy()
    scene = null
  }
  document.documentElement.dataset.theme = theme
  document.body.classList.toggle('hardware', !sim)
  host?.theme(theme === 'dark')
  const state = sim
    ? '模拟模式'
    : busy
      ? session?.phase === 'connecting' || session?.phase === 'offline'
        ? '连接中'
        : '等待回执'
      : !active()
        ? session?.phase === 'connecting'
          ? '连接中'
          : stopUnknown
            ? '停止未确认'
            : '已断开'
        : link === 'tls'
          ? 'Wi-Fi TLS'
          : link === 'wifi'
            ? 'Wi-Fi'
            : '蓝牙'
  const live = !sim && active()
  $('#root').innerHTML = `
    <header><div class="brand">${logo}PinPilot</div>
      <button class="status ${live ? 'live' : stopUnknown && !busy ? 'danger' : ''}" data-act="device"><i></i>${state}${icon('down', 15)}</button>
      ${round(theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? '切换到轻盈模式' : '切换到工业模式', 'theme')}
    </header>
    <main class="${page}">${{ console: controls, wave: () => scope(trace), map: mapping, device: connections }[page]()}</main>
    <nav>${Object.entries(tabs)
      .map(
        ([k, v]) =>
          `<button data-act="${k}" class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''}>${icon(k, 22)}${v}</button>`,
      )
      .join(
        '',
      )}${page !== 'console' && !sim && (armed || enabling()) ? `<button class="navStop danger" data-act="stop" aria-label="停止输出">${icon('stop', 19)}停止输出</button>` : ''}</nav>`
  if (page === 'console') {
    if (scene) {
      scene.attach($('#view'))
      scene.update(pose())
    } else scene = mountScene($('#view'), templates[id].model, channels, pose(), (i) => details(i))
    bindStick()
  } else if (page === 'wave') bindScope(trace)
  refresh()
}
function format(c, v) {
  if (v == null) return '—'
  if ('IO'.includes(c.mode)) return v ? '高' : '低'
  return v + modes[c.mode].unit
}
function row(c, i) {
  const { min, max, conflict } = boundsFor(c)
  const d = !armed || !active() || busy || conflict ? 'disabled' : ''
  const logical = output(c),
    toggle = c.mode === 'O'
  return `<div class="ctrl ${logical ? '' : 'monitor'}" style="--color:${palette[i]}">
    <div class="line"><button class="label" data-act="info:${i}"><i></i><strong>${esc(c.label)}</strong><code>GPIO ${c.pin}</code></button>
    ${
      toggle
        ? `<button role="switch" aria-label="${esc(c.label)}" id="switch${i}" data-act="flip:${i}" ${d}></button>`
        : logical
          ? `<div class="step"><button data-act="sub:${i}" aria-label="减小${esc(c.label)}" ${d}>${icon('minus', 16)}</button><button id="val${i}" data-act="number:${i}" ${d}></button><button data-act="add:${i}" aria-label="增大${esc(c.label)}" ${d}>${icon('plus', 16)}</button></div>`
          : `<b id="val${i}"></b>`
    }
    </div>${!toggle && logical ? `<input id="range${i}" data-index="${i}" aria-label="${esc(c.label)}" type="range" min="${min}" max="${max}" step="1" ${d}>` : ''}
    ${!sim && logical ? `<div class="ack"><span class="${conflict ? 'error' : ''}">${limitText(c)}</span><span id="ack${i}"></span></div>` : ''}
    </div>`
}
function controls() {
  const group = groupPlan(channels, templates[id].flex, limits)
  const canStop = armed || enabling()
  const t = templates[id],
    stick = mode === 'stick' && t.stick,
    outs = channels.filter(output)
  return `<div class="topArea">
   <article class="hero ${full ? 'full' : ''}">
    <div id="view"></div>
    <div class="modeltitle"><button data-act="templates">${t.name}${icon('down', 17)}</button>
      <small>${esc(boardName())} <span>·</span> ${t.flex ? channels.length + ' 路信号' : t.sense ? '双 ADC · 只读' : t.model === 'head' ? '2 轴 + PWM' : 'PWM 50 Hz'}</small>
    </div>
    <div class="topright">${round(full ? 'close' : 'expand', full ? '收起' : '展开模型', 'expand')}</div>
    ${t.sense ? '<span id="noData" hidden></span>' : ''}
    <div class="origin">${round('cross', '重置视角', 'reset')}</div>
    <div class="axis">${axes()}</div>
    ${full && canStop && outs.length ? '<button class="danger popstop" data-act="stop">停止输出</button>' : ''}
   </article></div>
   <div class="workArea">
   ${t.stick ? `<div class="segment"><button data-act="fine" class="${stick ? '' : 'on'}">${icon('tune', 18)}精细调节</button><button data-act="stick" class="${stick ? 'on' : ''}">${icon('stick', 18)}摇杆控制</button></div>` : ''}
   <article class="controls">${stick ? stickPanel() : ''}${channels.map((c, i) => (t.sense ? sensorRow(c, i) : (t.flex || output(c)) && (!stick || !t.stick.includes(i)) ? row(c, i) : '')).join('')}</article>
    ${
      outs.length
        ? `<div class="actions">
    ${group.commands.length ? `<button data-act="center" ${!armed || !active() || busy ? 'disabled' : ''}>${icon('reset', 17)}${t.flex ? '电平与 PWM 置零' : '关节归中'}</button>` : ''}
    <button class="${canStop ? 'danger' : 'primary'}" data-act="${canStop ? 'stop' : 'arm'}" ${!active() || (!canStop && conflicted()) ? 'disabled' : ''}>${icon(canStop ? 'stop' : 'play', 16)}${enabling() ? '取消启用' : busy ? '等待回执' : armed ? '停止输出' : sim ? '恢复模拟' : '启用输出'}</button></div>`
        : ''
    }
    ${conflicted() ? '<button class="caution" data-act="map">板端与本机范围冲突，点击检查引脚映射</button>' : ''}
    ${t.sense ? '<button data-act="dual" class="sensorAction">' + icon('wave', 18) + '双通道对照</button><p class="tip">模型按两路 ADC 的标定值推算姿态。当前模板只采集输入，无输出指令。</p>' : !sim ? `<p class="tip">${!active() ? (stopUnknown ? '连接已断开，未收到停止回执，请核对设备状态。' : '连接已断开，读数已失效。') : t.flex ? '显示输入采样与板端设定，未下发的输出保持暗色。' : '模型显示映射后的指令角度，回执为板端设定值。'}</p>` : ''}
   </div>`
}
function stickPanel() {
  return `<div class="stickPanel"><div class="pad axis-${tuning.axis} ${armed ? '' : 'disabled'}"><div class="knob"></div></div>
  <div class="stickInfo">${templates[id].stick
    .map((i, j) => {
      const name = (j ? 'Y' : 'X') + ' · ' + esc(channels[i].label)
      if (sim) return `<label style="--color:${palette[i]}">${name}</label><b id="val${i}"></b>`
      return `<button class="stickReport" style="--color:${palette[i]}" data-act="info:${i}"><span>${name}</span><b id="val${i}"></b><small id="ack${i}"></small></button>`
    })
    .join('')}
  <small id="speed">速度 ${tuning.speed}°/s</small><input aria-label="摇杆速度" id="rate" type="range" min="10" max="90" value="${tuning.speed}">
  ${tuningButton(tuning)}</div></div>`
}
function tuneStick() {
  const [x, y] = templates[id].stick
  sheet('摇杆手感', tuningForm(tuning, channels[x], channels[y]))
  const form = $('#tuning')
  form.oninput = () => previewTuning(form)
  form.onsubmit = (e) => {
    e.preventDefault()
    const next = readTuning(form)
    if (!save('joystick.' + key(), next)) return
    tuning = next
    close()
    render()
    toast('手感已保存，下一次拖动生效')
  }
  previewTuning(form)
}
function bindStick() {
  const pad = $('.pad')
  if (!pad || !armed || busy || !active()) return
  const move = (e) => {
    if (joy?.pointer !== e.pointerId) return
    const b = pad.getBoundingClientRect(),
      r = b.width * 0.35
    let x = (e.clientX - b.left - b.width / 2) / r,
      y = (e.clientY - b.top - b.height / 2) / r
    if (tuning.axis === 'x') y = 0
    if (tuning.axis === 'y') x = 0
    const ratio = Math.max(1, Math.hypot(x, y))
    joy.x = x / ratio
    joy.y = y / ratio
    $('.knob').style.transform = 'translate(' + joy.x * r + 'px,' + joy.y * r + 'px)'
  }
  pad.onpointerdown = (e) => {
    if (joy || e.button !== 0) return
    joy = { pointer: e.pointerId, values: values.slice(), time: performance.now(), x: 0, y: 0 }
    pad.setPointerCapture(e.pointerId)
    move(e)
  }
  pad.onpointermove = move
  pad.onpointerup =
    pad.onpointercancel =
    pad.onlostpointercapture =
      (e) => {
        if (e.pointerId === joy?.pointer) releaseStick()
      }
}
function releaseStick() {
  if (joy && $('.knob')) $('.knob').style.transform = ''
  joy = null
}
function setValue(i, v) {
  const c = channels[i]
  if (!c || !output(c) || !armed || busy || !active() || !Number.isFinite(v)) return
  const { min, max, conflict } = boundsFor(c)
  if (conflict) return
  const next = Math.round(v)
  if (
    next < min ||
    next > max ||
    (next === values[i] && (actual[i] === next || session?.writing(c)))
  )
    return
  if (!sim && !session.write(c, next)) return
  values[i] = next
  if (sim && next !== actual[i]) {
    actual[i] = next
    trace.record(i, next)
  }
  scene?.update(pose())
  refresh()
}
function refresh() {
  if (page === 'wave') return plot(trace)
  const blank = $('#noData')
  if (blank) {
    const missing = actual.includes(null)
    blank.hidden = !missing
    blank.textContent = active() ? '等待两路 ADC 采样' : '连接已断开'
    $('#view').classList.toggle('noData', missing)
  }
  channels.forEach((c, i) => {
    const v = output(c) ? values[i] : actual[i]
    const val = $('#val' + i),
      r = $('#range' + i),
      sw = $('#switch' + i),
      a = $('#ack' + i)
    if (val) val.textContent = format(c, v)
    const sample = $('#sample' + i)
    if (sample) sample.textContent = format(c, actual[i])
    const sensor = $('#angle' + i)
    if (sensor) {
      const deg = angle(c, actual[i])
      sensor.textContent = deg == null ? '—' : deg.toFixed(1) + '°'
      $('#rail' + i).style.width = (deg ?? 0) / 1.8 + '%'
    }
    if (sw) sw.setAttribute('aria-checked', !!v)
    if (r) {
      const disabled = !armed || !active() || busy || boundsFor(c).conflict
      $('[data-act="sub:' + i + '"]').disabled = disabled || v <= Number(r.min)
      $('[data-act="add:' + i + '"]').disabled = disabled || v >= Number(r.max)
      r.setAttribute('aria-valuetext', format(c, v))
      if (r.valueAsNumber !== v) r.value = v
      r.style.setProperty(
        '--pct',
        ((v - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100 + '%',
      )
    }
    const detail = $('#detailAck' + i)
    if (a || detail) {
      const state = outputStatus(c, i)
      if (a) a.textContent = state
      if (detail) detail.textContent = state
    }
    const reading = $('#reading' + i)
    if (reading) reading.textContent = format(c, actual[i] == null ? null : translate(c, actual[i]))
  })
  if (page === 'device' && !sim && session?.last != null) updateMetrics(session)
}
function templatesSheet() {
  sheet(
    '选择模板',
    Object.entries(templates)
      .map(
        ([k, t]) =>
          `<button class="choice" data-act="tpl:${k}">${icon(k === 'bench' ? 'map' : 'cube', 26)}<div><strong>${t.name}</strong><small>${t.detail}</small></div>${icon(id === k ? 'check' : 'right', 18)}</button>`,
      )
      .join('') + '<p>切换模板会载入本机保存的映射。</p>',
  )
}
function outputStatus(c, i) {
  if (busy || session?.writing(c)) return '等待回执'
  if (!active()) return '已失效'
  if (!armed) return '输出锁定'
  if (sim) return '模拟'
  if (actual[i] == null) return '未下发'
  return '板端设定 ' + format(c, translate(c, actual[i]))
}
function details(i) {
  const c = channels[i],
    v = values[i],
    m = modes[c.mode],
    raw = translate(c, v)
  sheet(
    esc(c.label),
    `<div class="route"><code>GPIO ${c.pin}</code> ${icon('right', 17)} ${m.protocol} ${icon('right', 17)} ${esc(c.label)}</div>
    <p>${sim ? '模拟值' : output(c) ? '目标值' : '最近采样'}　<b id="sample${output(c) ? 'Output' : i}">${format(c, output(c) ? v : actual[i])}</b></p>
    ${templates[id].sense ? `<p>角度标定　${(c.scale ?? fullScale)[0]} → 0° · ${(c.scale ?? fullScale)[1]} → 180°</p><button class="wide primary" data-act="calibrate:${i}">两点标定</button>` : ''}
    ${output(c) ? `<p>映射输出　${format(c, raw)}${c.mode === 'S' ? ' · ' + (1100 + Math.floor((raw * 800) / 180)) + ' μs（名义脉宽）' : ''}</p><p>输出状态　<span id="detailAck${i}">${outputStatus(c, i)}</span></p>` : ''}
    ${boundsFor(c).board ? `<p>${limitText(c)} · 界面可调 ${format(c, boundsFor(c).min)}–${format(c, boundsFor(c).max)}</p>` : ''}
    ${c.mode === 'S' ? '<p>3D 姿态由指令推算，实际角度需要独立传感器确认。</p>' : ''}
    <div class="actions"><button data-act="signal:${i}">查看信号</button><button data-act="edit:${i}" class="primary">编辑映射</button></div>`,
  )
}
function mapping() {
  return `<div class="pageTop"><h1>引脚映射</h1><button data-act="templates">${templates[id].name}${icon('down', 16)}</button></div>
  <article class="board"><div class="pcb"><div class="chip">${icon('map', 30)}<b>${esc(boardName())}</b><small>${sim ? '模拟板卡' : '设备声明'}</small></div>
  <div class="pins">${Object.entries(caps)
    .map(([p, cap]) => {
      const i = channels.findIndex((c) => c.pin === +p)
      return `<button style="--color:${palette[i] || 'var(--muted)'}" data-act="${i >= 0 ? 'edit:' + i : 'pin:' + p}"><i></i>IO${p}<span>${i >= 0 ? channels[i].mode : cap}</span></button>`
    })
    .join('')}</div></div></article>
  <h3>通道绑定 <small>${channels.length} / ${Object.keys(caps).length}</small></h3>
  <article class="list">${channels
    .map(
      (
        c,
        i,
      ) => `<button class="choice" data-act="edit:${i}" style="--color:${palette[i]}"><i></i><div><strong>${esc(c.label)}</strong><small>GPIO ${c.pin} · ${modes[c.mode].protocol}${c.reverse ? ' · 反向' : ''}</small>${limitText(c) ? `<small class="${boundsFor(c).conflict ? 'error' : ''}">${limitText(c)}</small>` : ''}</div>
    <b id="reading${i}"></b>${icon('right', 16)}</button>`,
    )
    .join('')}</article>
  <div class="actions"><button data-act="defaults">${icon('reset', 16)}恢复默认</button><button class="primary" data-act="${templates[id].flex ? 'new' : 'bench'}">${icon('plus', 17)}${templates[id].flex ? '添加通道' : '自定义实验台'}</button></div>
  <div class="actions mapFooter"><button data-act="profile">${icon('copy', 17)}通道方案</button><button data-act="settings">${icon('device', 17)}板端配置</button></div><p>点击通道调整模式、引脚和范围。上方展示可用资源，位置不代表实物排针顺序。</p>`
}
function allowEdit() {
  if (!editable()) {
    toast('请先停止输出并确认连接')
    return false
  }
  return true
}
function edit(i, preferred) {
  if (!allowEdit()) return
  const flex = templates[id].flex,
    old = channels[i],
    add = !old
  const available = candidates(channels, caps, i, flex)
  if (!available.length || i >= 8) return toast('没有可绑定的空闲引脚')
  const pin = preferred ?? old?.pin ?? available[0],
    mode = old?.mode ?? caps[pin][0]
  sheet(
    add ? '添加通道' : '编辑映射',
    `<form id="editor">
    <label>功能名称<input name="label" maxlength="12" required value="${esc(old?.label ?? modes[mode].name)}"></label>
    <div class="pair"><label>引脚<select name="pin">${available.map((n) => `<option value="${n}" ${pin === n ? 'selected' : ''}>GPIO ${n}${channels.some((c, j) => j !== i && c.pin === n) ? '（互换）' : ''}</option>`).join('')}</select></label>
    <label>信号模式<select name="mode" ${flex ? '' : 'disabled'}></select></label></div>
    <div class="pair" id="bounds"><label>下限<input name="min" type="number" required></label><label>上限<input name="max" type="number" required></label></div>
    <small id="boardLimit"></small>
    <label id="reverse"><input name="reverse" type="checkbox" ${old?.reverse ? 'checked' : ''}>反向输出</label>
    <div class="actions">${flex && !add && channels.length > 1 ? '<button type="button" class="danger" data-act="delete:' + i + '">删除通道</button>' : ''}<button class="primary" type="submit">保存映射</button></div></form>`,
  )
  const f = $('#editor'),
    e = f.elements
  function bounds() {
    const m = e.mode.value,
      b = old?.mode === m ? old : null
    e.min.value = b?.min ?? 0
    e.max.value = b?.max ?? modes[m].max
    const allowed = limits[e.pin.value + ':' + m]
    $('#boardLimit').textContent = allowed
      ? '板端上报 ' + allowed.join('–') + modes[m].unit + '，调节使用两者的交集。'
      : ''
    $('#bounds').hidden = !['S', 'P'].includes(m)
    $('#reverse').hidden = modes[m].read
    if (!b) e.reverse.checked = false
    if (add) e.label.value = modes[m].name
  }
  function options() {
    e.mode.innerHTML = [...caps[e.pin.value]]
      .map((m) => `<option value="${m}" ${mode === m ? 'selected' : ''}>${modes[m].name}</option>`)
      .join('')
    bounds()
  }
  e.pin.onchange = options
  e.mode.onchange = bounds
  options()
  f.onsubmit = (ev) => {
    ev.preventDefault()
    if (!allowEdit()) return
    const m = e.mode.value,
      min = e.min.valueAsNumber,
      max = e.max.valueAsNumber,
      next = channels.slice()
    const other = channels.findIndex((c, j) => j !== i && c.pin === +e.pin.value)
    if (other >= 0) next[other] = { ...channels[other], pin: old.pin }
    next[i] = {
      ...(old?.scale ? { scale: old.scale } : {}),
      label: e.label.value.trim(),
      pin: +e.pin.value,
      mode: m,
      min,
      max,
      reverse: !modes[m].read && e.reverse.checked,
      start: clamp(old?.mode === m ? old.start : m === 'S' ? 90 : 0, min, max),
    }
    if (next.some((x, j) => x !== channels[j] && boundsFor(x).conflict))
      return toast('选定引脚的板端限幅与本机范围无重叠，请调整')
    storeProject(next)
  }
}
function calibrate(i) {
  if (!allowEdit() || !templates[id].sense) return
  sheet('两点标定', calibrationForm(channels[i], i))
  refresh()
  $('#calibration').onsubmit = (ev) => {
    ev.preventDefault()
    if (!allowEdit()) return
    const f = ev.target.elements
    const scale = [f.mark0.valueAsNumber, f.mark1.valueAsNumber]
    storeProject(channels.map((c, j) => (j === i ? { ...c, scale } : c)))
  }
}
function storeProject(next) {
  try {
    validate(id, next, caps)
    if (!save(key(), next)) return
    init(next)
    close()
    render()
    toast('已保存到本机')
  } catch (e) {
    toast(e.message)
  }
}
const profiles = profileUI({
  current: () => ({
    profile: { version: 1, board, template: id, channels },
    limits,
    sim,
    caps,
    linked: !!session || busy || scanning,
  }),
  allowEdit,
  save,
  sheet,
  toast,
  apply(template, next) {
    const previous = id
    try {
      validate(template, next, caps)
      id = template
      if (!save(key(), next)) {
        id = previous
        return
      }
      init(next)
      if (sim) save('template', id)
      go('map')
      toast('已应用方案，未发送输出指令')
    } catch (e) {
      id = previous
      toast(e.message)
    }
  },
})
function exportTrace() {
  if (session) {
    if (!trace.frozen) {
      trace.pause()
      render()
    }
    sheet(
      '导出信号记录',
      '<p>已冻结时窗。系统文件选择器会让应用进入后台，需先断开连接，再点击 CSV 保存。</p><button class="primary wide" data-act="disconnect">停止并断开</button>',
    )
    return
  }
  try {
    saveFile('csv', trace.csv())
  } catch (e) {
    toast(e.message)
  }
}
function connections() {
  return connectionPage({
    sim,
    connected: !sim && !!session && ['locked', 'armed', 'stopping'].includes(session.phase),
    board,
    caps,
    link,
    armed,
    busy,
    addr,
    cert,
    theme,
    host,
    scanning,
    message,
    normalClose,
    metrics: lastMetrics,
    limits,
    guarded: session?.guarded,
    version: session?.version,
  })
}
function showCertificate() {
  if (!host) return toast('请在 Android 应用内导入板卡证书')
  if (session || busy) return
  sheet(
    '板卡证书',
    `<p>仅导入为该板卡生成的公开证书 pinpilot-public.pem。请用独立的可信途径核对指纹。</p>
  ${cert ? `<small>SHA-256</small><div class="fingerprint">${esc(cert)}</div>` : ''}
  <div class="actions">${cert ? '<button class="danger" data-act="forgetCert">移除证书</button>' : ''}
  <button class="primary" data-act="pickCert">${cert ? '更换证书' : '选择公钥证书'}</button></div>`,
  )
}
window.pinFile = (kind, value) => {
  if (kind === 'cert') {
    cert = value
    link = 'tls'
    message = ''
    render()
    if (cert) showCertificate()
    else toast('已移除证书')
  } else if (kind === 'json') profiles.open(value)
  else if (kind === 'error') toast(value)
  else if (kind === 'saved') toast('文件已保存')
}
function endLink(reason, expected = false) {
  normalClose = expected
  if (!sim && (armed || enablingRequested || session?.phase === 'stopping')) {
    stopUnknown = true
    reason += '。未确认停止，请核对设备'
  }
  enablingRequested = false
  ++attempt
  if (session?.connectedAt != null) lastMetrics = { ...session.metrics }
  session?.close()
  disconnectAfterStop = false
  clearTimeout(connectingTimer)
  scanning = false
  busy = false
  armed = false
  token = ''
  session = null
  actual.fill(null)
  trace.end(true)
  host?.disconnect()
  message = reason
  close()
  render()
  toast(reason)
}
function demo(k) {
  if (!Object.hasOwn(demos, k)) return
  stopUnknown = false
  enablingRequested = false
  ++attempt
  if (session?.connectedAt != null) lastMetrics = { ...session.metrics }
  session?.close()
  disconnectAfterStop = false
  clearTimeout(connectingTimer)
  host?.disconnect()
  session = null
  sim = true
  armed = true
  busy = false
  token = ''
  scanning = false
  message = ''
  board = k
  caps = demos[k].caps
  limits = {}
  save('board', k)
  init()
  go('console')
}
function checkCode() {
  if (!host) {
    toast('请在 Android 应用内连接')
    return false
  }
  token = $('#token').value
  if (!/^[A-Za-z0-9]{8,16}$/.test(token)) {
    toast('请填写 8–16 位配对码')
    return false
  }
  return true
}
function connect(mac) {
  if (busy || session) return
  if (link === 'tls' && !cert) return showCertificate()
  if (!mac) {
    addr = $('#addr').value.trim()
    if (!privateIPv4(addr)) return toast('请输入有效的局域网 IPv4 地址')
  }
  if (!checkCode()) return
  const seq = ++attempt
  scanning = false
  sim = false
  armed = false
  busy = true
  actual.fill(null)
  trace = new Trace(channels, false)
  normalClose = false
  message = '正在连接并读取引脚能力…'
  session = new Session((frame) => host.send(seq, frame), {
    ready(name, available) {
      stopUnknown = false
      clearTimeout(connectingTimer)
      busy = false
      board = name
      caps = available
      limits = session.limits
      message = ''
      if (link !== 'ble') save('ip', addr)
      try {
        init()
      } catch {
        id = 'bench'
        init()
      }
      close()
      go('console')
      toast('板卡已连接，输出已锁定')
    },
    armed(v) {
      enablingRequested = false
      armed = v
      busy = false
      if (!v) trace.end()
      if (!v)
        channels.forEach((c, i) => {
          if (output(c)) actual[i] = null
        })
      if (!v && disconnectAfterStop) return endLink('板端已确认停止，连接已断开', true)
      render()
      toast(v ? '已启用，调节后才会下发' : '板端已确认停止')
    },
    sample(c, v, at) {
      const i = channels.indexOf(c)
      if (i < 0) return
      trace.record(i, v, at)
      actual[i] = v
      if (!output(c)) values[i] = v
      if (receiving()) scene?.update(pose())
      refresh()
    },
    error: endLink,
  })
  render()
  connectingTimer = setTimeout(() => {
    if (seq === attempt) endLink('连接超时')
  }, 14000)
  if (mac) host.ble(seq, mac)
  else host.wifi(seq, addr, link === 'tls')
}
window.pinEvent = (seq, kind, payload) => {
  if (seq !== attempt) return
  if (kind === 'found') {
    if (!scanning || devices.includes(payload) || !$('#found')) return
    devices.push(payload)
    $('#found').innerHTML = devices
      .map(
        (m, i) =>
          `<button class="choice" data-act="ble:${i}">${icon('ble')}<div>PinPilot<small>${esc(m)}</small></div>${icon('right', 17)}</button>`,
      )
      .join('')
  } else if (kind === 'scanEnd' || (scanning && kind === 'error')) {
    scanning = false
    const btn = $('[data-act="scan"]')
    if (btn) btn.textContent = '重新扫描'
    if (kind === 'error' || !devices.length) toast(payload || '未发现 PinPilot 设备')
  } else if (kind === 'open') {
    try {
      session?.start(token)
      token = ''
    } catch (e) {
      endLink(e.message)
    }
  } else if (kind === 'frame') session?.receive(payload)
  else if (kind === 'error') endLink(payload)
}
function stop() {
  releaseStick()
  full = false
  close()
  if (!sim) {
    if (!session || (busy && !enabling())) return
    busy = true
    session.stop()
  } else {
    armed = false
    trace.end()
    channels.forEach((c, i) => {
      if (output(c)) actual[i] = null
    })
    toast('模拟输出已停止')
  }
  render()
}
function review(commands) {
  return (
    '<div class="review">' +
    commands
      .map(({ i, wire }) => {
        const c = channels[i]
        const { wireMin, wireMax } = boundsFor(c)
        const value =
          wire == null ? format(c, wireMin) + ' – ' + format(c, wireMax) : format(c, wire)
        return `<div><code>GPIO ${c.pin}</code><span>${esc(c.label)}<small>${modes[c.mode].name}${c.reverse ? ' · 反向' : ''}</small></span><strong>${value}</strong></div>`
      })
      .join('') +
    '</div>'
  )
}
function groupAction(confirmed) {
  if (!armed || !active() || busy) return
  const bench = templates[id].flex
  const { commands, skipped } = groupPlan(channels, bench, limits)
  if (!commands.length) return
  if (!confirmed && (!sim || skipped.length)) {
    const omitted = skipped.length
      ? '超出限制，跳过 ' + skipped.map((i) => 'GPIO ' + channels[i].pin).join('、') + '。'
      : ''
    sheet(
      bench ? '确认输出置零' : '确认关节归中',
      `<p>将按顺序下发以下板端设定值。${bench ? '仅控制数字输出和 PWM。低电平可能触发低有效外设。' : ''}${omitted}</p>
      ${review(commands)}<button data-act="applyGroup" class="primary wide">确认调节</button>`,
    )
    return
  }
  close()
  for (const { i, value } of commands) setValue(i, value)
}
function switchTemplate(next) {
  if (!allowEdit()) return
  const prev = id
  try {
    id = next
    init()
    if (sim) save('template', id)
    go('console')
  } catch (e) {
    id = prev
    toast(e.message)
  }
}
function action(cmd) {
  if (cmd !== 'dismiss') $('#notice').classList.remove('show')
  const [a, arg] = cmd.split(':'),
    i = +arg,
    c = channels[i]
  if (profiles.command(a, i)) return
  if (Object.hasOwn(tabs, a)) {
    go(a)
    return
  }
  switch (a) {
    case 'theme':
    case 'style':
      cancelScan()
      theme = arg || (theme === 'dark' ? 'light' : 'dark')
      save('theme', theme)
      render()
      break
    case 'close':
    case 'dismiss':
      close()
      break
    case 'templates':
      templatesSheet()
      break
    case 'tpl':
      switchTemplate(arg)
      break
    case 'expand':
      full = !full
      render()
      break
    case 'reset':
      scene?.reset()
      break
    case 'tuneStick':
      tuneStick()
      break
    case 'resetStick': {
      const form = $('#tuning')
      Object.entries(settings()).forEach(([k, v]) => (form.elements[k].value = v))
      previewTuning(form)
      break
    }
    case 'fine':
    case 'stick':
      mode = a
      render()
      break
    case 'info':
      details(i)
      break
    case 'flip':
      setValue(i, 1 - values[i])
      break
    case 'sub':
    case 'add':
      setValue(i, values[i] + (a === 'add' ? 1 : -1))
      break
    case 'number': {
      const { min, max } = boundsFor(c)
      sheet(
        esc(c.label),
        `<form id="numeric"><label>目标值（${min} – ${max}${modes[c.mode].unit}）<input type="number" required step="1" min="${min}" max="${max}" value="${values[i]}"></label><button class="wide primary">确定</button></form>`,
      )
      const input = $('#numeric input')
      input.focus()
      input.select()
      $('#numeric').onsubmit = (e) => {
        e.preventDefault()
        setValue(i, input.valueAsNumber)
        close()
      }
      break
    }
    case 'center':
      groupAction(false)
      break
    case 'applyGroup':
      groupAction(true)
      break
    case 'stop':
      stop()
      break
    case 'arm':
      if (!channels.some(output) || conflicted()) return
      if (sim) {
        armed = true
        actual = values.slice()
        channels.forEach((c, i) => {
          if (output(c)) trace.record(i, actual[i])
        })
        render()
      } else
        sheet(
          '启用硬件输出',
          `<p>${esc(boardName())} · ${templates[id].name} · ${link === 'ble' ? '蓝牙 BLE' : linkNames[link] + ' · ' + esc(addr)}</p>
           ${review(channels.flatMap((c, i) => (output(c) ? [{ i }] : [])))}
           <p>${session?.guarded ? '板端配置了使能输入。' : ''}以上为映射后的可用范围。核对 GPIO、供电和行程，先支撑机构。启用后首次调节即发送指令，停止会撤销驱动力。</p><button class="primary wide" data-act="confirm">确认启用</button>`,
        )
      break
    case 'confirm':
      if (!editable() || sim || conflicted()) return
      close()
      busy = true
      enablingRequested = true
      session?.arm()
      render()
      break
    case 'edit':
      edit(i)
      break
    case 'pin':
      if (templates[id].flex) edit(channels.length, i)
      else toast('点击已绑定的通道可换到 GPIO ' + i)
      break
    case 'new':
      edit(channels.length)
      break
    case 'bench':
      switchTemplate('bench')
      break
    case 'delete':
      if (allowEdit()) storeProject(channels.filter((_, j) => i !== j))
      break
    case 'calibrate':
      calibrate(i)
      break
    case 'unscale':
      fullScale.forEach((v, j) => ($('#calibration').elements['mark' + j].value = v))
      break
    case 'mark0':
    case 'mark1':
      if (actual[i] == null || trace.stale(i)) return toast('等待有效采样')
      $('#calibration').elements[a].value = actual[i]
      break
    case 'dual':
      trace.primary = 0
      trace.compare = 1
      go('wave')
      break
    case 'defaults':
      if (allowEdit())
        sheet(
          '恢复默认映射',
          '<p>这会替换当前板卡在此模板下的本机配置。</p><button class="primary wide" data-act="restore">恢复默认</button>',
        )
      break
    case 'restore':
      if (allowEdit()) storeProject(project(id, caps))
      break
    case 'signal':
      trace.select(i)
      if (page === 'wave') render()
      else go('wave')
      break
    case 'compare':
      trace.compare = trace.compare === i ? null : i
      render()
      break
    case 'span':
      trace.span = i
      trace.cursor = null
      render()
      break
    case 'pause':
      trace.pause()
      render()
      break
    case 'csv':
      exportTrace()
      break
    case 'link':
      if (!busy) {
        cancelScan()
        link = arg
        message = ''
        render()
      }
      break
    case 'certificate':
      showCertificate()
      break
    case 'pickCert':
      close()
      host.document('cert', null)
      break
    case 'forgetCert':
      close()
      host.removeCertificate()
      break
    case 'scan':
      if (scanning) {
        cancelScan()
        render()
        break
      }
      if (!host) return toast('请在 Android 应用内扫描')
      if (!scanning) {
        devices = []
        scanning = true
        $('#found').replaceChildren()
        $('[data-act="scan"]').textContent = '扫描中…'
        host.scan(++attempt)
      }
      break
    case 'ble':
      connect(devices[i])
      break
    case 'connect':
      connect()
      break
    case 'disconnect':
      if (armed || enabling()) {
        disconnectAfterStop = true
        stop()
        break
      }
      endLink('已断开连接', true)
      break
    case 'cancel':
      endLink('已断开连接', true)
      break
    case 'demo':
      demo(arg)
      break
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act],.shade')
  if (!b || b.disabled) return
  host?.tap()
  action(b.dataset.act)
})
document.addEventListener('input', (e) => {
  const t = e.target
  if (t.hasAttribute('data-index')) setValue(+t.dataset.index, t.valueAsNumber)
  if (t.id === 'rate') {
    tuning.speed = +t.value
    $('#speed').textContent = '速度 ' + tuning.speed + '°/s'
  }
  if (t.id === 'addr') addr = t.value
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'rate') save('joystick.' + key(), tuning)
})
window.pinBack = () => {
  if ($('#overlay').childElementCount) close()
  else if (full) action('expand')
  else if (page !== 'console') go('console')
  else return false
  return true
}
window.pinPause = () => {
  if ($('#token')) $('#token').value = ''
  token = ''
  releaseStick()
  if (!sim && session) endLink('已转入后台，连接已关闭')
  if (scanning) {
    cancelScan()
    if (page === 'device') render()
  }
}
window.addEventListener('blur', releaseStick)
window.addEventListener('resize', () => {
  if (page === 'wave') plot(trace)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    releaseStick()
    if (!sim && session) window.pinPause()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.pinBack()
  if (
    e.key === ' ' &&
    !e.repeat &&
    !e.target.closest('input,select,button,textarea') &&
    armed &&
    channels.some(output)
  ) {
    e.preventDefault()
    stop()
  }
})
init()
render()
let lastSample = 0
setInterval(() => {
  const now = performance.now()
  if (joy) {
    const d = stickDelta(
      joy.x,
      joy.y,
      tuning.speed,
      Math.min((now - joy.time) / 1000, 0.075),
      tuning,
    )
    joy.time = now
    templates[id].stick.forEach((i, j) => {
      const c = channels[i]
      const { min, max } = boundsFor(c)
      joy.values[i] = clamp(joy.values[i] + d[j], min, max)
      if (Math.round(joy.values[i]) !== values[i]) setValue(i, joy.values[i])
    })
  }
  session?.tick()
  if (now - lastSample >= 96) {
    lastSample = now
    if (sim) simulate(now)
    else if (session) {
      channels.forEach((c, i) => {
        if (!output(c) && actual[i] != null && trace.stale(i)) {
          actual[i] = null
          if (receiving()) scene?.update(pose())
        }
      })
    }
    if (receiving() && sim && channels.some((c) => !output(c))) scene?.update(pose())
    if (page === 'wave' && trace.frozen) return
    if (page !== 'console' || receiving() || $('#overlay').childElementCount) refresh()
  }
}, 25)
