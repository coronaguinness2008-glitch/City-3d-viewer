import { test, expect } from '@playwright/test'

// All screenshots are of the production bundle served at the Pages subpath.
const state = (page) =>
  page.evaluate(() => {
    const {
      vertexCount,
      buildings,
      instancedMeshCount,
      instances,
      gi,
      player,
      settings,
      dpr,
      drawCalls,
      triangles,
      renderedFrames,
    } = window.__CITY_DEBUG__
    return {
      vertexCount,
      buildings,
      instancedMeshCount,
      instances,
      gi,
      player,
      settings,
      dpr,
      drawCalls,
      triangles,
      renderedFrames,
    }
  })
const ready = async (page) => {
  await page.waitForFunction(() => window.__CITY_DEBUG__?.ready, undefined, { timeout: 90_000 })
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}
const photo = async (page, info, name) => {
  const png = await page.screenshot({ path: info.outputPath(name + '.png'), scale: 'css', timeout: 120_000 })
  const range = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, 96, 64)
    // Exclude HUD controls from the city comparison.
    const { data } = ctx.getImageData(16, 10, 64, 48)
    let sum = 0,
      low = 255,
      high = 0
    for (let i = 0; i < data.length; i += 4) {
      const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      low = Math.min(low, l)
      high = Math.max(high, l)
      sum += l
    }
    return {
      mean: sum / (64 * 48),
      contrast: high - low,
      glError: document.querySelector('#city').getContext('webgl2').getError(),
    }
  }, png.toString('base64'))
  expect(range.glError).toBe(0)
  expect(range.contrast).toBeGreaterThan(40)
  expect(range.mean).toBeGreaterThan(10)
  expect(range.mean).toBeLessThan(239)
  return range.mean
}
const monitor = (page) => {
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (msg) => {
    if (
      msg.type() === 'error' ||
      /INVALID_|shader error|failed to (compile|link)|framebuffer incomplete|context lost/i.test(msg.text())
    )
      problems.push(msg.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(response.url() + ' ' + response.status())
  })
  return problems
}
const checkGI = (gi) => {
  expect(gi.patches).toBeGreaterThan(5000)
  expect(gi.nodes).toBeGreaterThan(1000)
  expect(gi.mean).toBeGreaterThan(0)
  expect(gi.energy).toHaveLength(4)
  gi.energy.forEach((e, i) => {
    expect(e).toBeGreaterThan(0)
    if (i) expect(e).toBeLessThan(gi.energy[i - 1])
  })
}

test('Wasm, HDR, all periods, GI comparison, four walks and WASD', async ({ page }, info) => {
  const problems = monitor(page)
  await page.goto('./')
  await ready(page)
  const first = await state(page)
  console.log('Initial scene', JSON.stringify(first))
  expect(first.buildings).toBeGreaterThanOrEqual(100)
  expect(first.vertexCount).toBeGreaterThan(1_000_000)
  expect(first.instancedMeshCount).toBeGreaterThanOrEqual(6)
  expect(first.instances.every((n) => n > 0)).toBe(true)
  expect(first.player.eyeHeight).toBeCloseTo(1.65, 2)
  expect(first.settings.altitude).toBe(11)
  expect(first.settings.period).toBe('dusk')
  checkGI(first.gi)
  const dusk = await photo(page, info, 'dusk')
  await page.evaluate(() => window.__CITY_DEBUG__.giEnabled(false))
  await ready(page)
  const direct = await photo(page, info, 'direct')
  console.log('Scene brightness, 3 bounces / direct', dusk, direct)
  expect(dusk - direct).toBeGreaterThan(1)
  await page.evaluate(() => window.__CITY_DEBUG__.giEnabled(true))
  const means = [first.gi.mean]
  for (const period of ['morning', 'day', 'night', 'dusk']) {
    await page.evaluate((p) => window.__CITY_DEBUG__.period(p), period)
    await ready(page)
    const s = await state(page)
    checkGI(s.gi)
    console.log(period, JSON.stringify(s.gi))
    expect(s.settings.period).toBe(period)
    means.push(s.gi.mean)
    if (period !== 'dusk') await photo(page, info, period)
  }
  expect(new Set(means).size).toBe(4)
  for (const i of [0, 2, 3, 1]) {
    await page.evaluate((i) => window.__CITY_DEBUG__.warp(i), i)
    await ready(page)
    const { player } = await state(page)
    expect(player.eyeHeight).toBeCloseTo(1.65, 2)
    expect(player.ground).toBeCloseTo(i === 0 || i === 2 ? 0.15 : 0, 2)
    await photo(page, info, 'warp-' + i)
  }
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  await page.waitForFunction((z) => window.__CITY_DEBUG__.player.z < z - 0.18, first.player.z)
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await page.mouse.move(757, 345)
  await page.mouse.down()
  await page.mouse.move(842, 247)
  await page.mouse.up()
  await page.waitForFunction(() => window.__CITY_DEBUG__.player.pitch > 0.26)
  await photo(page, info, 'keyboard')
  expect(problems).toEqual([])
})

test.describe('Android layout and simultaneous pointers', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2.625,
    viewport: { width: 412, height: 915 },
  })
  test('portrait, landscape, light controls, touch walk and offline PWA', async ({ page, context }, info) => {
    const problems = monitor(page)
    await page.goto('./')
    await ready(page)
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    for (const [w, h] of [
      [412, 915],
      [915, 412],
    ]) {
      await page.setViewportSize({ width: w, height: h })
      await ready(page)
      await photo(page, info, 'mobile-' + w)
      await page.locator('#toggle').tap()
      await expect(page.locator('#menu')).toBeVisible()
      await photo(page, info, 'open-' + w)
      const pad = await page.locator('#stick').boundingBox(),
        menu = await page.locator('#menu').boundingBox()
      expect(menu.x > pad.x + pad.width || menu.y + menu.height < pad.y).toBeTruthy()
      expect(menu.x + menu.width).toBeLessThanOrEqual(w)
      expect(menu.y + menu.height).toBeLessThanOrEqual(h)
      expect(await page.locator('#menu').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThan(2)
      await page.locator('#toggle').tap()
    }
    expect((await state(page)).dpr).toBe(1.25)
    const client = await context.newCDPSession(page)
    const pad = await page.locator('#stick').boundingBox()
    const x = pad.x + pad.width / 2,
      y = pad.y + pad.height / 2
    const before = (await state(page)).player
    const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [{ x, y, id: 1 }])
    await touch('touchStart', [
      { x, y, id: 1 },
      { x: 603, y: 260, id: 2 },
    ])
    await touch('touchMove', [
      { x, y: y - 45, id: 1 },
      { x: 667, y: 235, id: 2 },
    ])
    await page.waitForFunction((p) => {
      const c = window.__CITY_DEBUG__.player
      return c.z < p.z - 0.15 && c.yaw < p.yaw - 0.08 && c.pitch > p.pitch + 0.02
    }, before)
    await touch('touchEnd', [])
    await ready(page)
    await photo(page, info, 'joystick')
    await page.locator('#toggle').tap()
    await page.locator('#gi').tap()
    expect((await state(page)).settings.gi).toBe(false)
    await page.locator('#eco').tap()
    await ready(page)
    const eco = await state(page)
    expect(eco.dpr).toBe(1)
    expect(eco.settings.quality).toBe('eco')
    await page.locator('#high').tap()
    await page.locator('#altitude').fill('26')
    await page.locator('#azimuth').fill('355')
    await page.locator('#wet').fill('0.22')
    await page.locator('#mist').fill('1.3')
    await ready(page)
    const high = await state(page)
    expect(high.settings).toMatchObject({ altitude: 26, azimuth: 355, wet: 0.22, mist: 1.3, quality: 'high' })
    expect(high.dpr).toBe(1.5)
    checkGI(high.gi)
    await page.locator('#warp2').tap()
    await expect(page.locator('#menu')).toBeHidden()
    expect((await state(page)).player.x).toBeCloseTo(89.8, 1)
    await context.setOffline(true)
    await page.reload()
    await ready(page)
    expect((await state(page)).settings.period).toBe('dusk')
    await photo(page, info, 'offline')
    expect(problems).toEqual([])
  })
})
