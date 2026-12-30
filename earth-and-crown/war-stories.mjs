import release from './content/v7/campaign.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {controller} from './foreign.mjs'
import {calendarAt} from './turns.ts'

const sites=new Map([1029,1096].flatMap(map=>atlas[map].cities.map(t=>[map+'/'+t.id,t])))
export const campaign=e=>!!e&&(e.id[0]==='N'?!!release.national[e.nation]?.includes(e.id):Number(e.id.slice(1))<=release.limits[e.id[0]])
export function describe(s,e,turn=s.turn){
  if(!campaign(e))return {}
  return {actor:e.actor==='首个目标实控方'?atlas[s.map].countries.find(c=>c.id===s.actors[0])?.name:e.actor,date:calendarAt(s.epoch,turn).date.join('-'),condition:e.trigger.condition,
    places:e.places.map(id=>({id,name:sites.get(s.map+'/'+id)?.name??id})),afterText:e.afterText}
}

// A cut lasts only while no other friendly, working depot is reachable by road.
export function supplyCheck(s,...events){
  if(s.map!==1029)return
  const f=s.civic.events.fields,actor=s.actors[0]
  const active=events.filter(e=>{
    if(e.nation!==actor)return false
    const [lo,hi]=e.trigger.window
    if(s.turn===hi+1&&f.cutTurns)for(const id of e.places){
      if(!events.some(x=>x!==e&&x.nation===actor&&x.places.includes(id)&&x.trigger.window[0]-1<=s.turn&&s.turn<=x.trigger.window[1]))delete f.cutTurns[id]
    }
    return s.turn>=lo-1&&s.turn<=hi&&f.cutChecked?.[e.id]!==s.turn
  })
  if(!active.length)return
  const roads=traffic(s.map,s.turn,s.sky,s.civic.network),adj=new Map()
  const sites=networkFor(s).sites
  const friendly=id=>!s.blocked.includes(id)&&controller(s,id,sites)===actor
  for(const r of roads.roads.values()){
    if(!roads.capacity({roadId:r.id})||r.through.some(n=>n!==actor)||!r.ends.every(friendly))continue
    const [x,y]=r.ends
    for(const [a,b] of [[x,y],[y,x]]){
      if(!adj.has(a))adj.set(a,[])
      adj.get(a).push(b)
    }
  }
  const cut=f.cutTurns??={},checked=f.cutChecked??={},measured=f.cutMeasured??={}
  for(const e of active){
    checked[e.id]=s.turn
    for(const id of e.places){
      if(measured[id]===s.turn)continue
      const consecutive=measured[id]===s.turn-1
      measured[id]=s.turn
      const station=s.freight.moves[id]?.link??id
      const seen=new Set([station])
      let linked=false
      for(const k of seen){
        if(k!==station&&s.civic.cities[k]?.buildings.DEPOT&&s.weather.damage[k]?.facilities!==0){linked=true;break}
        for(const next of adj.get(k)??[])seen.add(next)
      }
      cut[id]=linked?0:1+(consecutive?cut[id]??0:0)
    }
  }
}

import {mineDepots} from './convoys.mjs'
import {cash} from './finance.mjs'
// Resolve the unserved portion of a rental once, before any new convoy enters.
export function roadInterruptions(s){
  if(s.map!==1029)return
  for(const r of s.civic.network.gateRules??[]){
    if(!['A13.A','A15.A'].includes(r.choice)||s.turn<r.from||s.turn>=r.until||
      !r.roads.some(id=>s.sky.roads.includes(id)))continue
    const entry=s.civic.events.decisions[r.choice.split('.')[0]]
    if(r.choice==='A13.A'){
      if(!s.sky.snow||!r.roads.every(id=>s.sky.roads.includes(id)))continue
      const refund=Math.round(200*(r.until-s.turn)/(r.until-r.from))
      cash(s,refund,'A13.A 租金退回',entry.city)
      entry.evidence.push({text:'雪封驮道，退回未履行租金 '+refund/100})
    }else entry.evidence.push({text:'塌方封道，撤销便道增益'})
    r.until=s.turn
    s.civic.network.version++
  }
}

import {shelter} from './mobile-events.mjs'
import {foodRequirement} from './vendor/dot/economy.mjs'
import {otherCountries,relation} from './relations.mjs'
import {courtReview} from './grain-court.mjs'

export function reviewFront(s){
  const concession=s.civic.logistics?.concession
  if(concession&&!concession.checked&&s.turn>=concession.due){
    const {depot,depots,from,site,exclusive}=concession
    const volume=s.freight.shipments.filter(m=>m.receipt?.turn>=from&&m.status==='received'&&
      !m.returning&&[m.source,m.target].some(k=>depots.includes(k))).reduce((n,m)=>n+m.quantity,0)
    const local=s.civic.cities[depot]
    const free=controller(s,site)===s.actors[0]&&controller(s,depot)===s.actors[0]&&!s.blocked.includes(depot)
    const autonomy=local.trust-local.unrest+(s.civic.gov.grants?.autonomy??0)
    const access=free&&(exclusive?volume>0:autonomy>=50)
    Object.assign(concession,{volume,checked:s.turn,autonomy,access})
    s.civic.events.decisions.B01.evidence.push({text:'两年复核 · 货运 '+volume+' 份 · 自治 '+autonomy+' · '+(access?'保留开采权':'暂停奥古斯塔开采权')})
  }
  if(s.map!==1029)return
  const d=s.civic.events.decisions
  const snow=d.C08
  if(snow&&s.turn>snow.turn){
    const log=s.civic.logistics
    if(!snow.inspected&&s.sky.events.some(x=>x.kind==='暴雪'&&s.turn===x.start)){
      snow.inspected=s.turn
      const roads=traffic(s.map,s.turn,s.sky,s.civic.network).roads
      const nearby=mineDepots(s,['U21','U23','U27'])
      const parties=s.civic.migrations.filter(m=>!m.receipt&&m.left&&(nearby.includes(m.city)||(m.roads??[]).some(id=>
        roads.get(id)?.ends.some(k=>['U21','U23','U27'].includes(k)))))
      if(parties.length){
        s.civic.stability=Math.max(0,s.civic.stability-1)
        log.search={batches:parties.map(m=>m.id),from:s.turn}
        snow.evidence.push({text:'暴雪中 '+parties.length+' 队滞留，稳定 -1。搜救任务需送达并安置这批工人'})
      }else snow.evidence.push({text:'暴雪到达，沿线无人滞留'})
    }
    if(log.search&&!log.search.done&&log.search.batches.every(id=>s.civic.migrations.some(m=>m.id===id&&m.receipt))){
      log.search.done=s.turn
      snow.evidence.push({text:'第 '+s.turn+' 回合 · 搜救完成，已核对全部安置回执'})
    }
  }
  const horse=d.A25
  if(horse?.choice==='A25.A'&&s.sky.season==='春季'&&!horse.spring&&
    horse.evidence[0].until>s.turn&&
    [12,1,2].includes(calendarAt(s.epoch,horse.turn).date[1])&&otherCountries(s).some(t=>relation(s,t.id).war)){
    horse.spring=s.turn
    horse.evidence.push({text:'冬马在前线，叶列茨春季首批口粮将减收至多两份'})
  }
  if(d.A30)courtReview(s)
  const office=s.civic.logistics.northernOffice
  if(office){
    const site=controller(s,'G3')===s.actors[0]?'G3':d.A43.city
    const need=s.civic.gov.grants.guardNeed
    const guards=s.civic.forces.groups.filter(g=>g.at===site&&!g.order).reduce((n,g)=>n+g.units.filter(u=>u.hp).length,0)
    Object.assign(office,{site,guards,need})
    if(guards>=need)for(const m of s.freight.shipments){
      if(m.status!=='moving'||!m.wait||m.protection||m.priority!==0||![m.source,m.target].includes(site))continue
      m.protection={until:s.turn+1,charges:1}
      office.assisted=m.shipmentId
      break
    }
  }
  const guard=d.A40
  if(guard?.choice==='A40.A'&&!guard.released&&!otherCountries(s).some(t=>relation(s,t.id).war)){
    const c=s.civic.cities[guard.city],released=Math.min(300,c.lockedLabor??0)
    c.lockedLabor-=released
    guard.released=s.turn
    guard.evidence.push({text:'停战核验 · '+released+' 名守备劳工解除占用，不重复计入人口'})
  }
  const camp=d.A28
  if(!camp||camp.checked||s.turn<camp.turn+6)return
  const c=s.civic.cities.G7
  if(!camp.inspect){
    const food=s.ledger.balances.G7.food,need=foodRequirement(c.population)
    camp.inspect={food,need}
    camp.evidence.push({text:'第 '+s.turn+' 回合 · 枫丹白露存粮 '+food+'，一月需 '+need+(food>=need?'，无需撤离':'，登记一批流亡居民')})
    if(food>=need){camp.checked=s.turn;return}
  }
  if(s.blocked.includes(c.id)||controller(s,c.id)!==s.actors[0]){camp.wait='营地失守，等待恢复调度';return}
  try{
    const result=shelter(s,c,100)
    camp.evidence.push({text:'第 '+s.turn+' 回合 · 流亡队出发 · '+result})
    camp.checked=s.turn
    delete camp.wait
  }catch(error){camp.wait=error.message}
}

export function frontStatus(s,t){
  const {priority,referral}=s.civic.logistics
  if(t.event==='C08'&&s.civic.logistics.search&&!s.civic.logistics.search.done)return '搜救待安置 · '+s.civic.logistics.search.batches.join('、')
  if(t.event==='C07'&&s.civic.finance.checkpoint?.collected)return '上次过路税分账 · 第 '+s.civic.finance.checkpoint.collected+' 回合'
  if(t.event==='C11'&&s.civic.finance.gateFreight?.length){
    const last=s.civic.finance.gateFreight.at(-1)
    return '双向商运 · '+last.gate+' · '+last.shipment+' · 实控 '+last.actor+(last.settled?' 已分税':' 待月结')
  }
  if(t.event==='A32'){
    const m=s.freight.moves.G4
    if(!m)return
    if(m.phase==='docked')return '兰斯已接驳 · '+m.link+' · 随行 '+m.manifest.population+' 人'
    const tiles=m.length-m.pathIndex
    const pause=Math.max(0,(m.pauseUntil??0)-s.turn)
    const speed=m.speedLimit??m.tilesPerRound
    const remaining=m.phase==='docking'?m.remaining:Math.ceil(tiles/speed)+(m.schedule?.dock??2)
    return '兰斯距泊位 '+tiles+' 格 · 每回合 '+speed+' 格 · 最早第 '+(s.turn+pause+remaining)+' 回合接驳'+(m.wait?' · '+m.wait:'')
  }
  if(t.event==='A25'){
    const remaining=t.evidence[0].until-s.turn
    return remaining>0?(t.choice==='A25.A'?'侦察视距 +2':'北线运量 +3')+' · 剩余 '+remaining+' 回合':'冬马调度已结束'
  }
  if(t.choice==='A43.A'){
    const office=s.civic.logistics.northernOffice
    if(office?.need)return office.site+' · 在守 '+office.guards+' / '+office.need+' 支 · '+(office.assisted?'已护送 '+office.assisted:'待核可通行的商队')
  }
  if(t.choice==='A44.A'){
    const box=s.freight.exhibits['A44.A']
    if(box.capture)return '量床在 '+box.capture.at+' 被 '+box.capture.actor+' 截获，未完成技术转移'
    return box.received===box.count?'量床已由西关签收，技术转移完成':'量床待西关签收，尚未完成技术转移'
  }
  if(t.choice==='A41.A'){
    const loads=s.freight.shipments.filter(m=>m.exhibit==='A41.A')
    const held=loads.find(m=>m.custody)?.custody
    if(held)return '手稿在 '+held.site+' 被扣留 · 需恢复控制或取得通行许可'
    return '原件已签收 '+(s.freight.exhibits?.['A41.A']?.received??0)+' / 3 箱'
  }
  if(t.event==='A27'&&priority)return '民车优先余 '+priority.slots+' 批'+(priority.batches.length?' · 已放行 '+priority.batches.join('、'):'')
  if(referral?.event===t.event&&!referral.done)return '第 '+referral.from+' 回合起等候 · '+referral.wait
  if(t.event==='A28'&&!t.checked)return t.wait??'第 '+(t.turn+6)+' 回合核查北营存粮'
  if(t.event==='A30'){
    const c=s.civic.finance.court
    const items=Object.entries(c.dues??{}).filter(([,v])=>v>0).map(([id,n])=>id+' '+n+' 份')
    return !c.ruled?'征粮暂停 · 余 '+(c.due-s.turn)+' 回合':
      (!items.length?'无未清粮券':(c.peace?(c.local?'待从首府运回并签收 · ':'已核销 · '):'已签收征粮 · ')+items.join('、'))
  }
}
