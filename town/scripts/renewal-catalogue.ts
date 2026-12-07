/** Synthetic rendered asset gallery. Never used as a customer town or written to a database. */
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { kinds } from '../inkline/src/game/content/index.ts'
import { GRID } from '../inkline/src/game/world/iso.ts'
const source=JSON.parse(readFileSync(process.argv[2]!,'utf8'))
const directory=resolve(process.argv[3]!)
mkdirSync(directory,{recursive:true})
const buildings=source.world.entities.filter((e:any)=>e.components['Town/Building']&&!e.components['Town/Site'])
const homes=source.world.entities.filter((e:any)=>e.components['Town/House']&&!e.components['Town/Site'])
const standard=buildings.find((e:any)=>e.components['Town/Building'].kind==='sawmill')
const hall=buildings.find((e:any)=>e.components['Town/TownHall'])
const mapping=Object.keys(kinds).map((id,index)=>({id,x:4+(index%6)*6,y:4+Math.floor(index/6)*6}))
for(const level of [0,1,2]){
 const file=structuredClone(source)
 file.world.nextEntity=12000
 file.world.relations=Object.fromEntries(Object.keys(file.world.relations).map(name=>[name,[]]))
 file.world.entities=mapping.map(({id,x,y},index)=>{
  const entity=structuredClone(id==='townhall'?hall:standard)
  entity.id=10000+index
  entity.components['Town/Building'].kind=id
  entity.components['Town/Tile']={x,y,size:kinds[id as keyof typeof kinds].size}
  entity.components['Town/Status']='working'
  if(level)entity.components['Town/Upgraded']={level}
  else delete entity.components['Town/Upgraded']
  delete entity.components['Town/Site'];delete entity.components['Town/Works']
  return entity
 })
 for(const tier of [1,2,3]){
  const e=structuredClone(homes[0]);e.id=11000+tier
  e.components['Town/Tile']={x:8+tier*7,y:32,size:1};e.components['Town/House'].tier=tier
  file.world.entities.push(e)
 }
 const mask=Array.from({length:GRID*GRID},(_,i)=>{const x=i%GRID,y=Math.floor(i/GRID);return x>=2&&x<=42&&y>=2&&y<=37?'1':'0'}).join('')
 file.world.resources['Town/Land'].mask=mask
 file.agDevelopment={points:26000,waterworks:8,power:5,industry:1,protection:.7}
 writeFileSync(resolve(directory,`town-${level}.json`),JSON.stringify(file))
}
writeFileSync(resolve(directory,'catalogue-map.json'),JSON.stringify(mapping,null,2))
