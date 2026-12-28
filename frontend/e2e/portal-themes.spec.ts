import { gotoPortal, reloadPortal } from './page-readiness'
import { test, expect, type Request } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { hasStoredHarnessOwner, mockHarnessOwner, prepare, user } from './fixtures'
import { audit } from './audit'

// Discover component routes so newly added portal pages automatically join the audit.
const source = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')
const routes = [...source.matchAll(/path: '([^']+)'([\s\S]*?)(?=\n {2}\{|\n\])/g)]
  .filter(([, path, block]) => block.includes('component:') && !path.includes(':') && !path.startsWith('/auth/'))
  .map(([, path, block]) => ({ path, authenticated: !block.includes('requiresAuth: false') }))
routes.push({ path: '/legal/terms', authenticated: false }, { path: '/custom/theme-example', authenticated: true })

for (const theme of ['light', 'dark'] as const) {
  for (const route of routes) {
    test(`${theme} ${route.path}`, async ({ page }, info) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await prepare(page, theme, route.authenticated, route.path.startsWith('/admin') ? 'admin' : 'user')
      if (route.path === '/harness') {
        await test.step('A live profile with Applications disabled hides the entire section', async () => {
          for (const path of ['/api/v1/auth/me', '/api/v1/user/profile']) {
            await page.route(url => url.pathname === path, route => route.fulfill({
              json: { code: 0, data: { ...user, applications_enabled: false } },
            }), { times: 1 })
          }
          let checkedProfile = false
          const managedReads: string[] = []
          const observe = (request: Request) => {
            const path = new URL(request.url()).pathname
            if (path === '/api/v1/auth/me' && new URL(request.frame().url()).pathname === '/harness') checkedProfile = true
            if (path.startsWith('/api/v1/harness/')) managedReads.push(path)
          }
          page.on('request', observe)
          try {
            await gotoPortal(page, route.path)
            expect(new URL(page.url()).pathname).toBe('/dashboard')
            expect(checkedProfile).toBe(true)
            await expect(page.locator('#nav-section-apps, a[href="/harness"], [data-testid="harness-application"], [data-testid="harness-page"], [data-testid="harness-inbox"]')).toHaveCount(0)
            expect(await hasStoredHarnessOwner(page)).toBe(false)
            expect(managedReads).toEqual([])
          } finally {
            page.off('request', observe)
          }
        }, { timeout: 12_000 })
        await test.step('An enabled applicant can request access without loading the private workspace', async () => {
          const managedReads: string[] = []
          const observe = (request: Request) => {
            if (request.url().includes('/api/v1/harness/managed/')) managedReads.push(request.url())
          }
          page.on('request', observe)
          try {
            await gotoPortal(page, route.path)
            const form = page.getByTestId('harness-application')
            await expect(form.getByRole('heading', { name: 'Apply for AG_> Harness' })).toBeVisible()
            await expect(page.locator('#app-sidebar a[href="/harness"] .sidebar-label')).toHaveText('Apply for AG_> Harness')
            await form.getByRole('textbox').fill('Team workspace')
            await page.route('**/api/v1/harness/application', route => {
              expect(route.request().method()).toBe('POST')
              expect(route.request().postDataJSON()).toEqual({ reason: 'Team workspace' })
              return route.fulfill({ json: { code: 0, data: { status: 'pending', revision: 1, reason: 'Team workspace' } } })
            }, { times: 1 })
            await form.getByRole('button', { name: 'Submit application' }).click()
            await expect(form.getByRole('status')).toHaveText('Application pending review')
            await expect(form.getByRole('textbox')).toHaveCount(0)
            await expect(page.locator('[data-testid="harness-page"], [data-testid="harness-inbox"]')).toHaveCount(0)
            expect(managedReads).toEqual([])
          } finally {
            page.off('request', observe)
          }
        })
        await mockHarnessOwner(page)
      }
      // Standalone auth/payment/setup pages share #app, not AppLayout's main.
      await gotoPortal(page, route.path, false)
      if (route.path === '/harness') {
        await expect(page.getByTestId('harness-pending')).toBeVisible()
        await expect(page.getByTestId('harness-page').getByRole('alert')).toHaveCount(0)
        expect(await hasStoredHarnessOwner(page)).toBe(false)
      }
      expect(errors, 'Uncaught startup errors').toEqual([])
      await expect(page.locator('#app')).not.toBeEmpty()
      await expect(page).toHaveURL(new RegExp(`${route.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\?|$)`))
      await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*\bdark\b)/)
      expect(errors, 'Uncaught rendering errors').toEqual([])
      await audit(page, info)
    })
  }

  for (const width of [320, 768, 1024]) {
    test(`${theme} Glaud at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 })
      await prepare(page, theme)
      await gotoPortal(page, '/glaud')
      await expect(page.getByRole('heading', { name: 'Glaud transcription', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Upload recording', exact: true })).toBeDisabled()
      const field = page.getByLabel('Audio or video file')
      expect((await field.boundingBox())!.width).toBeGreaterThan(100)
      const surfaces = await page.locator('.glaud-page :is(.ag-room-state, .ag-figures > div, .glaud-fold, .input)').evaluateAll(elements => elements.map(el => ({ background: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color })))
      expect(surfaces.length).toBeGreaterThan(5)
      for (const surface of surfaces) {
        // Paper stays white in light mode and black in dark mode (owner, 5 December); the palette supplies accents only.
        expect(surface.background).toBe(theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)')
        expect(surface.color).toBe(theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)')
      }
      await audit(page, info)
    })
  }
}

test('theme toggle persists after reload', async ({ page }) => {
  await prepare(page, 'light', false)
  await gotoPortal(page, '/login', false)
  await page.getByRole('button', { name: 'Dark mode', exact: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await reloadPortal(page, false)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Light mode', exact: true }).click()
  await reloadPortal(page, false)
  await expect(page.locator('html')).not.toHaveClass(/dark/)
})

test('system preference applies when no theme is saved', async ({ page }) => {
  await prepare(page, 'light', false)
  await page.addInitScript(() => localStorage.removeItem('theme'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await gotoPortal(page, '/login', false)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).not.toHaveClass(/dark/)
})
