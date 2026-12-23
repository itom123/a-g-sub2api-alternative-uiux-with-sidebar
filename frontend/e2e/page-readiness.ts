import { expect, type Page, type Request } from '@playwright/test'

/** Track this document's reads, rather than retaining cancelled preparation-page
 * requests forever. Fixtures seed storage before the target loads. */
export function trackPageReads(page: Page) {
  const active = new Set<Request>()
  let documentNavigation: Request | undefined
  const started = (request: Request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documentNavigation = request
      return
    }
    const path = new URL(request.url()).pathname
    if ((path.startsWith('/api/') || path === '/setup/status')
      && path !== '/api/v1/currency' && !/\/(events|stream)(\/|$)/.test(path)) active.add(request)
  }
  const finished = (request: Request) => {
    active.delete(request)
    if (documentNavigation === request) documentNavigation = undefined
  }
  const navigated = (frame: ReturnType<Page['mainFrame']>) => {
    // Vue Router query synchronization also emits framenavigated. Only a
    // committed document request can abandon the previous document's reads.
    if (frame === page.mainFrame() && documentNavigation) {
      active.clear()
      documentNavigation = undefined
    }
  }
  page.on('request', started)
  page.on('requestfinished', finished)
  page.on('requestfailed', finished)
  page.on('framenavigated', navigated)
  return Object.assign(
    () => expect.poll(() => [...active].map(request => new URL(request.url()).pathname),
      { message: 'The current page reads finish before measuring its content' }).toEqual([]),
    {
      pending: () => [...active].map(request => new URL(request.url()).pathname),
      dispose: () => {
        page.off('request', started)
        page.off('requestfinished', finished)
        page.off('requestfailed', finished)
        page.off('framenavigated', navigated)
      },
    },
  )
}

async function navigateReady(page: Page, navigate: () => Promise<unknown>, workspace: boolean) {
  const reads = trackPageReads(page)
  try {
    await navigate()
    await expect(page.locator('#app')).not.toBeEmpty()
    if (workspace) {
      await expect(page.locator('main.ag-workspace')).toBeVisible()
      await expect(page.locator('main.ag-workspace')).not.toBeEmpty()
    }
    await reads()
    await page.evaluate(() => document.fonts.ready)
  } finally {
    reads.dispose()
  }
}

/** Network-idle also waits on unrelated streams/polls. The page contract is its
 * mounted workspace, completed current reads and loaded fonts. */
export function gotoPortal(page: Page, path: string, workspace = true) {
  return navigateReady(page, () => page.goto(path, { waitUntil: 'domcontentloaded' }), workspace)
}

export function reloadPortal(page: Page, workspace = true) {
  return navigateReady(page, () => page.reload({ waitUntil: 'domcontentloaded' }), workspace)
}

/** WebKit can drop a scrollbar as the filters fold, then change its media query.
 * Let the resize and toolbar observers finish before reading the layout. */
export function waitForToolbarLayout(page: Page) {
  return page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  ))
}
