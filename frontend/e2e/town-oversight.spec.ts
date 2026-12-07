import { test, expect } from '@playwright/test'
import { prepare } from './fixtures'
import { audit } from './audit'
import { readFileSync } from 'node:fs'
const town=JSON.parse(readFileSync(new URL('../src/components/town/__tests__/fixtures/town-thriving.json',import.meta.url),'utf8'))

const ok=(data:unknown)=>({json:{code:0,data}})
const viewer=`export async function mountTown(el,o){const c=document.createElement('canvas');c.width=500;c.height=300;const g=c.getContext('2d');g.fillStyle=o.theme==='dark'?'#202520':'#e5eae0';g.fillRect(0,0,500,300);el.append(c);setTimeout(()=>o.onReady?.(),0);return{destroy(){el.replaceChildren()},camera(){return{zoom:1,minZoom:.3,maxZoom:4}},setSave(){},setSpeed(){},setWeather(){},overview(){},zoomIn(){},zoomOut(){},turn(){}}}`
for(const theme of ['light','dark'] as const)for(const locale of ['zh','en'] as const){
 test(`${theme} ${locale} admin sees customer oversight and no personal Town`,async({page},info)=>{
  await prepare(page,theme,true,'admin',locale)
  let personalReads=0,saveReads=0
  await page.route('**/town-viewer/viewer.js*',route=>route.fulfill({contentType:'text/javascript',body:viewer}))
  await page.route('**/api/v1/town**',route=>{
   if(new URL(route.request().url()).pathname.endsWith('/state'))return route.fulfill(ok({enabled:true,ready:false,tier:0}))
   personalReads++;return route.fulfill({status:403,json:{code:403,message:'Use oversight'}})
  })
  await page.route('**/api/v1/admin/town**',route=>{
   const path=new URL(route.request().url()).pathname
   if(path.endsWith('/save')){saveReads++;return route.fulfill({contentType:'application/json',body:'{"format":"synthetic"}'})}
   if(path.endsWith('/9'))return route.fulfill(ok(town))
   return route.fulfill(ok({enabled:true,total:1,page:1,pageSize:50,items:[{userId:9,email:'private-customer@example.test',name:'青溪村',points:260,condition:'thriving',ready:true,catchingUp:false,summary:{homes:40}}]}))
  })
  await page.goto('/town',{waitUntil:'networkidle'})
  await expect(page).toHaveURL(/\/admin\/town$/)
  await page.getByRole('button',{name:/青溪村/}).click()
  await expect(page.getByTestId('town-viewer')).toHaveAttribute('data-state','ready')
  expect(personalReads).toBe(0)
  expect(saveReads).toBe(1)
  await expect(page.locator('a[href="/town"]')).toHaveCount(0)
  await expect(page.locator('.town-oversight-inspection')).toContainText('private-customer@example.test')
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
