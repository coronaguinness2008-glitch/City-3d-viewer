import { build } from 'esbuild'
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const defaultWorkers = Math.max(2, Math.min(4, Math.floor(availableParallelism() / 2)))
async function host() {
  const wasm = join(root, '../web/public/wasm')
  // Resolve even web/src's imports against video/package-lock.json. This
  // avoids two Three copies and needs neither web/node_modules nor web/dist.
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: ['harness/main.ts'],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    plugins: [
      {
        name: 'video-three',
        setup(b) {
          b.onResolve({ filter: /^three(\/|$)/ }, (a) => ({
            path: fileURLToPath(import.meta.resolve(a.path)),
          }))
        },
      },
    ],
  })
  const assets = new Map([
    ['/', ['text/html; charset=utf-8', await readFile(join(root, 'harness/index.html'))]],
    ['/film.js', ['application/javascript', outputFiles[0].contents]],
    ['/wasm/city_core.js', ['application/javascript', await readFile(join(wasm, 'city_core.js'))]],
    ['/wasm/city_core.wasm', ['application/wasm', await readFile(join(wasm, 'city_core.wasm'))]],
  ])
  const server = createServer((req, res) => {
    const data = assets.get(req.url)
    if (!data || req.method !== 'GET') return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': data[0], 'Cache-Control': 'no-store' }).end(data[1])
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

async function captureFrame(page, index, fps, width, height, file) {
  const { meta, png } = await page.evaluate(
    async (args) => {
      const meta = await window.__RENDER_FRAME__(...args)
      const canvas = document.getElementById('film')
      return { meta, png: canvas.toDataURL('image/png').split(',')[1] }
    },
    [index, fps, width, height],
  )
  const bytes = Buffer.from(png, 'base64')
  if (
    meta.frameIndex !== index ||
    bytes.toString('ascii', 1, 4) !== 'PNG' ||
    bytes.readUInt32BE(16) !== width ||
    bytes.readUInt32BE(20) !== height
  )
    throw new Error('Invalid image for frame ' + index)
  await writeFile(file, bytes)
  return meta
}

// Each process owns its own SwiftShader GPU process, WASM heap, shadows and
// lighting. The queue dispatches only integers. Disk order is the edit order.
export async function capture({ frames, width, height, fps, workers = defaultWorkers, onFrame }) {
  const server = await host()
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  const live = new Set()
  let next = 0,
    done = 0,
    failed
  const stop = () => Promise.allSettled([...live].map((b) => b.close()))
  const interrupt = () => {
    failed ??= new Error('Interrupted')
    void stop()
  }
  process.once('SIGINT', interrupt)
  process.once('SIGTERM', interrupt)
  async function worker() {
    const browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (!process.env.CI && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--disable-dev-shm-usage',
      ],
    })
    live.add(browser)
    try {
      if (failed) return
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
      let problem
      function report(msg) {
        problem ??= new Error(String(msg))
        console.error(msg)
      }
      page.on('pageerror', report)
      page.on('console', (m) => {
        if (
          m.type() === 'error' ||
          /shader error|failed to (compile|link)|INVALID_|context lost|framebuffer incomplete/i.test(m.text())
        )
          report(m.text())
      })
      page.on('response', (r) => {
        if (r.status() >= 400) report(r.url() + ' HTTP ' + r.status())
      })
      page.on('requestfailed', (r) => report(r.url() + ' ' + r.failure()?.errorText))
      await page.goto(url)
      await page.waitForFunction(() => typeof window.__RENDER_FRAME__ === 'function')
      while (!failed && next < frames.length) {
        const { index, file } = frames[next++]
        const start = performance.now()
        const abort = new AbortController()
        const meta = await Promise.race([
          captureFrame(page, index, fps, width, height, file),
          delay(180000, null, { signal: abort.signal }).then(() => {
            throw new Error('Timed out at frame ' + index)
          }),
        ]).finally(() => abort.abort())
        if (problem) throw problem
        onFrame?.(meta, ++done, performance.now() - start)
      }
    } finally {
      await browser.close()
      live.delete(browser)
    }
  }
  try {
    const work = Array.from({ length: Math.min(workers, frames.length) }, () =>
      worker().catch(async (e) => {
        failed ??= e
        await stop()
      }),
    )
    await Promise.all(work)
    if (failed) throw failed
    if (done !== frames.length) throw new Error('Frame count mismatch')
  } finally {
    process.off('SIGINT', interrupt)
    process.off('SIGTERM', interrupt)
    await stop()
    server.closeAllConnections()
    server.close()
  }
}
