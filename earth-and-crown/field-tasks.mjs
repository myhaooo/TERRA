import catalog from './content/v7/field_tasks.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {controller} from './foreign.mjs'
import {cash} from './finance.mjs'
import {post,room,goods} from './production.mjs'
import {capacity as nursingCapacity} from './logistics.mjs'
import {traffic,currentLeg} from './traffic.mjs'
import {growOfficer} from './officers.mjs'
import {calendarAt} from './turns.ts'
import {foodRequirement} from './vendor/dot/economy.mjs'
import {hexDistance} from './vendor/dot/map.mjs'

export const taskCatalog=new Map(catalog.map(t=>[t.id,t]))

const CHOICE_META={
  season:{A:{label:'应急购粮（2.00 资金）',action:'fieldTasks'},B:{label:'轮换兵力减耗',action:'fieldTasks'}},
  convoy:{A:{label:'重排通行时段',action:'logistics'},B:{label:'改派轻车分流',action:'logistics'}},
  bridge:{A:{label:'停运抢修一回合',action:'logistics'},B:{label:'限载通行两回合',action:'logistics'}},
  farm:{A:{label:'提前放人归农',action:'people'},B:{label:'动用储粮稳农（1 粮）',action:'people'}},
  hosp:{A:{label:'协调转送减压',action:'logistics'},B:{label:'增设临时病房（1.00 资金）',action:'logistics'}},
  storm:{A:{label:'原地加固防御',action:'move'},B:{label:'低速绕道避灾',action:'move'}},
  refuge:{A:{label:'旧址设站登记',action:'move'},B:{label:'发放路费安置（1.00 资金）',action:'move'}},
  labor:{A:{label:'拨款清偿收据（1.00 资金）',action:'budget'},B:{label:'协商展期履约',action:'budget'}},
  recon:{A:{label:'委托行商带信（0.50 资金）',action:'maneuver'},B:{label:'派先遣队复核',action:'maneuver'}},
  cliff:{A:{label:'出动工兵清雪',action:'logistics'},B:{label:'暂停重运保畅',action:'logistics'}},
  mine:{A:{label:'停井疏干降险',action:'gather'},B:{label:'付费排水稳产（1.50 资金）',action:'gather'}},
  relief:{A:{label:'放行中立医疗车',action:'logistics'},B:{label:'边境接驳交接',action:'logistics'}},
  charter:{A:{label:'恢复地方议事',action:'council'},B:{label:'延长军管秩序',action:'council'}},
  diesel:{A:{label:'就地检修底盘',action:'move'},B:{label:'低速继续前进',action:'move'}},
  renew:{A:{label:'换条件续约准备',action:'foreign'},B:{label:'通知部队准备撤离',action:'war'}},
  census:{A:{label:'部分转为工役',action:'forces'},B:{label:'减免下季征用',action:'forces'}},
  rebuild:{A:{label:'工兵抢修重建',action:'build'},B:{label:'搬迁残余产业',action:'produce'}},
  succession:{A:{label:'副官暂代指挥',action:'officers'},B:{label:'调回老将接任',action:'officers'}}
}

export function taskKey(city,taskId){
  return `${city}::${taskId}`
}
export function taskDomId(city,taskId){
  return `${city}-${taskId}`
}

export function isLiveCity(s,id){
  if(typeof id!=='string'||!id||s.blocked?.includes(id))return false
  const actor=s.actors?.[0]
  if(!actor)return false
  if(s.civic?.cities?.[id]){
    if(s.civic.foreign?.control?.[id]||atlas[s.map]?.cities?.some(c=>c.id===id))return controller(s,id)===actor
    return true
  }
  if(s.civic?.foreign?.control?.[id]?.occupier===actor&&atlas[s.map]?.cities?.some(c=>c.id===id))return true
  if(s.civic?.towns?.some(t=>t.id===id)){
    const ctrl=s.civic.foreign?.control?.[id]
    return !ctrl?.occupier||ctrl.occupier===actor
  }
  return false
}

function ownedCities(s){
  const out=[]
  for(const id of Object.keys(s.civic?.cities??{})){
    if(isLiveCity(s,id))out.push(id)
  }
  for(const [id,ctrl] of Object.entries(s.civic?.foreign?.control??{})){
    if(ctrl?.occupier===s.actors?.[0]&&!out.includes(id)&&isLiveCity(s,id))out.push(id)
  }
  return out.sort()
}

function roadsForCity(s,city){
  const {roads}=traffic(s.map,s.turn,s.sky,s.civic?.network)
  return [...roads.values()].filter(r=>r.ends.includes(city))
}

function roadUsageRatio(s,city){
  const t=traffic(s.map,s.turn,s.sky,s.civic?.network)
  const loadByRoad=new Map()
  for(const m of s.freight?.shipments??[]){
    if(m.status!=='moving'||m.sea)continue
    const leg=currentLeg(m)?.leg
    if(leg)loadByRoad.set(leg.roadId,(loadByRoad.get(leg.roadId)??0)+m.quantity)
  }
  let best=0,roadId=null
  for(const r of t.roads.values()){
    if(!r.ends.includes(city))continue
    const cap=t.capacity({roadId:r.id})
    if(cap<=0)continue
    const used=(loadByRoad.get(r.id)??0)+(r.load??0)
    const ratio=used/cap
    if(ratio>best){best=ratio;roadId=r.id}
  }
  return {ratio:best,roadId}
}

function activeContractsFor(s,city){
  return (s.civic?.logistics?.contracts??[]).some(job=>!job.arrived&&job.city===city)
}

function woundedAt(s,city){
  return (s.civic?.combat?.pool??[]).filter(r=>r.actor===s.actors?.[0]&&r.city===city&&r.wounded>0).reduce((n,r)=>n+r.wounded,0)
}

function moveCoversDisaster(s,m){
  if(!m||m.phase==='docked')return false
  for(const e of s.sky?.events??[]){
    if(e.end<s.turn)continue
    if(hexDistance(m.position,e.center)<=e.radius)return true
    if(Array.isArray(m.path)){
      for(let i=m.pathIndex??0;i<m.path.length;i++){
        if(hexDistance(m.path[i],e.center)<=e.radius)return true
      }
    }
  }
  return false
}

function updateTrackers(s,turn){
  const ft=s.civic.fieldTasks
  const tr=ft.trackers??={lowFood:{},overMineMonths:{},occupiedSince:{},lastReconTurn:{},recruitQuarters:{},rainTurns:0}
  const hasWeather=(s.sky?.events??[]).some(e=>e.start<=s.turn&&e.end>=s.turn)
  tr.rainTurns=hasWeather?(tr.rainTurns??0)+1:0
  const quarter=Math.floor((Math.max(1,s.turn)-1)/18)
  for(const id of ownedCities(s)){
    const c=s.civic.cities[id]
    if(c){
      const bal=s.ledger?.balances?.[id]
      const need=Math.max(1,foodRequirement(c.population))
      const low=(bal?.food??0)<need||(c.shortage??0)>0||(c.hungry??0)>0
      tr.lowFood[id]=low?(tr.lowFood[id]??0)+1:0
      if(s.turn%6===0){
        const over=(c.allocation?.[1]??0)+(c.allocation?.[2]??0)>=75||((c.buildings?.IRON??0)+(c.buildings?.ORIG??0)>0&&(c.allocation?.[2]??0)>=60)
        tr.overMineMonths[id]=over?(tr.overMineMonths[id]??0)+1:0
      }
      const hadRecruit=(c.trained??0)>0||(s.civic.forces?.training??[]).some(x=>x.city===id&&!x.done)
      if(hadRecruit){
        const rec=tr.recruitQuarters[id]??={count:0,lastQuarter:-1}
        if(rec.lastQuarter!==quarter){
          rec.count=rec.lastQuarter===quarter-1?rec.count+1:1
          rec.lastQuarter=quarter
        }
      }
    }
    const ctrl=s.civic.foreign?.control?.[id]
    if(ctrl?.occupier===s.actors[0]){
      tr.occupiedSince[id]??=s.turn
    }else{
      delete tr.occupiedSince[id]
    }
  }
  const seenTurns={}
  for(const contact of Object.values(s.civic.maneuver?.lastSeen??{})){
    if(contact?.turn!=null)seenTurns.latest=Math.max(seenTurns.latest??0,contact.turn)
  }
  for(const g of s.civic.forces?.groups??[]){
    if(g.at&&g.scouted&&g.scouted>=tr.lastReconTurn[g.at])tr.lastReconTurn[g.at]=g.scouted
  }
}

export function conditionHolds(s,city,taskId,evalTurn=s.turn){
  const ft=s.civic.fieldTasks,tr=ft.trackers??={}
  const c=s.civic.cities?.[city]
  const m=s.freight?.moves?.[city]
  const bal=s.ledger?.balances?.[city]
  const seat=s.civic.finance?.seat
  const primary=seat&&isLiveCity(s,seat)?seat:ownedCities(s)[0]
  switch(taskId){
    case 'season':
      return Boolean(c&&((c.hungry??0)>=2||(tr.lowFood?.[city]??0)>=2))
    case 'convoy':{
      if(!c)return false
      const net=s.civic.network
      const shipStall=(s.freight?.shipments??[]).some(x=>x.status==='moving'&&x.wait&&(x.source===city||x.target===city)&&((net?.stalls?.[x.shipmentId]?.count??0)>=2||(net?.waitTurns?.[x.shipmentId]??0)>=2||evalTurn-x.created>=2))
      const migStall=(s.civic.migrations??[]).some(x=>!x.receipt&&x.left&&x.wait&&(x.city===city||x.target===city)&&(x.stall?.count??0)>=2)
      return shipStall||migStall
    }
    case 'bridge':{
      if(!c)return false
      const raining=(s.sky?.events??[]).some(e=>e.start<=s.turn&&e.end>=s.turn)||(tr.rainTurns??0)>=2||(s.sky?.snow??0)>0
      return Boolean(raining&&roadUsageRatio(s,city).ratio>=0.8)
    }
    case 'farm':
      return Boolean(c&&c.available>0&&c.active*4>c.available)
    case 'hosp':{
      if(!c)return false
      const wounded=Math.max(woundedAt(s,city),c.wounded??0)
      return wounded>0&&wounded>nursingCapacity(s,c)
    }
    case 'storm':
      return Boolean(m&&moveCoversDisaster(s,m))
    case 'refuge':
      return Boolean(m&&m.phase!=='preparing'&&(m.old?.population??0)>0)
    case 'labor':{
      if(!c)return false
      const debt=(s.civic.finance?.arrears??0)>0||(s.civic.finance?.debt??[]).some(d=>d.principal>0)
      return activeContractsFor(s,city)||((s.civic.events?.fields?.laborContracts??0)>0&&city===primary)||(debt&&city===primary)
    }
    case 'recon':{
      if(!c)return false
      const staleContact=Object.values(s.civic.maneuver?.lastSeen??{}).some(k=>k?.turn!=null&&evalTurn-k.turn>12)
      const watchPost=s.civic.logistics?.watchPost
      const staleWatch=Boolean(watchPost&&evalTurn-watchPost.last>12&&(watchPost.site===city||city===primary))
      const last=tr.lastReconTurn?.[city]??0
      return (staleContact&&city===primary)||staleWatch||(evalTurn-last>12&&evalTurn>12&&city===primary)
    }
    case 'cliff':{
      if(!c)return false
      const cold=Boolean(s.sky?.winter||(s.sky?.snow??0)>0||(s.sky?.temperature??10)<=2)
      if(!cold)return false
      const roads=roadsForCity(s,city)
      if(!roads.length)return false
      const fullLoad=roadUsageRatio(s,city).ratio>=0.99||(s.civic.events?.fields?.snowRisk===1&&(s.sky?.snow??0)>=3)
      const mountain=(s.sky?.snow??0)>=3&&roads.some(r=>(r.grade??0)>0||r.gates?.length)
      return fullLoad||(mountain&&roadUsageRatio(s,city).ratio>0)
    }
    case 'mine':
      return Boolean(c&&((tr.overMineMonths?.[city]??0)>=3||(c.harvest?.exposure??0)>=3||(s.civic.logistics?.mineRoad?.bids?.some(b=>b.id===city))))
    case 'relief':{
      if(!c)return false
      const truce=(s.civic.foreign?.agreements??[]).some(a=>!a.ended&&['TRUCE','SETTLEMENT','MED'].includes(a.id))||Boolean(s.civic.network?.medOnly)
      if(!truce)return false
      const movingMed=(s.freight?.shipments??[]).some(x=>x.cargo==='med'&&x.status==='moving'&&(x.source===city||x.target===city))
      return woundedAt(s,city)>0||movingMed||(woundedAt(s,primary)>0&&city===primary)
    }
    case 'charter':{
      const ctrl=s.civic.foreign?.control?.[city]
      if(ctrl?.occupier!==s.actors?.[0])return false
      const since=tr.occupiedSince?.[city]??s.turn
      const unrest=c?.unrest??ctrl?.unrest??0
      return evalTurn-since>=18&&(unrest>=3||(s.civic.stability??100)<50)
    }
    case 'diesel':
      return Boolean(m&&((m.pathIndex??0)-(m.lastOverhaulTile??0))>=24)
    case 'renew':
      return city===primary&&(s.civic.foreign?.agreements??[]).some(a=>!a.ended&&a.until>evalTurn&&a.until-evalTurn<=6)
    case 'census':
      return Boolean(c&&(tr.recruitQuarters?.[city]?.count??0)>=2)
    case 'rebuild':{
      if(!c)return false
      const fac=s.weather?.damage?.[city]?.facilities??100
      const airDmg=s.civic.aviation?.damage?.[city]??0
      return fac<100||airDmg>0||((c.mineUntil??0)>evalTurn)||((c.factoryUntil??0)>evalTurn)
    }
    case 'succession':{
      const yr=calendarAt(s.epoch,evalTurn).date[0]
      const list=s.civic.officers??[]
      return list.some(o=>{
        if(o.nation!==s.actors?.[0])return false
        const due=(o.injuredUntil>=evalTurn)||(yr>=o.availableUntil)
        if(!due)return false
        const g=o.group?s.civic.forces?.groups?.find(x=>x.id===o.group):null
        const home=g?.at&&isLiveCity(s,g.at)?g.at:primary
        return home===city
      })
    }
    default:return false
  }
}

function choiceAvailability(s,task,choice){
  const c=s.civic?.cities?.[task.city]
  if(task.taskId==='season'&&choice==='A'){
    if((s.civic?.treasury??0)<200)return '国库不足 2.00'
    if(c&&room(s,c)<goods.food.weight*2)return '仓容不足'
  }
  if(task.taskId==='farm'&&choice==='B'){
    if((s.ledger?.balances?.[task.city]?.food??0)<1)return '粮食不足'
  }
  if(task.taskId==='hosp'&&choice==='B'){
    if((s.civic?.treasury??0)<100)return '国库不足 1.00'
  }
  if(task.taskId==='refuge'&&choice==='B'){
    if((s.civic?.treasury??0)<100)return '国库不足 1.00'
  }
  if(task.taskId==='labor'&&choice==='A'){
    if((s.civic?.treasury??0)<100)return '国库不足 1.00'
  }
  if(task.taskId==='mine'&&choice==='B'){
    if((s.civic?.treasury??0)<150)return '国库不足 1.50'
  }
  return ''
}

function addReport(ft,notice){
  if(notice.dedupeKey&&ft.reports.some(r=>r.dedupeKey===notice.dedupeKey&&!r.stale))return
  ft.reports.push(notice)
  if(ft.reports.length>40)ft.reports.splice(0,ft.reports.length-40)
}

function emitSystemNotices(s,turn){
  const ft=s.civic.fieldTasks
  for(const m of s.freight?.shipments??[]){
    if(m.status==='moving'&&m.wait){
      const target=isLiveCity(s,m.source)?m.source:m.target
      addReport(ft,{
        id:`ship-${m.shipmentId}-${turn}`,
        dedupeKey:`ship::${m.shipmentId}::${m.wait}`,
        turn,
        title:`运输预警 · ${m.shipmentId}`,
        text:`${m.source} → ${m.target}：${m.wait}`,
        city:target,
        action:'logistics',
        entity:target,
        domain:'logistics',
        stale:!isLiveCity(s,target)
      })
    }
  }
  for(const m of Object.values(s.freight?.moves??{})){
    if(m.phase!=='docked'&&m.wait){
      addReport(ft,{
        id:`move-${m.city}-${turn}`,
        dedupeKey:`move::${m.city}::${m.wait}`,
        turn,
        title:`行城预警 · ${m.city}`,
        text:`${m.city} 迁行受阻：${m.wait}`,
        city:m.city,
        action:'move',
        entity:m.city,
        domain:'freight',
        stale:!isLiveCity(s,m.city)
      })
    }
  }
}

function settleDelayed(s,turn){
  const ft=s.civic.fieldTasks
  for(const job of ft.delayed??[]){
    if(job.done||job.cancelled||turn<job.at)continue
    if(!isLiveCity(s,job.city)){
      job.cancelled=turn
      job.stale=true
      addReport(ft,{
        id:`done-${job.id}`,
        turn,
        title:`${job.title} · 交收失效`,
        text:`${job.city} 已失守或封锁，取消后续物资入库`,
        city:job.city,
        action:'fieldTasks',
        entity:job.city,
        domain:'fieldTasks',
        stale:true
      })
      continue
    }
    const c=s.civic.cities[job.city]
    if(!c||room(s,c)<(goods[job.key]?.weight??1)*job.amount){
      job.wait='仓容不足'
      continue
    }
    post(s,c,job.key,job.amount,'地方事务运抵')
    job.done=turn
    job.wait=null
    addReport(ft,{
      id:`done-${job.id}`,
      turn,
      title:`${job.title} · 已运抵`,
      text:`${job.city} 签收 ${job.amount} 份${goods[job.key]?.name??job.key}`,
      city:job.city,
      action:'fieldTasks',
      entity:job.city,
      domain:'fieldTasks',
      stale:false
    })
  }
}

export function scanFieldTasks(s,evalTurn=s.turn){
  const ft=s.civic?.fieldTasks
  if(!ft)return
  for(const item of ft.active){
    if(!isLiveCity(s,item.city))item.stale=true
  }
  for(const r of ft.reports){
    if(!isLiveCity(s,r.entity||r.city))r.stale=true
  }
  const cities=ownedCities(s)
  for(const city of cities){
    for(const task of catalog){
      const key=taskKey(city,task.id)
      if(ft.active.some(a=>a.key===key))continue
      const until=ft.cooldowns[key]
      if(until!=null&&evalTurn<until)continue
      if(!conditionHolds(s,city,task.id,evalTurn))continue
      const id=taskDomId(city,task.id)
      const meta=CHOICE_META[task.id]
      const entry={
        id,
        key,
        taskId:task.id,
        title:task.title,
        condition:task.condition,
        choice:task.choice,
        consequence:task.consequence,
        cooldown:task.cooldown,
        city,
        turn:evalTurn,
        stale:false,
        choices:[
          {choice:'A',label:meta.A.label},
          {choice:'B',label:meta.B.label}
        ]
      }
      ft.active.push(entry)
      addReport(ft,{
        id:`R-${id}-${evalTurn}`,
        dedupeKey:`task::${key}`,
        taskKey:key,
        taskId:task.id,
        turn:evalTurn,
        title:`地方事务 · ${task.title}`,
        text:`${city}：${task.condition}（${task.choice}）`,
        city,
        action:meta.A.action,
        entity:city,
        domain:'fieldTasks',
        stale:false
      })
    }
  }
}

function applyResolution(s,task,choice){
  const ft=s.civic.fieldTasks,city=task.city,c=s.civic.cities?.[city],m=s.freight?.moves?.[city]
  const reason=choiceAvailability(s,task,choice)
  if(reason)throw Error(reason)
  const net=s.civic.network
  const firstRoad=roadsForCity(s,city)[0]?.id
  switch(task.taskId){
    case 'season':
      if(choice==='A'){
        cash(s,-200,'地方购粮',city)
        ;(ft.delayed??=[]).push({id:`FTD-${s.turn}-${task.id}`,taskId:task.taskId,title:task.title,city,key:'food',amount:2,at:s.turn+2})
        return '已拨款 2.00 购粮 2 份，两回合后运抵入库'
      }
      c.hungry=Math.max(0,(c.hungry??0)-1)
      c.trust=Math.min(100,(c.trust??50)+1)
      return '轮换防务减轻粮耗，民心 +1'
    case 'convoy':{
      for(const x of s.freight?.shipments??[]){
        if(x.status==='moving'&&(x.source===city||x.target===city)){
          x.wait=''
          if(choice==='A')x.priority=Math.max(x.priority??0,1)
          if(net?.stalls)delete net.stalls[x.shipmentId]
          if(net?.waitTurns)delete net.waitTurns[x.shipmentId]
        }
      }
      for(const mig of s.civic?.migrations??[]){
        if(!mig.receipt&&(mig.city===city||mig.target===city)){
          mig.wait=''
          delete mig.stall
        }
      }
      if(choice==='A')return '已重排道口通行时段，积压车队优先放行'
      c.trust=Math.min(100,(c.trust??50)+1)
      return '改派轻车分流，道口积压缓解，民心 +1'
    }
    case 'bridge':{
      const targetRoad=roadUsageRatio(s,city).roadId??firstRoad
      if(choice==='A'){
        if(targetRoad)(net.gateRules??=[]).push({origin:'fieldTaskBridge',from:s.turn,until:s.turn+1,roads:[targetRoad],closed:true})
        const dmg=s.weather?.damage?.[city]
        if(dmg)dmg.facilities=Math.min(100,dmg.facilities+5)
        return '停运抢修一回合，滞留队列保留'
      }
      if(targetRoad)(net.gateRules??=[]).push({origin:'fieldTaskBridge',from:s.turn,until:s.turn+2,roads:[targetRoad],limit:2})
      c.unrest=Math.max(0,(c.unrest??0)-1)
      return '道口限载通行两回合，动荡 -1'
    }
    case 'farm':
      if(choice==='A'){
        c.trust=Math.min(100,(c.trust??50)+2)
        c.unrest=Math.max(0,(c.unrest??0)-1)
        c.farmReliefTurn=s.turn
        return '安排征用劳力分批归农，民心 +2'
      }
      post(s,c,'food',-1,'农时调粮')
      c.trust=Math.min(100,(c.trust??50)+3)
      c.unrest=Math.max(0,(c.unrest??0)-2)
      return '调拨储粮 1 份稳农，民心 +3'
    case 'hosp':
      if(choice==='A'){
        let left=20
        for(const r of s.civic?.combat?.pool??[]){
          if(r.actor===s.actors[0]&&r.city===city&&r.wounded>0&&left>0){
            const n=Math.min(r.wounded,left)
            r.wounded-=n;left-=n
          }
        }
        c.storyBeds=(c.storyBeds??0)+1
        c.trust=Math.min(100,(c.trust??50)+1)
        return '协调换俘转送减压，临时床位 +1'
      }
      cash(s,-100,'临时病房',city)
      c.storyBeds=(c.storyBeds??0)+2
      return '拨款 1.00 增设临时病房 2 处'
    case 'storm':{
      if(choice==='A'){
        if(m){
          m.stormShield=s.turn+3
          m.pauseUntil=Math.max(m.pauseUntil??0,s.turn+2)
        }
        const dmg=(s.weather.damage[city]??={hull:100,facilities:100})
        dmg.hull=Math.min(100,dmg.hull+5)
        return '迁城队原地停靠加固，抗灾防护提升'
      }
      if(m){
        m.reroutedStorm=s.turn
        m.speedLimit=1
        m.wait='绕道避灾'
      }
      return '迁城队低速绕道避开天灾主锋线'
    }
    case 'refuge':
      if(choice==='A'){
        if(m?.old)m.old.registered=(m.old.registered??0)+Math.min(100,m.old.population??0)
        if(c)c.trust=Math.min(100,(c.trust??50)+2)
        return '旧址设站登记户籍，待抵达后核销'
      }
      cash(s,-100,'旧址路费',city)
      if(m?.old?.population>0){
        const n=Math.min(100,m.old.population)
        m.old.population-=n
        m.manifest.population+=n
      }
      return '发放路费 1.00，随行安置旧址居民'
    case 'labor':
      if(choice==='A'){
        cash(s,-100,'清偿征用收据',city)
        s.civic.finance.arrears=Math.max(0,(s.civic.finance.arrears??0)-100)
        s.civic.finance.credit=Math.min(100,(s.civic.finance.credit??100)+2)
        c.trust=Math.min(100,(c.trust??50)+1)
        return '拨款 1.00 清偿收据，信用恢复'
      }
      c.unrest=(c.unrest??0)+1
      s.civic.gov.goodwill=Math.max(-100,(s.civic.gov.goodwill??0)-1)
      return '征用收据协商展期，信誉 -1'
    case 'recon':
      if(choice==='A'&&s.civic.treasury>=50)cash(s,-50,'行商带信核查',city)
      ft.trackers.lastReconTurn[city]=s.turn
      if(s.civic.logistics?.watchPost)s.civic.logistics.watchPost.last=s.turn
      addReport(ft,{
        id:`recon-${city}-${s.turn}`,
        turn:s.turn,
        title:`商路回执 · ${city}`,
        text:`第 ${s.turn} 回合已${choice==='A'?'委托行商带信':'派先遣队'}复核商路时间戳`,
        city,
        action:'maneuver',
        entity:city,
        domain:'fieldTasks',
        stale:false
      })
      return choice==='A'?'行商带回带时间戳商路回报':'先遣队复核商路时间戳完成'
    case 'cliff':{
      const targetRoad=roadUsageRatio(s,city).roadId??firstRoad
      if(choice==='A'){
        if(targetRoad)(net.gateRules??=[]).push({origin:'fieldTaskCliff',from:s.turn,until:s.turn+3,roads:[targetRoad],bonus:1,clearSnow:true})
        return '出动工兵清雪，山口运力临时提升'
      }
      if(targetRoad)(net.gateRules??=[]).push({origin:'fieldTaskCliff',from:s.turn,until:s.turn+2,roads:[targetRoad],limit:2})
      c.trust=Math.min(100,(c.trust??50)+1)
      return '暂停重运保畅两回合，民心 +1'
    }
    case 'mine':
      ft.trackers.overMineMonths[city]=0
      if(choice==='A'){
        c.mineUntil=Math.max(c.mineUntil??0,s.turn+2)
        c.infectionStress=Math.max(0,c.infectionStress-2)
        return '矿井停井疏干两回合，感染压力 -2'
      }
      cash(s,-150,'深矿排水',city)
      c.repairWork=(c.repairWork??0)+500000
      return '付费 1.50 排水稳产，维持矿道运转'
    case 'relief':
      if(choice==='A'){
        c.storyBeds=(c.storyBeds??0)+1
        s.civic.gov.goodwill=Math.min(100,(s.civic.gov.goodwill??0)+1)
        return '放行中立医疗车，临时床位 +1，信誉 +1'
      }
      for(const r of s.civic?.combat?.pool??[]){
        if(r.actor===s.actors[0]&&r.city===city&&r.wounded>0){
          r.wounded=Math.max(0,r.wounded-10);break
        }
      }
      c.trust=Math.min(100,(c.trust??50)+2)
      return '边境接驳伤员完成，民心 +2'
    case 'charter':{
      const ctrl=s.civic.foreign?.control?.[city]
      if(choice==='A'){
        if(c){
          c.unrest=Math.max(0,c.unrest-3)
          c.trust=Math.min(100,(c.trust??50)+3)
          c.charterAutonomy=s.turn
        }
        if(ctrl){
          ctrl.unrest=Math.max(0,(ctrl.unrest??0)-3)
          ctrl.charterAutonomy=s.turn
        }
        s.civic.gov.goodwill=Math.min(100,(s.civic.gov.goodwill??0)+1)
        return '恢复地方议事，贸易税权单列记账'
      }
      if(c){
        c.unrest=Math.max(0,c.unrest-1)
        c.noTaxesUntil=Math.max(c.noTaxesUntil??0,s.turn+3)
        c.trust=Math.max(0,(c.trust??50)-1)
      }
      if(ctrl){
        ctrl.unrest=Math.max(0,(ctrl.unrest??0)-1)
        ctrl.noTaxesUntil=s.turn+3
      }
      return '延长军管秩序，短期免征地方税'
    }
    case 'diesel':
      if(m)m.lastOverhaulTile=m.pathIndex??0
      if(choice==='A'){
        if(m)m.pauseUntil=Math.max(m.pauseUntil??0,s.turn+2)
        const dmg=(s.weather.damage[city]??={hull:100,facilities:100})
        dmg.hull=Math.min(100,dmg.hull+5)
        return '停靠检修重置行车里程，保留城史并恢复底盘'
      }
      if(m){
        m.speedLimit=1
        m.wait='低速行驶'
      }
      return '重置里程计数，低速继续前进'
    case 'renew':{
      const soon=(s.civic.foreign?.agreements??[]).filter(a=>!a.ended&&a.until>s.turn&&a.until-s.turn<=6)
      if(choice==='A'){
        s.civic.gov.pp=Math.min(200,(s.civic.gov.pp??0)+1)
        for(const a of soon)a.renewalMarked=s.turn
        return '登记条约续约方案，政治点 +1'
      }
      for(const a of soon)a.evacuationWarned=s.turn
      addReport(ft,{
        id:`renew-${city}-${s.turn}`,
        turn:s.turn,
        title:`撤离预警 · ${city}`,
        text:'合约即将到期，请及时撤回过境部队',
        city,
        action:'war',
        entity:city,
        domain:'fieldTasks',
        stale:false
      })
      return '已向部队下达条款到期撤离通知'
    }
    case 'census':
      ft.trackers.recruitQuarters[city]={count:0,lastQuarter:-1}
      if(choice==='A'){
        c.repairWork=(c.repairWork??0)+500000
        c.trust=Math.min(100,(c.trust??50)+1)
        return '军籍复核后部分转为工役，维修工作量增加'
      }
      c.quota=Math.max(0,Math.floor((c.quota??0)*0.8))
      c.trust=Math.min(100,(c.trust??50)+3)
      c.unrest=Math.max(0,(c.unrest??0)-1)
      return '减免下季征用配额，民心 +3'
    case 'rebuild':
      if(choice==='A'){
        const dmg=(s.weather.damage[city]??={hull:100,facilities:100})
        dmg.facilities=Math.min(100,dmg.facilities+15)
        if(s.civic.aviation?.damage?.[city])s.civic.aviation.damage[city]=Math.max(0,s.civic.aviation.damage[city]-15)
        return '工兵抢修受损仓储与工坊，设施修复 +15%'
      }
      s.civic.gov.industryCredit=(s.civic.gov.industryCredit??0)+1_000_000
      c.trust=Math.min(100,(c.trust??50)+1)
      return '搬迁残余产业，可用工业额度 +1'
    case 'succession':{
      const yr=calendarAt(s.epoch,s.turn).date[0]
      const officer=(s.civic.officers??[]).find(o=>o.nation===s.actors[0]&&(o.injuredUntil>=s.turn||yr>=o.availableUntil))
      const g=officer?.group?s.civic.forces?.groups?.find(x=>x.id===officer.group):s.civic.forces?.groups?.[0]
      if(choice==='A'){
        if(officer)officer.ready=Math.min(officer.ready??s.turn,s.turn)
        if(g)g.fatigue=Math.max(0,(g.fatigue??0)-1)
        return '副官暂代指挥，保留军团资历与历史命令'
      }
      if(officer&&yr<officer.availableUntil)growOfficer(officer,s.turn,1)
      s.civic.gov.goodwill=Math.min(100,(s.civic.gov.goodwill??0)+1)
      return '调回老将稳定指挥链，信誉 +1'
    }
    default:
      throw Error('未知地方事务')
  }
}

function findActiveTask(ft,b){
  if(b.id){
    const byId=ft.active.find(t=>t.id===b.id||t.key===b.id)
    if(byId)return byId
  }
  if(b.taskId){
    const targetCity=b.targetCity??b.city
    return ft.active.find(t=>t.taskId===b.taskId&&t.city===targetCity)
  }
  return null
}

function order(s,b){
  const ft=s.civic?.fieldTasks
  if(!ft)throw Error('地方事务未初始化')
  if(b.action==='resolve'){
    if(!['A','B'].includes(b.choice))throw Error('无效选项')
    const task=findActiveTask(ft,b)
    if(!task)throw Error('无此待办事务')
    if(task.stale||!isLiveCity(s,task.city)){
      task.stale=true
      for(const r of ft.reports)if(r.taskKey===task.key||(r.entity||r.city)===task.city)r.stale=true
      throw Error('地点已失效或易手，请跳过')
    }
    const until=ft.cooldowns[task.key]
    if(until!=null&&s.turn<until)throw Error('事务冷却中')
    const summary=applyResolution(s,task,b.choice)
    ft.active=ft.active.filter(t=>t.id!==task.id)
    ft.reports=ft.reports.filter(r=>r.taskKey!==task.key)
    ft.cooldowns[task.key]=s.turn+task.cooldown
    ft.history.push({id:task.id,key:task.key,taskId:task.taskId,title:task.title,city:task.city,choice:b.choice,turn:s.turn,summary})
    if(ft.history.length>60)ft.history.splice(0,ft.history.length-60)
    return {status:summary,id:task.id,taskId:task.taskId,choice:b.choice,cooldownUntil:ft.cooldowns[task.key]}
  }
  if(b.action==='skip'){
    const task=findActiveTask(ft,b)
    if(task){
      ft.active=ft.active.filter(t=>t.id!==task.id)
      ft.reports=ft.reports.filter(r=>r.taskKey!==task.key&&r.id!==b.id)
      if(isLiveCity(s,task.city))ft.cooldowns[task.key]=s.turn+task.cooldown
      return {status:'已跳过 '+task.title,id:task.id,dismissed:true}
    }
    const report=ft.reports.find(r=>r.id===b.id)
    if(report){
      ft.reports=ft.reports.filter(r=>r.id!==b.id)
      if(report.taskKey){
        const linked=ft.active.find(t=>t.key===report.taskKey)
        if(linked){
          ft.active=ft.active.filter(t=>t.key!==report.taskKey)
          if(isLiveCity(s,linked.city))ft.cooldowns[linked.key]=s.turn+linked.cooldown
        }
      }
      return {status:'已忽略军报 '+report.title,id:report.id,dismissed:true}
    }
    throw Error('无此事务或军报')
  }
  if(b.action==='dismissReport'){
    const report=ft.reports.find(r=>r.id===b.id)
    if(!report)throw Error('无此军报')
    ft.reports=ft.reports.filter(r=>r.id!==b.id)
    return {status:'已忽略军报 '+report.title,id:report.id,dismissed:true}
  }
  throw Error('未知地方事务操作')
}

export const fieldTasks={
  open(s){
    s.civic.fieldTasks={
      active:[],
      cooldowns:{},
      reports:[],
      history:[],
      trackers:{lowFood:{},overMineMonths:{},occupiedSince:{},lastReconTurn:{},recruitQuarters:{},rainTurns:0},
      delayed:[]
    }
  },
  after(s){
    if(!s.civic?.fieldTasks)return
    const nextTurn=s.turn+1
    updateTrackers(s,nextTurn)
    settleDelayed(s,nextTurn)
    emitSystemNotices(s,nextTurn)
    scanFieldTasks(s,nextTurn)
  },
  order,
  view(s,city){
    const ft=s.civic?.fieldTasks
    if(!ft)return {turn:s.turn,city,active:[],reports:[],cooldowns:{},history:[]}
    return {
      turn:s.turn,
      city,
      active:ft.active.map(t=>{
        const stale=Boolean(t.stale||!isLiveCity(s,t.city))
        return {
          ...t,
          stale,
          choices:t.choices.map(c=>({
            ...c,
            reason:stale?'地点已失效或易手':choiceAvailability(s,t,c.choice)
          }))
        }
      }),
      reports:ft.reports.map(r=>({
        ...r,
        stale:Boolean(r.stale||!isLiveCity(s,r.entity||r.city))
      })),
      cooldowns:{...ft.cooldowns},
      history:ft.history.slice(-20)
    }
  }
}
