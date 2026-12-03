import { expect, test } from '@playwright/test'
import { prepare, user } from './fixtures'

const address = 'fixture@example.invalid'
const password = 'fixture-password'
const emailCode = '123456'
const totpCode = '654321'
const challenge = 'fixture-mfa-challenge'

for (const kind of ['admin email', 'member email', 'member email with MFA', 'password', 'password with MFA'] as const) {
  test('shared sign-in — ' + kind, async ({page}) => {
    await prepare(page, 'light', false)
    const admin = kind === 'admin email'
    const emailMode = kind.includes('email')
    const mfa = admin || kind.endsWith('with MFA')
    const calls: string[] = []
    let mfaAttempts = 0
    const session = {access_token: 'fixture-session', user: {...user, email:address, role:admin ? 'admin' : 'user'}}
    await page.route('**/api/v1/auth/login**', async route => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1/auth/login','')
      calls.push(path)
      const request = route.request().postDataJSON()
      if (path === '/email/start') {
        expect(request.email).toBe(address)
        return route.fulfill({json:{code:0,data:{}}})
      }
      if (path === '' || path === '/email/finish') {
        expect(request).toEqual(path === '' ? {email:address,password} : {email:address,code:emailCode})
        return route.fulfill({json:{code:0,data:mfa ? {
          requires_2fa: true, temp_token:challenge, user_email_masked: 'f***@example.invalid',
          ...(admin ? {requires_password:true} : {})
        } : session}})
      }
      expect(path).toBe(emailMode ? '/email/2fa' : '/2fa')
      expect(request.temp_token).toBe(challenge)
      expect(request.totp_code).toBe(totpCode)
      mfaAttempts++
      if (admin && mfaAttempts === 1) {
        expect(request.password).toBe('wrong-fixture')
        return route.fulfill({status:403,json:{message:'Verification failed'}})
      }
      expect(request.password).toBe(admin ? password : undefined)
      return route.fulfill({json:{code:0,data:session}})
    })
    await page.goto('/login')
    if (emailMode) await page.getByRole('button',{name:'Glaud member email code'}).click()
    await page.locator('#email').fill(address)
    if (emailMode) {
      await page.locator('form button[type=submit]').click()
      await page.locator('#login-code').fill(emailCode)
    } else await page.locator('#password').fill(password)
    await page.locator('form button[type=submit]').click()

    if (mfa) {
      const dialog = page.getByRole('dialog',{name:'Two-Factor Authentication'})
      await expect(dialog).toBeVisible()
      const passwordField = dialog.getByLabel('Password', {exact:true})
      const digits = dialog.locator('input[maxlength="1"]')
      if (admin) await expect(passwordField).toBeFocused()
      else { await expect(passwordField).toHaveCount(0); await expect(digits.first()).toBeFocused() }
      const enterCode = async () => {
        for (let i = 0; i < totpCode.length; i++) await digits.nth(i).fill(totpCode[i])
      }
      await enterCode()
      if (admin) {
        const submit = dialog.getByRole('button',{name:'Sign In',exact:true})
        await expect(submit).toBeDisabled()
        expect(mfaAttempts).toBe(0)
        await passwordField.fill('wrong-fixture')
        await submit.click()
        await expect(page.getByText('Verification failed',{exact:true})).toBeVisible()
        await expect(dialog).toBeVisible()
        await expect(digits.first()).toHaveValue('')
        expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toBe(null)
        await enterCode()
        await passwordField.fill(password)
        await passwordField.press('Enter')
      }
    }
    await expect(page).toHaveURL(emailMode ? /\/glaud$/ : /\/dashboard$/)
    expect(await page.evaluate(() => localStorage.getItem('auth_token'))).toBe('fixture-session')
    const steps = emailMode ? ['/email/start', '/email/finish'] : ['']
    if (mfa) steps.push(emailMode ? '/email/2fa' : '/2fa')
    if (admin) steps.push('/email/2fa')
    expect(calls).toEqual(steps)
  })
}
