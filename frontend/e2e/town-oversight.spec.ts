import { test, expect } from '@playwright/test'
import { prepare } from './fixtures'
import { audit } from './audit'
import { readFileSync } from 'node:fs'
const town=JSON.parse(readFileSync(new URL('../src/components/town/__tests__/fixtures/town-thriving.json',import.meta.url),'utf8'))
const region=JSON.parse(readFileSync(new URL('../src/components/town/__tests__/fixtures/region-as-thriving.json',import.meta.url),'utf8'))
const dealings=JSON.parse(readFileSync(new URL('../src/components/town/__tests__/fixtures/dealings.json',import.meta.url),'utf8'))
const ownTown={
 ...town,name:'青山镇',catchingUp:false,
 growth:{rule:'ag-town-17',builtHomes:40,earnedHomes:40,pendingHomes:0,waterworks:1,power:0,industry:0,protection:.07,
  quota:{version:1,kinds:[{kind:'market',sector:3,used:2,cap:2}],sectors:[{sector:1,used:8,cap:15},{sector:2,used:4,cap:8},{sector:3,used:5,cap:12}],
   ratings:{industry:{level:0,heavy:0,heavyCap:0},power:{level:0},waterworks:{level:1,farms:1}}}},
 journal:[{at:'2026-12-09T00:00:00Z',kind:'overQuota',data:{total:2,closed:{mine:1,smithy:1}}}],
}
const ledger={homes:40,people:{settlers:60,citizens:100,burghers:0,total:160},labour:{jobs:55,employed:50},needs:[],larder:{stored:60,eaten:40,rotted:0},stores:[],spirit:40,sectors:{1:8,2:4,3:5},works:{working:17},sites:0,sick:0,burning:0,fields:20,parks:3,ruins:0}
const policy={id:'grain',zh:'以粮为纲',en:'Grain first',works:[{kind:'orchard',zh:'果园',en:'Orchard',sector:1}],waiting:[{kind:'oilField',zh:'油田',en:'Oil field',sector:2,needs:{slot:'industry',level:1}}]}

const ok=(data:unknown)=>({json:{code:0,data}})
const viewer=`export async function mountTown(el,o){const c=document.createElement('canvas');c.width=500;c.height=300;const g=c.getContext('2d');g.fillStyle=o.theme==='dark'?'#202520':'#e5eae0';g.fillRect(0,0,500,300);el.append(c);setTimeout(()=>o.onReady?.(),0);return{ledger(){return ${JSON.stringify(ledger)}},policy(){return ${JSON.stringify(policy)}},destroy(){el.replaceChildren()},camera(){return{zoom:1,minZoom:.3,maxZoom:4}},setSave(){},setSpeed(){},setWeather(){},overview(){},zoomIn(){},zoomOut(){},turn(){}}}`
for(const theme of ['light','dark'] as const)for(const locale of ['zh','en'] as const){
 test(`${theme} ${locale} admin can play own Town while oversight stays separate`,async({page},info)=>{
  await prepare(page,theme,true,'admin',locale)
  let personalReads=0,saveReads=0,ownSaveReads=0,oversightReads=0
  await page.route('**/town-viewer/viewer.js*',route=>route.fulfill({contentType:'text/javascript',body:viewer}))
  await page.route('**/api/v1/town**',route=>{
   const path=new URL(route.request().url()).pathname
   if(path.endsWith('/state'))return route.fulfill(ok({enabled:true,ready:true,tier:1}))
   if(path.endsWith('/save')){ownSaveReads++;return route.fulfill({contentType:'application/json',body:'{"format":"synthetic"}'})}
   if(path.endsWith('/region'))return route.fulfill(ok(region))
   if(path.includes('/dealings'))return route.fulfill(ok(dealings))
   personalReads++;return route.fulfill(ok(ownTown))
  })
  await page.route('**/api/v1/admin/town**',route=>{
   oversightReads++
   const path=new URL(route.request().url()).pathname
   if(path.endsWith('/save')){saveReads++;return route.fulfill({contentType:'application/json',body:'{"format":"synthetic"}'})}
   if(path.endsWith('/overview'))return route.fulfill(ok({enabled:true,generatedAt:'2026-12-07T20:00:00Z',search:'',tierFrom:[0,150,1500,15000],county:{customers:1,founded:1,unfounded:0,catchingUp:0,conditions:{thriving:1},tiers:[0,1,0,0],stages:{growing:1},stagesCounted:1,points:{total:260,median:260,p90:260,max:260,bins:[{from:150,to:500,towns:1}]},homes:40,residents:160,buildings:9,problems:0,complete:true},matched:null}))
   if(path.endsWith('/9'))return route.fulfill(ok({...town,customer:{userId:9,email:'private-customer@example.test'}}))
   return route.fulfill(ok({enabled:true,total:1,page:1,pageSize:50,items:[{userId:9,email:'private-customer@example.test',name:'青溪村',points:260,condition:'thriving',ready:true,catchingUp:false,summary:{homes:40}}]}))
  })
  await page.goto('/town',{waitUntil:'networkidle'})
  await expect(page).toHaveURL(/\/town$/)
  await expect(page.getByTestId('town-name')).toHaveText('青山镇')
  await expect(page.getByTestId('town-quota-industry')).toContainText(locale==='zh'?'工业 0 级':'Industry level 0')
  await expect(page.getByTestId('town-quota-sectors')).toContainText('8/15')
  await expect(page.locator('[data-row="waiting"]')).toContainText(locale==='zh'?'油田':'Oil field')
  await expect(page.getByTestId('town-page')).toContainText(locale==='zh'?'裁撤超编设施':'Closed 2 facilities over the quota')
  await expect(page.getByTestId('town-page')).not.toContainText('private-customer@example.test')
  await expect(page.locator('[data-testid="town-stage"] .ag-town-stage[data-state="founding"]')).toHaveCount(0)
  await page.evaluate(()=>document.fonts.ready)
  const ledgerBounds=await page.getByTestId('town-ledger').evaluate(card=>{
   const bounds=card.getBoundingClientRect()
   return [...card.querySelectorAll('*')].flatMap(el=>{
    const rect=el.getBoundingClientRect()
    return rect.width>0&&rect.right>bounds.right+1?[{tag:el.tagName,class:el.className,overBy:rect.right-bounds.right}]:[]
   })
  })
  // The card clips its own overflow, so a document-width check alone misses cut labels and meters.
  expect(ledgerBounds).toEqual([])
  await info.attach('ledger-in-card-bounds',{body:JSON.stringify({viewport:page.viewportSize(),violations:ledgerBounds}),contentType:'application/json'})
  expect(personalReads).toBe(1)
  expect(ownSaveReads).toBe(1)
  await expect(page.locator('a[href="/town"]')).toHaveCount(1)
  expect(oversightReads).toBe(0)
  await audit(page,info,`own-admin-town-${theme}-${locale}`)

  // Oversight uses only the administrator API and never reads or founds a personal town.
  const personalReadsBeforeOversight=personalReads
  await page.goto('/admin/town',{waitUntil:'networkidle'})
  await expect(page).toHaveURL(/\/admin\/town(\?town=9)?$/)
  // Beside the ledger the first town opens by itself; on a phone the administrator chooses it.
  const row=page.getByTestId('town-ledger-row').filter({hasText:'青溪村'})
  if(info.project.name==='phone')await row.click()
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state','ready')
  expect(personalReads).toBe(personalReadsBeforeOversight)
  expect(saveReads).toBe(1)
  await expect(page.locator('a[href="/admin/town"]')).toHaveCount(1)
  await expect(page.getByTestId('town-reader')).toContainText('private-customer@example.test')
  await expect(page.getByTestId('county-population')).toContainText(locale==='zh'?'1 位用户':'1 customers')
  await audit(page,info,`oversight-${theme}-${locale}`)
 })
}
test('customer navigation never requests the administrator overview',async({page})=>{
 await prepare(page,'light',true,'user','en')
 let oversightReads=0
 await page.route('**/api/v1/admin/town**',route=>{oversightReads++;return route.fulfill({status:403,json:{code:403}})})
 await page.goto('/admin/town',{waitUntil:'networkidle'})
 await expect(page).toHaveURL(/\/dashboard$/)
 expect(oversightReads).toBe(0)
 await expect(page.locator('a[href="/admin/town"]')).toHaveCount(0)
})
