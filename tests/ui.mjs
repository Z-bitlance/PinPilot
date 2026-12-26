import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'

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
    if (await page.locator('#view canvas').count()) {
      const pixels = await page.locator('#view canvas').evaluate((canvas) => {
        const sample = document.createElement('canvas')
        sample.width = sample.height = 96
        const ctx = sample.getContext('2d')
        ctx.drawImage(canvas, 0, 0, 96, 96)
        const rgba = ctx.getImageData(0, 0, 96, 96).data
        // A grid, transparent shadows or HTML callouts alone do not qualify.
        return {
          solid: rgba.filter((v, i) => i % 4 === 3 && v > 210).length,
          size: canvas.width * canvas.height,
        }
      })
      assert.ok(pixels.solid > 95, n + ' model missing from the retained frame')
      assert.ok(pixels.size <= 2048 * 1024, n + ' canvas exceeded pixel budget')
    }
    // Allow slow software rasterization without relaxing the UI action deadlines.
    await page.screenshot({ path: 'build/screens/' + n + '.png', timeout: 25000 })
  }
  await page.waitForSelector('#view canvas')
  await shoot('arm')
  // Model orbit, pinch and reattachment must not change an output.
  const axis = () => page.locator('.axis line').first().getAttribute('x2')
  const initialAxis = await axis()
  const node = await page.locator('#view canvas').elementHandle()
  await node.press('ArrowRight')
  await page.waitForTimeout(140)
  const movedAxis = await axis()
  assert.notEqual(movedAxis, initialAxis)
  await act('stick')
  await page.waitForTimeout(160)
  assert.equal(await axis(), movedAxis)
  assert.equal(await node.evaluate((n) => n === document.querySelector('#view canvas')), true)
  await act('fine')
  await act('reset')
  await page.waitForTimeout(300)
  assert.equal(await axis(), initialAxis)
  const cdp = await page.context().newCDPSession(page)
  const zoomMetric = () =>
    page
      .locator('.tag')
      .nth(2)
      .evaluate((n) => n.style.top)
  const before = await zoomMetric()
  const touch = (type, coords) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: coords.map((x, id) => ({ x, y: 222, id })),
    })
  await touch('touchStart', [161, 223])
  await touch('touchMove', [154, 230])
  await touch('touchMove', [145, 239])
  await touch('touchEnd', [])
  await page.waitForTimeout(220)
  assert.notEqual(await zoomMetric(), before)
  await act('expand')
  assert.equal(await page.locator('.hero.full').count(), 1)
  await act('expand')
  await act('reset')
  assert.equal(await text('#val0'), '90°')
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
  await act('tuneStick')
  await page.selectOption('#tuning [name=curve]', 'fine')
  await page.selectOption('#tuning [name=axis]', 'x')
  await page.locator('#tuning [name=dead]').press('ArrowRight')
  assert.equal(await text('#deadLabel'), '11%')
  await shoot('tuning')
  await page.click('#tuning button[type=submit]')
  assert.match(await text('[data-act=tuneStick]'), /仅 X · 精细/)
  const b = await page.locator('.pad').boundingBox()
  await page.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.6)
  await page.mouse.down()
  await page.waitForTimeout(500)
  await page.mouse.up()
  assert.notEqual(await text('#val0'), '90°')
  assert.equal(await text('#val1'), '90°')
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
  const count = await text('#stat0')
  assert.ok(+count > 5)
  await page.waitForTimeout(420)
  assert.equal(await text('#meter'), first)
  assert.equal(await text('#reading3'), first)
  assert.equal(await text('#stat0'), count)
  const button = await page.locator('[data-act="compare:0"]').boundingBox()
  const series = await page.locator('.series').first().boundingBox()
  assert.ok(button.x > series.x + series.width / 2)
  await act('compare:0')
  assert.equal(await text('#second'), held)
  await act('span:30')
  await page.locator('#trace').press('ArrowLeft')
  assert.equal(await text('#position'), '-0.30 s')
  await page.locator('#trace').click({ position: { x: 200, y: 60 } })
  assert.match(await text('#position'), /^-\d+\.\d+ s$/)
  await act('span:10')
  await page.evaluate(() => window.scrollTo(0, 0))
  await shoot('overlay')
  const download = page.waitForEvent('download')
  await act('csv')
  const csv = await readFile(await (await download).path(), 'utf8')
  assert.match(csv, /^elapsed_ms,gpio,mode,source,logical,wire,unit/)
  assert.equal(csv.split(',A,sim,').length - 1, +count)
  await act('pause')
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
  const fileDownload = page.waitForEvent('download')
  await act('sendJson')
  const filePath = await (await fileDownload).path()
  const fileBytes = await readFile(filePath)
  assert.deepEqual(JSON.parse(fileBytes), json)
  await act('import')
  assert.match(await text('.proposed'), /回转轴/)
  await act('applyProfile')
  await act('profile')
  await act('saveNamed')
  await page.fill('#named input', '桌面机械臂')
  await page.click('#named button[type=submit]')
  assert.match(await text('.entry'), /桌面机械臂/)
  await act('manageNamed:0')
  await page.fill('#named input', '左手臂 <A>')
  await page.click('#named button[type=submit]')
  assert.match(await text('.entry'), /左手臂 <A>/)
  assert.equal(await page.locator('.entry a').count(), 0)
  await act('close')
  await act('settings')
  assert.match(await page.inputValue('#settings'), /PINS = \{4: "S"/)
  await act('close')
  await page.reload()
  await page.waitForSelector('#view canvas')
  assert.match(await text('[data-act="info:0"]'), /回转轴GPIO 4/)
  await act('templates')
  await act('tpl:head')
  await shoot('camera')
  await act('templates')
  await act('tpl:sense')
  await shoot('sensor')
  assert.equal(await page.locator('[data-act=arm],[data-act=stop],[data-act=stick]').count(), 0)
  assert.match(await text('#angle0'), /°/)
  assert.equal(await page.locator('#view .tag').count(), 2)
  await act('calibrate:0')
  await act('mark0:0')
  assert.ok(+(await page.inputValue('[name=mark0]')) > 0)
  await page.fill('[name=mark0]', '30000')
  await page.fill('[name=mark1]', '30000')
  await page.click('#calibration button[type=submit]')
  assert.match(await text('#notice'), /不同/)
  await page.fill('[name=mark0]', '55000')
  await page.fill('[name=mark1]', '10000')
  await shoot('calibrate')
  await page.click('#calibration button[type=submit]')
  await act('dual')
  await act('pause')
  assert.match(await text('#second'), /^\d+$/)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shoot('dual')
  await act('map')
  await act('profile')
  assert.deepEqual(JSON.parse(await page.inputValue('#profile')).channels[0].scale, [55000, 10000])
  await act('close')
  await act('console')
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
  assert.equal(await page.locator('.tag:visible').count(), 5)
  await page.locator('.tag').last().click()
  assert.match(await text('section'), /GPIO/)
  await act('close')
  await act('map')
  for (let n = 5; n < 8; n++) {
    await act('new')
    await page.click('#editor button[type=submit]')
  }
  await act('console')
  assert.equal(await page.locator('.tag:visible').count(), 8)
  await shoot('eight')
  await act('device')
  await act('demo:S3')
  await act('map')
  await act('profile')
  const chooser = page.waitForEvent('filechooser')
  await act('pickJson')
  await (
    await chooser
  ).setFiles({ name: 'trial.json', mimeType: 'application/json', buffer: fileBytes })
  await page.waitForSelector('.proposed')
  assert.match(await text('section'), /2 路需要换针/)
  await shoot('transfer')
  await act('close')
  assert.match(await text('.pageTop'), /实验台/)
  await act('profile')
  await act('library')
  await act('loadNamed:0')
  await act('applyProfile')
  assert.match(await text('.pageTop'), /三轴机械臂/)
  assert.match(await text('.list'), /回转轴/)
  await act('profile')
  assert.deepEqual(
    JSON.parse(await page.inputValue('#profile')).channels.map((c) => c.pin),
    [4, 6, 5, 2, 1],
  )
  await act('library')
  await act('manageNamed:0')
  await act('removeNamed:0')
  await act('eraseNamed')
  assert.equal(await page.locator('.entry').count(), 0)
  await act('close')
  await act('console')
  assert.equal(await text('#val0'), '90°')
  await page.setViewportSize({ width: 350, height: 716 })
  await shoot('small')
  await page.setViewportSize({ width: 1180, height: 780 })
  await shoot('wide')
  for (const [width, height] of [
    [844, 390],
    [667, 340],
    [320, 578],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await shoot('compact-' + width)
    assert.ok(
      await page.evaluate(() => {
        const boxes = Array.from(document.querySelectorAll('.tag:not([hidden])'), (e) =>
          e.getBoundingClientRect(),
        )
        return (
          boxes.length === 3 &&
          boxes.every((b, i) =>
            boxes
              .slice(i + 1)
              .every(
                (c) =>
                  b.right <= c.left || b.left >= c.right || b.top >= c.bottom || b.bottom <= c.top,
              ),
          )
        )
      }),
      'GPIO labels overlap at ' + width,
    )
    const stop = await page.locator('[data-act="stop"]').first().boundingBox()
    assert.ok(stop.y >= 0 && stop.y + stop.height <= height, 'stop must stay in view')
  }
  await act('expand')
  await page.setViewportSize({ width: 1480, height: 900 })
  await shoot('retained')
  await page.locator('#view canvas').evaluate((canvas) => {
    canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
  })
  await page.waitForSelector('#view .schematic')
  await act('expand')
  await act('add:0')
  assert.equal(await text('.schematic button:first-of-type b'), '91°')
  await page.setViewportSize({ width: 360, height: 735 })
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === 'webgl2' ? null : original.call(this, kind, ...args)
    }
  })
  await page.reload()
  await page.waitForSelector('#view .schematic')
  await shoot('flat')
  await act('add:0')
  assert.equal(await text('.schematic button:first-of-type b'), '91°')
  await page.locator('.schematic button').first().click()
  assert.match(await text('section'), /GPIO 4/)
  await act('close')
  await act('templates')
  await act('tpl:bench')
  await shoot('flat-bench')
  assert.deepEqual(errors, [])
  console.log('UI checks passed. Screenshots in build/screens')
} finally {
  await browser.close()
}
