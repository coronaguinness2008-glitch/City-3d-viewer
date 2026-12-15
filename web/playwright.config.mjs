import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const baseURL = 'http://127.0.0.1:4181/City-3d-viewer/'
export default defineConfig({
  testDir: './tests',
  timeout: 480_000,
  workers: 1,
  outputDir: process.env.CITY_TEST_OUTPUT || 'test-results',
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--disable-dev-shm-usage',
      ],
    },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --strictPort --port 4181 --base /City-3d-viewer/',
    url: baseURL,
    reuseExistingServer: false,
  },
})
