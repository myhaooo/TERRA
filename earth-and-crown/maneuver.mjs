import {occupyTower,signalDelay} from './tower-grid.mjs'
import {trigger,officerEffect} from './officers.mjs'
import {bonus,groupBonus} from './towers.mjs'
import {groupFor,groupsAtStart,types} from './forces.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {overland} from './routes.mjs'
import {world} from './freight.mjs'
import {traffic} from './traffic.mjs'
import {permits,relation,otherCountries} from './relations.mjs'
import {hostile} from './war.mjs'
import atlas from './atlas.json' with {type:'json'}

const live=g=>g.units.some(u=>u.hp>0)
export function point(s,id){
  const t=world(s.map,s.civic?.network).sites.get(id)??s.civic.towns.find(c=>c.id===id)
  return s.freight.moves[id]?.position??[t.col,t.row]
}
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const ap=(s,g)=>Math.max(1,officerEffect(s,g,'ap')+Math.min(...g.units.filter(u=>u.hp).map(u=>types.get(u.type).ap+bonus(s,g,u,'ap')))-(g.fatigue>=2?2:0))
export function opponents(s,cache=true){
  const m=s.civic.maneuver
  return otherCountries(s).filter(t=>relation(s,t.id).war).flatMap(({id})=>m.armies[id]??(cache?m.armies[id]=groupsAtStart(s,id):groupsAtStart(s,id))).filter(live)
}
export function visionRadius(s,radius,actor=s.actors[0]){
  const mods=s.civic.maneuver.scouting??[]
  return Math.max(0,radius+mods.reduce((n,m)=>n+(m.until>s.turn&&(m.both||actor===s.actors[0])?m.amount:0),0))
}
export function observe(s,pos,radius=2){
  radius=visionRadius(s,radius)
  const seen=s.civic.maneuver.lastSeen
  for(const g of opponents(s)){
    if(hexDistance(g.position,pos)>radius)continue
    seen[g.id]={id:g.id,actor:g.actor,position:[...g.position],turn:s.turn}
  }
}
export function legal(s,g,end,stance){
  const {policy,grid}=world(s.map,s.civic?.network),actor=g.actor,withdraw=stance==='retreat'
  const permit=traffic(s.map,s.turn,s.sky,s.civic.network).permits
  const auth=policy({actor,turn:s.turn,purpose:'military',permits:[...permits(s),...permit],withdrawing:withdraw},
    grid.get(...g.position),grid.get(...end))
  const countries=new Set(otherCountries(s).map(t=>t.id))
  const start=grid.get(...g.position).region
  const rights=new Map()
  return (c,prev)=>{
    if(!c?.passable)return false
    const p=[c.col,c.row]
    if(!prev&&same(g.position,p))return true
    const to=c.region
    if(!to||to===actor)return auth.allow(c,prev)
    if(!countries.has(to))return false
    if(!rights.has(to))rights.set(to,relation(s,to))
    const r=rights.get(to)
    if(withdraw&&to===start&&(!prev||prev.region===start))return true
    if(r.war)return stance==='attack'&&hostile(s,to,p)
    return auth.allow(c,prev)
  }
}
function plan(s,g,points,stance){
  const {grid}=world(s.map,s.civic?.network)
  let p=g.position
  const route=[]
  for(const target of points){
    if(!Array.isArray(target)||target.length!==2||!target.every(Number.isSafeInteger)||!grid.get(...target)?.passable)throw Error('坐标不可达')
    const leg=overland(grid,p,target,legal(s,{...g,position:p},target,stance))
    if(!leg.ok)throw Error('地形或军事通行受限')
    route.push(...leg.path.slice(1))
    p=target
  }
  return route
}
export function retreat(s,g){
  const sites=Object.keys(s.civic.cities).filter(k=>!s.blocked?.includes(k)&&!s.civic.foreign.control[k]?.occupier)
    .map(k=>point(s,k)).filter(p=>!same(g.position,p)).sort((a,b)=>hexDistance(a,g.position)-hexDistance(b,g.position))
  for(const p of sites){
    const route=overland(world(s.map,s.civic?.network).grid,g.position,p,legal(s,g,p,'retreat'))
    if(!route.ok||route.path.slice(1).some(t=>opponents(s).some(x=>same(x.position,t))))continue
    g.order={stance:'retreat',path:route.path.slice(1),waypoints:[p],created:s.turn,deadline:s.turn,minimum:0}
    g.status='撤退中'
    return true
  }
  return false
}
function order(s,b,id){
  const g=groupFor(s,b.group)
  if(!live(g))throw Error('编组无人')
  if(g.lockUntil>s.turn||g.order?.declaration)throw Error('编组正在执行专项任务')
  if(g.engineeringUntil>s.turn)throw Error('工兵已调往工程')
  const {action,stance='normal',waypoints=[],minimum=0,deadline=s.turn+6}=b
  if(action==='scout'){
    if(g.scouted===s.turn)throw Error('本回合已侦察')
    g.scouted=s.turn
    trigger(s,g,'recon')
    observe(s,g.position,5+groupBonus(s,g,'sight')+officerEffect(s,g,'sight'))
    return '已侦察五格，情报保留三回合'
  }
  if(action==='hold'){g.order=null;g.credit=0;return g.status='原地待命'}
  if(action==='retreat'){
    if(!retreat(s,g))throw Error('无合法撤退路线')
    return g.status
  }
  if(action!=='move')return
  if(!['normal','attack'].includes(stance)||!Array.isArray(waypoints)||waypoints.length>8||
    ![minimum,deadline].every(Number.isSafeInteger)||minimum<0||deadline<s.turn)throw Error('军令参数错误')
  const points=[...waypoints,b.target??point(s,b.city)]
  const path=plan(s,g,points,stance)
  if(!path.length)throw Error('已在集结点')
  const delay=signalDelay(s)
  if(s.turn+delay>deadline)throw Error('中继中断，最早下回合可出发')
  g.order={id,stance,path,waypoints:points,minimum,deadline,created:s.turn}
  if(delay)g.order.signalReady=s.turn+delay
  g.credit=0
  return g.status='军令已下达 · '+path.length+' 格'+(delay?' · 等待中继一回合':'')
}
function stop(g,status){
  g.status=status;g.order=null;g.credit=0
}
function walk(s,g,foes){
  const o=g.order
  if(!o.started&&s.turn>o.deadline)return stop(g,'已过最晚出发时间')
  if(o.signalReady>s.turn&&signalDelay(s)){g.status='等待军令传达';return}
  if(g.units.some(u=>u.hp&&u.supply<o.minimum)){g.status='补给不足待命';return}
  const {grid}=world(s.map,s.civic?.network),allow=legal(s,g,o.path.at(-1),o.stance)
  let points=ap(s,g)+(g.credit??0)
  g.credit=0
  while(o.path.length){
    const p=o.path[0],cell=grid.get(...p)
    if(hexDistance(g.position,p)!==1||!allow(cell,grid.get(...g.position)))return stop(g,'路径或通行权中断')
    const foe=foes.find(x=>same(x.position,p)||same(x.position,g.position)&&o.stance!=='retreat')
    if(foe){
      observe(s,g.position,2+groupBonus(s,g,'sight'))
      return stop(g,'遭遇 '+foe.id+'，停止前进')
    }
    if(points<cell.cost){
      if(g.moved!==s.turn&&ap(s,g)<cell.cost)g.credit=points
      break
    }
    points=cell.cost>ap(s,g)?0:points-cell.cost
    g.position=o.path.shift()
    g.stride=g.moved>=s.turn-1?(g.stride??0)+1:1
    g.moved=s.turn;o.started=true
    g.foreign=cell.region===g.actor?null:cell.region
    g.at=atlas[s.map].cities.find(c=>same(s.freight.moves[c.id]?.position??[c.col,c.row],p))?.id??null
    if(g.at&&g.foreign&&hostile(s,g.foreign,p))occupyTower(s,g)
    if(!o.path.length){
      const record=s.civic.maneuver.returns?.[o.returnKey]
      if(record&&record.group===g.id&&record.target===g.at)record.arrived=s.turn
      return stop(g,'已抵达集结点')
    }
    g.status=o.stance==='retreat'?'撤退中':'行进中'
  }
}
export const maneuver={
  open(s){s.civic.maneuver={armies:{},lastSeen:{}}},
  order,turn(s){
    let foes
    for(const g of s.civic.forces.groups.filter(live)){
      if(g.lockUntil>s.turn)continue
      if(g.order?.declaration){
        const a=s.civic.foreign.actions.find(t=>t.key===g.order.declaration)
        if(a?.status==='谈判中')continue
        if(a?.status!=='宣战'){stop(g,'南调授权失效');continue}
        delete g.order.declaration
      }
      if(g.withdraw){g.withdraw=false;if(!retreat(s,g))stop(g,'撤出受阻')}
      if(g.order)walk(s,g,foes??=opponents(s))
      if(g.moved===s.turn){
        observe(s,g.position,2+groupBonus(s,g,'sight'))
        g.rest=0;g.run=(g.run??0)+1
        if(g.run%6===0)g.fatigue++
      }else{
        g.run=0
        g.rest=s.civic.cities[g.at]?(g.rest??0)+1:0
        if(g.rest%2===0&&g.rest)g.fatigue=Math.max(0,g.fatigue-1)
      }
      if(world(s.map,s.civic?.network).grid.get(...g.position).terrain==='c')g.exposure=(g.exposure??0)+1
    }
  },view(s){
    return {turn:s.turn,groups:s.civic.forces.groups.filter(live).map(g=>({id:g.id,position:g.position,ap:ap(s,g),fatigue:g.fatigue,status:g.status,
      remaining:g.order?.path.length,stance:g.order?.stance,deadline:g.order?.deadline})),
      contacts:Object.values(s.civic.maneuver.lastSeen).filter(t=>s.turn-t.turn<3)}
  }
}
