// Full browser UI against an in-memory Android bridge. The separate device
// fixtures exercise TCP/TLS and GATT with the actual Android transport.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 370, height: 784 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.addInitScript(() => {
    const log = [],
      events = []
    const pins = ['C0 AI', 'C1 AI', 'C3 SPO', 'C4 SPO', 'C5 SPO']
    window.test = { log, events }
    window.PinHost = {
      certificate: () => 'b'.repeat(64),
      theme() {},
      tap() {},
      wifi(seq, ip, tls) {
        window.test.seq = seq
        events.push([ip, tls])
        setTimeout(() => window.pinEvent(seq, 'open', ''), 10)
      },
      send(seq, frame) {
        log.push(frame)
        if (window.test.delayedArm && frame === '+') return
        let response = frame
        if (frame.startsWith('H')) response = 'P2 C3 5 1 1'
        if (frame.startsWith('C')) response = pins[+frame.slice(1)]
        if (frame === 'L0') response = 'L3 S 60 120'
        if (frame === 'R0 A') response = 'V0 A 32000'
        if (frame === 'R1 A') response = 'V1 A 16000'
        if (frame === 'R1 I') response = 'V1 I 1'
        if (frame.startsWith('W')) response = 'V' + frame.slice(1)
        if (frame.startsWith('W') && window.test.inspectWrite) {
          window.test.inspectWrite = false
          document.querySelector('[data-act="info:0"]').click()
          window.test.pending = document.querySelector('#detailAck0').textContent
        }
        setTimeout(() => window.pinEvent(seq, 'frame', response), 5)
      },
      disconnect() {
        log.push('closed')
      },
      document(type, value) {
        window.test.export = { type, value }
      },
    }
  })
  await page.goto(pathToFileURL('build/www/index.html').href)
  const act = (a) =>
    page
      .locator('[data-act="' + a + '"]')
      .first()
      .click()
  const log = () => page.evaluate(() => window.test.log)
  const text = (s) => page.locator(s).textContent()
  const writes = async () => (await log()).filter((x) => x.startsWith('W'))
  async function connect(min = '60', max = '120') {
    await act('device')
    await page.fill('#addr', '192.168.4.1')
    await page.fill('#token', 'TestOnly')
    await act('connect')
    await page.waitForSelector('[data-act="arm"]')
    assert.equal(await page.isDisabled('#range0'), true)
    assert.equal(await page.getAttribute('#range0', 'min'), min)
    assert.equal(await page.getAttribute('#range0', 'max'), max)
  }
  await connect()
  assert.deepEqual((await log()).slice(0, 7), ['HTestOnly', 'C0', 'C1', 'C2', 'C3', 'C4', 'L0'])
  assert.deepEqual(await page.evaluate(() => window.test.events), [['192.168.4.1', true]])
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('TestOnly')), false)
  await act('arm')
  assert.match(await text('.review'), /60° – 120°/)
  assert.match(await text('section'), /使能输入/)
  await act('confirm')
  await page.waitForSelector('#range0:enabled')
  assert.deepEqual(await writes(), [])
  await page.evaluate(() => {
    window.test.inspectWrite = true
  })
  await page.locator('#range0').press('End')
  await page.locator('#detailAck0').filter({ hasText: '板端设定 120°' }).waitFor()
  assert.equal(await page.evaluate(() => window.test.pending), '等待回执')
  await act('close')
  await page.locator('#ack0').filter({ hasText: '120°' }).waitFor()
  assert.equal(await page.isDisabled('[data-act="add:0"]'), true)
  await page.locator('#range0').press('End')
  await act('number:0')
  assert.equal(await page.getAttribute('#numeric input', 'max'), '120')
  await page.fill('#numeric input', '121')
  await page.click('#numeric button')
  assert.ok(await page.locator('#numeric input:invalid').count())
  await act('close')
  assert.deepEqual(await writes(), ['W3 S 120'])
  await act('info:0')
  await page.locator('#overlay [data-act=stop]').click()
  await page.waitForSelector('[data-act="arm"]:enabled')
  assert.ok((await log()).includes('!'))
  await act('map')
  await act('edit:0')
  await page.fill('[name=min]', '130')
  await page.click('#editor button[type=submit]')
  assert.match(await text('#notice'), /限幅/)
  await page.fill('[name=min]', '10')
  await page.fill('[name=max]', '160')
  await page.check('[name=reverse]')
  await page.click('#editor button[type=submit]')
  await act('settings')
  assert.match(await page.inputValue('#settings'), /\(3, "S"\): \(60, 120\)/)
  await act('close')
  await act('console')
  assert.equal(await page.getAttribute('#range0', 'min'), '50')
  assert.equal(await page.getAttribute('#range0', 'max'), '110')
  await act('arm')
  await act('confirm')
  await page.waitForSelector('#range0:enabled')
  await page.locator('#range0').press('Home')
  await page.locator('#ack0').filter({ hasText: '120°' }).waitFor()
  assert.deepEqual(await writes(), ['W3 S 120', 'W3 S 120'])
  await act('stick')
  assert.equal(await text('.stickReport #val0'), '50°')
  assert.equal(await text('.stickReport #ack0'), '板端设定 120°')
  await page.locator('.stickReport').first().click()
  assert.match(await text('section'), /映射输出.*120°/)
  await act('close')
  await act('fine')
  await act('wave')
  assert.equal(await page.locator('nav [data-act="stop"]').count(), 1)
  await act('compare:1')
  assert.ok(await page.locator('#second').count())
  await act('csv')
  await act('disconnect')
  await page.waitForSelector('[data-act="pause"]:disabled')
  assert.deepEqual((await log()).slice(-2), ['!', 'closed'])
  await act('csv')
  const csv = await page.evaluate(() => window.test.export)
  assert.equal(csv.type, 'csv')
  assert.match(csv.value, /,3,S,ack,50,120,degree/)
  assert.doesNotMatch(csv.value, /TestOnly|192\.168\.4/)
  const old = await page.evaluate(() => window.test.seq)
  await connect('50', '110')
  await page.evaluate((seq) => window.pinEvent(seq, 'error', 'stale'), old)
  assert.equal(await text('[data-act="arm"]'), '启用输出')
  await page.evaluate(() => {
    window.test.delayedArm = true
  })
  await act('arm')
  await act('confirm')
  for (let i = 0; i < 20 && (await log()).at(-1) !== '+'; i++) await page.waitForTimeout(12)
  assert.equal((await log()).at(-1), '+')
  await page.evaluate(() => {
    document.querySelector('[data-act=stop]').click()
    window.pinEvent(window.test.seq, 'frame', '+')
  })
  await page.waitForSelector('[data-act="arm"]:enabled')
  assert.ok((await log()).filter((m) => m === '!').length >= 3)
  await page.evaluate(() => window.pinPause())
  assert.equal((await log()).at(-1), 'closed')
  assert.equal((await writes()).length, 2)
  assert.equal(await text('.status'), '已断开')
  await page.evaluate(() => {
    window.test.delayedArm = false
  })
  await connect('50', '110')
  await act('arm')
  await act('confirm')
  await page.waitForSelector('#range0:enabled')
  await page.evaluate(() => window.pinPause())
  assert.equal(await text('.status'), '停止未确认')
  assert.match(await text('.tip'), /未收到停止回执/)
  assert.equal(await page.isDisabled('#range0'), true)
  await act('device')
  assert.equal(await text('.status'), '停止未确认')
  await act('demo:C3')
  assert.equal(await text('.status'), '模拟模式')
  assert.deepEqual(errors, [])
  console.log(
    'Bridge UI passed. Board limits, inverse mapping, stop priority, CSV and stale callbacks',
  )
} finally {
  await browser.close()
}
