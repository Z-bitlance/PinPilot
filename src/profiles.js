import { effective } from './signals.js'
import { decodeProfile, matchPins, validate } from './core.js'

// A transfer must keep every configured channel. Never silently drop an input
// simply because it was optional in the original example.
export function propose(text, targetCaps, limits = {}) {
  const source = decodeProfile(text)
  const channels = validate(
    source.template,
    matchPins(source.channels, targetCaps, source.channels.length, limits),
    targetCaps,
  )
  const moved = channels.filter((c, i) => c.pin !== source.channels[i].pin).length
  return { source, channels, moved }
}

export function checkName(name) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 24 ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name)
  )
    throw Error('名称需为 1 到 24 个字符')
  return name.trim()
}

export function readLibrary(data) {
  if (data == null) return []
  if (!Array.isArray(data)) throw Error('本机方案库格式无效')
  return data.map(({ name, profile }) => ({
    name: checkName(name),
    profile: decodeProfile(JSON.stringify(profile)),
  }))
}

export function namedCopy(library, name, profile, index = -1) {
  name = checkName(name)
  if (library.some((item, i) => i !== index && item.name === name))
    throw Error('已有同名方案，请更换名称')
  const item = { name, profile: decodeProfile(JSON.stringify(profile)) }
  if (index === -1) return [item, ...library]
  return library.map((v, i) => (i === index ? item : v))
}

export function pinSettings(profile, boardLimits = {}) {
  const { channels } = decodeProfile(JSON.stringify(profile))
  const pins = channels.map((c) => `${c.pin}: "${c.mode}"`)
  const limited = channels.filter((c) => ['S', 'P'].includes(c.mode))
  const limits = limited.map((c) => {
    const { wireMin, wireMax, conflict } = effective(c, boardLimits)
    if (conflict) throw Error('GPIO ' + c.pin + ' 限幅冲突，请先修正映射')
    return `(${c.pin}, "${c.mode}"): (${wireMin}, ${wireMax})`
  })
  return `PINS = {${pins.join(', ')}}\nOUTPUT_LIMITS = {${limits.join(', ')}}`
}
