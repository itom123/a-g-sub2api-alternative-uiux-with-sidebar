import type { Page } from '@playwright/test'
import type { Chart } from 'chart.js'

// Inspect the instance that drew the canvas. Vite uses different file names and
// export names in a release. Keep the browser handle inside this page visit.
export async function withChartLibrary<T>(page: Page, inspect: (library: typeof Chart) => T) {
  const library = await page.evaluateHandle(async () => {
    const moduleUrl = performance.getEntriesByType('resource').map(entry => entry.name).find(name => {
      const url = new URL(name)
      return url.origin === location.origin &&
        /\/(?:chart__js|chart\.js\/dist\/chart|vendor-chart-[\w-]+)\.js$/.test(url.pathname)
    })
    if (!moduleUrl) throw new Error('The page has not loaded Chart.js')
    const exports = await import(/* @vite-ignore */ moduleUrl)
    const native = Object.values(exports).find(value =>
      typeof value === 'function' && 'getChart' in value && 'instances' in value)
    if (!native) throw new Error('Missing Chart.js registry')
    return native as typeof Chart
  })
  try {
    return await library.evaluate(inspect)
  } finally {
    await library.dispose()
  }
}
