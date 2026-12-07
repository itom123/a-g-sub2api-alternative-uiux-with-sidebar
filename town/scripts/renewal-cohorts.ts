/** Saved-world acceptance using production call budgets and the actual upkeep ledger. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { advance, type AdvanceOutput } from '../src/engine.ts'
import { pointsOf } from '../src/points.ts'
import { maintain, type LedgerDay } from '../src/upkeep.ts'
import { homesFor } from '../src/tiers.ts'

const directory=resolve(process.argv[2] ?? 'output/cohorts')
mkdirSync(directory,{recursive:true})
const use=(scale:number)=>({requests:Math.max(1,scale*100),cny:15*scale,inputTokens:5e6*scale,outputTokens:0,cacheWriteTokens:0,cacheReadTokens:0})
const results:any[]=[]
function cohort(name:string,scale:number,days:number) {
 const ledger:LedgerDay[]=[],history:any[]=[]
 let out:AdvanceOutput|undefined
 const started=performance.now()
 for(let day=0;day<days;day++){
  ledger.push({day,points:pointsOf(use(scale))})
  const upkeep=maintain(ledger,day)
  let calls=0
  const previous=out?.summary.homes ?? 0
  do {
   out=advance({seed:4242,save:out?.save ?? null,points:upkeep.points,growthMinutes:out?.growthMinutes ?? 0,
    rebuildMinutes:out?.rebuildMinutes ?? 0,keptHomes:upkeep.kept,hungry:!upkeep.fed,purse:upkeep.purse,budgetMinutes:15,savedAt:0})
   if(++calls>30)throw new Error(`${name}: did not catch up`)
  }while(!out.done)
  assert.ok(out.summary.homes>=previous,`${name}: continued meaningful use must not lose built homes`)
  assert.equal(out.spent,0,'earned construction cannot drain the discretionary purse')
  history.push({day,points:upkeep.points,homes:out.summary.homes,earned:homesFor(upkeep.points),buildings:out.summary.buildings,kept:upkeep.kept,calls})
  console.log(JSON.stringify({name,...history.at(-1)}))
 }
 const row={name,scale,days,seconds:(performance.now()-started)/1000,summary:out!.summary,history}
 writeFileSync(resolve(directory,`${name}.json`),out!.save)
 results.push(row)
 writeFileSync(resolve(directory,'cohorts.json'),JSON.stringify(results,null,2))
 return row
}
const light=cohort('light-30',.02,30)
const normal=cohort('typical-30',1,30)
const heavy=cohort('heavy-30',10,30)
const veryHeavy=cohort('very-heavy-30',100,30)
const concentrated=cohort('concentrated-30x',30,1)
const heavyDay=cohort('heavy-day',10,1)
assert.ok(normal.summary.homes>light.summary.homes*1.5)
assert.ok(heavy.summary.homes>normal.summary.homes*1.5)
assert.ok(veryHeavy.summary.homes>heavy.summary.homes || veryHeavy.summary.development.industry>heavy.summary.development.industry)
assert.ok(concentrated.summary.homes>=normal.summary.homes*.85,'spreading equal work must not dominate concentrated use')
assert.ok(heavyDay.summary.homes>=light.summary.homes*1.5,'a heavy day must visibly beat a month of tiny visits')
console.log('All saved-world cohort acceptance checks passed')
