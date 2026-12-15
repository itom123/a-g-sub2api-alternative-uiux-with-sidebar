import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  workers: 1,
  reporter: 'list',
  timeout: 20000,
  outputDir: '../../test-results',
  use: { baseURL: 'https://portal.invalid', serviceWorkers: 'block', trace: 'on', screenshot: 'on' },
})
