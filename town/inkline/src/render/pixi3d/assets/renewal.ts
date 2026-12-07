/** AG change: original collective-era asset family, designed for the town's ASCII renderer. */
import { kinds, home, type GoodId, type KindId, type PropId, type Tier } from "../../../game/content/index.ts"
import { U } from "../../../game/world/iso.ts"
import type { PersonDress, Load, CartLook } from "../../art.ts"
import { Drawing, mix, palette, sides, type InkAsset, type Side, type Vertex } from "./primitives.ts"
import type { TreeType } from "./land.ts"
import { townHints, seasonHint } from "./period.ts"

const industry = new Set<KindId>(["smithy", "sawmill", "weaver", "carpenter", "bakery", "smokehouse"])
const civic = new Set<KindId>(["townhall", "chapel", "hospital", "healer", "watchhouse", "market"])
export const renewalBuildingHeight = (id:KindId,level=0) => civic.has(id) ? 24*Math.min(3,1+level+(id==="townhall"?Math.min(3,townHints.development):0)) : industry.has(id)?30:22
export const renewalHomeHeight = (tier:Tier) => 20+(Math.min(4,tier+(townHints.development>=3?1:0))-1)*23
export const renewalSmokeOrigin = (id:KindId):Vertex|null => {
 if(!industry.has(id))return null
 const a=kinds[id].half*U
 return [-a*.73,-a*.73,renewalBuildingHeight(id)*.4+46+Math.min(3,townHints.development)*5]
}
const titles: Record<KindId,string> = {
 townhall:"生产队部 / Production team office",warehouse:"物资仓库 / Materials depot",lumberjack:"采伐站 / Timber station",forester:"育林站 / Tree nursery",
 quarry:"采石场 / Stone works",mine:"矿井 / Mine",fishery:"渔业站 / Fishery",sawmill:"锯木车间 / Sawmill",smithy:"机修车间 / Machine workshop",
 farm:"农场 / Farm",mill:"碾米厂 / Rice mill",bakery:"粮食加工房 / Grain kitchen",sheep:"畜牧场 / Livestock yard",weaver:"纺织车间 / Textile workshop",
 market:"供销社 / Supply cooperative",chapel:"文化礼堂 / Cultural hall",granary:"粮站 / Grain station",smokehouse:"熏制房 / Smokehouse",
 firewatch:"消防水站 / Fire water station",healer:"卫生室 / Village clinic",hospital:"卫生院 / Commune health station",watchhouse:"治保室 / Public order office",
 builder:"建筑队 / Construction team",carpenter:"木工车间 / Carpentry workshop"
}
const add = (to: InkAsset, from: InkAsset, x=0,y=0,z=0) => {
 const move=([u,v,h]:Vertex):Vertex=>[u+x,v+y,h+z]
 to.faces.push(...from.faces.map(f=>({...f,points:f.points.map(move)})))
 to.strokes.push(...from.strokes.map(s=>({...s,points:s.points.map(move)})))
}
const roof = (d:Drawing,a:number,h:number,axis:"x"|"y"="x") => {
 d.gable(a,h,8,axis,palette.tile,palette.tileShade,false)
 for(let i=-3;i<=3;i++) d.line([[-a,i*a/4,h+1],[0,i*a/4,h+8],[a,i*a/4,h+1]],.45,palette.ink,.35)
}
const frontage = (d:Drawing,a:number,h:number,doors?:Partial<Record<Side,boolean>>,floors=1) => {
 for(const side of sides){
  const door=doors?!!doors[side]:side==="right"
  if(door)d.door(side,a,Math.min(19,h-2),1.3*U,2*U,U,palette.doorGreen,true)
  for(let floor=0;floor<floors;floor++)for(const bay of [-.62,-.23,.23,.62]){
   if(door&&floor===0&&Math.abs(bay)<.3)continue
   d.window(side,a,bay*a,7+floor*24,7,palette.glass,true)
  }
  for(let z=5;z<h;z+=6)d.line([d.wall(side,a,-a,z),d.wall(side,a,a,z)],.35,palette.brickShade,.3)
 }
}

export function renewalBuilding(id:KindId,level:number,doors:Partial<Record<Side,boolean>>,fit=1):InkAsset {
 const d=new Drawing(`commune-${id}-${level}`,titles[id],"Original AG collective-era architecture; a stylized setting, not a reconstruction of a specific historical building.")
 const kind=kinds[id],a=kind.half*U,progress=Math.min(3,townHints.development),floors=civic.has(id)?Math.min(3,1+level+(id==="townhall"?progress:0)):1
 const h=renewalBuildingHeight(id,level)*Math.max(.25,fit)
 d.asset.category="buildings";d.asset.reference={type:"building",kind:id};d.asset.footprint=kind.size
 d.box(0,0,a,a,-1,2,palette.brickTop,palette.brickShade,palette.brickShade,.6)
 if(id==="granary"){
  for(const x of [-a*.48,a*.48]){
   d.cylinder(x,0,a*.4,1,h,palette.lime,palette.tile,.6,12)
   d.face(Array.from({length:12},(_,i):Vertex=>[x+Math.cos(i*Math.PI/6)*a*.43,Math.sin(i*Math.PI/6)*a*.43,h]),palette.tile)
   for(let i=0;i<12;i++){const p=i*Math.PI/6,q=(i+1)*Math.PI/6;d.face([[x,0,h+9],[x+Math.cos(p)*a*.43,Math.sin(p)*a*.43,h],[x+Math.cos(q)*a*.43,Math.sin(q)*a*.43,h]],i<6?palette.tile:palette.tileShade,.3)}
  }
 }else if(id==="quarry"||id==="mine"){
  for(let step=0;step<3;step++)d.box(-a*.4+step*a*.4,0,a*.3,a*.8,0,8+step*9,palette.brickTop,palette.brick,palette.brickShade,.8)
  if(id==="mine"){
   for(const x of [-a*.6,a*.6])d.box(x,0,U,U,0,48,palette.workBlue,palette.workBlue,palette.ink,.6)
   d.box(0,0,a*.7,U,43,5,palette.workBlue,palette.workBlue,palette.ink,.6)
   d.line([[-a*.6,0,0],[a*.6,0,43],[-a*.6,0,43],[a*.6,0,0]],1.5)
  }
 }else{
  const material=id==="farm"||id==="sheep"?palette.adobe:civic.has(id)?palette.lime:palette.brick
  d.box(0,0,a,a,1,h,palette.brickTop,material,civic.has(id)?palette.limeShade:palette.brickShade,.75)
  frontage(d,a,h,doors,floors)
  if(industry.has(id)){
   // Sawtooth sheds, glazing and tall brick stacks distinguish productive buildings from homes.
   for(const offset of [-a*.52,a*.52]){
    const shed=new Drawing("shed","","");shed.gable(a*.46,h+1,9,"y",palette.tile,palette.tileShade,false);add(d.asset,shed.asset,offset)
   }
   const x=-a*.73,y=-a*.73
   d.cylinder(x,y,U*1.5,h*.4,42+progress*5,palette.brick,palette.brickShade,.6,8)
   d.cylinder(x,y,U*1.8,h*.4+39+progress*5,4,palette.brickShade,palette.ink,.6,8)
   d.asset.smokeEffect={origin:[x,y,h*.4+46+progress*5]}
  }else if(id==="mill"){
   roof(d,a,h)
   d.box(-a*.5,0,a*.25,a*.3,h,23,palette.tile,palette.lime,palette.limeShade,.7)
   d.cylinder(-a*.5,0,a*.18,h+23,7,palette.brick,palette.tile,.6,8)
  }else if(id==="firewatch"){
   for(const x of [-a*.6,a*.6])for(const y of [-a*.6,a*.6])d.box(x,y,U,U,h,24,palette.workBlue,palette.workBlue,palette.ink,.5)
   d.cylinder(0,0,a*.8,h+24,13,palette.lime,palette.workBlue,.7,12)
  }else if(id==="townhall"||id==="hospital"){
   // Broad administrative blocks and an inset portal, with taller wings as the settlement develops.
   d.box(0,0,a*.88,a*.88,h,3,palette.tile,palette.brickTop,palette.tileShade,.5)
   for(const x of [-a*.7,a*.7])d.box(x,a+U,U,U,0,h*.65,palette.brickTop,palette.lime,palette.limeShade,.5)
   d.box(0,a+U,a*.8,U,Math.min(20,h*.6),4,palette.tile,palette.brick,palette.brickShade,.5)
  }else roof(d,a,h,id==="fishery"?"y":"x")
  if(id==="market"||id==="chapel"||id==="healer"){
   const side:Side=doors.right?"right":"left"
   d.face([d.wall(side,a,-a*.6,h-3),d.wall(side,a,a*.6,h-3),d.wall(side,a,a*.6,h-9),d.wall(side,a,-a*.6,h-9)],palette.workBlue,.5)
  }
 }
 // Working yards differ by function: timber racks, crop beds, loading benches and water channels.
 if(["farm","fishery","forester","sheep"].includes(id)){
  for(let row=0;row<4;row++)d.line([[-a*.8,-a*.7+row*a*.4,1],[a*.8,-a*.7+row*a*.4,1]],2,id==="fishery"?palette.workBlue:palette.paddy,.9)
 }else for(let row=0;row<(industry.has(id)?3:2);row++)d.box(a*.75,-a*.6+row*a*.45,U*1.3,U*1.6,0,5+row*2,palette.tile,palette.adobe,palette.brickShade,.4)
 // Functional roof/yard equipment gives each workshop its own silhouette at overview scale.
 if(id==="sawmill"||id==="lumberjack")for(let k=0;k<4;k++)d.box(-a*.7+k*a*.24,a*.68,U*1.2,a*.3,0,4+(k%2)*3,palette.adobe,palette.adobeShade,palette.brickShade,.5)
 if(id==="weaver")for(const x of [-a*.5,a*.5]){d.box(x,0,U*2,a*.6,h+5,7,palette.workBlue,palette.lime,palette.tileShade,.5);for(let k=-2;k<=2;k++)d.line([[x+k*U, -a*.55,h+12],[x+k*U,a*.55,h+12]],.6)}
 if(id==="smithy")d.box(a*.35,-a*.3,a*.28,a*.3,h+1,12,palette.tile,palette.workBlue,palette.tileShade,.6)
 if(id==="carpenter")for(const y of [-a*.5,a*.5]){d.box(0,y,a*.65,U*2,h+2,3,palette.adobe,palette.adobeShade,palette.brickShade,.5);d.line([[-a*.5,y,h+5],[a*.5,y,h+5]],1.2,palette.ink)}
 if(id==="bakery"||id==="smokehouse")for(const x of [-a*.35,a*.35])d.cylinder(x,a*.25,U*2,h+6,15,palette.tile,palette.brickShade,.5,6)
 if(id==="chapel"){d.box(0,-a*.6,a*.75,U*2,h+7,9,palette.tile,palette.workBlue,palette.tileShade,.5);for(const x of [-a*.65,a*.65])d.box(x,a*.82,U*1.5,U*1.5,0,h,palette.tile,palette.lime,palette.limeShade,.5)}
 if(id==="market")for(let k=-2;k<=2;k++)d.box(k*a*.32,a*.7,a*.12,a*.16,h+2,3,k%2?palette.tile:palette.workBlue,palette.lime,palette.tileShade,.5)
 if(id==="townhall" && townHints.waterworks>0){
  const x=-a*.63,y=a*.6,height=22+Math.min(8,townHints.waterworks)*3
  for(const dx of [-.07,.07])for(const dy of [-.07,.07])d.box(x+dx,y+dy,.018,.018,0,height,palette.workBlue,palette.workBlue,palette.ink,.4)
  d.cylinder(x,y,.16,height,8,palette.lime,palette.workBlue,.5,10)
  d.line([[x,y,2],[x+a*.8,y,2],[x+a*.8,y-a*.8,2]],1.8,palette.workBlue)
 }
 if(townHints.power>0 && (id==="builder"||id==="warehouse"||id==="townhall")){
  const height=30+Math.min(10,townHints.power)*3
  for(const x of [-a*.9,a*.9]){d.box(x,-a*.9,.02,.02,0,height,palette.adobe,palette.brick,palette.brickShade,.4);d.line([[x-.12,-a*.9,height-2],[x+.12,-a*.9,height-2]],1)}
  d.line([[-a*.9,-a*.9,height],[0,-a*.9,height-3],[a*.9,-a*.9,height]],.6,palette.ink,.7)
 }
 if(townHints.industry>0 && industry.has(id)){
  // Visible equipment bays continue differentiating towns after their housing footprint fills.
  for(let k=0;k<Math.min(12,townHints.industry);k++){
   const x=-a*.8+(k%4)*a*.5,y=-a*.65+Math.floor(k/4)*a*.5
   d.box(x,y,a*.17,a*.16,h+12,5+Math.floor(k/4)*3,palette.workBlue,palette.tile,palette.tileShade,.5)
   d.line([[x-a*.12,y,h+18],[x+a*.12,y,h+18]],.6)
  }
 }
 return d.asset
}

export function renewalHome(tier:Tier,n:number,doors:Partial<Record<Side,boolean>>,fit=1):InkAsset {
 const d=new Drawing(`commune-home-${tier}-${Math.floor(n*8)}`,tier===1?"砖瓦院落 / Courtyard home":tier===2?"职工住宅 / Workers' housing":"集体住宅 / Collective housing","Original AG housing, with distinct bays, tiled eaves, window grids and lane-facing entrances.")
 const a=(home.half+(tier>=2?1:0))*U,floors=Math.min(4,tier+(townHints.development>=3?1:0)),h=renewalHomeHeight(tier)*fit
 d.asset.category="homes";d.asset.footprint=1;d.asset.reference={type:"house",tier,variant:n}
 d.box(0,0,a,a,-1,2,palette.brickTop,palette.brickShade,palette.brickShade,.5)
 d.box(0,0,a,a,1,h,palette.brickTop,tier===1?palette.lime:palette.brick,palette.brickShade,.6)
 frontage(d,a,h,doors,floors);roof(d,a,h,n<.5?"x":"y")
 for(let f=1;f<floors;f++)for(const side of sides)d.line([d.wall(side,a,-a,f*23),d.wall(side,a,a,f*23)],1,palette.tileShade,.8)
 if(tier===1){d.box(a*.7,-a*.5,U,U,0,12,palette.tile,palette.brick,palette.brickShade,.4);d.line([[a*.7,-a*.5,12],[-a*.7,-a*.5,12]],.6)}
 return d.asset
}

export function renewalField(stage:0|1|2|3):InkAsset {
 const d=new Drawing(`commune-field-${stage}`,"田畦 / Crop rows","Raised rows, irrigation furrows and growing crops.")
 d.asset.category="land";d.asset.reference={type:"field",grown:stage/3};d.asset.footprint=1
 d.box(0,0,.48,.48,0,.6,palette.soil,palette.brickShade,palette.brickShade,.4)
 for(let r=-3;r<=3;r++){
  const y=r*.12;d.line([[-.45,y,1],[.45,y,1]],1.5,palette.workBlue,.65)
  if(stage>0)for(let c=-3;c<=3;c++){const x=c*.12,h=stage===3?7:stage*2;d.line([[x,y,1],[x,y,h]],1,stage===3?palette.wheat:palette.paddy);if(stage>=2)d.line([[x-.025,y,Math.max(1,h-2)],[x,y,h],[x+.025,y,h-1]],.8,stage===3?palette.wheat:palette.paddy)}
 }
 return d.asset
}

export function renewalTree(type:TreeType,grown:number,id:string,variant=.5):InkAsset {
 const d=new Drawing(id,"村边林木 / Village trees","Angular canopy and a branching trunk, designed for the glyph world.")
 const h=(18+grown*25)*(.9+variant*.2),r=.12+grown*.18
 d.asset.category="land";d.asset.footprint=1
 d.cylinder(0,0,.035,0,h*.7,palette.adobe,palette.adobe,.45,6)
 const winter=[12,1,2].includes(seasonHint.month),autumn=seasonHint.month>=9&&seasonHint.month<=11
 const evergreen=type==="fir"||type==="bamboo"
 const green=autumn&&!evergreen?mix(palette.poplar,palette.wheat,.65):type==="willow"?palette.willow:type==="fir"?palette.pine:type==="bamboo"?palette.bamboo:palette.poplar
 if(type==="bamboo"){
  for(let stem=-1;stem<=1;stem++){
   const x=stem*.07,H=h*(1-Math.abs(stem)*.15)
   d.line([[x,0,0],[x+.04,0,H]],1.2,green)
   for(let z=8;z<H;z+=7){d.line([[x-.025,0,z],[x+.035,0,z]],.6,palette.adobeShade);for(const side of [-1,1])d.line([[x,0,z],[x+side*.12,side*.04,z+3],[x+side*.08,side*.03,z+1]],.8,green)}
  }
  return d.asset
 }
 for(let k=0;k<5;k++){
  const angle=k*Math.PI*.4+variant,spread=type==="poplar"?r*.55:r
  const x=Math.cos(angle)*spread,y=Math.sin(angle)*spread,z=h*(.6+(k%2)*.12)
  d.line([[0,0,h*.35],[x*.45,y*.45,z-5],[x,y,z]],.7,palette.adobeShade)
  if(type==="willow")d.line([[x,y,z],[x*1.2,y*1.2,z-8],[x*1.15,y*1.15,z-17]],.8,winter?palette.adobeShade:green)
 }
 if(winter&&!evergreen)return d.asset
 for(let k=0;k<3;k++){
  const z=h*.45+k*h*.16,spread=type==="poplar"?r*.6:type==="fir"?r*(1-k*.2):type==="willow"?r*1.2:r
  const points:Array<Vertex>=[[-spread,0,z],[0,-spread,z],[spread,0,z],[0,spread,z]]
  for(let i=0;i<4;i++)d.face([points[i]!,points[(i+1)%4]!,[0,0,z+h*.32]],green,.35)
 }
 return d.asset
}

export function renewalRock(ore:boolean,variant:number,w=1,h=1):InkAsset {
 const d=new Drawing(`commune-rock-${ore}-${variant}`,"山石 / Stone outcrop","Faceted stone and exposed seams.")
 d.asset.category="land";d.asset.footprint=1
 for(let k=0;k<3;k++)d.box((k-1)*.14,(k%2)*.14,.18*w,.15*w,0,(7+k*4)*h,ore?palette.brickShade:palette.brickTop,palette.brick,palette.brickShade,.5)
 if(ore)d.line([[-.2,-.1,9],[0,.1,13],[.2,0,9]],1.6,palette.workBlue)
 return d.asset
}

export function renewalPerson(id:string,title:string,dress:PersonDress,load:Load,cart:CartLook|null,phase:number):InkAsset {
 const d=new Drawing(id,title,"AG village worker: cloth cap, work jacket, trousers and carried supplies.")
 d.asset.category=cart?"cargo":"people";d.asset.reference={type:"walker",dress,load,cart,phase};d.asset.footprint=1
 const stride=Math.sin(phase)*.045
 d.box(-.04,stride,.025,.03,0,6,palette.ink,palette.ink,palette.ink,.3)
 d.box(.04,-stride,.025,.03,0,6,palette.ink,palette.ink,palette.ink,.3)
 const coat=load.kind==="service"&&load.role==="physician"?palette.lime:load.kind==="service"&&load.role==="firefighter"?palette.lacquer:palette.workBlue
 d.box(0,0,.075,.045,6,6,coat,coat,palette.doorGreen,.4)
 d.box(0,0,.045,.04,12,4,dress.skin,dress.skin,0xad896b,.35)
 d.box(0,0,.06,.055,16,1.4,palette.doorGreen,palette.doorGreen,palette.ink,.35)
 for(const side of [-1,1])d.line([[side*.09,0,11],[side*.11,-stride*side,7]],1.5,palette.workBlue)
 if(load.kind!=="none")d.box(.12,0,.055,.05,8,4,palette.adobe,palette.brickTop,palette.brickShade,.35)
 if(cart){d.box(0,.3,.16,.22,3,2,palette.adobe,palette.brickTop,palette.brickShade,.5);for(const x of [-.18,.18]){d.face(Array.from({length:10},(_,i):Vertex=>[x,.3+Math.cos(i*Math.PI/5)*.09,3+Math.sin(i*Math.PI/5)*3]),palette.ink,.5);d.line([[x,.1,5],[x,-.1,7]],.8)}if(load.kind==="cart")renewalCargo(d,load.good,load.count,0,.3,5) }
 return d.asset
}

/** Tied bundles, sacks, timber, tools and produce: original compact cargo for people and yards. */
export function renewalCargo(d:Drawing,good:GoodId,count:number,u:number,v:number,z:number) {
 const n=Math.min(3,Math.max(1,Math.ceil(count/2)))
 for(let i=0;i<n;i++){
  const x=u+(i-1)*.065,y=v+(i%2)*.04
  if(good==="wood"||good==="planks"){
   d.box(x,y,.025,.13,z,2.5,palette.adobe,palette.adobeShade,palette.brickShade,.4)
   for(const at of [-.08,.08])d.line([[x-.025,y+at,z+3],[x+.025,y+at,z+3]],.65)
  }else if(good==="tools"){
   d.line([[x,y-.09,z],[x,y+.09,z+6]],1.5,palette.adobeShade)
   d.box(x,y+.07,.065,.02,z+5,2,palette.tile,palette.tileShade,palette.ink,.4)
  }else if(good==="stone"||good==="ore")d.box(x,y,.035,.04,z,4+i,palette.brickTop,good==="ore"?palette.workBlue:palette.brick,palette.brickShade,.5)
  else if(good==="fish"||good==="smoked"){
   d.box(x,y,.04,.09,z,1,palette.adobe,palette.adobeShade,palette.brickShade,.4)
   d.face([[x-.025,y-.07,z+2],[x+.025,y,z+3],[x,y+.08,z+2],[x-.035,y+.1,z+2]],good==="fish"?palette.workBlue:palette.lacquer,.4)
  }else if(good==="furniture"){
   d.box(x,y,.05,.06,z,4,palette.adobe,palette.adobeShade,palette.brickShade,.5)
   d.box(x,y+.045,.05,.015,z+4,4,palette.adobe,palette.adobeShade,palette.brickShade,.5)
  }else{
   const tint=good==="cloth"?palette.workBlue:good==="wool"?palette.lime:palette.wheat
   d.cylinder(x,y,.035,z,4+i,tint,palette.adobeShade,.45,6)
   d.line([[x-.04,y,z+3],[x+.04,y,z+3]],.6,palette.ink,.65)
  }
 }
}

export function renewalParkProp(d:Drawing,prop:PropId,u:number,v:number) {
 if(prop==="lamp"){
  d.box(u,v,.022,.022,0,25,palette.adobe,palette.adobeShade,palette.brickShade,.5)
  d.line([[u,v,24],[u+.12,v,24],[u+.12,v,21]],1)
  d.box(u+.12,v,.05,.05,19,2,palette.tile,palette.glass,palette.workBlue,.4)
 }else if(prop==="statue"){
  // A public notice board, with rows of chalk-like marks rather than a portrait.
  for(const x of [-.18,.18])d.box(u+x,v,.018,.018,0,21,palette.adobe,palette.adobeShade,palette.brickShade,.5)
  d.box(u,v,.24,.025,9,13,palette.tile,palette.doorGreen,palette.tileShade,.5)
  for(let k=0;k<4;k++)d.line([[u-.17,v+.027,12+k*2],[u+.1+(k%2)*.05,v+.027,12+k*2]],.6,palette.lime)
 }else{
  d.box(u,v,.22,.22,0,5,palette.brickTop,palette.brick,palette.brickShade,.6)
  d.box(u,v,.025,.025,5,10,palette.workBlue,palette.workBlue,palette.tileShade,.4)
  d.line([[u,v,14],[u+.12,v,14],[u+.12,v,11]],1.3,palette.workBlue)
  d.line([[u,v,13],[u-.12,v,17]],1,palette.ink)
  d.line([[u+.12,v,5],[u+.32,v,5],[u+.32,v+.32,5]],1.5,palette.workBlue)
 }
}

export function renewalRuin(size:number,cause:"burnt"|"collapsed"|"derelict"):InkAsset {
 const d=new Drawing(`commune-ruin-${cause}-${size}`,"Repair site","Salvaged masonry, tile stacks and timber awaiting rebuilding.")
 const a=(size*8-2)*U,wall=cause==="burnt"?palette.tileShade:palette.brick
 d.asset.category="construction";d.asset.footprint=size;d.asset.reference={type:"none"}
 d.box(0,0,a,a,0,.6,palette.soil,palette.brickShade,palette.brickShade,.4)
 for(const side of [-1,1]){
  d.box(side*a*.65,-a*.65,a*.2,a*.15,0,cause==="derelict"?17:7,palette.brickTop,wall,palette.brickShade,.6)
  for(let k=0;k<3;k++)d.box(side*a*.55,a*.25+k*a*.18,U*2,U*1.2,0,2+k,palette.tile,palette.tileShade,palette.brickShade,.4)
  d.line([[side*a*.8,-a*.5,4],[side*a*.2,a*.6,2]],1.5,palette.adobeShade)
 }
 if(cause==="derelict")d.line([[-a,-a,17],[0,-a,24],[a,-a,17]],1.4,palette.tileShade)
 return d.asset
}
