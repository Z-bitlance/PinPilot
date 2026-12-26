import { effective } from './signals.js'
import { demos, modes, templates, decodeProfile } from './core.js'
import { saveFile, openProfile } from './files.js'
import { checkName, namedCopy, pinSettings, propose, readLibrary } from './profiles.js'
import { esc } from './view.js'
import { icon } from './icons.js'

const $ = (s) => document.querySelector(s)
const title = (board) => esc(demos[board]?.name || board)
const info = (profile) =>
  `${title(profile.board)} · ${templates[profile.template].name} · ${profile.channels.length} 路`
const actions = (a, b) => `<div class="actions">${a}${b}</div>`
const button = (act, name, style = '') =>
  `<button class="${style}" data-act="${act}">${name}</button>`
const read = () => readLibrary(JSON.parse(localStorage.getItem('pp1.library')))
const copy = (field, toast) => {
  field.select()
  toast(document.execCommand('copy') ? '已复制' : '长按选区复制')
}

export function profileUI({ current, allowEdit, apply, save, sheet, toast }) {
  const snapshot = () => decodeProfile(JSON.stringify(current().profile))
  const saveLibrary = (items) => save('library', items)
  const format = (p) => JSON.stringify(p, null, 2)
  const filesAllowed = () => {
    if (current().linked) {
      toast('连接中请使用本机方案库或粘贴 JSON。文件操作需先断开连接')
      return false
    }
    return true
  }
  function show() {
    const profile = snapshot()
    sheet(
      '通道方案',
      `<p>${info(profile)}。仅包含板型、模板、通道和标定，配对信息与实时数据不会写入方案。</p>
      ${actions(button('library', '本机方案库'), button('saveNamed', '保存为副本', 'primary'))}
      <div class="profileToolbar"><strong>当前配置</strong>${button('sendJson', icon('export', 16) + '导出 JSON')}${button('copy', icon('copy', 16) + '复制')}</div>
      <textarea id="profile" spellcheck="false" maxlength="8192" aria-label="通道方案 JSON"></textarea>
      ${actions(button('pickJson', '打开文件'), button('import', '预览并适配', 'primary'))}
      <p>粘贴或打开其他方案可预览引脚变化。复制使用文本框内容，导出文件与保存副本使用当前已应用的配置。</p>`,
    )
    $('#profile').value = format(profile)
  }
  function preview(text) {
    const { profile, caps, sim, limits, linked } = current()
    const source = decodeProfile(text)
    let plan
    try {
      plan = propose(text, caps, limits)
    } catch (e) {
      sheet(
        '当前板卡无法适配',
        `<p>${info(source)} → ${title(profile.board)}</p><p>${esc(e.message)}。没有修改当前映射。可以保存原方案，待连接兼容的板卡后再使用。</p>${button('keepSource', '保存原方案', 'primary wide')}`,
      )
      $('[data-act="keepSource"]').onclick = (event) => {
        event.stopPropagation()
        nameForm(source)
      }
      return
    }
    const { channels, moved } = plan
    const original = source.channels
    sheet(
      '核对方案',
      `<p>${templates[source.template].name} · ${title(source.board)} → ${title(profile.board)}（${sim ? '模拟' : linked ? '已连接' : '已断开'}）</p>
      <div class="review proposed">${channels
        .map(
          (
            c,
            i,
          ) => `<div><span>${esc(c.label)}<small>${modes[c.mode].name} · ${c.min}–${c.max}${c.reverse ? ' · 反向' : ''}${c.scale ? ' · 已标定' : ''}</small>${effective(c, limits).board ? `<small>板端 ${effective(c, limits).board.join('–')}</small>` : ''}</span>
        <strong>${c.pin !== original[i].pin ? 'GPIO ' + original[i].pin + ' → ' : ''}GPIO ${c.pin}</strong></div>`,
        )
        .join('')}</div>
      <p>${moved ? moved + ' 路需要换针，请先核对实际接线。' : '所有通道保留方案中的引脚编号。'}${original.some((c) => c.scale) ? '换传感器后请重新标定。' : ''}</p>
      <p>应用会替换本机此板卡在「${templates[source.template].name}」下的映射，切换模板并清空当前波形。不会启用或写入输出。</p>
      ${actions(button('keepSource', '保存原方案'), button('applyProfile', '确认应用', 'primary'))}`,
    )
    $('[data-act="keepSource"]').onclick = (event) => {
      event.stopPropagation()
      nameForm(source)
    }
    $('[data-act="applyProfile"]').onclick = (event) => {
      event.stopPropagation()
      if (!allowEdit()) return
      apply(source.template, channels)
    }
  }
  function library() {
    const entries = read()
    sheet(
      '本机方案库',
      `<p>共 ${entries.length} 个副本。切换板型或接入硬件后，仍可在这里选择已保存的方案。</p>
      ${entries.map(({ name, profile }, i) => `<div class="entry"><button data-act="loadNamed:${i}" class="choice"><div><strong>${esc(name)}</strong><small>${info(profile)}</small></div>${icon('right', 16)}</button>${button('manageNamed:' + i, '管理')}</div>`).join('')}
      ${button('saveNamed', '保存当前方案', 'wide primary')}`,
    )
  }
  function nameForm(profile, index = -1) {
    const prior = read()
    const existing = prior[index]
    sheet(
      existing ? '管理方案' : '保存副本',
      `<p>${info(profile)}</p>
    <form id="named"><label>名称<input required name="nickname" maxlength="24" value="${esc(existing?.name || '')}" placeholder="如 桌面机械臂"></label>
    <div class="actions">${existing ? `<button type="button" class="danger" data-act="removeNamed:${index}">删除</button>` : ''}<button type="submit" class="primary">${existing ? '保存名称' : '保存到本机'}</button></div></form>`,
    )
    $('#named').onsubmit = (e) => {
      e.preventDefault()
      try {
        const name = checkName(e.target.elements.nickname.value)
        if (saveLibrary(namedCopy(prior, name, profile, index))) library()
      } catch (e) {
        toast(e.message)
      }
    }
  }
  function remove(index) {
    const entries = read()
    sheet(
      '删除副本',
      `<p>确认从本机删除「${esc(entries[index].name)}」？当前应用的映射会保留。</p>
      ${actions(button('library', '取消'), button('eraseNamed', '确认删除', 'danger'))}`,
    )
    $('[data-act="eraseNamed"]').onclick = (event) => {
      event.stopPropagation()
      if (saveLibrary(entries.filter((_, i) => i !== index))) library()
    }
  }
  function settings() {
    const profile = snapshot()
    const code = pinSettings(profile, current().limits)
    sheet(
      '板端引脚配置',
      `<p>${info(profile)}。以下两项供 MicroPython 的 pinpilot_config.py 使用，只列当前通道各自的模式。</p>
      <textarea id="settings" readonly aria-label="板端配置" spellcheck="false"></textarea>
      <p>请先按原理图确认引脚可用性，并与原有的 OUTPUT_LIMITS 取更严格的范围。手机配置无法验证机械行程。请保留板端联锁和更严格的限制。</p>
      ${button('copySettings', '复制引脚配置', 'wide primary')}`,
    )
    $('#settings').value = code
  }
  return {
    open(text) {
      try {
        preview(text)
      } catch (e) {
        toast(e.message)
      }
    },
    command(a, i) {
      try {
        switch (a) {
          case 'profile':
            show()
            break
          case 'copy':
            copy($('#profile'), toast)
            break
          case 'sendJson':
            if (filesAllowed()) saveFile('json', format(snapshot()))
            break
          case 'pickJson':
            if (filesAllowed()) openProfile(window.pinFile)
            break
          case 'import':
            preview($('#profile').value)
            break
          case 'library':
            library()
            break
          case 'saveNamed':
            nameForm(snapshot())
            break
          case 'loadNamed':
            preview(format(read()[i].profile))
            break
          case 'manageNamed':
            nameForm(read()[i].profile, i)
            break
          case 'removeNamed':
            remove(i)
            break
          case 'settings':
            settings()
            break
          case 'copySettings':
            copy($('#settings'), toast)
            break
          default:
            return false
        }
      } catch (e) {
        toast(e instanceof SyntaxError ? '方案库数据受损，未修改本机记录' : e.message)
      }
      return true
    },
  }
}
