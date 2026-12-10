import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: 'admin-analytics.spec.ts',
  workers: 1,
  projects: [{ name: 'analytics', use: { viewport: { width: 1440, height: 1000 } } }],
  outputDir: process.env.ANALYTICS_TEST_OUTPUT || 'test-results/analytics',
  reporter: [['list']],
  use: { ...base.use, baseURL: 'http://127.0.0.1:4191' },
  webServer: { command: 'node node_modules/vite/bin/vite.js --config vite.analytics.config.ts --host 127.0.0.1 --port 4191 --strictPort', url: 'http://127.0.0.1:4191', env: { PORTAL_UI_ACCEPTANCE: '1' }, reuseExistingServer: false, timeout: 60000 },
})
