import { palette, modes } from './signals.js'
import { esc } from './view.js'

// Keep the signal chain interactive even when WebGL2 is unavailable.
export function schematic(el, id, channels, initial) {
  const sensor = channels[0].mode === 'A' && id === 'head'
  const count = id === 'bench' ? channels.length : Math.min(3, channels.length)
  const list = channels.slice(0, count)
  const container = document.createElement('div')
  container.className = 'schematic ' + (id === 'bench' ? 'tiles' : '')
  const joint = (x, y, color) =>
    `<circle cx="${x}" cy="${y}" r="8" fill="${color}" stroke="var(--paper)" stroke-width="2"/>`
  const base = `<ellipse cx="80" cy="115" rx="37" ry="7" fill="var(--rail)"/><rect x="54" y="99" width="52" height="15" rx="6" fill="var(--sub)"/><g id="bearing"><ellipse cx="80" cy="99" rx="24" ry="7" fill="${palette[0]}"/><circle id="mark" r="3" fill="white" cy="99"/></g>`
  const arm = `<path d="M80 99V70" stroke="var(--sub)" stroke-width="14"/>
    <g id="pitch"><rect x="73" y="25" width="14" height="45" rx="5" fill="var(--sub)"/>
    <g id="elbow"><rect x="75" y="-20" width="10" height="45" rx="4" fill="var(--sub)"/>
    <path d="M76 -20l-5 -9 3 -8m10 17 5 -9 -3 -8" fill="none" stroke="var(--sub)" stroke-width="4"/></g>${joint(80, 25, palette[2])}</g>${joint(80, 70, palette[1])}`
  const head = `<rect x="72" y="55" width="16" height="47" rx="6" fill="var(--sub)"/><g id="pitch"><rect x="60" y="31" width="54" height="46" rx="12" fill="var(--sub)"/><rect x="110" y="38" width="14" height="32" rx="5" fill="var(--blue)"/><rect id="lamp" x="75" y="24" width="25" height="7" rx="2" fill="${palette[2]}"/></g>${joint(80, 54, palette[1])}`
  container.innerHTML = `${id === 'bench' ? '' : `<svg viewBox="0 -15 160 153" aria-hidden="true">${base}${id === 'arm' ? arm : head}</svg>`}
    <div>${list.map((c, i) => `<button data-act="info:${i}" aria-label="${esc(c.label)} GPIO ${c.pin}" style="--color:${palette[i]}"><span>IO ${c.pin} · ${c.mode}</span><b></b><i></i></button>`).join('')}</div>`
  const buttons = Array.from(container.querySelectorAll('button'))
  const $ = (s) => container.querySelector(s)
  function update(v) {
    if (id !== 'bench') {
      const [pan, tilt, bend] = v
      $('#mark').setAttribute('cx', 80 + 19 * Math.sin(((pan - 90) * Math.PI) / 180))
      if (id === 'arm') {
        $('#pitch').setAttribute('transform', `rotate(${-28 - (tilt - 108) * 0.45} 80 70)`)
        $('#elbow').setAttribute('transform', `rotate(${127 - (bend - 68) * 0.46} 80 25)`)
      } else {
        $('#pitch').setAttribute('transform', `rotate(${(90 - tilt) * (sensor ? 1 : 0.75)} 80 54)`)
        $('#lamp').style.opacity = bend / 100
      }
    }
    list.forEach((c, i) => {
      const b = buttons[i]
      b.querySelector('b').textContent =
        v[i] == null ? '—' : v[i] + (sensor ? '°' : modes[c.mode].unit)
      b.querySelector('i').style.width =
        ((v[i] ?? 0) / (sensor ? 180 : modes[c.mode].max)) * 100 + '%'
    })
  }
  function attach(node) {
    node.replaceChildren(container)
    const label = node.parentElement.querySelector('.modeltitle small')
    label.textContent += ' · 2D'
    node.parentElement.classList.add('flat')
  }
  attach(el)
  update(initial)
  return { channels, attach, update, reset() {}, destroy() {} }
}
