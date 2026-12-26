import { demos } from './core.js'
import { icon } from './icons.js'
import { esc } from './view.js'

export const linkNames = { tls: 'Wi-Fi TLS', wifi: 'Wi-Fi 明文', ble: '蓝牙 BLE' }

export function privateIPv4(ip) {
  const parts = ip.split('.')
  if (parts.length !== 4 || parts.some((p) => !/^(0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255))
    return false
  const [a, b] = parts.map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

export function connectionPage({
  sim,
  connected,
  busy,
  link,
  board,
  armed,
  scanning,
  addr,
  theme,
  cert,
  host,
  message,
  normalClose,
  metrics,
  version,
  limits,
  guarded,
  caps,
}) {
  const tls = link === 'tls',
    bluetooth = link === 'ble'
  const status = sim
    ? '离线模拟 · 不发送指令'
    : connected
      ? armed
        ? '输出已启用'
        : '已连接 · 输出锁定'
      : busy
        ? '正在连接'
        : '未连接 · 读数失效'
  const name = esc(demos[board]?.name || board)
  return `<div class="pageTop"><h1>设备</h1><small>PinPilot ${__VERSION__}</small></div>
  <article class="deviceCard"><div class="choice">${icon(sim ? 'cube' : tls ? 'lock' : link, 29)}<div><strong>${name}</strong><small>${status}</small></div>
  ${connected ? '<button data-act="disconnect" class="red" ' + (busy ? 'disabled' : '') + '>断开</button>' : ''}</div>
  ${
    !connected && !busy
      ? `<div class="boards">${Object.entries(demos)
          .map(
            ([k, b]) =>
              `<button class="${sim && board === k ? 'on' : ''}" data-act="demo:${k}">${b.name}</button>`,
          )
          .join('')}</div>`
      : ''
  }
  </article>
  ${
    connected
      ? `<h3>会话详情</h3><article class="deviceCard"><div class="line"><strong>${linkNames[link]}</strong><small>${bluetooth ? 'GATT' : esc(addr)}</small></div>
    <div class="sessionMetrics">${[
      ['rtt', '最近往返'],
      ['reads', '输入回执'],
      ['writes', '输出回执'],
      ['age', '距上次回执'],
      ['frames', '有效帧'],
      ['coalesced', '合并调节'],
    ]
      .map(([id, label]) => `<div><small>${label}</small><b id="stat-${id}">—</b></div>`)
      .join('')}</div>
    <p>协议 P${version} · ${Object.keys(caps).length} 个引脚 · ${Object.keys(limits).length} 条板端限幅。 ${guarded ? '已配置使能输入。' : ''}${tls ? '已验证板卡证书。' : '此会话未启用应用层加密。'}</p>
    <button class="primary wide" data-act="console">打开控制台</button></article>`
      : `<h3>连接开发板</h3><article class="deviceCard">
    <div class="segment links">${Object.entries(linkNames)
      .map(
        ([id, label]) =>
          `<button data-act="link:${id}" class="${id === link ? 'on' : ''}" ${busy ? 'disabled' : ''}>${id === 'tls' ? icon('lock', 14) : ''}${label}</button>`,
      )
      .join('')}</div>
    ${
      tls
        ? `<div class="certLine"><div><strong>${cert ? '已选板卡证书' : '板卡公钥证书'}</strong><small>${cert ? 'SHA-256 · ' + esc(cert.slice(0, 12)) + '…' : 'pinpilot-public.pem'}</small></div>
      <button class="textBtn" data-act="certificate" ${busy ? 'disabled' : ''}>${cert ? '查看与更换' : '导入证书'}</button></div>`
        : '<p class="caution">仅供可信的隔离实验环境使用。此模式会明文发送板端配对码。</p>'
    }
    ${!bluetooth ? `<label>局域网 IPv4<input id="addr" value="${esc(addr)}" inputmode="decimal" spellcheck="false" ${busy ? 'disabled' : ''}></label>` : ''}
    <label>板端配对码<input id="token" type="password" autocomplete="off" maxlength="16" placeholder="8–16 位字母或数字" ${busy ? 'disabled' : ''}></label>
    <button data-act="${busy ? 'cancel' : bluetooth ? 'scan' : 'connect'}" class="primary wide">${busy ? '取消连接' : bluetooth ? (scanning ? '停止扫描' : '扫描附近设备') : tls ? '验证并连接' : '连接明文设备'}</button>
    <div id="found"></div><p class="hint">${host ? (tls ? '证书不匹配时连接会中止。请从可信渠道导入，切勿导入私钥。' : '需运行相同连接模式的 PinPilot 固件。') : '当前为离线预览，实际通信请使用 Android 应用。'}</p>
    </article>`
  }
  ${message ? `<p role="status" class="${busy || normalClose ? '' : 'error'}">${esc(message)}</p>` : ''}
  ${!connected && metrics ? `<div class="recentSession"><small>上次会话</small>接收 ${metrics.frames} 帧 · 输入 ${metrics.reads} 次 · 写入 ${metrics.writes} 次</div>` : ''}
  <h3>界面风格</h3>
  <article class="list">${[
    ['light', '轻盈模式', '明亮界面与柔和动效'],
    ['dark', '工业模式', '深色面板、刻度与高对比读数'],
  ]
    .map(
      ([k, n, desc]) =>
        `<button class="choice" data-act="style:${k}">${icon(k === 'light' ? 'sun' : 'moon')}<div>${n}<small>${desc}</small></div>${theme === k ? icon('check') : ''}</button>`,
    )
    .join('')}</article>`
}

export function updateMetrics(session) {
  const age = Math.max(0, Math.round(performance.now() - session.last))
  for (const [key, v] of Object.entries({ ...session.metrics, age })) {
    const el = document.getElementById('stat-' + key)
    if (el) el.textContent = v + (['age', 'rtt'].includes(key) ? ' ms' : '')
  }
}
