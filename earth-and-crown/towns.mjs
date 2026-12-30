import atlas from './atlas.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import {networkFor} from './roads.mjs'
import {hexDistance,resourceAt} from './vendor/dot/map.mjs'
import {initialLabor} from './vendor/dot/economy.mjs'
import {resetLabor} from './labor.mjs'
import {traffic} from './traffic.mjs'
import {goods,post} from './production.mjs'
import {resize} from './people.mjs'

const normalize=x=>x.normalize('NFKC').trim().toLowerCase()
function availableName(s,name){
  const key=normalize(name)
  if(!/^[\p{L}\p{N}· -]{1,24}$/u.test(key))return false
  if(s.civic.projects.some(p=>p.town&&p.status!=='已取消'&&normalize(p.town.name)===key))return false
  return ![...atlas[s.map].cities,...s.civic.towns].some(t=>[t.name,t.id,t.placeId,...t.historical,...t.otherNames].some(v=>normalize(v)===key))
}
export function townSites(s,city){
  const base=networkFor(s),at=base.sites.get(city),t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const occupied=[...atlas[s.map].cities,...s.civic.towns]
  const out=[]
  for(const r of t.roads.values()){
    if(!r.ends.includes(city)||r.through.some(k=>k!==s.actors[0])||!t.capacity({roadId:r.id}))continue
    const path=base.net.plan(city,r.ends.find(k=>k!==city),t.closures,{actor:s.actors[0],turn:s.turn,purpose:'civil'})
    if(!path.ok||path.segments.length!==1||path.segments[0].roadId!==r.id)continue
    for(const [i,p] of path.path.entries()){
      if(hexDistance([at.col,at.row],p)>12||base.grid.get(...p).region!==s.actors[0])continue
      if(occupied.some(x=>hexDistance([x.col,x.row],p)<(x.isCity?8:1)))continue
      if(s.civic.projects.some(x=>x.status!=='已取消'&&(x.plot===p.join(',')||x.town&&hexDistance(x.town.point,p)<8)))continue
      if(s.sky.events.some(e=>hexDistance(e.center,p)<=e.radius))continue
      out.push({key:p.join(','),point:p,road:r.id,path:path.path.slice(0,i+1)})
    }
  }
  return out
}
export function townPlan(s,c,target,reasons){
  const at=networkFor(s).sites.get(c.id),sites=townSites(s,c.id)
  const loc=target.site?sites.find(x=>x.key===target.site):sites[0]
  const water=s.map===1029&&/治|中枢/.test(at.type)
  if(!water)reasons.push('无可用供水点')
  else if(s.civic.projects.some(p=>p.city===c.id&&p.town&&p.status!=='已取消'))reasons.push('供水配额已占用')
  if(!loc)reasons.push('缺少 12 格内合法沿道路址')
  if(c.population-c.active-c.wounded<6000)reasons.push('迁入须有 6000 名居民')
  const pool=['新镇','河畔','新埠','南庄','前哨'].map(x=>at.name+x)
  const name=typeof target.name==='string'?target.name.trim():pool.find(n=>availableName(s,n))??''
  if(!availableName(s,name))reasons.push('名称重复或无效')
  return {...loc,name,sites:sites.map(x=>x.key)}
}
export function found(s,c,p){
  const a=s.civic
  const {point:[col,row],name,path}=p.town
  const townNo=a.towns.length+1
  const id='NEW'+s.map+'-'+townNo
  const placeId='town-'+s.map+'-'+s.actors[0]+'-'+townNo
  const {grid,sites}=networkFor(s)
  if(sites.get(id)||sites.byPlaceId(placeId)||Object.hasOwn(a.cities,id))throw Error('城市编号冲突')
  const population=6000,available=initialLabor(population),actor=s.actors[0]
  const town={id,placeId,name,col,row,terrain:grid.get(col,row).terrain,region:actor,legal:actor,
    rights:{legal:actor,admin:actor,occupier:null},isCity:true,type:'城镇',strategic:40,market:1,industry:1,infrastructure:1,
    population,historical:[],otherNames:[]}
  resize(c,-population)
  a.migrations.push({id:'M'+(a.migrations.length+1),city:c.id,target:id,count:population,turn:s.turn,left:0,
    wait:'',receipt:s.turn,roads:[p.town.road],project:p.id})
  const next=a.cities[id]={id,population,available,market:1,infrastructure:1,incomeBase:0,workforce:{farm:0,extract:0,factory:0,
    trade:0,build:0,military:0,free:available},active:0,wounded:0,fromFree:0,fromMilitary:0,remainder:0,productionRemainders:{},
    departed:0,monthPopulation:population,shortage:0,hungry:0,trust:50,unrest:0,infectionStress:0,housing:12000,wage:105,
    clinic:false,allocation:[30,35,35],buildings:{TOWN:1},potential:resourceAt(fields[s.map].resource,grid,col,row),flows:[],queue:{}}
  resetLabor(next,true)
  s.ledger.balances[id]=Object.fromEntries(Object.keys(goods).map(k=>[k,0]))
  const food=Math.min(1,s.ledger.balances[c.id].food)
  post(s,c,'food',-food,'开仓转出 '+name)
  post(s,next,'food',food,'母城调入')
  a.towns.push(town)
  const edge='town-road-'+id
  a.network.edges[edge]={id:edge,ends:[c.id,id],path,length:path.length-1,through:[actor],gates:[],capacity:3,rail:0,
    extra:true,levels:{},closed:false,parent:p.town.road}
  a.network.version++
  p.newCity=id
}
