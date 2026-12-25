import { expect, test, type Page } from '@playwright/test'
import { prepare } from './fixtures'
import { audit } from './audit'
const quote={billing_mode:'token',input_price:.000002,output_price:.000008,cache_write_price:.0000025,cache_write_1h_price:null,cache_write_12h_price:.000005,cache_read_price:.0000001,intervals:[]}
const group={id:9,name:'通用',platform:'openai',description:'模型报价',subscription_type:'standard',rate_multiplier:.5,is_exclusive:false,status:'active',peak_rate_enabled:false,peak_start:'',peak_end:'',peak_rate_multiplier:1,image_rate_independent:false,image_rate_multiplier:1,video_rate_independent:false,video_rate_multiplier:1,long_context_pricing_enabled:true}
const baseModels=[{name:'gpt-working',platform:'openai',pricing:quote,official_pricing:quote},{name:'claude-working',platform:'anthropic',pricing:quote,official_pricing:quote}]
async function fixtures(page:Page){
 await page.route('**/setup/status',route=>route.fulfill({json:{needs_setup:false}}))
 let hidden:string[]=[]
 let offline=false
 const writes:string[]=[]
 const updates:Array<{model_pricing:Array<{input_price:number}>}>=[]
 const monitorCalls:URL[]=[]
 const metric={has_observation:true,request_count:0,success_requests:0,error_requests:0,error_rate:0}
 const health=(state:string)=>({overall:state,error_rate:state,minimum_sample:50})
 const channel={id:1,name:'自定义渠道',description:'团队模型',status:'active',group_ids:[9],groups:[group],model_pricing:[{...quote,models:['gpt-working'],platform:'openai',input_price:.000009}],model_mapping:{openai:{'gpt-working':'gpt-working'}},billing_model_source:'requested',restrict_models:false,features:'',features_config:{},apply_pricing_to_account_stats:false,account_stats_pricing_rules:[],created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'}
 await page.route('**/api/v1/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname.replace(/^\/api\/v1/,'')
  let data:unknown
  if(route.request().method()!=='GET')writes.push(path)
  if(path==='/admin/settings/pricing-visibility'){
   if(route.request().method()==='PUT'){const body=route.request().postDataJSON();hidden=body.visible?hidden.filter(p=>p!==body.provider):[...hidden.filter(p=>p!==body.provider),body.provider];data={hidden_providers:hidden,updated_at:new Date().toISOString()}}
   else data={policy:{hidden_providers:hidden},providers:['openai','anthropic'].map(id=>({id,visible:!hidden.includes(id)}))}
  }else if(path==='/model-plaza'){
   data={description:'',groups:[{...group,models:baseModels.map(model=>hidden.includes(model.platform)?{...model,pricing:null,official_pricing:null,pricing_hidden:true}:model)}]}
  }else if(path==='/channels/available')data=[{name:'可用模型',description:'',platforms:[{platform:'openai',groups:[group],supported_models:baseModels}]}]
  else if(path==='/groups/available')data=[group]
  else if(path==='/groups/rates')data={}
  else if(path==='/admin/groups/all')data=[group]
  else if(path==='/admin/channels/pricing/board')data={groups:[{...group,models:baseModels.map(model=>({...model,price_source:'litellm'}))}]}
  else if(path==='/admin/channels')data={items:[channel],total:1,page:1,page_size:20}
  else if(path==='/admin/channels/1'){if(route.request().method()==='PUT'){const body=route.request().postDataJSON();updates.push(body);Object.assign(channel,body)}data=channel}
  else if(path==='/admin/channels/model-pricing')data={...quote,found:true,billing_mode:'token',source_updated_at:'2026-12-10T12:00:00Z'}
  else if(path==='/admin/channels/pricing/catalog')data={items:baseModels.map(m=>({model:m.name,platform:m.platform,pricing:{...quote,found:true}})),total:2,page:1,page_size:50,source_updated_at:'2026-12-10T12:00:00Z'}
  else if(path.startsWith('/channel-monitor-v2/')){
   monitorCalls.push(url)
   if(offline)return route.fulfill({status:503,json:{code:503,message:'offline'}})
   const now=Date.now(),at=new Date(now-60_000).toISOString()
   const end=Math.ceil(now/3_600_000)*3_600_000,part=new Date(end-3_600_000).toISOString()
   const coverage={requested_start:new Date(end-24*3_600_000).toISOString(),requested_end:new Date(end).toISOString(),data_through:at,computed_at:at,aggregation_lag_seconds:60,bucket_seconds:3600,coverage_complete:true}
   if(path.endsWith('/dimensions'))data={platforms:[{value:'openai',label:'OpenAI'}],groups:[group,{...group,id:10,name:'研究'}],models:[]}
   else if(path.endsWith('/matrix'))data={coverage,group_by:'platform_model',items:[['gpt-working','healthy'],['gpt-failing','critical'],['gpt-new','unknown']].map(([model,state])=>({model,platform:'openai',group_id:9,group_name:'通用',metrics:metric,health:health(state),buckets:state==='unknown'?[]:[{bucket_start:part,metrics:metric,health:health(state)}]}))}
   else throw new Error('Unexpected expanded monitoring request: '+path)
  }else if(path==='/currency')return route.fulfill({json:{cnyPerUsd:7,source:'fixture',rateDate:'2026-12-10',updatedAt:'2026-12-10T12:00:00Z',nextRefreshAt:'2099-01-01T00:00:00Z'}})
  else return route.fallback()
  return route.fulfill({json:{code:0,data}})
 })
 return{writes,updates,monitorCalls,offline:()=>{offline=true}}
}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)}

for (const theme of ['light', 'dark'] as const) for (const width of [320, 1440]) {
 test(`AG shell comparison ${theme} ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 1000 })
  await prepare(page, theme, true, 'user', 'zh')
  await fixtures(page)
  const proofs: Record<string, unknown> = {}
  for (const [name, path] of [['usage', '/usage'], ['keys', '/keys'], ['availability', '/monitor']] as const) {
   await page.goto(path)
   await expect(page.locator('main.ag-workspace')).toBeVisible()
   await page.evaluate(() => document.fonts.ready)
   if (name === 'availability') await expect(page.locator('.ins-credits button')).toHaveCount(2)
   const tokens = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const body = getComputedStyle(document.body)
    return { paper: root.getPropertyValue('--ag-paper').trim(), ink: root.getPropertyValue('--ag-ink').trim(), rule: root.getPropertyValue('--ag-rule').trim(), font: body.fontFamily, background: body.backgroundColor }
   })
   proofs[name] = tokens
   if (name !== 'usage') expect(tokens).toEqual(proofs.usage)
   await noOverflow(page)
   await page.screenshot({ path: info.outputPath(`shell-${name}-${theme}-${width}.png`), animations: 'disabled' })
  }
  const shell = page.locator('main.ag-workspace')
  await expect(page.locator('.ag-app-header').getByRole('heading', { name: '模型状态' })).toBeVisible()
  await expect(shell.getByRole('button', { name: '刷新', exact: true })).toBeVisible()
  const signal = await shell.evaluate(element => {
   const label = element.querySelector<HTMLElement>('.ins-state[data-state=issue]')!
   const probe = document.createElement('span'); probe.style.setProperty('color', getComputedStyle(document.documentElement).getPropertyValue('--ag-crit-ink'), 'important'); document.body.append(probe)
   const expected = getComputedStyle(probe).color; probe.remove()
   return { actual: getComputedStyle(label).color, expected }
  })
  expect(signal.actual).toBe(signal.expected)
  // The first dial begins on the first screen.
  expect((await shell.locator('.ins-plate').first().boundingBox())!.y).toBeLessThan(520)
  const { writeFile } = await import('node:fs/promises')
  await writeFile(info.outputPath('AG-shell-comparison.json'), JSON.stringify(proofs, null, 2))
 })
}
for(const theme of ['light','dark'] as const)for(const locale of ['zh','en'] as const)for(const width of [320,1440]){
 test(`availability ${theme} ${locale} ${width}`,async({page},info)=>{
  await page.setViewportSize({width,height:900});await prepare(page,theme,true,'user',locale);const mock=await fixtures(page)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/monitor');const board=page.locator('main.ag-workspace'),rows=board.locator('.ins-credits button');await expect(rows).toHaveCount(2)
  await expect(board.getByRole('tab').nth(1)).toContainText(locale === 'zh' ? '可用' : 'Up')
  await expect(board.getByRole('tab').nth(2)).toContainText(locale === 'zh' ? '异常' : 'Issues')
  await expect(board.getByRole('tab')).toHaveCount(3)
  // What needs a look stands first; a model without a request has no state and is left out.
  await expect(rows.first()).toContainText('gpt-failing')
  await expect(rows.last()).toContainText('gpt-working')
  await expect(board).not.toContainText('gpt-new')
  await noOverflow(page);await page.screenshot({path:info.outputPath(`status-${theme}-${locale}-${width}.png`),fullPage:true})
  await audit(page, info, `status-audit-${theme}-${locale}-${width}`)
  const search=board.getByRole('textbox');await search.fill('gpt-working');await expect(rows).toHaveCount(1);await search.fill('');await expect(rows).toHaveCount(2)
  await board.locator('.ag-record-tools .select-trigger').click();await page.getByRole('option',{name:'通用',exact:true}).click();await expect.poll(()=>mock.monitorCalls.some(u=>u.searchParams.get('group_id')==='9')).toBe(true)
  await expect(board.locator('.ins-state[data-state=ok]')).toHaveCount(1)
  mock.offline();await board.getByRole('button',{name:locale==='zh'?'刷新':'Refresh',exact:true}).click();await expect(board.getByRole('alert')).toBeVisible();await expect(board.locator('.ins-state[data-state=old]')).toHaveCount(2)
  expect(mock.writes).toEqual([]);expect(mock.monitorCalls.every(u=>/\/(matrix|dimensions)$/.test(u.pathname))).toBe(true);expect(errors).toEqual([])
 })
}
for(const theme of ['light','dark'] as const)for(const width of [390,1440]){
 test(`pricing control and maintenance ${theme} ${width}`,async({page},info)=>{
  await page.setViewportSize({width,height:1000});await prepare(page,theme,true,'admin','zh');const mock=await fixtures(page)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/admin/channels/pricing');await expect(page.getByTestId('pricing-desk')).toBeVisible();await expect(page.locator('.ins-desk-models [data-ins]')).toHaveCount(2)
  await audit(page,info,`standard-pricing-audit-${theme}-${width}`)
  await page.goto('/model-plaza?embedded=1');const dial=page.locator('.ins-dial-spoke');await expect(dial).toHaveCount(2);await noOverflow(page)
  await audit(page,info,`plaza-audit-${theme}-${width}`)
  await page.screenshot({path:info.outputPath(`pricing-${theme}-${width}.png`),fullPage:true})
  const provider=page.locator('.ins-dial-bow').filter({hasText:'Anthropic'});await provider.focus();await page.keyboard.press('Enter');await expect(dial).toHaveCount(1);await expect(dial).toHaveAttribute('data-ins','anthropic:claude-working');await page.keyboard.press('Enter');await expect(dial).toHaveCount(2)
  const controls=page.getByTestId('provider-pricing-controls');const opener=page.getByTestId('show-visibility');await opener.click()
  const toggle=controls.getByRole('switch',{name:'OpenAI 展示报价'});await expect(toggle).toHaveAttribute('aria-checked','true');expect(mock.writes).toEqual([])
  await toggle.click();await expect(toggle).toHaveAttribute('aria-checked','false');await expect(page.locator('.ins-undrawn')).toContainText('gpt-working')
  await page.reload();await opener.click();await expect(toggle).toHaveAttribute('aria-checked','false')
  await page.goto('/available-channels');await expect(page.getByTestId('instrument-patch')).toBeVisible();await expect(page.locator('.ins-bay-side[data-side=in] button')).toHaveCount(1);await noOverflow(page);await audit(page,info,`groups-audit-${theme}-${width}`)
  await page.goto('/admin/channels/pricing?view=custom');await expect(page.locator('[data-testid=catalog-mode-custom]')).toHaveAttribute('aria-selected','true')
  await page.getByRole('button',{name:'维护报价',exact:true}).first().click()
  const update=page.getByRole('button',{name:'更新参考价',exact:true}).first();await expect(update).toBeVisible();await update.click();const preview=page.getByTestId('reference-price-preview');await expect(preview).toContainText('目录更新于')
  expect(mock.writes.every(path=>path==='/admin/settings/pricing-visibility')).toBe(true)
  await preview.getByRole('button',{name:'应用到草稿'}).click();await expect(page.getByText('已应用到草稿，请保存渠道。')).toBeVisible()
  expect(mock.writes.every(path=>path==='/admin/settings/pricing-visibility')).toBe(true);expect(errors).toEqual([])
  await page.getByRole('button',{name:'更新',exact:true}).click();await expect.poll(()=>mock.updates.length).toBe(1);expect(mock.updates[0].model_pricing[0].input_price).toBe(.000002)
 })
}
