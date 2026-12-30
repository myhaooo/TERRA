import data from './content/v7/officers.json' with {type:'json'}
import {calendarAt} from './turns.ts'
import {groupFor} from './forces.mjs'
import {bonus} from './towers.mjs'
const ranks=[0,20,55,110,190,300]
const year=s=>calendarAt(s.epoch,s.turn).date[0]
// Adapted from Dot formations.officerEligible. The campaign owns all appointments.
export function eligibleOfficer(s,o){
  return o&&o.nation===s.actors[0]&&year(s)>=o.period&&year(s)<=o.availableUntil&&
    (o.unlock==='开局在册'||s.civic.gov.completed.includes(o.unlock))&&!(o.injuredUntil>=s.turn)
}
export function growOfficer(o,turn,n){
  if(o.last!==turn){o.last=turn;o.earned=0}
  const add=Math.min(n,6-o.earned,300-o.xp)
  o.xp+=add;o.earned+=add
  while(o.xp>=ranks[o.level]){
    const stats=['command','planning','logistics']
    const key=stats.sort((a,b)=>o[a]-o[b])[0]
    o[key]=Math.min(10,o[key]+1)
    o.level++
  }
}
const active=(s,g)=>s.civic.officers?.filter(o=>o.group===g.id&&o.ready<=s.turn&&eligibleOfficer(s,o))??[]
export function earn(s,g,n,when){
  for(const o of active(s,g))growOfficer(o,s.turn,n)
  trigger(s,g,when)
}
export function trigger(s,g,when){
  for(const o of active(s,g)){
    const skill=o.skill
    if(o.cooldown>s.turn||!g.units.some(u=>u.hp&&o.specialties.includes(u.type)))continue
    if(when==='field'){
      const spec='SPEC_'+o.nation
      const member=g.units.find(u=>u.type===spec&&u.hp)
      if(!member||!bonus(s,g,member,skill.stat)||skill.when!==o.condition)continue
    }else if(skill.when!==when)continue
    const v=skill.value*(o.roleId==='deputy'?.5:1)
    const effects=g.officerEffects??={}
    const current=effects[skill.stat]
    if(current?.turn===s.turn&&Math.abs(current.value)>=Math.abs(v))continue
    const diff=v-(current?.turn===s.turn?current.value:0)
    effects[skill.stat]={turn:s.turn,value:v,name:skill.name}
    if(skill.stat==='fatigue')g.fatigue=Math.max(0,g.fatigue+diff)
    if(skill.stat==='morale')for(const u of g.units)u.morale=Math.min(100,u.morale+diff)
    o.cooldown=s.turn+skill.cooldown
  }
}
export function officerEffect(s,g,key){
  const t=g.officerEffects?.[key]
  return t&&(t.turn===s.turn||t.turn===s.turn-1&&['attackBP','defenseBP','range'].includes(key))?t.value:0
}
export function injure(s,g){
  const o=active(s,g).find(t=>t.roleId==='chief')
  if(o){o.injuredUntil=s.turn+6;o.group=null;o.ready=s.turn+1}
}
function order(s,{group,id,roleId,action}){
  const g=groupFor(s,group),o=s.civic.officers.find(a=>a.id===id)
  if(!eligibleOfficer(s,o))throw Error('时期、国策或伤病限制')
  if(action==='recall'){
    if(o.group!==group)throw Error('任职不符')
    o.group=null;o.ready=s.turn+1
    return '已免职，交接一回合'
  }
  if(action!=='appoint')return
  if(o.group||o.ready>s.turn)throw Error('已有任职或交接未完成')
  if(!['chief','deputy'].includes(roleId)||s.civic.officers.some(x=>x.group===group&&x.roleId===roleId))throw Error('职务无效或已占用')
  o.group=g.id;o.roleId=roleId;o.ready=s.turn+1
  const line=!o.served&&data.lines.find(t=>t.officer===id&&t.enabled)
  o.served=true
  return '任命完成，第 '+o.ready+' 回合到岗'+(line?' · '+line.line:'')
}
import {types} from './forces.mjs'
export const officers={
  open(s){
    s.civic.officers=data.rows.filter(o=>o.nation===s.actors[0]).map(o=>({...o,condition:types.get('SPEC_'+o.nation).ability.condition,
      xp:0,level:1,ready:0,cooldown:0,group:null}))
  },order,turn(s){
    for(const o of s.civic.officers)if(o.group&&!eligibleOfficer(s,o))o.group=null
    for(const g of s.civic.forces.groups){
      const chief=active(s,g).find(o=>o.roleId==='chief')
      if(chief){
        const loss=Math.max(0,g.units.filter(u=>u.hp).length-chief.command)*5
        for(const u of g.units)if(u.hp)u.morale=Math.max(0,u.morale-loss)
      }
      trigger(s,g,'field')
    }
  },view(s){
    return {turn:s.turn,groups:s.civic.forces.groups.map(g=>g.id),rows:s.civic.officers.filter(o=>year(s)>=o.period&&year(s)<=o.availableUntil)
      .map(o=>({...o,available:eligibleOfficer(s,o)&&o.ready<=s.turn}))}
  }
}
