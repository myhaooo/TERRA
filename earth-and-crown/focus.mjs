import {candidates,checkCharter,startCharter,cancelCharter,charterTurn,charterView} from './gaul-charter.mjs'
import nodes from './content/v7/focus.json' with {type:'json'}
import {calendarAt} from './turns.ts'
import {focusEligibility} from './vendor/dot/government.mjs'
import {goods,room,post} from './production.mjs'
import {applyEffects,refund} from './policy.mjs'
import {residents} from './people.mjs'

export function validateFocus(rows){
  const byId=new Map(),done=new Set(),visiting=new Set()
  for(const r of rows){
    if(byId.has(r.id))throw Error('国策重复 '+r.id)
    byId.set(r.id,r)
  }
  function visit(r){
    if(done.has(r.id))return
    if(visiting.has(r.id))throw Error('国策循环 '+r.id)
    visiting.add(r.id)
    for(const id of [...r.allOf,...r.anyOf,...r.exclusive]){
      const dep=byId.get(id)
      if(dep?.nation!==r.nation)throw Error('非法国策前置 '+id)
      if(r.exclusive.includes(id)){
        if(!dep.exclusive.includes(r.id))throw Error('互斥不对称 '+id)
      }else visit(dep)
    }
    visiting.delete(r.id)
    done.add(r.id)
  }
  rows.forEach(visit)
  return byId
}
const catalog=[...nodes,...candidates]
const lookup=validateFocus(catalog)
function reason(s,r,turn){
  const g=s.civic.gov
  if(r?.nation!==g.nation)return '非本国国策'
  const year=calendarAt(s.epoch,turn).date[0]
  const v=focusEligibility(g,catalog,r.id,year)
  if(v.allowed)return ''
  if(g.completed.includes(r.id))return '已完成'
  if(year<r.minYear)return '限 '+r.minYear+' 年起'
  if(v.locked.length)return '互斥 '+v.locked.join('、')
  if(v.anyMissing)return '任一前置 '+r.anyOf.join(' 或 ')
  return '需完成 '+v.missing.join('、')
}
function order(s,{action,id,city}){
  const g=s.civic.gov,r=lookup.get(id)
  if(action==='cancel'&&g.focus?.id===id&&g.focus){
    if(r?.binding)return cancelCharter(s,r)
    const credit=Math.min(200-g.pp,Math.max(0,refund(g.focus,s.turn)))
    g.pp+=credit
    g.focus=null
    return '国策撤回 · 返还 '+credit+' 点'
  }
  if(action!=='start'||g.focus)throw Error('国策槽已占用或无法撤回')
  const why=reason(s,r,s.turn)
  if(why)throw Error(why)
  if(g.pp<r.pp)throw Error('政治点不足')
  if(r.binding)return startCharter(s,r,city)
  g.pp-=r.pp
  g.focus={id,start:s.turn,end:s.turn+r.turns,cost:r.pp}
  return '推行 '+r.name+' · 支付 '+r.pp+' 点'
}
function deliver(s,id,key,n){
  const a=s.civic,g=a.gov
  const stock=goods[key]
  if(stock){
    const dest=residents(s).find(c=>!s.freight.moves[c.id]&&room(s,c)>=n*stock.weight)
    if(!dest)return {key,n,status:'待仓位'}
    post(s,dest,key,n,'国策 '+id)
    return {key,n,status:'入库 '+dest.id}
  }
  if(key==='water')return {key,n,status:'待接水源'}
  if(key==='credit')a.finance.credit=Math.min(100,a.finance.credit+n)
  else if(key==='goodwill')g.goodwill=Math.min(100,g.goodwill+n)
  else if(key==='study'){
    const lab=residents(s).find(c=>c.buildings.LAB)
    if(!lab)return {key,n,status:'待仓位'}
    lab.researchWork=(lab.researchWork??0)+n*1e6
    return {key,n,status:'科研 '+lab.id}
  }else{
    g.grants??={}
    g.grants[key]=(g.grants[key]??0)+n
  }
  return {key,n,status:'登记'}
}
function after(s){
  const g=s.civic.gov,p=g.focus,turn=s.turn+1
  for(const receipt of g.reports??[]){
    receipt.deliveries=receipt.deliveries.map(d=>d.status==='待仓位'?deliver(s,receipt.id,d.key,d.n):d)
  }
  if(g.charter||p&&lookup.get(p.id)?.binding)charterTurn(s)
  if(!p||lookup.get(p.id)?.binding||turn<p.end)return
  const r=lookup.get(p.id)
  p.reason=reason(s,r,turn)
  if(p.reason)return
  const read=k=>k==='pp'?g.pp:k==='stability'?s.civic.stability:k==='goodwill'?g.goodwill:g.permanent[k]??0
  const keys=Object.keys(r.effects)
  const before=g.pp,prior=keys.map(read)
  g.completed.push(p.id)
  if(r.setsFlag)g.flags.push(r.setsFlag)
  for(const [key,n] of Object.entries(r.effects)){
    if(!['pp','stability','goodwill'].includes(key))g.permanent[key]=(g.permanent[key]??0)+n
  }
  applyEffects(s,r.effects)
  if(r.effects.railCapacity)s.civic.network.railBonus=(s.civic.research.effects.railCapacity??0)+g.modifiers.railCapacity
  const applied=Object.fromEntries(keys.map((k,i)=>[k,read(k)-prior[i]]))
  const deliveries=Object.entries(r.onComplete).map(([key,n])=>deliver(s,r.id,key,n))
  g.reports??=[]
  g.reports.push({id:p.id,turn,paid:p.cost,credited:g.pp-before,deliveries,applied})
  g.focus=null
}
export const focus={order,after,view(s,city,query={}){
  const g=s.civic.gov,extended=query.catalog==='v10'&&s.map===1029&&g.nation==='GAU'
  const rows=(extended?catalog:nodes).filter(r=>r.nation===g.nation).map(r=>{
    const why=reason(s,r,s.turn)||(g.focus?'国策槽已占用':g.pp<r.pp?'政治点不足':'')
    const blocked=r.binding==='UNBOUND'
    return {...r,reason:blocked?r.implementation:why||(r.binding?checkCharter(s,r,city):'')}
  })
  return {pp:g.pp,current:g.focus,reports:g.reports??[],rows,...(extended?charterView(s):{})}
}}
