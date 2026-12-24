import { expect, test } from '@playwright/test'
import { prepare, user } from './fixtures'

for (const locale of ['en', 'zh'] as const) {
  test('cancel verification returns to the sign-in control · ' + locale, async ({ page }) => {
    await prepare(page, 'dark', false, 'user', locale)
    await page.route('**/api/v1/auth/login', route => route.fulfill({
      json: { code: 0, data: { requires_2fa: true, temp_token: 'fixture-mfa' } }
    }))
    await page.goto('/login')
    await page.locator('#email').fill('fixture@example.invalid')
    const password = page.locator('#password')
    await password.fill('fixture-password')
    for (const trigger of [password, page.locator('form button[type=submit]')]) {
      await trigger.press('Enter')
      const dialog = page.getByRole('dialog')
      const first = dialog.locator('input[maxlength="1"]').first()
      await expect(first).toBeFocused()
      await first.press('Shift+Tab')
      await expect(dialog.getByRole('button').last()).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(first).toBeFocused()
      await first.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  })
}

test('the keyboard starts in the first field and comes back to the control that asked, not on a touch screen', async ({ page }) => {
  await prepare(page, 'light', false)
  await page.route('**/api/v1/auth/login', route => route.fulfill({ status: 400, json: { code: 400, message: 'fixture refusal' } }))
  await page.goto('/login')
  const email = page.locator('#email')
  const password = page.locator('#password')
  await expect(email).toBeEnabled()
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  // The field is off until the settings are there, so the browser's own autofocus never reaches it.
  await (touch ? expect(email).not.toBeFocused() : expect(email).toBeFocused())
  await email.fill('fixture@example.invalid')
  await password.fill('fixture-password')
  for (const asked of [password, page.locator('form button[type=submit]')]) {
    const answer = page.waitForResponse('**/api/v1/auth/login')
    await asked.press('Enter')
    await answer
    await expect(page.getByRole('alert').filter({ hasText: 'fixture refusal' }).first()).toBeVisible()
    await expect(asked).toBeEnabled()
    await (touch ? expect(asked).not.toBeFocused() : expect(asked).toBeFocused())
  }
})

for (const role of ['user','admin'] as const) {
  for (const mfa of [false,true]) {
    test('ordinary AG sign-in '+role+(mfa ? ' with MFA' : ''),async({page})=>{
      await prepare(page,'light',false)
      const calls:string[]=[]
      const session={access_token:'fixture-session',user:{...user,role}}
      await page.route('**/api/v1/auth/login**',async route=>{
        const path=new URL(route.request().url()).pathname.replace('/api/v1/auth/login','')
        calls.push(path)
        const body=route.request().postDataJSON()
        if(path==='') {
          expect(body).toEqual({email:'fixture@example.invalid',password:'fixture-password'})
          return route.fulfill({json:{code:0,data:mfa ? {requires_2fa:true,temp_token:'fixture-mfa',user_email_masked:'f***@example.invalid'} : session}})
        }
        expect(path).toBe('/2fa')
        expect(body).toEqual({temp_token:'fixture-mfa',totp_code:'654321'})
        return route.fulfill({json:{code:0,data:session}})
      })
      await page.goto('/login')
      await expect(page.getByRole('button',{name:/Glaud|member email code/i})).toHaveCount(0)
      await expect(page.locator('#login-code')).toHaveCount(0)
      await page.locator('#email').fill('fixture@example.invalid')
      await page.locator('#password').fill('fixture-password')
      await page.locator('form button[type=submit]').click()
      if(mfa) {
        const dialog=page.getByRole('dialog',{name:'Two-factor check',exact:true})
        await expect(dialog).toBeVisible()
        const digits=dialog.locator('input[maxlength="1"]')
        for(let i=0;i<6;i++) await digits.nth(i).fill('654321'[i])
      }
      await expect(page).toHaveURL(/\/dashboard$/)
      expect(calls).toEqual(mfa ? ['','/2fa'] : [''])
    })
  }
}
