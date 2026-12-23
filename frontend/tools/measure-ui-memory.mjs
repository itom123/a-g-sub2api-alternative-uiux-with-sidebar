// Run with Node 24 and two local production previews. Send the JSON output
// to a file. Each route gets a fresh browser context and synthetic API data.
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { keys, prepare, response, subscriptionFixtures } from '../e2e/fixtures.ts'

const ports = process.argv.slice(2).map(Number)
if (ports.length !== 2 || ports.some(port => !Number.isInteger(port) || port < 1 || port > 65535) || ports[0] === ports[1]) {
  throw new Error('Usage: node tools/measure-ui-memory.mjs <original-port> <revised-port>')
}

const profiles = [
  { name: 'desktop', width: 1440, height: 1000, scale: 2, locale: 'en', mobile: false },
  { name: 'phone', width: 390, height: 844, scale: 3, locale: 'zh', mobile: true }
]
const paths = [
  '/login', '/keys', '/admin/accounts', '/admin/groups',
  '/dashboard', '/usage', '/admin/dashboard', '/admin/settings'
]

async function populate(page) {
  const stub = (path, data) => page.route(url => url.pathname === '/api/v1' + path,
    route => route.fulfill({ json: { code: 0, data } }))
  await stub('/admin/settings/beta-policy', { rules: [] })
  await stub('/admin/settings/email-templates', { events: [], locales: ['zh', 'en'], placeholders: [] })

  const groups = response('/admin/groups').items
  const items = ['Primary', 'Batch worker', 'Inference pool'].map((name, index) => {
    const group = groups[index % groups.length]
    return {
      name, id: index + 1, platform: 'openai', type: 'apikey', status: index === 1 ? 'inactive' : 'active',
      schedulable: index !== 1, concurrency: 10, current_concurrency: 3, priority: 2, rate_multiplier: 1,
      group_ids: [group.id], groups: [group], credentials: {}, extra: {},
      created_at: keys[0].created_at, updated_at: keys[0].updated_at
    }
  })
  await stub('/admin/accounts', { items, total: items.length, page: 1, page_size: 20, pages: 1 })
}

// Linux only. Identify the active renderer with a short timing mark. Chromium
// also has spare renderers, so the process with the highest RSS can be wrong.
const includeRam = process.env.MEASURE_LINUX_RAM === '1'

async function rendererMemory(page, session) {
  let pid
  const marker = 'ag-renderer-sample'
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const event of value) if (event.name === marker) pid = event.pid
  })
  await session.send('Tracing.start', { categories: 'blink.user_timing', transferMode: 'ReportEvents' })
  await page.evaluate(name => performance.mark(name), marker)
  const complete = once(session, 'Tracing.tracingComplete')
  await session.send('Tracing.end')
  await complete
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('Missing renderer PID')
  const rollup = await readFile('/proc/' + pid + '/smaps_rollup', 'utf8')
  const bytes = field => {
    const row = rollup.split('\n').find(line => line.startsWith(field + ':'))
    if (!row) throw new Error('Missing memory counter ' + field)
    return Number(row.split(/\s+/)[1]) * 1024
  }
  return {
    privateResident: bytes('Private_Clean') + bytes('Private_Dirty'),
    proportionalResident: bytes('Pss'),
    totalResident: bytes('Rss')
  }
}

async function measure(browser, profile, path, port) {
  const baseURL = 'http://127.0.0.1:' + port
  const context = await browser.newContext({
    baseURL, viewport: { width: profile.width, height: profile.height },
    deviceScaleFactor: profile.scale, isMobile: profile.mobile, hasTouch: profile.mobile,
    locale: profile.locale === 'zh' ? 'zh-CN' : 'en-US', reducedMotion: 'no-preference'
  })
  try {
    await context.route(url => url.origin !== baseURL, route => route.abort())
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await prepare(page, 'light', path !== '/login', path.startsWith('/admin/') ? 'admin' : 'user',
      profile.locale, subscriptionFixtures)
    await populate(page)
    await page.goto(path, { waitUntil: 'networkidle', timeout: 60000 })
    await page.locator(path === '/login' ? 'canvas' : 'main').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    // Let the initial chart and sign-in frames settle before sampling.
    await page.waitForTimeout(path === '/login' ? 3000 : 350)
    if (new URL(page.url()).pathname !== path || errors.length) {
      throw new Error('Cannot measure ' + path + ' at ' + page.url() + ' ' + errors.join(', '))
    }
    const data = await page.evaluate(() => {
      const scripts = performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname.endsWith('.js'))
      return {
        decodedJs: scripts.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
        elements: document.getElementsByTagName('*').length,
        canvases: Array.from(document.querySelectorAll('canvas'), canvas => [canvas.width, canvas.height])
      }
    })
    if (!data.decodedJs) throw new Error('No scripts measured on ' + path)
    const session = await context.newCDPSession(page)
    await session.send('HeapProfiler.collectGarbage')
    const heap = await session.send('Runtime.getHeapUsage')
    const counters = await session.send('Memory.getDOMCounters')
    const memory = includeRam ? await rendererMemory(page, session) : {}
    return { ...data, ...memory, jsHeap: heap.usedSize, listeners: counters.jsEventListeners }
  } finally {
    await context.close()
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const results = []
try {
  for (const profile of profiles) {
    for (const path of paths) {
      const samples = { original: [], revised: [] }
      for (let i = 0; i < 3; i++) {
        samples.original.push(await measure(browser, profile, path, ports[0]))
        samples.revised.push(await measure(browser, profile, path, ports[1]))
      }
      const median = (rows, key) => rows.map(row => row[key]).sort((a, b) => a - b)[1]
      const metrics = ['decodedJs', 'jsHeap', 'elements', 'listeners']
      if (includeRam) metrics.push('privateResident', 'proportionalResident', 'totalResident')
      const summarize = rows => Object.fromEntries(metrics.map(key => [key, median(rows, key)]))
      results.push({ profile: profile.name, path, original: summarize(samples.original), revised: summarize(samples.revised), samples })
      process.stderr.write(profile.name + ' ' + path + ' complete\n')
    }
  }
  process.stdout.write(JSON.stringify({ chromium: browser.version(), profiles, results }, null, 2) + '\n')
} finally {
  await browser.close()
}
