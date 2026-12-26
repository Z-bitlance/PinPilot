import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
await mkdir('build/www', { recursive: true })
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const js = (
  await build({
    define: { __VERSION__: JSON.stringify(version) },
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'chrome92',
  })
).outputFiles[0].text
const css = await readFile('src/ui.css', 'utf8')
const license = await readFile('node_modules/three/LICENSE', 'utf8')
const page = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:"><title>PinPilot · 控制台</title><style>${css}</style></head><body><div id="root"></div><div id="overlay"></div><div id="notice" role="status"></div><!--${license}--><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
await writeFile('build/www/index.html', page)
