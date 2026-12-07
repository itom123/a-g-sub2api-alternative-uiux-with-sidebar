import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { advance } from "../src/engine.ts"
import { carrierDress, cartLook } from "../inkline/src/render/art.ts"
import { townHints } from "../inkline/src/render/pixi3d/assets/period.ts"
import { makeGoods, makeCrate } from "../inkline/src/render/pixi3d/assets/people.ts"
import { pointsOf, ACTIVE_DAY_POINTS, type DayUse } from "../src/points.ts"
import { developmentOf } from "../src/development.ts"
import { homesFor, minutesFor } from "../src/tiers.ts"
import { weatherPatches } from "../src/weather.ts"
import { goodIds, kinds } from "../inkline/src/game/content/index.ts"
import { renewalBuilding, renewalHome, renewalField, renewalRock, renewalTree, renewalPerson } from "../inkline/src/render/pixi3d/assets/renewal.ts"
import { buildingAsset, homeAsset, constructionAsset } from "../inkline/src/render/pixi3d/models.ts"
import { makeParkProp, makeRuin } from "../inkline/src/render/pixi3d/assets/town-props.ts"

const use = (n:number):DayUse => ({requests:n*100,cny:n*15,inputTokens:n*5e6,outputTokens:0,cacheWriteTokens:0,cacheReadTokens:0})
test("heavy work earns proportionate credit and meaningfully larger construction allocations",()=>{
 const normal=pointsOf(use(1)),heavy=pointsOf(use(10)),veryHeavy=pointsOf(use(100))
 assert.equal(heavy-ACTIVE_DAY_POINTS,10*(normal-ACTIVE_DAY_POINTS))
 assert.equal(veryHeavy-ACTIVE_DAY_POINTS,100*(normal-ACTIVE_DAY_POINTS))
 assert.ok(heavy>7*normal)
 assert.ok(homesFor(veryHeavy)>2*homesFor(normal))
 assert.ok(minutesFor(veryHeavy)>3*minutesFor(normal))
 assert.ok(heavy>30*pointsOf({...use(.001),requests:1}),"thirty tiny presence grants cannot outweigh a heavy day")
 assert.ok(homesFor(heavy)>=1.5*homesFor(30*pointsOf({...use(.001),requests:1})),"heavy work must build a visibly larger town than a month of tiny visits")
 for(const n of [.001,.1,1,10,100,1000]){
  const u=use(n),legacy=6+10*Math.log1p(u.cny/15)+10*Math.log1p(u.inputTokens/5e6)
  assert.ok(pointsOf(u)>=legacy,"recalculation preserves every customer's previously earned points")
 }
 const split=10*pointsOf(use(1))-10*ACTIVE_DAY_POINTS
 assert.equal(split,heavy-ACTIVE_DAY_POINTS,"splitting the same work changes only the small presence grant")
})
test("earned waterworks and power mitigate harmful weather and continue after the home cap",()=>{
 const frost={day:1,month:1,sky:"frost" as const,spell:null,typhoon:false}
 const exposed=weatherPatches(frost),protectedPatches=weatherPatches(frost,developmentOf(15000).protection)
 assert.ok(protectedPatches[0]!.value<exposed[0]!.value,"protected crops spend less time stalled in frost")
 assert.equal(homesFor(2e6),homesFor(4e6))
 assert.ok(developmentOf(4e6).industry>developmentOf(2e6).industry,"land capacity does not stop infrastructure development")
})
test("every asset family has finite original geometry and its saved-world dispatch uses the replacements",()=>{
 const doors={right:true,left:true,backRight:true,backLeft:true}
 const assets=Object.keys(kinds).map(id=>renewalBuilding(id as keyof typeof kinds,0,doors))
 for(const tier of [1,2,3] as const)assets.push(renewalHome(tier,.2,doors))
 for(const stage of [0,1,2,3] as const)assets.push(renewalField(stage))
 for(const tree of ["fir","poplar","willow","bamboo","broadleaf"] as const)assets.push(renewalTree(tree,1,tree))
 assets.push(renewalRock(false,0),renewalRock(true,1))
 assets.push(renewalPerson("worker","Worker",carrierDress(.2),{kind:"cart",good:"wood",count:4},cartLook(.2),1))
 for(const good of goodIds)assets.push(makeGoods(good),makeCrate(good))
 for(const prop of ["lamp","statue","fountain"] as const)assets.push(makeParkProp(prop))
 for(const cause of ["burnt","collapsed","derelict"] as const)assets.push(makeRuin(2,cause))
 for(const build of [.1,.4,.7])assets.push(constructionAsset(2,10,40,build,.5))
 for(const a of assets){
  assert.ok(a.faces.length+a.strokes.length>0,a.id)
  for(const shape of [...a.faces,...a.strokes])for(const p of shape.points)for(const v of p)assert.ok(Number.isFinite(v),a.id)
 }
 assert.match(buildingAsset("mill",1,null,doors,0).id,/commune-mill/)
 assert.match(homeAsset(1,.2,1,null,doors).id,/commune-home/)
 const kept={...townHints}
 try{
  townHints.industry=developmentOf(2e6).industry
  const before=JSON.stringify(renewalBuilding("smithy",0,doors))
  townHints.industry=developmentOf(4e6).industry
  assert.notEqual(JSON.stringify(renewalBuilding("smithy",0,doors)),before,"post-cap industry rewards change actual geometry")
 }finally{Object.assign(townHints,kept)}
})

test("a real v7 save upgrades without resetting its world, standing homes or identity",()=>{
 const save=readFileSync(new URL("./fixtures/legacy-v7-town.json",import.meta.url),"utf8")
 const before=JSON.parse(save)
 const out=advance({seed:8721,save,points:40,growthMinutes:5.941383916507874,budgetMinutes:8,savedAt:0})
 const after=JSON.parse(out.save)
 assert.equal(after.format,before.format);assert.equal(after.version,before.version)
 assert.equal(after.world.resources["Town/Charter"].seed,before.world.resources["Town/Charter"].seed)
 const existing=before.world.entities.filter((e:any)=>e.components["Town/House"]&&!e.components["Town/Site"])
 for(const old of existing){
  const preserved=after.world.entities.find((e:any)=>e.id===old.id)
  assert.ok(preserved?.components["Town/House"],`standing home ${old.id} is preserved`)
  assert.deepEqual(preserved.components["Town/Tile"],old.components["Town/Tile"])
 }
 const again=advance({seed:8721,save:out.save,points:40,growthMinutes:out.growthMinutes,budgetMinutes:8,savedAt:0})
 assert.equal(again.summary.homes,out.summary.homes,"reconciliation does not grant construction twice")
 assert.deepEqual(JSON.parse(again.save).agDevelopment,after.agDevelopment)
})
