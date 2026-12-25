import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'

await mkdir('build/screens', { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 1.5,
    isMobile: true,
    hasTouch: true,
  })
  page.setDefaultTimeout(5500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL('build/www/index.html').href)
  const act = (a) =>
    page
      .locator('[data-act="' + a + '"]')
      .first()
      .click()
  const text = (s) => page.locator(s).textContent()
  async function shoot(n) {
    await page.waitForTimeout(430)
    assert.equal(
      await page.evaluate(() => document.body.scrollWidth <= window.innerWidth),
      true,
      n + ' horizontal overflow',
    )
    await page.screenshot({ path: 'build/screens/' + n + '.png' })
  }
  await page.waitForSelector('#view canvas')
  await shoot('arm')
  await act('add:0')
  assert.equal(await text('#val0'), '91°')
  await act('number:0')
  await page.fill('#numeric input', '134')
  await page.click('#numeric button')
  assert.equal(await text('#val0'), '134°')
  await act('center')
  assert.equal(await text('#val1'), '90°')
  await act('stick')
  await act('theme')
  await shoot('stick')
  const b = await page.locator('.pad').boundingBox()
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.6)
  await page.mouse.down()
  await page.waitForTimeout(500)
  await page.mouse.up()
  assert.notEqual(await text('#val0'), '90°')
  const held = await text('#val0')
  await page.waitForTimeout(220)
  assert.equal(await text('#val0'), held)
  await act('stop')
  assert.ok(await page.isDisabled('#range2'))
  await act('arm')
  await act('theme')
  await act('wave')
  await shoot('signal')
  await act('pause')
  const first = await text('#meter')
  await page.waitForTimeout(420)
  assert.equal(await text('#meter'), first)
  await act('map')
  await shoot('mapping')
  await act('edit:0')
  await page.selectOption('select[name=pin]', '4')
  await page.fill('input[name=label]', '回转轴')
  await page.click('#editor button[type=submit]')
  await act('profile')
  const json = JSON.parse(await page.inputValue('#profile'))
  assert.deepEqual(
    json.channels.slice(0, 2).map((x) => x.pin),
    [4, 3],
  )
  assert.deepEqual(Object.keys(json), ['version', 'board', 'template', 'channels'])
  await act('import')
  await page.reload()
  await page.waitForSelector('#view canvas')
  assert.match(await text('[data-act="info:0"]'), /回转轴GPIO 4/)
  await act('templates')
  await act('tpl:head')
  await shoot('camera')
  await act('templates')
  await act('tpl:bench')
  await act('flip:1')
  assert.equal(await page.getAttribute('#switch1', 'aria-checked'), 'false')
  await act('map')
  await act('new')
  await page.selectOption('select[name=mode]', 'S')
  await page.click('#editor button[type=submit]')
  assert.equal(await page.locator('.list .choice').count(), 5)
  await act('console')
  await shoot('bench')
  await act('device')
  await act('demo:S3')
  await act('templates')
  await act('tpl:arm')
  await page.setViewportSize({ width: 350, height: 716 })
  await shoot('small')
  await page.setViewportSize({ width: 1180, height: 780 })
  await shoot('wide')
  assert.deepEqual(errors, [])
  console.log('UI checks passed. Screenshots in build/screens')
} finally {
  await browser.close()
}
