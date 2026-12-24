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
  else if(path==='/admin/channels')data={items:[channel],total:1,page:1,page_size:20}
  else if(path==='/admin/channels/1'){if(route.request().method()==='PUT'){const body=route.request().postDataJSON();updates.push(body);Object.assign(channel,body)}data=channel}
  else if(path==='/admin/channels/model-pricing')data={...quote,found:true,billing_mode:'token',source_updated_at:'2026-12-10T12:00:00Z'}
  else if(path==='/admin/channels/pricing/catalog')data={items:baseModels.map(m=>({model:m.name,platform:m.platform,pricing:{...quote,found:true}})),total:2,page:1,page_size:50,source_updated_at:'2026-12-10T12:00:00Z'}
  else if(path.startsWith('/channel-monitor-v2/')){
   monitorCalls.push(url)
   if(offline)return route.fulfill({status:503,json:{code:503,message:'offline'}})
   const now=Date.now(),at=new Date(now-60_000).toISOString()
   const coverage={data_through:at,computed_at:at,aggregation_lag_seconds:60,bucket_seconds:60,coverage_complete:true}
   if(path.endsWith('/dimensions'))data={platforms:[{value:'openai',label:'OpenAI'}],groups:[group,{...group,id:10,name:'研究'}],models:[]}
   else if(path.endsWith('/matrix'))data={coverage,group_by:'platform_group_model',items:[['gpt-working','healthy'],['gpt-failing','critical'],['gpt-new','unknown']].map(([model,state])=>({model,platform:'openai',group_id:9,group_name:'通用',metrics:metric,health:health(state),buckets:state==='unknown'?[]:[{bucket_start:at,metrics:metric,health:health(state)}]}))}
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
   if (name === 'availability') await expect(page.locator('.availability-row')).toHaveCount(3)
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
  const shell = page.getByTestId('model-availability')
  await expect(page.locator('.ag-app-header').getByRole('heading', { name: '模型状态' })).toBeVisible()
  await expect(shell.getByRole('button', { name: '刷新状态', exact: true })).toBeVisible()
  const signal = await shell.evaluate(element => {
   const label = element.querySelector<HTMLElement>('[data-state=issues] .availability-result strong')!
   const root = getComputedStyle(document.documentElement)
   const probe = document.createElement('span'); probe.style.setProperty('color',root.getPropertyValue('--ag-crit-ink'),'important'); document.body.append(probe)
   const expected = getComputedStyle(probe).color; probe.remove()
   const second = element.querySelectorAll('.availability-row')[1]
   return { actual:getComputedStyle(label).color, expected, rule:getComputedStyle(second,'::before').height }
  })
  expect(signal.actual).toBe(signal.expected)
  expect(signal.rule).toBe('1px')
  await expect(shell.locator('#availability-basis')).toHaveCount(0)
  const first = await shell.locator('.availability-row').first().boundingBox()
  expect(first!.y).toBeLessThan(520)
  const { writeFile } = await import('node:fs/promises')
  await writeFile(info.outputPath('AG-shell-comparison.json'), JSON.stringify(proofs, null, 2))
 })
}
for(const theme of ['light','dark'] as const)for(const locale of ['zh','en'] as const)for(const width of [320,1440]){
 test(`availability ${theme} ${locale} ${width}`,async({page},info)=>{
  await page.setViewportSize({width,height:900});await prepare(page,theme,true,'user',locale);const mock=await fixtures(page)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/monitor');const board=page.getByTestId('model-availability');await expect(board.locator('.availability-row')).toHaveCount(3)
  await expect(board.locator('.availability-summary button').nth(1)).toContainText(locale === 'zh' ? '可用' : 'Up')
  await expect(board.locator('.availability-summary button').nth(2)).toContainText(locale === 'zh' ? '异常' : 'Issues')
  await expect(board.locator('.availability-summary button').nth(3)).toContainText(locale === 'zh' ? '待观测' : 'Unknown')
  await expect(board.locator('[data-state=issues]')).toContainText('gpt-failing')
  await expect(board.locator('[data-state=available]')).toContainText('gpt-working')
  await expect(board.locator('[data-state=unknown]')).toContainText('gpt-new')
  await expect(board.locator('#availability-basis')).toHaveCount(0)
  const first=await board.locator('.availability-row').first().boundingBox();expect(first!.y).toBeLessThan(520)
  await noOverflow(page);await page.screenshot({path:info.outputPath(`status-${theme}-${locale}-${width}.png`),fullPage:true})
  await audit(page, info, `status-audit-${theme}-${locale}-${width}`)
  const search=board.getByRole('textbox');await search.fill('gpt-working');await expect(board.locator('.availability-row')).toHaveCount(1);await search.fill('')
  await board.locator('.availability-group .select-trigger').click();await page.getByRole('option',{name:'通用',exact:true}).click();await expect.poll(()=>mock.monitorCalls.some(u=>u.searchParams.get('group_id')==='9')).toBe(true)
  await expect(board.locator('[data-state=available]')).toHaveCount(1)
  mock.offline();await board.getByRole('button',{name:locale==='zh'?'刷新状态':'Refresh status',exact:true}).click();await expect(board.getByRole('alert')).toBeVisible();await expect(board.locator('[data-state=stale]')).toHaveCount(3)
  expect(mock.writes).toEqual([]);expect(mock.monitorCalls.every(u=>/\/(matrix|dimensions)$/.test(u.pathname))).toBe(true);expect(errors).toEqual([])
 })
}
for(const theme of ['light','dark'] as const)for(const width of [390,1440]){
 test(`pricing control and maintenance ${theme} ${width}`,async({page},info)=>{
  await page.setViewportSize({width,height:1000});await prepare(page,theme,true,'admin','zh');const mock=await fixtures(page)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/admin/channels/pricing');await expect(page.getByTestId('standard-pricing-catalog')).toBeVisible()
  await audit(page,info,`standard-pricing-audit-${theme}-${width}`)
  await page.goto('/model-plaza?embedded=1');await page.getByTestId('pricing-view-table').click();await expect(page.locator('.plaza-pricing-table')).toBeVisible();await noOverflow(page)
  await page.screenshot({path:info.outputPath(`pricing-${theme}-${width}.png`),fullPage:true})
  if(width<768)await page.locator('.ag-phone-filters-toggle').click();const providerFilter=page.getByRole('button',{name:'供应商筛选'});const choose=async(name:string)=>{await providerFilter.click();await page.getByRole('option',{name,exact:true}).click()}
  await choose('Anthropic');await expect(page.locator('.plaza-pricing-table')).toContainText('claude-working');await expect(page.locator('.plaza-pricing-table')).not.toContainText('gpt-working');await choose('全部供应商')
  const controls=page.getByTestId('provider-pricing-controls');await controls.locator('summary').click()
  const toggle=controls.getByRole('switch',{name:'OpenAI 展示报价'});await expect(toggle).toHaveAttribute('aria-checked','true');expect(mock.writes).toEqual([])
  await toggle.click();await expect(toggle).toHaveAttribute('aria-checked','false');await expect(page.locator('.pricing-hidden-models')).toContainText('gpt-working')
  await page.reload();await controls.locator('summary').click();await expect(toggle).toHaveAttribute('aria-checked','false')
  await page.goto('/available-channels');await expect(page.getByTestId('provider-pricing-controls')).toBeVisible();await expect(page.locator('.configured-channel')).toHaveCount(1);await noOverflow(page)
  await page.goto('/admin/channels/pricing?view=custom');await expect(page.locator('[data-testid=catalog-mode-custom]')).toHaveAttribute('aria-selected','true')
  await page.getByRole('button',{name:'维护报价',exact:true}).first().click()
  const update=page.getByRole('button',{name:'更新参考价',exact:true}).first();await expect(update).toBeVisible();await update.click();const preview=page.getByTestId('reference-price-preview');await expect(preview).toContainText('目录更新于')
  expect(mock.writes.every(path=>path==='/admin/settings/pricing-visibility')).toBe(true)
  await preview.getByRole('button',{name:'应用到草稿'}).click();await expect(page.getByText('已应用到草稿，请保存渠道。')).toBeVisible()
  expect(mock.writes.every(path=>path==='/admin/settings/pricing-visibility')).toBe(true);expect(errors).toEqual([])
  await page.getByRole('button',{name:'更新',exact:true}).click();await expect.poll(()=>mock.updates.length).toBe(1);expect(mock.updates[0].model_pricing[0].input_price).toBe(.000002)
 })
}
