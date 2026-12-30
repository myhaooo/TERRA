import {residents} from './people.mjs'
import {controller} from './foreign.mjs'
import {otherCountries,relation} from './relations.mjs'
import {towerChecks} from './tower-actions.mjs'
import {traffic} from './traffic.mjs'
const warCount=s=>otherCountries(s).filter(t=>relation(s,t.id).war).length
export const worksChecks={
  crisis:(s,f,e)=>s.turn===157||towerChecks.threat(s,f,e),
  coalition:(s,f,e)=>warCount(s)>=2&&e.places.some(id=>s.civic.cities[id]?.shortage||f.cutTurns?.[id]>0)
}
function taxLoss(s,[n],{city}){
  city.noTaxesUntil=s.turn+n
  return city.id+' 暂让税权，至第 '+(s.turn+n)+' 回合恢复'
}
function factoryStop(s,args,{city,actor}){
  const n=args.length===1?1:args[0],duration=args.at(-1)
  const list=[city,...residents(s).filter(c=>c!==city)].filter(c=>controller(s,c.id)===actor&&
    (c.buildings.CIV||c.buildings.MIL)&&!(c.factoryUntil>s.turn)).slice(0,n)
  if(list.length!==n||list[0]!==city)throw Error('请选择有在产工厂的城市')
  for(const c of list)c.factoryUntil=s.turn+duration
  return list.map(c=>c.id).join('、')+' 停工 '+duration+' 回合'
}
function repairWalls(s,[n],{city}){
  if(city.noRepairUntil>s.turn)throw Error('城防维修冻结')
  const damage=s.civic.aviation.damage,old=damage[city.id]??0
  if(!old)throw Error('城墙没有损伤')
  damage[city.id]=Math.max(0,old-n)
  return city.id+' 修复城防 '+(old-damage[city.id])
}
function savePlans(s,args,{city}){
  const f=s.civic.finance
  f.blueprints={city:city.id,turn:s.turn,plan:[...city.plan??[]],buildings:{...city.buildings}}
  return '工坊档案已移交，记录 '+Object.keys(city.buildings).length+' 类设施'
}
function freezeRepair(s,[n],{city}){
  city.noRepairUntil=s.turn+n
  return '城防维修冻结至第 '+city.noRepairUntil+' 回合'
}
function assignEng(s,[n],{city,e}){
  const troops=s.civic.forces.groups.filter(g=>!g.order&&!(g.engineeringUntil>s.turn)&&g.units.some(u=>u.hp&&u.type==='ENG')).slice(0,n)
  for(const g of troops)g.engineeringUntil=s.turn+6
  const crew=(n-troops.length)*100
  if(crew>city.workforce.build-(city.construction??0))throw Error('缺少可调动的工兵或工程人员')
  if(crew)city.construction=(city.construction??0)+crew
  ;(s.civic.projectsCrews??=[]).push({city:city.id,sites:e.places,crew,groups:troops.map(g=>g.id),until:s.turn+6})
  return '工程队 '+n+' 支，含地方工程人员 '+crew+' 人，占用六回合'
}
export function worksTurn(s){
  const repair=s.civic.events?.delayed.find(d=>d.meta.choice==='A23.A'&&!d.done)
  if(repair&&[repair.meta.city,'V21'].some(k=>controller(s,k)!==s.actors[0])&&repair.pausedAt!==s.turn){
    repair.at++
    repair.pausedAt=s.turn
    repair.wait='舰厂失守，保留完工进度'
    s.civic.cities[repair.meta.city].factoryUntil=repair.at
  }else if(repair&&repair.pausedAt<s.turn)repair.wait=null
  distribute(s)
  for(const job of s.civic.projectsCrews??[]){
    if(job.done||job.until>s.turn+1)continue
    const c=s.civic.cities[job.city]
    if(job.crew)c.construction-=job.crew
    job.done=s.turn+1
  }
}
export const works={taxLoss,factoryStop,repairWalls,savePlans,freezeRepair,assignEng}

import {buildings} from './production.mjs'
function restoreFarm(s,[n],meta){
  const city=s.civic.cities[meta.e.places.at(-1)]
  if(!city||s.blocked.includes(city.id)||controller(s,city.id)!==meta.actor)throw Error('草场不在控制中')
  if((city.buildings.FARM??0)+n>buildings.FARM.maxLevel)throw Error('草场已满')
  city.buildings.FARM=(city.buildings.FARM??0)+n
  return city.id+' 恢复草场 '+n
}
function restoreWorkshop(s,args,{city}){
  const d=s.weather.damage[city.id]
  if(!d||d.facilities>=100||!city.buildings.CIV)throw Error('请选择受损工坊')
  d.facilities=100
  return city.id+' 工坊恢复运转'
}
function savePlates(s,args,{city}){
  s.civic.finance.plates={from:city.id,turn:s.turn}
  return '印版随财政机关转移，允许异地发债'
}
function keepDepot(s,args,{city}){
  if(!city.buildings.DEPOT)throw Error('须有在用仓储')
  city.protectedDepot=true
  return city.id+' 仓储转入撤退期间保护'
}
function laborLock(s,[count],{city}){
  if(city.workforce.free-city.fromFree-(city.lockedLabor??0)<count)throw Error('待命劳工不足')
  city.lockedLabor=(city.lockedLabor??0)+count
  return '划拨守备劳工 '+count+' 人'
}
function dismantle(s,[id],{actor}){
  const tower=s.civic.towers.nodes[id]
  if(!tower?.broken||tower.owner!==actor||tower.dismantled)throw Error('只可拆解本方受损塔')
  Object.assign(tower,{power:false,tuned:false,warningOnly:false,dismantled:s.turn})
  return id+' 拆解，停止通信'
}
Object.assign(works,{restoreFarm,restoreWorkshop,savePlates,keepDepot,laborLock,dismantle})

import {build} from './construction.mjs'
function convertBarracks(s,[n],{city}){
  if(!city.active||city.trained+n>city.quota)throw Error('需要可改装的驻军营房和训练名额')
  city.quota-=n
  city.aidStations=(city.aidStations??0)+n
  return city.id+' 军营改作救护站，床位增加三批，训练名额减少 '+n
}
function audit(s,[turns],{key,e}){
  const m=s.civic.migrations.find(t=>t.left&&!t.receipt&&!t.audit&&e.places.includes(t.city)&&(key!=='auditNext'||t.express===s.turn))
  if(!m)throw Error('暂无待核对名单')
  if(s.civic.migrations.some(t=>t!==m&&t.id===m.id))throw Error('户籍编号重复')
  m.audit={start:s.turn,due:key==='audit'?s.turn+turns:null,atStation:key==='auditNext'}
  const label=e.id==='A48'&&controller(s,'G1')===s.actors[0]&&!towerChecks.threat(s,null,e)?'回乡登记 · ':''
  return label+m.id+(m.audit.atStation?' 下一站核对':' 核验一回合')
}
function noNewTax(s,[n]){
  s.civic.finance.taxFreeze={until:s.turn+n,ceiling:s.civic.gov.modifiers.taxBP??0}
  return '新增税率冻结至第 '+(s.turn+n)+' 回合'
}
function freezeOrder(s,args,{city}){
  const p=s.civic.projects.find(p=>p.city===city.id&&!p.ended&&p.status==='施工')
  if(!p)throw Error('本城暂无可冻结的在建订单')
  build(s,{kind:'PauseBuild',body:{id:p.id}})
  p.auditUntil=s.turn+1
  return p.id+' 已暂停，次回合可申请复工'
}
function recoverPlant(s,args,{city}){
  const d=s.weather.damage[city.id]
  if(!city.buildings.CIV||!d||d.facilities>=100)throw Error('需要尚存且受损的工场')
  d.facilities=100
  city.recovered=s.turn
  return city.id+' 工场重新投产'
}
Object.assign(works,{convertBarracks,audit,auditNext:audit,noNewTax,freezeOrder,recoverPlant})

import {transact} from './vendor/dot/ledger.mjs'
function restoreRights(s,[n],{e}){
  const list=s.civic.migrations.filter(m=>!m.receipt&&[m.city,m.via,m.target].some(id=>e.places.includes(id))&&!m.rights).slice(0,n)
  if(list.length<n)throw Error('缺少可核的原始户籍')
  for(const m of list)m.rights={city:m.city,count:m.count,turn:s.turn}
  return '复核原籍 '+list.map(m=>m.id).join('、')+'，安置时恢复户籍'
}
function shareHeat(s,[n],{city}){
  s.weather.shared={source:city.id,remaining:n}
  return city.id+' 将在 '+n+' 个供暖期分享富余能源'
}
function modules(s,sizes,{actor,e}){
  const fields=s.civic.events.fields,required=sizes.reduce((a,b)=>a+b,0)
  if(fields.defenderWon||fields.modulesDue<required)throw Error('移交前提不符或赔偿额度不足')
  const list=[]
  for(const c of residents(s)){
    if(controller(s,c.id)!==actor||s.freight.moves[c.id])continue
    for(const type of ['CIV','MIL','MILL','REFINE','YARD']){
      for(let level=1;level<=c.buildings[type];level++)list.push({city:c.id,type,level})
    }
  }
  if(list.length<required)throw Error('实控工业地块不足')
  const partner=controller(s,e.places[1])
  if(partner!=='URS')throw Error('接收方控制权已变')
  s.civic.foreign.transfers=sizes.map((size,i)=>({to:partner,due:s.turn+1+i*6,assets:list.splice(0,size)}))
  return '实控工业地块分 '+sizes.join('、')+' 移交，每期复核'
}

function mineStop(s,[n],{city}){
  if(!city.workforce.extract)throw Error('该城没有采掘劳工')
  city.mineUntil=s.turn+n
  return city.id+' 暂停采矿 '+n+' 回合'
}
function ration(s,source,type,quantity,slot){
  const result=transact(s.ledger,{id:source.id+'/'+slot,actions:[{type,account:source.city,key:'food',quantity,reservation:source.id}]})
  if(!result.accepted||result.replayed)throw Error('粮食预留冲突')
  s.ledger=result.state
}
function lockFood(s,[n],meta){
  const row={city:meta.city.id,id:meta.receiptId+'/food',remaining:n}
  ration(s,row,'reserve',2*n,'hold')
  s.civic.finance.rations=row
  return '口粮分 '+n+' 期发放，每期两份'
}
function distribute(s){
  const f=s.civic.foreign
  for(const job of f.transfers??[]){
    if(job.completed||s.turn+1<job.due)continue
    const needed={}
    for(const a of job.assets){
      const id=a.city+'/'+a.type
      needed[id]=(needed[id]??0)+1
    }
    if(job.assets.some(a=>controller(s,a.city)!==s.actors[0]||s.freight.moves[a.city]||
      s.civic.cities[a.city].buildings[a.type]<needed[a.city+'/'+a.type])){
      job.wait='地块不足或管辖权已变'
      break
    }
    for(const a of job.assets)s.civic.cities[a.city].buildings[a.type]--
    job.completed=s.turn+1
    job.wait=''
    const fields=s.civic.events.fields
    fields.modulesDue-=job.assets.length
    ;(fields.lostModules??=[]).push(...job.assets)
  }
  const food=s.civic.finance.rations
  if(food?.remaining){
    ration(s,food,'release',2,'issue'+food.remaining)
    food.remaining--
  }
}
Object.assign(works,{restoreRights,shareHeat,modules,mineStop,lockFood})
