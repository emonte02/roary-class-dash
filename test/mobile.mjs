import { chromium } from 'playwright'
import { build, preview } from 'vite'
import assert from 'node:assert/strict'

// A project site on GitHub Pages serves every game asset below its repository name.
const base = '/roary-class-dash/'
const server = await preview({ base, preview: { port: 0, host: '127.0.0.1', open: false } })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  // Mount the same campus with all its collision meshes in a test-only page.
  // Keep the inspection code and scene references out of the shipped game.
  const [bundle] = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, lib: { entry: 'test/campus.js', formats: ['iife'], name: 'campusTest' } },
  })
  const campus = await browser.newPage()
  await campus.addScriptTag({ content: bundle.output[0].code })
  const count = await campus.evaluate(() => campusTest.check())
  console.log(`Verified driving access and overhead clearance at ${count} drop-offs`)
  await campus.close()

  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const errors = []
  const location = new URL(base, server.resolvedUrls.local[0])
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === location.origin && (!url.pathname.startsWith(base) || response.status() >= 400))
      errors.push(response.status() + ' ' + url.pathname)
  })
  page.setDefaultTimeout(8000)
  await page.goto(location.href)
  const tap = (k) => page.tap('[data-act=' + k + ']:visible')
  const wait = (selector, ms = 5000) => page.waitForSelector(selector, { state: 'visible', timeout: ms })
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 515 }] })
  await tap('help')
  await tap('close')
  await tap('start')
  // The load moves the bar and shows a fact, and never goes back.
  await wait('.trip')
  assert.ok((await page.textContent('.fact p')).length > 20)
  const share = () => page.getAttribute('.trip', 'aria-valuenow').then(Number)
  const first = await share()
  await page.waitForFunction((n) => +document.querySelector('.trip')?.ariaValueNow > n, first, {
    timeout: 60000,
  })
  // A publishing machine has no graphics chip, and prepares the campus slowly.
  await wait('#compass', 240000)
  await page.waitForSelector('#sheet', { state: 'hidden', timeout: 10000 })
  const voice = page.waitForResponse((r) => r.url().includes('/voices/') && r.ok(), { timeout: 45000 })
  assert.ok(!(await page.isVisible('#bearing')))
  await wait('#pedals')
  assert.equal(await page.textContent('#time'), '1:30')
  const gas = await page.locator('#gas').boundingBox()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2 }],
  })
  await page.waitForFunction(() => document.querySelector('#target').textContent.includes(' - '), null, {
    timeout: 18000,
  })
  await touch('touchEnd')
  await wait('#request')
  await voice
  assert.ok((await page.textContent('#request')).length > 0)
  assert.ok(await page.isVisible('#bearing'))
  await tap('camera')
  await page.tap('#map')
  await wait('#atlas')
  await page.selectOption('#findPlace', { label: 'GL · Steven and Dorothea Green Library' })
  await wait('#place img')
  assert.equal(await page.locator('#place button, .travel').count(), 0)
  await tap('resume')
  await tap('pause')
  await tap('retry')
  await wait('#target:text-is("Look for riders")')
  assert.equal(await page.textContent('#time'), '1:30')
  await tap('pause')
  await tap('home')
  console.log('Class Dash pickup, map lock and restart passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.httpServer.close()
}
