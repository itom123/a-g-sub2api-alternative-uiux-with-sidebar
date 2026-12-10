import { defineConfig } from '@playwright/test'
import base from './playwright.config'
export default defineConfig({
 ...base, testMatch:'model-availability-pricing.spec.ts', workers:1,
 projects:[{name:'availability-pricing',use:{viewport:{width:1440,height:1000}}}],
 reporter:[['list']], outputDir: process.env.AVAILABILITY_TEST_OUTPUT || 'test-results/availability-pricing',
 use:{...base.use,baseURL:'http://127.0.0.1:4192'},
 webServer:{command:'node node_modules/vite/bin/vite.js --config vite.analytics.config.ts --host 127.0.0.1 --port 4192 --strictPort',url:'http://127.0.0.1:4192',env:{PORTAL_UI_ACCEPTANCE:'1'},reuseExistingServer:false,timeout:60000}
})
