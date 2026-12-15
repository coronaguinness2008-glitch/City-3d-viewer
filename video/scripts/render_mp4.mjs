import { parseArgs } from 'node:util'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { capture, defaultWorkers, root } from './capture.mjs'
import { settings, combine, encode, verify } from './encoding.mjs'

const { values } = parseArgs({
  options: {
    aspect: { type: 'string' },
    fps: { type: 'string' },
    quality: { type: 'string' },
    duration: { type: 'string' },
    workers: { type: 'string' },
    part: { type: 'string' },
    join: { type: 'string' },
  },
})
const opts = settings(values, defaultWorkers)
const dir = join(root, 'output')
const dest = join(dir, opts.name)
await mkdir(dir, { recursive: true })
await mkdir(join(root, 'tmp'), { recursive: true })
const temp = await mkdtemp(join(root, 'tmp', 'render-'))
const staged = join(temp, 'movie.mp4')

try {
  if (opts.combine) await combine(dir, staged, opts)
  else {
    const frames = Array.from({ length: opts.frames }, (_, i) => ({
      index: opts.begin + i,
      file: join(temp, String(i).padStart(6, '0') + '.png'),
    }))
    console.log('Offline capture', opts)
    const start = performance.now()
    await capture({
      ...opts,
      frames,
      onFrame: (meta, done) => {
        if (done <= 2 || done % 10 === 0 || done === opts.frames)
          console.log(
            `${done}/${opts.frames} · film frame ${meta.frameIndex} · ${Math.round((performance.now() - start) / 1000)}s elapsed`,
          )
      },
    })
    encode(temp, staged, opts)
  }
  const stream = verify(staged, opts)
  await rename(staged, dest)
  console.log('Verified', dest, stream)
} finally {
  await rm(temp, { recursive: true, force: true })
}
