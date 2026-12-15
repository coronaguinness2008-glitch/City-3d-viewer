import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { capture, root } from './capture.mjs'

const { values } = parseArgs({
  options: {
    portrait: { type: 'boolean' },
    times: { type: 'string', default: '4,13,26,38,48,57.5' },
    workers: { type: 'string', default: '2' },
    quality: { type: 'string', default: '720p' },
  },
})
const portrait = values.portrait
const dir = join(root, 'tmp', portrait ? 'portrait' : 'landscape')
await mkdir(dir, { recursive: true })
const frames = values.times.split(',').map((v, i) => {
  const t = Number(v)
  if (!Number.isFinite(t) || t < 0 || t > 60) throw new RangeError('Expected 0..60 seconds')
  return { index: Math.round(t * 30), file: join(dir, `${i + 1}-${t}.png`) }
})
const size = values.quality === '1080p' ? [1920, 1080] : [1280, 720]
const [width, height] = portrait ? size.reverse() : size
const workers = Number(values.workers)
if (!Number.isInteger(workers) || workers < 1 || workers > 4) throw new Error('Expected 1..4 workers')
console.log(dir, width, height)
await capture({
  frames,
  width,
  height,
  fps: 30,
  workers,
  onFrame: (meta, i, ms) => console.log(i, Math.round(ms) + 'ms', JSON.stringify(meta)),
})
