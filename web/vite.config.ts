import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
    chunkSizeWarningLimit: 600,
  },
  plugins: [
    {
      name: 'offline-assets',
      apply: 'build',
      writeBundle() {
        const assets = readdirSync('dist/assets').map((file) => './assets/' + file)
        const hash = createHash('sha256')
        for (const file of [
          'index.html',
          'icon.svg',
          'manifest.webmanifest',
          'sw.js',
          'wasm/city_core.js',
          'wasm/city_core.wasm',
          ...assets,
        ])
          hash.update(readFileSync('dist/' + file))
        const script = readFileSync('dist/sw.js', 'utf8')
          .replace('__BUILD_HASH__', hash.digest('hex').slice(0, 16))
          .replace('/* VITE_ASSETS */', assets.map((file) => JSON.stringify(file)).join(','))
        writeFileSync('dist/sw.js', script)
      },
    },
  ],
})
