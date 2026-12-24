import { expect, test } from '@playwright/test'
import { glaudState, prepare } from './fixtures'

test('legacy bookmark opens the native workspace and a lost chunk acknowledgement resumes at the confirmed offset', async ({ page },testInfo) => {
  await prepare(page, 'light')
  const chunk = 4194304
  const size = chunk + 17
  const job = { job_id: '20261203T140000Z-abc123', name: 'interview.wav', status: 'done', created_at: '2026-12-03T14:00:00Z', expires_at: '2027-01-02T14:00:00Z' }
  let received = 0
  let published = false
  let speaker = 'Speaker 1'
  const offsets: number[] = []
  const reservationKeys: string[] = []
  await page.route('**/api/v1/glaud/**', async route => {
    const req = route.request()
    const path = new URL(req.url()).pathname.split('/glaud/')[1]
    const method = req.method()
    if (path === 'state') return route.fulfill({ json: { code: 0, data: glaudState } })
    if (method === 'GET') expect(new URL(req.url()).search).toBe('')
    if (path === 'storage') return route.fulfill({ json: { used_bytes: received, limit_bytes: 4294967296, recordings: +published, recording_limit: 200 } })
    if (path === 'jobs') return route.fulfill({ json: { jobs: published ? [job] : [] } })
    if (path === 'uploads') {
      expect(req.postDataJSON().size).toBe(size)
      reservationKeys.push(req.headers()['idempotency-key'])
      if (reservationKeys.length === 1) return route.fulfill({ status: 503, json: {message: 'Connection interrupted'} })
      return route.fulfill({ json: { upload_id: 'test-reservation', chunk_size: chunk, offset: received } })
    }
    if (path === 'uploads/test-reservation' && method === 'GET') return route.fulfill({ json: { offset: received, size } })
    if (path === 'uploads/test-reservation' && method === 'PUT') {
      offsets.push(Number(req.headers()['x-upload-offset']))
      expect(offsets.at(-1)).toBe(received)
      received += req.postDataBuffer()!.length
      if (received === chunk) return route.fulfill({ status: 503, json: { error: 'unconfirmed' } })
      return route.fulfill({ json: { offset: received } })
    }
    if (path === 'uploads/test-reservation/complete') {
      expect(received).toBe(size)
      published = true
      return route.fulfill({ json: { job_id: job.job_id } })
    }
    if (path === 'jobs/' + job.job_id && method === 'GET') return route.fulfill({ json: { ...job,
      speaker_names: { sp1: speaker }, utterances: [{ speaker: 'sp1', display: speaker, start: 5, text: 'A passage about listening.' }] } })
    if (path.endsWith('/speakers')) {
      speaker = req.postDataJSON().names.sp1
      return route.fulfill({ json: { speaker_names: { sp1: speaker } } })
    }
    if (path.endsWith('/export/txt')) return route.fulfill({ contentType: 'text/plain', body: speaker + ': A passage about listening.' })
    if (path === 'jobs/' + job.job_id && method === 'DELETE') { published = false; return route.fulfill({ json: {status: 'deleted'} }) }
    throw new Error('Unexpected media request ' + method + ' ' + path)
  })
  await page.goto('/career-concierge')
  await expect(page).toHaveURL(/\/glaud$/)
  await page.getByLabel('Audio or video file').setInputFiles({ name: job.name, mimeType: 'audio/wav', buffer: Buffer.alloc(size, 0x41) })
  const upload = page.getByRole('button', { name: 'Upload recording', exact: true })
  await upload.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Connection interrupted' })).toBeVisible()
  await upload.click()
  await expect(page.getByRole('heading', {name: job.name})).toBeVisible()
  expect(reservationKeys).toHaveLength(2)
  expect(reservationKeys[0]).toMatch(/^[0-9a-f-]{36}$/)
  expect(reservationKeys[0]).toBe(reservationKeys[1])
  expect(offsets).toEqual([0, chunk])
  await page.getByLabel('Search transcript or speaker').fill('absent')
  await expect(page.getByText('No matching passages.')).toBeVisible()
  await page.getByLabel('Search transcript or speaker').fill('listening')
  await expect(page.getByText('A passage about listening.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({path:testInfo.outputPath('recording-workspace.png'),fullPage:true})
  await page.getByText('Speaker labels', {exact: true}).click()
  await page.getByLabel('sp1', {exact: true}).fill('Reader')
  await page.getByRole('button', {name: 'Save labels'}).click()
  await expect(page.locator('.glaud-passages strong')).toHaveText('Reader')
  const download = page.waitForEvent('download')
  await page.getByRole('button', {name: 'Download transcript'}).click()
  expect((await download).suggestedFilename()).toBe('interview.wav.txt')
  await page.getByRole('button', {name: 'Delete recording', exact:true}).click()
  await page.getByRole('button', {name: 'Delete recording', exact:true}).click()
  await expect(page.getByText('Your uploaded recordings will appear here.')).toBeVisible()
})

test('administrator session manages applications directly and removed members disappear', async ({page},testInfo) => {
  await prepare(page, 'dark', true, 'admin')
  let approved=false, revoked=false, sent=false, reachable=true
  await page.route('**/api/v1/admin/glaud**', async route => {
    const url=new URL(route.request().url()), path=url.pathname
    expect(path.endsWith('/verify')).toBe(false)
    if (path.endsWith('/health')) return route.fulfill({json:{code:0,data:{
      worker_configured:true,worker_reachable:reachable,engine_running:reachable ? true : null,
      last_cleanup_at:'2026-12-03T13:00:00Z',last_reconciled_at:'2026-12-03T12:00:00Z',pending_purges:0,
      usage:reachable ? {used_bytes:1024,reserved_bytes:0,recordings:1} : null,
      limits:reachable ? {user_storage_bytes:2**32,total_storage_bytes:2**34,max_saved_jobs:200,
        max_file_bytes:2**31,chunk_bytes:2**22,max_unfinished_uploads:2,max_active_jobs:5,min_free_bytes:2**30,source_days:7,result_days:30} : null
    }}})
    if (path.endsWith('/approve')) {expect(route.request().postDataJSON().revision).toBe('fixture-request');approved=true}
    if (path.endsWith('/retry-email')) {expect(route.request().postDataJSON().revision).toBe('fixture-grant');sent=true}
    if (path.endsWith('/revoke')) {expect(route.request().postDataJSON().revision).toBe('fixture-grant');revoked=true}
    if (path.endsWith('/glaud')) {
      const visible=!revoked && (url.searchParams.get('view') === 'members' ? approved : !approved)
      return route.fulfill({json:{code:0,data:{enabled:true,approved:+(approved && !revoked),pending:+(!approved && !revoked),total:+visible,page:1,page_size:20,entries:visible ? [{
        user_id:9,username:'Applicant',revision:approved ? 'fixture-grant' : 'fixture-request',email:'applicant@example.invalid',reason:'Interviews',access:approved ? 'approved' : 'pending',delivery:sent ? 'sent' : approved ? 'failed' : 'none'
      }] : []}}})
    }
    return route.fulfill({json:{code:0,data:{success:true}}})
  })
  await page.goto('/admin/glaud')
  await expect(page.getByLabel('Password',{exact:true})).toHaveCount(0)
  await expect(page.getByRole('tab',{name:/Applications/})).toBeVisible()
  await page.getByRole('tab',{name:/Applications/}).click()
  await expect(page.getByText('applicant@example.invalid',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Approve',exact:true}).click()
  await expect(page.getByText('applicant@example.invalid',{exact:true})).toHaveCount(0)
  await page.getByRole('tab',{name:/Members/}).click()
  // Under its head "Approval email" the table says one word and keeps the sentence in its title; a card says the sentence.
  const delivery=(words:string) => testInfo.project.name === 'phone' ? page.getByText(words) : page.getByTitle(words)
  await expect(delivery('Access granted. Approval email delivery failed.')).toBeVisible()
  await page.getByRole('button',{name:'Send approval email again'}).click()
  await expect(delivery('Approval email sent')).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('access-management.png'),fullPage:true})
  await page.locator('.glaud-service-details > summary').click()
  await expect(page.getByText('Worker adapter reachable',{exact:true})).toBeVisible()
  await page.getByText('Configured limits',{exact:true}).click()
  await expect(page.getByText('4 GiB',{exact:true})).toBeVisible()
  reachable=false
  await page.getByRole('button',{name:'Check service'}).click()
  await expect(page.getByText('Worker adapter unavailable')).toBeVisible()
  await page.getByRole('button',{name:'Revoke access',exact:true}).click()
  // The button that does it says what it does.
  await page.getByRole('dialog').getByRole('button',{name:'Revoke access',exact:true}).click()
  await expect(page.getByText('applicant@example.invalid',{exact:true})).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('applicant@example.invalid',{exact:true})).toHaveCount(0)
  await expect(page.getByLabel('Password',{exact:true})).toHaveCount(0)
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(page.getByText('Member capacity',{exact:true})).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a requested workspace stays private until approval and its saved language only changes Glaud', async ({page}) => {
  await prepare(page, 'light')
  let access = 'none'
  let reason = ''
  let language = ''
  let mediaCalls = 0
  const state = () => ({...glaudState, access, preferences:{...glaudState.preferences, language}})
  await page.route('**/api/v1/glaud/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/request')) {
      reason = route.request().postDataJSON().reason
      access = 'pending'
    }
    if (path.endsWith('/request') || path.endsWith('/state')) return route.fulfill({json:{code:0,data:state()}})
    if (path.endsWith('/preferences')) {
      language = route.request().postDataJSON().language
      return route.fulfill({json:{code:0,data:route.request().postDataJSON()}})
    }
    mediaCalls++
    return route.fallback()
  })
  await page.goto('/glaud')
  await page.getByLabel('What would you like to transcribe?').fill('My interview')
  await page.getByRole('button',{name:'Send request'}).click()
  await expect(page.getByText('Your request is awaiting review.')).toBeVisible()
  expect(reason).toBe('My interview')
  expect(mediaCalls).toBe(0)
  access = 'approved'
  await page.getByRole('button',{name:'Refresh',exact:true}).click()
  await page.getByText('Preferences',{exact:true}).click()
  await page.getByLabel('Glaud interface language').selectOption('zh')
  await page.getByRole('button',{name:'Save preferences'}).click()
  await expect(page.getByRole('heading',{name:'我的录音'})).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang','en')
  await page.reload()
  await expect(page.getByRole('heading',{name:'我的录音'})).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang','en')
})

for (const previous of ['rejected','revoked']) {
  test('an account can reapply immediately after '+previous,async({page})=>{
    await prepare(page,'light')
    let access=previous
    await page.route('**/api/v1/glaud/**',async route=>{
      const path=new URL(route.request().url()).pathname
      if(path.endsWith('/request')) access='pending'
      if(path.endsWith('/request') || path.endsWith('/state')) return route.fulfill({json:{code:0,data:{...glaudState,access}}})
      throw new Error('Unapproved account requested media')
    })
    await page.goto('/glaud')
    await page.getByLabel('What would you like to transcribe?').fill('Please review again')
    await page.getByRole('button',{name:'Send request'}).click()
    await expect(page.getByText('Your request is awaiting review.')).toBeVisible()
  })
}
