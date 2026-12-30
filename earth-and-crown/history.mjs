import catalog from './content/v7/events.json' with {type:'json'}
import {campaign,describe} from './war-stories.mjs'
import eras from './content/v7/eras.json' with {type:'json'}
import timeline from './content/v7/timeline.json' with {type:'json'}
import windows from './content/v7/historicalWindows.json' with {type:'json'}
import chart from './content/v7/sea.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {calendarAt} from './turns.ts'
import {planLayers,timelineAt} from './vendor/dot/history.mjs'
import {shiftCoast,coastRows,verifyCoast,cells} from './coast.mjs'
import {controller} from './foreign.mjs'
export {coastalPatch} from './coast.mjs'

export const dateAt=(s,turn=s.turn)=>calendarAt(s.epoch,turn).date.map(n=>String(n).padStart(2,'0')).join('-')
const names=['双帝开战','战后移交','首都平台','南岸旧港','大静谧','米诺斯复治','玻利瓦尔分治','停战清册','东西线动员','驻军动荡','双子新朝','驻军委任','核心城预警']
const titles=new Map(catalog.rows.map(e=>[e.id,e.title]))
const facts=new Map(eras.layers.map((l,i)=>[l.id,{...l,name:names[i]}]))
export function base(s){
  const modern=s.map===1096
  // Only facts present on the canonical opening map are active. They do not fire choices.
  const confirmed=modern?['silence','restoration','civil','double','commission','crisis']:['war']
  return {base:s.map,mode:'independent',confirmed,side:modern?'after':null,
    flags:modern?{sea_silence:true,MIN_treaty:true,new_court:true,invited:true}:{},
    records:[],applied:{},background:modern?Object.keys(windows):[]}
}
export function at(s,date=dateAt(s)){
  const h=s.civic.era
  const layers=planLayers(eras,{map:s.map,date,mode:h.mode,flags:h.flags,confirmedLayers:h.confirmed,coastalSide:h.side})
  return layers.map(({id,at,base,status})=>({id,at,base,status,name:facts.get(id).name,applied:!!h.applied[id]}))
}
function peaceRecords(s){
  const f=s.civic.foreign
  return f.actions.filter(a=>a.id==='PEACE'&&a.status==='签署'&&a.handover?.length&&
    f.agreements.some(t=>t.id==='PEACE'&&t.source===a.key&&t.parties.includes('GAU')&&t.from<=s.turn))
}
function settleRegions(s){
  const rows=[],f=s.civic.foreign
  for(const a of peaceRecords(s)){
    for(const city of a.handover){
      const site=atlas[s.map].cities.find(c=>c.id===city)
      if(!site||f.control[city]?.occupier||controller(s,city)!==site.rights.admin)continue
      // T044 already returned actual occupied districts to their legal owner.
      // A historical proposal is never a grant of legal title.
      rows.push({city,owner:site.legal,treaty:a.key})
    }
  }
  if(!rows.length)throw Error('没有已签署、已移交且仍有效的地区')
  return rows
}
export function install(s,id){
  const h=s.civic.era
  if(h.applied[id])throw Error('历史覆盖已登记')
  const plan=at(s).find(l=>l.id===id)
  if(!plan||!h.confirmed.includes(id)||!['candidate','treatyVerificationRequired'].includes(plan.status))
    throw Error('仅供预览，时点或分支前件未满足')
  const def=facts.get(id),f=s.civic.events.fields
  const record={id,turn:s.turn,date:dateAt(s),mode:h.mode}
  if(id==='settlement')record.transfers=settleRegions(s)
  if(h.mode==='inherited'){
    if(id==='south'||id==='silence'){
      const side=id==='south'?'before':'after'
      if((s.civic.network.coast?.side??'after')!==side)record.coast=shiftCoast(s,id==='south'?'reverse':'forward')
      h.side=side
    }
    if(id==='platform'){
      if(!s.civic.cities.U1||!f.platformConverted)throw Error('首都改造尚未完工')
      s.civic.cities.U1.mobile=true
    }
    if(id==='armistice'||id==='blood'){
      record.losses=f.lostModules?.length??0
      if(id==='armistice'&&!s.civic.events.decisions.B03)throw Error('停战清册未核实')
      if(id==='blood'&&!record.losses)record.fallback='保护侨民'
    }
    if(id==='revolt'&&!Object.hasOwn(f,'garrison_loyalty'))throw Error('待核对驻军忠诚')
    if(id==='double'&&!s.civic.gov.names?.LEI01)(s.civic.gov.names??={}).LEI01={name:def.after.LEI01}
    const overrides={}
    for(const site of atlas[s.map].cities){
      const admin=def.admin?.[site.id]??def.admin?.[site.legal]
      const occupier=def.occupier?.[site.id]
      if(!admin&&!occupier)continue
      if(s.civic.foreign.control[site.id])continue
      if(admin&&site.rights.admin!==site.legal&&site.rights.admin!==admin)continue
      overrides[site.id]={...site.rights,...(admin?{admin,tax:admin}:{}),...(occupier?{occupier}:{})}
    }
    Object.assign(s.civic.foreign.control,overrides)
    record.districts=Object.keys(overrides)
  }
  h.applied[id]=record.turn;h.records.push(record)
  return record
}
// Future handoffs supply confirmed branch facts through the engine, never a client order.
export function inheritLayers(s,{confirmed,flags,side}){
  const draft=structuredClone(s)
  const h=draft.civic.era={...base(s),confirmed:[...confirmed],flags:{...flags},mode:'inherited',side,background:[]}
  for(const id of h.confirmed)install(draft,id)
  Object.assign(s,draft)
}
function trial(s,id){
  const net=s.civic.network,actor=s.actors[0],route=chart.routes.find(r=>r.id===id)
  if(!route||s.map!==1096||net.coast?.side==='before'||net.trials?.[id]?.until>s.turn)throw Error('当前不能试航')
  const report=verifyCoast(coastRows('after'),net.edges,s.civic.towns)
  if(!report.open.includes(id)||route.ports.some(p=>controller(s,p)!==actor||s.blocked.includes(p)))throw Error('泊位或港口权限失效')
  const permit=net.surveys?.[id]
  const agreement=s.civic.foreign.agreements.find(a=>a.maritime===id&&a.parties.includes(actor)&&!a.ended&&a.from<=s.turn&&a.until>s.turn)
  if(!permit||permit.actor!==actor||!agreement||!route.ports.every(p=>net.beacons?.[p]))throw Error('须先测绘、恢复两端航标并签航行协定')
  ;(net.trials??={})[id]={actor,start:s.turn,until:Math.min(agreement.until,s.turn+6),agreement:agreement.source}
  return id+' 已重核泊位，限期试航'
}
export const historic={
  open(s){
    const h=s.civic.era=base(s)
    for(const l of at(s))if(l.status==='candidate')install(s,l.id)
  },
  turn(s){
    const h=s.civic.era
    if(s.map!==1029||h.applied.settlement||s.turn<157||!peaceRecords(s).length)return
    if(!h.flags.GAU_CAPITULATES&&!s.civic.events.fields.GAU_CAPITULATES)return
    h.flags.GAU_CAPITULATES=true
    if(!h.confirmed.includes('settlement'))h.confirmed.push('settlement')
    if(at(s).some(l=>l.id==='settlement'&&l.status==='treatyVerificationRequired')){
      try{install(s,'settlement');delete h.wait}
      catch(error){h.wait=error.message}
    }
  },
  order(s,b){
    if(b.action!=='trial'||Object.keys(b).some(k=>!['city','domain','action','route'].includes(k)))throw Error('不得更改开局史实')
    return trial(s,b.route)
  },
  view(s){
    const date=dateAt(s),h=s.civic.era
    return {date,inheritance:s.civic.inheritance,mode:h.mode,side:h.side,records:h.records,wait:h.wait,layers:at(s),background:h.background.length,
      archive:catalog.rows.filter(e=>h.background.includes(e.id)&&campaign(e)).map(e=>{
        const {actor,places,condition}=describe(s,e)
        return {id:e.id,title:e.title,body:e.body,period:e.trigger.window,actor,places,condition,
          prior:titles.get(e.trigger.historyOrDecision),
          alternatives:e.choices.map(c=>c.text),note:e.afterText}
      }),
      timeline:timelineAt(timeline,date).map(t=>t.background),changed:cells.length}
  }
}
