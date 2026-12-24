import {expect,test} from '@playwright/test'
import {prepare} from './fixtures'

test('ClawHub only loads its workspace after approval and allows another application',async({page})=>{
  await prepare(page,'light')
  let approved=false,pending=false,businessCalls=0
  await page.route('**/api/v1/openclaw/**',async route=>{
    const path=new URL(route.request().url()).pathname.split('/openclaw/')[1]
    if(path==='lifecycle') return route.fulfill({json:{code:0,data:{self_service_enabled:approved,can_create:approved,can_delete:false,create_request_pending:pending}}})
    if(path==='access-requests') {
      expect(approved).toBe(false)
      expect(route.request().postDataJSON()).toMatchObject({action:'create',reason:'Private project'})
      pending=true
      return route.fulfill({json:{code:0,data:{id:1,status:'pending'}}})
    }
    businessCalls++
    expect(approved,'No business API before feature approval').toBe(true)
    return route.fulfill({json:{code:0,data:{items:[]}}})
  })
  await page.goto('/connections')
  await expect(page.getByRole('heading',{name:/Request access.*ClawHub/})).toBeVisible()
  await expect(page.getByRole('button',{name:'New workspace',exact:true})).toHaveCount(0)
  expect(businessCalls).toBe(0)
  await page.getByLabel('How would you like to use this feature?').fill('Private project')
  await page.getByRole('button',{name:'Send request'}).click()
  await expect(page.getByText('Your request is awaiting review.')).toBeVisible()
  pending=false // Refusal: an applicant can submit a fresh request immediately.
  await page.getByRole('button',{name:'Refresh',exact:true}).click()
  await page.getByLabel('How would you like to use this feature?').fill('Private project')
  await page.getByRole('button',{name:'Send request'}).click()
  await expect(page.getByText('Your request is awaiting review.')).toBeVisible()
  approved=true;pending=false
  await page.getByRole('button',{name:'Refresh',exact:true}).click()
  await expect(page.getByRole('button',{name:'New workspace',exact:true})).toBeVisible()
  // The button renders before the workspace sends its first request.
  await expect.poll(()=>businessCalls).toBeGreaterThan(0)
  approved=false // Revocation: hide the workspace and offer a new application.
  await page.reload()
  await expect(page.getByRole('heading',{name:/Request access.*ClawHub/})).toBeVisible()
  await expect(page.getByRole('button',{name:'New workspace',exact:true})).toHaveCount(0)
})

test('ClawHub approval adds a current member and revocation removes that member',async({page})=>{
  await prepare(page,'dark',true,'admin')
  let approved=false,pending=true
  const request={id:7,user_id:9,user_email:'claw-applicant@example.invalid',action:'create',reason:'Private project',status:'pending',created_at:'2026-12-04T00:00:00Z'}
  await page.route('**/api/v1/admin/openclaw/**',async route=>{
    const path=new URL(route.request().url()).pathname.split('/admin/openclaw/')[1]
    if(path==='members')return route.fulfill({json:{code:0,data:{items:approved ? [{user_id:9,email:request.user_email,username:'Applicant',granted_at:'2026-12-04T00:00:00Z'}] : []}}})
    if(path==='access-requests')return route.fulfill({json:{code:0,data:{items:pending ? [request] : []}}})
    if(path==='access-requests/7/decision'){
      expect(route.request().postDataJSON().approved).toBe(true);pending=false;approved=true
      return route.fulfill({json:{code:0,data:{...request,status:'approved'}}})
    }
    if(path==='users/9/policy'){
      expect(route.request().postDataJSON().self_service_enabled).toBe(false);approved=false
      return route.fulfill({json:{code:0,data:{user_id:9,self_service_enabled:false}}})
    }
    return route.fulfill({json:{code:0,data:{items:[]}}})
  })
  await page.goto('/admin/openclaw')
  await expect(page.getByRole('heading',{name:'Access requests',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Approve',exact:true}).click()
  await page.getByTestId('fleet-view-members').click()
  const members=page.getByRole('tabpanel',{name:/^Members/})
  await expect(members.getByText(request.user_email,{exact:true})).toBeVisible()
  // Ending somebody's access asks first (as Glaud's does): refusing the question changes nothing.
  await members.getByRole('button',{name:'Revoke ClawHub access',exact:true}).click()
  const question=page.getByRole('dialog',{name:'Revoke ClawHub access'})
  await expect(question).toContainText(request.user_email)
  await expect(question).toContainText('The account has to apply again before it can use ClawHub.')
  await page.keyboard.press('Escape')
  await expect(question).toHaveCount(0)
  expect(approved).toBe(true)
  await members.getByRole('button',{name:'Revoke ClawHub access',exact:true}).click()
  await question.getByRole('button',{name:'Revoke access',exact:true}).click()
  await expect(members.getByText(request.user_email,{exact:true})).toHaveCount(0)
  expect(approved).toBe(false)
  await page.reload()
  await page.getByTestId('fleet-view-members').click()
  await expect(members).toBeVisible()
  await expect(page.getByText(request.user_email,{exact:true})).toHaveCount(0)
})
