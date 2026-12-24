import { expect, test, type Page } from '@playwright/test'
import { keys, prepare } from './fixtures'
import { gotoPortal } from './page-readiness'

const job = {
  id: 'demo', task_name: 'Studio', status: 'completed', model: 'gemini-3-pro-image-preview', provider: 'gemini',
  item_count: 2, success_count: 1, fail_count: 1, actual_cost: 1234.56, hold_amount: 2000,
  created_at: 1795771800, settled_at: 1795782000, downloaded_at: 1795782110
}
const items = [
  { custom_id: 'studio-A', status: 'succeeded', image_count: 1, prompt_preview: 'A vase in the morning light.' },
  { custom_id: 'long-name-with-a-separate-version-number', status: 'failed', image_count: 0, prompt_preview: 'A garden.' }
]

async function seedCache(page: Page, megabytes: boolean) {
  // Each test has a fresh origin. Exercise the version-one store and both retention limits.
  await page.evaluate(useSizes => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('sub2api-batch-image-preview-cache', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('thumbnails', { keyPath: 'key' }).createIndex('lastAccessedAt', 'lastAccessedAt')
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('thumbnails', 'readwrite')
      const store = tx.objectStore('thumbnails')
      const now = Date.now()
      const blob = new Blob(['fixture'])
      for (let n = 0; n < 123; n++) {
        store.put({
          key: 'cache-' + n, createdAt: now, lastAccessedAt: now - 200 + n,
          size: useSizes ? 1024 * 1024 : blob.size, blob
        })
      }
      store.put({ key: 'expired', blob, size: 1, lastAccessedAt: now, createdAt: now - 4 * 86400000 })
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
  }), megabytes)
}

function cacheKeys(page: Page) {
  return page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const open = indexedDB.open('sub2api-batch-image-preview-cache', 1)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const request = db.transaction('thumbnails').objectStore('thumbnails').getAllKeys()
      request.onerror = () => reject(request.error)
      request.onsuccess = () => { db.close(); resolve(request.result.map(String)) }
    }
  }))
}

for (const locale of ['en', 'zh'] as const) {
  test('batch results fit the dialog and cached previews survive reopening · ' + locale, async ({ page }) => {
    await prepare(page, locale === 'en' ? 'dark' : 'light', true, 'user', locale)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async (text: string) => { document.documentElement.dataset.copiedGuide = text }
      } })
    })
    const sized = locale === 'zh'
    await seedCache(page, sized)
    const key = { ...keys[0], name: 'Studio Production', group: {
      ...keys[0].group, name: 'Product photography group', platform: 'gemini', allow_batch_image_generation: true
    } }
    await page.route(url => url.pathname === '/api/v1/keys', route => route.fulfill({
      json: { code: 0, data: { items: [key], page: 1, page_size: 100, total: 1, pages: 1 } }
    }))
    let reads = 0
    let modelReads = 0
    await page.route(url => url.pathname.includes('/v1/images/batches'), route => {
      const path = new URL(route.request().url()).pathname
      expect(route.request().method()).toBe('GET')
      if (path.endsWith('/models')) modelReads++
      if (path.endsWith('/content')) {
        reads++
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="teal"/></svg>'
        })
      }
      return route.fulfill({ json: path.endsWith('/items') ? { data: items } : path.endsWith('/models')
        ? { data: [{ id: job.model }] } : path.endsWith('/demo') ? job : { data: [job], has_more: false } })
    })
    await gotoPortal(page, '/batch-image')
    const trigger = page.getByText('Studio', { exact: true }).first()
    await expect(trigger).toBeVisible()
    const viewport = page.viewportSize()!
    if (viewport.width < 600) {
      await page.setViewportSize({ width: 320, height: 568 })
      const amount = page.locator('.data-card .batch-cost').first()
      await expect(amount).toBeVisible()
      const split = await page.locator('.data-card .data-card-value').evaluateAll(fields => {
        const range = document.createRange()
        const broken: string[] = []
        for (const field of fields) {
          const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
          while (walker.nextNode()) {
            const text = walker.currentNode.textContent || ''
            for (const token of text.matchAll(/[a-z]{4,}|[¥$][\d.,]+/gi)) {
              range.setStart(walker.currentNode, token.index!)
              range.setEnd(walker.currentNode, token.index! + token[0].length)
              if (new Set(Array.from(range.getClientRects(), box => Math.round(box.y))).size > 1) broken.push(token[0])
            }
          }
        }
        return broken
      })
      expect(split).toEqual([])
    }
    await expect.poll(async () => (await cacheKeys(page)).length).toBe(sized ? 48 : 120)
    const cached = await cacheKeys(page)
    expect(cached).toContain('cache-122')
    expect(cached).not.toContain('expired')
    expect(cached).not.toContain('cache-0')
    await trigger.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(items[1].custom_id)
    await expect(dialog.locator('.ag-reading-grid')).toContainText(locale === 'en' ? '1 succeeded' : '成功 1')
    const buttons = dialog.locator('.batch-detail-actions button')
    await expect(buttons).toHaveCount(2)
    const bounds = await dialog.evaluate(element => {
      const frame = element.querySelector('.modal-content')!.getBoundingClientRect()
      const items = element.querySelector('.batch-items')!
      const offscreen = Array.from(element.querySelectorAll('.batch-detail-actions button, .batch-items td')).filter(el => {
        const box = el.getBoundingClientRect()
        return box.x < frame.x - 1 || box.right > frame.right + 1
      })
      return { offscreen: offscreen.length, extra: Math.max(0, items.scrollWidth - items.clientWidth) }
    })
    expect(bounds).toEqual({ offscreen: 0, extra: 0 })
    const prompt = dialog.locator('.batch-prompt-trigger').first()
    await prompt.press('Enter')
    await expect(page.locator('.batch-prompt-popover button')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.batch-prompt-popover')).toHaveCount(0)
    await expect(prompt).toBeFocused()
    const preview = dialog.locator('.batch-items tbody tr').first().locator('td:nth-child(4) button')
    await preview.click()
    await expect(preview.locator('img')).toBeVisible()
    await expect.poll(() => cacheKeys(page)).toContain('demo:studio-A:0')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await trigger.click()
    await expect(preview.locator('img')).toBeVisible()
    expect(reads).toBe(1)
    expect(modelReads).toBe(0)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: locale === 'zh' ? '创建批量任务' : 'Create batch job' }).click()
    await expect(dialog.locator('.ag-select-full .select-value').first()).toContainText(key.group.name)
    await expect(dialog.locator('.ag-select-full .select-value').last()).toHaveText(job.model)
    expect(modelReads).toBe(1)
    const promptText = 'A vase on white linen. '.repeat(8).trim()
    await dialog.locator('textarea').fill(promptText)
    await dialog.locator('.batch-prompt-fields input[type="text"]').fill('studio-'.repeat(14))
    await dialog.getByRole('button', { name: locale === 'zh' ? '添加' : 'Add', exact: true }).click()
    await expect(dialog.getByText(promptText, { exact: true })).toBeVisible()
    await expect(dialog.locator('.batch-output')).toContainText(locale === 'zh' ? '1 张 · 1 条提示词' : '1 image · 1 prompt')
    const clipped = await dialog.locator('.modal-body, .ag-select-full .select-value, .batch-output, form p').evaluateAll(nodes =>
      nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)
    )
    expect(clipped).toEqual([])
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.getByRole('button', { name: locale === 'zh' ? '使用说明' : 'Usage guide', exact: true }).click()
    const instructions = dialog.locator('textarea[readonly]')
    await expect(instructions).toBeVisible()
    const guide = await instructions.inputValue()
    expect(guide).toContain('/v1/images/batches/{id}/download')
    expect(guide).toContain(locale === 'zh' ? '默认端点' : 'Default endpoint')
    expect(guide).not.toContain('{{')
    expect(guide).not.toContain(key.key)
    expect(/\p{Script=Han}/u.test(guide)).toBe(locale === 'zh')
    await dialog.getByRole('button', { name: locale === 'zh' ? '复制说明' : 'Copy guide', exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.copiedGuide)).toBe(guide)
  })
}

// Until 23 December 2026 the dialog took the images a retry had made off twice: the button was gone while an image was
// still missing, and a second retry paid again for the images the first one had made.
test('a job that was retried keeps its retry in the dialog, and asks only for what is still missing', async ({ page }) => {
  await prepare(page, 'light', true, 'user', 'en')
  const key = { ...keys[0], group: { ...keys[0].group, platform: 'gemini', allow_batch_image_generation: true } }
  await page.route(url => url.pathname === '/api/v1/keys', route => route.fulfill({
    json: { code: 0, data: { items: [key], page: 1, page_size: 100, total: 1, pages: 1 } }
  }))
  const main = { ...job, id: 'main', task_name: 'Catalogue', item_count: 8, success_count: 5, fail_count: 3 }
  const retry = { ...job, id: 'retry', task_name: 'Catalogue retry', parent_batch_id: 'main', item_count: 3, success_count: 2, fail_count: 1, created_at: job.created_at + 60 }
  const entry = (custom_id: string, made: boolean) => ({ custom_id, status: made ? 'succeeded' : 'failed', image_count: made ? 1 : 0, prompt_preview: `Prompt ${custom_id[0]}` })
  const contents = {
    main: [entry('a', true), entry('b', false), entry('c', false), entry('d', false)],
    retry: [entry('b_retry_m1', true), entry('c_retry_m1', true), entry('d_retry_m1', false)]
  }
  const sent: Array<{ parent_batch_id: string; items: Array<{ prompt: string }> }> = []
  await page.route(url => url.pathname.includes('/v1/images/batches'), route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'POST') { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { ...retry, id: 'again', status: 'queued' } }) }
    const id = path.includes('/retry') ? 'retry' : 'main'
    return route.fulfill({ json: path.endsWith('/items') ? { data: contents[id] } : path.endsWith('/batches') ? { data: [retry, main], has_more: false } : id === 'main' ? main : retry })
  })
  await gotoPortal(page, '/batch-image')
  await page.getByRole('button', { name: 'Catalogue', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.ag-reading-grid')).toContainText('7 succeeded')
  await expect(dialog.locator('.batch-items tbody tr')).toHaveCount(7)
  await dialog.locator('.batch-detail-actions').getByRole('button', { name: 'Retry failed items' }).click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0].parent_batch_id).toBe('main')
  expect(sent[0].items.map(item => item.prompt)).toEqual(['Prompt d'])
})
