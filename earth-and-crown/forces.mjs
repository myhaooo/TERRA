import data from './content/v7/forces.json' with {type:'json'}
import {post} from './production.mjs'
import {world} from './freight.mjs'
import {local} from './people.mjs'
import {specialEffect} from './equipment.mjs'

export const types=new Map(data.units.map(t=>[t.id,t]))
export const weapons=new Map(data.weapons.map(t=>[t.id,t]))
export function newUnit(type,id){
  const u=types.get(type)
  return {type,id,hp:u.hp,people:u.labor,morale:70,supply:12,kit:u.equipment,homes:{},air:['AIR','EYE'].includes(type)}
}
export function groupsAtStart(s,actor){
  return data.groups[s.map+'/'+actor].map(g=>{
    const t=world(s.map,s.civic?.network).sites.get(g.at)
    return {id:g.id,actor,at:g.at,home:g.at,position:[t.col,t.row],fatigue:0,
      units:g.units.map((k,i)=>newUnit(k,[s.map,actor,g.id,i+1].join('-')))}
  })
}
export function groupFor(s,id){
  const g=s.civic.forces.groups.find(g=>g.id===id)
  if(!g)throw Error('无该编组调度权')
  return g
}
export function unitFor(g,id){
  const u=g.units.find(u=>u.id===id&&u.hp>0)
  if(!u)throw Error('编制不可用')
  return u
}
export function assigned(s,city){
  const f=s.civic.forces
  if(!f)return 0
  return f.groups.flatMap(g=>g.units).reduce((n,u)=>n+(u.homes[city]??0),0)+
    f.training.filter(t=>t.city===city&&!t.done).reduce((n,t)=>n+types.get(t.type).labor,0)
}
function open(s){
  const groups=groupsAtStart(s,s.actors[0])
  const remaining=Object.fromEntries(Object.values(s.civic.cities).map(c=>[c.id,c.active]))
  for(const g of groups)for(const u of g.units){
    let need=u.people
    for(const city of new Set([g.at,...Object.keys(remaining)])){
      const take=Math.min(need,remaining[city]??0)
      if(take){
        u.homes[city]=take
        remaining[city]-=take
        need-=take
      }
      if(!need)break
    }
    if(need)throw Error('开局兵籍缺口 '+u.id)
  }
  s.civic.forces={groups,training:[],jobs:[],kits:{},reserves:[]}
}
export function detach(s,city,count){
  const f=s.civic.forces
  if(!f)return
  let need=count-(s.civic.cities[city].active-assigned(s,city))
  for(const g of f.groups)for(const u of g.units){
    if(need<=0)return
    const n=Math.min(need,u.homes[city]??0)
    if(!n)continue
    u.homes[city]-=n
    u.people-=n
    need-=n
    if(!u.people){u.hp=0;stockKit(f,g.at,u.kit);u.kit=null}
  }
  if(need>0)throw Error('人员训练中')
}
function stockKit(f,city,kit){
  const inventory=f.kits[city]??={}
  inventory[kit]=(inventory[kit]??0)+1
}
function order(s,{action,city,id,group}){
  const f=s.civic.forces,c=local(s,city)
  const check=row=>{
    if(!row||row.requires.some(k=>!s.civic.research.completed.includes(k)))throw Error('未掌握所需技术')
  }
  if(action==='make'){
    const kit=weapons.get(id)
    check(kit)
    if(!c.buildings.MIL||!c.plan?.includes('REC02'))throw Error('请先排产军用加工')
    post(s,c,'gear',-kit.gear,kit.name)
    post(s,c,'steel',-kit.steel,kit.name)
    f.jobs.push({city,id,work:0,ready:s.turn+kit.turns})
    return '材料已领用，等待军用工时'
  }
  if(action==='train'&&s.civic.network?.trainingUntil>s.turn)throw Error('补员暂停')
  const g=groupFor(s,group)
  if(g.at!==city||g.order)throw Error('请在编组驻地操作')
  if(action==='retire'){
    const u=unitFor(g,id)
    if(u.flying)throw Error('航次未结束')
    for(const [home,n] of Object.entries(u.homes)){
      const h=local(s,home)
      const free=Math.min(n,h.fromFree)
      h.fromFree-=free;h.fromMilitary-=n-free;h.active-=n
      h.workforce.military-=n-free;h.workforce.free+=n-free
    }
    stockKit(f,city,u.kit)
    u.kit=null;u.hp=0;u.homes={};u.people=0;u.retired=true
    return '已复员，军械回库'
  }
  if(action!=='train')return
  const type=types.get(id)
  check(type)
  if(!['*',s.actors[0]].includes(type.nation))throw Error('非本国编制')
  check(weapons.get(type.equipment))
  if(!f.kits[city]?.[type.equipment])throw Error('缺武器套件')
  if(c.active-assigned(s,city)<type.labor)throw Error('请先登记足额征募人员')
  f.kits[city][type.equipment]--
  const turns=Math.max(1,Math.ceil(type.train*(10000+specialEffect(s,id,'specialTrainBP'))/10000))
  f.training.push({group,type:id,city,end:s.turn+turns})
  return '开始训练 · '+turns+' 回合'
}
function after(s){
  const f=s.civic.forces
  for(const job of f.jobs){
    if(job.done||s.civic.foreign?.control[job.city]?.occupier||s.civic.cities[job.city]?.armsDue>s.turn||s.turn%6||s.blocked.includes(job.city))continue
    const factory=s.civic.cities[job.city].factory
    if(factory?.turn!==s.turn)continue
    const total=weapons.get(job.id).ip*1e6
    const used=Math.min(total-job.work,factory.military)
    factory.military-=used
    job.work+=used
    if(job.work===total&&s.turn+1>=job.ready){
      stockKit(f,job.city,job.id)
      job.done=s.turn+1
    }
  }
  for(const [i,t] of f.training.entries()){
    if(t.done||s.civic.network?.trainingUntil>s.turn||t.end>s.turn+1)continue
    const g=groupFor(s,t.group)
    if(g.at!==t.city||s.blocked.includes(t.city))continue
    const u=newUnit(t.type,'trained-'+(i+1))
    u.homes[t.city]=u.people
    u.supply=0
    g.units.push(u)
    t.done=s.turn+1
  }
}
export const forces={open,order,after,view(s,city){
  const f=s.civic.forces
  return {groups:f.groups,kits:f.kits[city]??{},jobs:f.jobs.filter(t=>t.city===city),training:f.training,
    spare:local(s,city).active-assigned(s,city),actor:s.actors[0],ready:s.civic.research.completed}
}}
