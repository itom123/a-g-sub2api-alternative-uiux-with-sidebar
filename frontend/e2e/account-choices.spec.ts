import { expect, test, type Locator } from '@playwright/test'
import { cutChoices, labelIssues } from './field-labels'
import { gotoPortal } from './page-readiness'
import { prepare } from './fixtures'

// A dialog can have no horizontal scrollbar while an icon sticks out of its
// button. Measure the ink and text within each frame, including off-screen rows.
async function choiceIssues(form: Locator) {
  return form.evaluate(async (el) => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const issues: string[] = []
    const body = el.closest<HTMLElement>('.modal-body')!
    if (body.scrollWidth > body.clientWidth + 1) issues.push('dialog body overflow')
    for (const button of el.querySelectorAll<HTMLButtonElement>('.ag-platform-grid button, .ag-choice-grid button')) {
      if (!button.getClientRects().length) continue
      const label = button.innerText.trim()
      const frame = button.getBoundingClientRect()
      const state = button.matches('[role="radio"]') ? 'aria-checked' : 'aria-pressed'
      // The walls are the grid's own 1px gaps (ag-composition.css §13): a room draws no border.
      if (!/^(true|false)$/.test(button.getAttribute(state) || '')) issues.push(label + ' state')
      if (button.scrollWidth > button.clientWidth + 1) issues.push(label + ' content')
      for (const child of button.querySelectorAll('svg, .ag-choice-label, .ag-choice-detail')) {
        const rect = child.getBoundingClientRect()
        if (rect.left < frame.left + 1 || rect.right > frame.right - 1 ||
          rect.top < frame.top + 1 || rect.bottom > frame.bottom - 1) issues.push(label + ' crosses frame')
        if (child.matches('svg') && rect.width < 14) issues.push(label + ' squeezed glyph')
        const range = document.createRange()
        range.selectNodeContents(child)
        for (const line of range.getClientRects()) {
          if (line.left < frame.left + 1 || line.right > frame.right - 1) issues.push(label + ' text')
        }
      }
    }
    return issues
  })
}

for (const locale of ['en', 'zh'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`add account choices fit and keep their state · ${locale} ${theme}`, async ({ page }, info) => {
      test.setTimeout(120_000)
      const phone = info.project.name === 'phone'
      await prepare(page, theme, true, 'admin', locale)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.route(url => url.pathname === '/api/v1/admin/accounts/antigravity/default-model-mapping', route =>
        route.fulfill({ json: { code: 0, data: { 'default-alias': 'default-target' } } }))
      await gotoPortal(page, '/admin/accounts')
      await page.locator('.btn-primary').filter({ hasText: /添加账号|Add Account|Create Account/i }).first().click()
      const form = page.locator('#create-account-form')
      await form.locator('label[for="create-account-name"]').click()
      await expect(form.locator('#create-account-name')).toBeFocused()
      expect(await labelIssues(form)).toEqual([])
      const choices = form.locator('.ag-platform-grid button')
      await expect(choices.filter({ hasText: 'Ollama' })).toHaveCount(1)
      await expect(choices.filter({ hasText: 'Antigravity' })).toHaveCount(1)
      await choices.first().press('End')
      await expect(choices.last()).toBeFocused()
      await page.keyboard.press('Home')
      await expect(choices.first()).toBeFocused()
      await expect(choices.first()).toHaveAttribute('aria-pressed', 'true')
      const method = form.locator('.ag-radio-options input[type=radio][value=oauth]')
      await expect(method).toBeChecked()
      await method.press('ArrowRight')
      await expect(form.locator('.ag-radio-options input[value=setup-token]')).toBeChecked()
      await page.keyboard.press('ArrowLeft')
      await expect(method).toBeChecked()
      const count = await choices.count()
      expect(count).toBeGreaterThanOrEqual(14)
      for (const width of phone ? [639, 390, 360, 320] : [640, 767, 768, 1023, 1024, 1920, 1440]) {
        await page.setViewportSize({ width, height: phone ? 820 : 1000 })
        expect(await choiceIssues(form), `${width}px`).toEqual([])
        const types = form.locator('.ag-choice-grid').first().locator('button')
        await expect(types).toHaveCount(4)
        const columns = await types.evaluateAll(items => new Set(items.map(b => b.getBoundingClientRect().left)).size)
        expect(columns).toBeLessThanOrEqual(2)
        if (width <= 390) expect(columns).toBe(1)
        if (width >= 1024) expect(columns).toBe(2)
        if ([320, 390, 768, 1440].includes(width)) {
          const topRow = await choices.evaluateAll(items => items.filter(item =>
            Math.abs(item.getBoundingClientRect().top - items[0].getBoundingClientRect().top) < 1
          ).length)
          await choices.first().press('ArrowDown')
          await expect(choices.nth(topRow)).toBeFocused()
          await page.keyboard.press('ArrowUp')
          await expect(choices.first()).toBeFocused()
          await types.first().press('ArrowDown')
          await expect(types.nth(columns)).toBeFocused()
          await expect(types.first()).toHaveAttribute('aria-pressed', 'true')
        }
      }
      // Rare settings wait behind one name.
      await form.getByTestId('account-advanced').locator('[data-fold]').click()
      const pause = form.getByRole('switch', { name: locale === 'zh' ? '出错时暂停调度' : 'Pause on error' })
      await pause.press('Space')
      await expect(pause).toBeChecked()
      for (const status of ['529', '429']) {
        await form.getByRole('button', { name: new RegExp(status) }).click()
      }
      const codes = form.locator('input[id*="-rule-error-code-"]')
      await expect(codes).toHaveCount(2)
      await expect(codes.first()).toHaveValue('529')
      await form.getByTestId('temp-unsched-scope-model').first().press('ArrowRight')
      const accountScopes = form.getByTestId('temp-unsched-scope-account')
      await expect(accountScopes.first()).toBeFocused()
      await expect(accountScopes.first()).toBeChecked()
      await expect(accountScopes.last()).not.toBeChecked()
      await form.getByRole('button', { name: locale === 'zh' ? '下移第 1 项' : 'Move item 1 down' }).click()
      await expect(codes.first()).toHaveValue('429')
      await expect(form.locator('.rule-block').last()).toBeFocused()
      await expect(accountScopes.last()).toBeChecked()
      await expect(accountScopes.first()).not.toBeChecked()
      expect(await labelIssues(form)).toEqual([])
      expect(await choiceIssues(form)).toEqual([])
      await form.getByRole('button', { name: locale === 'zh' ? '删除规则 2' : 'Remove rule 2' }).click()
      await expect(codes).toHaveCount(1)
      await expect(form.locator('.rule-block')).toBeFocused()
      await pause.click()
      await expect(pause).not.toBeChecked()
      await expect(codes).toHaveCount(0)
      for (let i = 0; i < count; i++) {
        const option = choices.nth(i)
        if (phone) await option.tap()
        else await option.press('Space')
        await expect(option).toHaveAttribute('aria-pressed', 'true')
        await expect(form.locator('.ag-platform-grid [aria-pressed=true]')).toHaveCount(1)
        if ((await option.innerText()).includes('Gemini')) {
          const advanced = form.getByRole('button', { name: /显示高级选项|Show advanced/i })
          await advanced.click()
          const studio = form.getByTestId('gemini-advanced')
          await expect(studio.locator('button')).toBeDisabled()
          await expect(studio.locator('button')).toHaveAccessibleDescription(/GEMINI_OAUTH_CLIENT_ID/)
          await expect(studio.locator('p')).toBeVisible()
          await expect(studio.locator('dd')).toHaveText([
            'GEMINI_OAUTH_CLIENT_ID', 'GEMINI_OAUTH_CLIENT_SECRET', 'http://localhost:1455/auth/callback',
            'https://www.googleapis.com/auth/generative-language.retriever',
          ])
          expect(await studio.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
        }
        if ((await option.innerText()).includes('Antigravity')) {
          const row = form.locator('.ag-model-mapping').first()
          const fields = row.getByRole('textbox')
          await expect(fields.first()).toHaveValue('default-alias')
          await expect(fields.last()).toHaveValue('default-target')
          const [source, target] = await fields.evaluateAll(els => els.map(e => e.getBoundingClientRect().toJSON()))
          expect(source.width).toBeGreaterThan(140)
          expect(phone ? target.top >= source.bottom : target.left >= source.right).toBeTruthy()
          await fields.last().fill('bad*')
          await expect(fields.last()).toHaveAttribute('aria-invalid', 'true')
          await fields.last().fill('model-variant')
          await expect(fields.last()).not.toHaveAttribute('aria-invalid', 'true')
          await row.getByRole('button').click()
          await expect(row).toHaveCount(0)
        }
        expect(await choiceIssues(form), await option.innerText()).toEqual([])
        expect(await labelIssues(form), await option.innerText()).toEqual([])
      }
      await choices.filter({ hasText: 'Ollama' }).click()
      const endpoints = form.locator('[data-testid^="cn-adaptive-base-url-"]')
      await expect(endpoints).toHaveCount(3)
      const labels = await endpoints.evaluateAll(inputs => inputs.map(input =>
        (input as HTMLInputElement).labels?.[0]?.innerText.trim() || ''
      ))
      expect(labels).not.toContain('')
      expect(new Set(labels).size).toBe(3)
      for (const [index, label] of labels.entries()) {
        await expect(endpoints.nth(index)).toHaveAccessibleName(label)
      }
      const modes = form.locator('.ag-choice-grid').first().locator('button')
      await modes.nth(1).click()
      await expect(modes.nth(0)).toHaveAttribute('aria-pressed', 'false')
      await expect(modes.nth(1)).toHaveAttribute('aria-pressed', 'true')
      expect(await choiceIssues(form)).toEqual([])
      expect(errors).toEqual([])
    })
  }

  test('provider settings show the selected mode in ' + locale, async ({ page }, info) => {
    const phone = info.project.name === 'phone'
    await page.setViewportSize({ width: phone ? 320 : 1440, height: 890 })
    await prepare(page, phone ? 'light' : 'dark', true, 'admin', locale)
    await page.route(url => url.pathname === '/api/v1/admin/accounts/device-slots', route =>
      route.fulfill({ json: { code: 0, data: ['alpha', 'beta'] } }))
    await gotoPortal(page, '/admin/accounts')
    await page.locator('.btn-primary').filter({ hasText: /添加账号|Add Account|Create Account/i }).first().click()
    const form = page.locator('#create-account-form')
    const types = form.locator('.ag-choice-grid').first().locator('button')
    const advanced = form.getByTestId('account-advanced')
    await advanced.locator('[data-fold]').click()
    const slot = advanced.getByRole('switch', { name: locale === 'zh' ? '设备槽位' : 'Device slot', exact: true })
    const selection = advanced.getByRole('combobox', { name: locale === 'zh' ? '槽位名称' : 'Slot name', exact: true })
    await expect(slot).not.toBeChecked()
    await slot.press('Space')
    await expect(slot).toBeChecked()
    await slot.press('Tab')
    await expect(selection).toBeFocused()
    await expect(selection).toHaveValue('alpha')
    await selection.selectOption('beta')
    await expect(selection).toHaveValue('beta')
    expect(await cutChoices(selection)).toEqual([])
    expect(await labelIssues(advanced)).toEqual([])
    await slot.press('Space')
    await expect(selection).toHaveCount(0)
    for (const [name, type] of [['Anthropic', 1], ['OpenAI', 0], ['OpenAI', 1], ['Gemini', 1]] as const) {
      await form.locator('.ag-platform-grid button').filter({ hasText: name }).click()
      await types.nth(type).click()
      await expect(types.nth(type)).toHaveAttribute('aria-pressed', 'true')
      await expect(slot).toHaveCount(0)
      if (name === 'OpenAI') {
        await expect(advanced.locator('.select-trigger').first()).toBeVisible()
      } else {
        const field = form.locator(name === 'Anthropic' ? 'select[id$="-auth-scheme"]' : '[data-testid="gemini-apikey-tier"]')
        await expect(field).toBeVisible()
        await field.selectOption({ index: 1 })
        expect(await cutChoices(field), name).toEqual([])
      }
      expect(await choiceIssues(form), name).toEqual([])
      const issues = await form.locator('.ag-setting-name, .select-value').evaluateAll(elements =>
        elements.filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent?.trim())
      )
      expect(issues, name).toEqual([])
    }
  })

  test('Bedrock and Vertex use localized choices and keep canonical codes in ' + locale, async ({ page }, info) => {
    const zh = locale === 'zh'
    await prepare(page, zh ? 'light' : 'dark', true, 'admin', locale)
    await page.setViewportSize({ width: info.project.name === 'phone' ? 320 : 1440, height: 940 })
    await gotoPortal(page, '/admin/accounts')
    await page.locator('.btn-primary').filter({ hasText: /添加账号|Add Account|Create Account/i }).first().click()
    const form = page.locator('#create-account-form')
    const types = form.locator('.ag-choice-grid').first().locator('button')
    await types.filter({ hasText: 'AWS Bedrock' }).click()
    const regions = form.locator('button[id$="-bedrock-region"]')
    await expect(regions).toHaveAccessibleName(zh ? /AWS 区域.*us-east-1/ : /AWS region.*us-east-1/)
    const choices = page.locator('.select-dropdown-portal [role="option"][aria-disabled="false"]')
    const search = page.locator('.select-dropdown-portal [role=combobox]')
    await regions.click()
    await expect(choices).toHaveCount(23)
    await search.fill(zh ? '东京' : 'Tokyo')
    await expect(choices).toHaveCount(1)
    await expect(choices).toContainText('ap-northeast-1')
    await search.press('Enter')
    await expect(regions).toContainText('ap-northeast-1')
    await regions.click()
    await choices.filter({ hasText: 'us-gov-east-1' }).click()
    await expect(regions).toContainText(zh ? 'GovCloud 美国东部' : 'GovCloud US-East')
    await types.filter({ hasText: 'Agent Platform' }).click()
    await expect(types.filter({ hasText: 'Agent Platform' })).toContainText(zh ? '服务账号' : 'Service account')
    const location = form.locator('button[id$="-vertex-location"]:visible,button[id$="-vertex-location-2"]:visible').first()
    await expect(location).toHaveAccessibleName(zh ? /位置.*global/ : /Location.*global/)
    await location.click()
    await expect(choices).toHaveCount(24)
    await search.fill('australia-southeast1')
    await expect(choices).toHaveCount(1)
    await choices.click()
    await expect(location).toContainText(zh ? '悉尼' : 'Sydney')
    await expect(location).toContainText('australia-southeast1')
    for (const caption of await location.locator('.region-caption, .region-caption span').all()) {
      expect(await caption.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    }
    expect(await form.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  })
}
