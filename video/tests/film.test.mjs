import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { settings } from '../scripts/encoding.mjs'
import factory from '../../web/public/wasm/city_core.js'

const {
  outputFiles: [bundle],
} = await build({
  entryPoints: [new URL('../harness/Director.ts', import.meta.url).pathname],
  format: 'esm',
  bundle: true,
  write: false,
})
const { direct } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64')
)

test('the 60-second film covers every frame exactly once in both release formats', () => {
  assert.deepEqual(settings({}), {
    width: 1920,
    height: 1080,
    fps: 30,
    frames: 1800,
    begin: 0,
    parts: 1,
    combine: false,
    workers: 2,
    name: 'metropolis_breakdown.mp4',
  })
  for (const fps of [30, 60]) {
    for (const aspect of ['9:16', '16:9'])
      for (const quality of ['720p', '1080p']) {
        let next = 0
        for (let i = 1; i <= 15; i++) {
          const s = settings({ fps, aspect, quality, part: i + '/15' })
          assert.equal(s.begin, next)
          assert.equal(s.width > s.height, aspect === '16:9')
          assert.equal(Math.min(s.width, s.height), quality === '720p' ? 720 : 1080)
          next += s.frames
        }
        assert.equal(next, fps * 60)
      }
  }
  for (const opts of [
    { part: '0/15' },
    { part: '16/15' },
    { duration: '61' },
    { duration: '-1' },
    { quality: '4k' },
    { aspect: '1:1' },
    { fps: 'NaN' },
    { workers: 1 },
  ])
    assert.throws(() => settings(opts))
})

test('both camera paths stay in free space at 60 fps with no discontinuities inside takes', async () => {
  const mod = new WebAssembly.Module(
    readFileSync(new URL('../../web/public/wasm/city_core.wasm', import.meta.url)),
  )
  const core = await factory({
    instantiateWasm(info, next) {
      next(new WebAssembly.Instance(mod, info), mod)
    },
  })
  core._generate(2026)
  assert(core._vertex_count() > 1000000)
  for (const portrait of [false, true]) {
    let prev
    for (let i = 0; i < 3600; i++) {
      const f = direct(i / 60, portrait)
      const { x, y, z } = f.eye
      const j = core._move_player(x, z, 0, 0) >>> 2
      const heap = core.HEAPF32
      assert(Math.hypot(x - heap[j], z - heap[j + 2]) < 0.001, 'Blocked camera at ' + i / 60 + ' seconds')
      assert(y > heap[j + 1] + 0.6)
      const dir = f.focus.clone().sub(f.eye).normalize()
      if (prev?.take === f.take) {
        assert(f.eye.distanceTo(prev.eye) < 0.29, 'Camera jump at ' + i / 60)
        assert(dir.angleTo(prev.dir) < 0.012, 'Aim jump at ' + i / 60)
      }
      prev = { take: f.take, eye: f.eye, dir }
    }
  }
})

test('timing, lighting, both grading wipes and seek order are deterministic', () => {
  const frames = [4, 13, 26, 38, 48, 57.5].map((t) => direct(t, false))
  for (const i of [5, 0, 2, 4, 1, 3]) {
    const f = frames[i]
    assert.deepEqual(direct(f.t, false), f)
    assert.equal(f.chapter, i)
    if ([0, 1, 2, 4].includes(i)) assert(Math.abs(f.wipe - 0.5) < 1e-6)
  }
  assert.equal(frames[1].probes, 1)
  assert.equal(direct(14.5, false).probes, 0)
  assert.equal(direct(33, false).wipe, 0)
  assert.equal(frames[3].altitude, 11)
  assert.equal(direct(45.5, false).second, false)
  assert.equal(frames[4].second, true)
  let last = 90
  for (let i = 32 * 60; i < 44 * 60; i++) {
    const sun = direct(i / 60, false).altitude
    assert(sun <= last)
    last = sun
  }
  assert(last < -10)
})
