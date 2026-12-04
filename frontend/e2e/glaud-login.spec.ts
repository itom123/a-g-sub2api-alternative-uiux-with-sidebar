import { expect, test } from '@playwright/test'
import { prepare, user } from './fixtures'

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
        const dialog=page.getByRole('dialog',{name:'Two-Factor Authentication'})
        await expect(dialog).toBeVisible()
        const digits=dialog.locator('input[maxlength="1"]')
        for(let i=0;i<6;i++) await digits.nth(i).fill('654321'[i])
      }
      await expect(page).toHaveURL(/\/dashboard$/)
      expect(calls).toEqual(mfa ? ['','/2fa'] : [''])
    })
  }
}
