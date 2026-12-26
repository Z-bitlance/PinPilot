// Android delegates document access to the system picker. The offline
// preview uses a local Blob URL which is revoked after the browser starts.
export function saveFile(type, content) {
  if (window.PinHost) return window.PinHost.document(type, content)
  const link = document.createElement('a')
  link.download = 'PinPilot-' + Date.now() + '.' + type
  link.href = URL.createObjectURL(
    new Blob([content], { type: type === 'csv' ? 'text/csv' : 'application/json' }),
  )
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

export function openProfile(result) {
  if (window.PinHost) return window.PinHost.document('json', null)
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    if (file.size > 32768) return result('error', '方案文件超过 32 KB')
    try {
      result('json', await file.text())
    } catch {
      result('error', '无法读取文件')
    }
  }
  input.click()
}
