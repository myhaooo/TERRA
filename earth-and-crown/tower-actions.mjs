import {forecast} from './weather.mjs'
import {calendarAt} from './turns.ts'
import towerData from './content/v7/towerLinks.json' with {type:'json'}
import definitions from './content/v7/towerOps.json' with {type:'json'}
import {types} from './forces.mjs'
import {point,opponents} from './maneuver.mjs'
import {applyDamage,rout,targets} from './combat.mjs'
import {damageTower,networkParts,online} from './tower-grid.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {operate} from './freight.mjs'
import {hostile} from './war.mjs'
import {local} from './people.mjs'
import {post} from './production.mjs'

const towerAt = (s,id) => s.civic.towers.nodes[id]
function owned(s,id) {
  const t = towerAt(s,id)
  if (!t || t.owner !== s.actors[0] || s.civic.foreign.control[id]?.occupier &&
      s.civic.foreign.control[id].occupier !== s.actors[0]) throw Error('无权操作该塔 '+id)
  return t
}

function damaged(s,id) {
  const t = towerAt(s,id)
  return !!t && (t.broken || !networkParts(s).some(part => part.length > 1 && part.includes(id)))
}

export const towerChecks = {
  threat(s,fields,e) {
    const sites = e.places.map(id => point(s,id))
    return opponents(s,false).some(g => hostile(s,g.actor,g.position) &&
      sites.some(p => hexDistance(p,g.position) <= 12))
  },
  taken(s,fields,e) {
    const capture = s.civic.towers.captured
    return !!capture && e.places.includes(capture.id) && towerAt(s,capture.id)?.owner === s.actors[0]
  },
  winter(s,f,e) { return e?.id==='A05'&&s.turn===25 || s.sky.winter },
  damaged(s,fields,e) { return e.places.some(id => damaged(s,id)) }
}

function signature(args, types) {
  return Array.isArray(args) && args.length===types.length && types.every((type,i) =>
    type==='int' ? Number.isSafeInteger(args[i]) : type==='string' && typeof args[i]==='string')
}

// Check the V7 signature as well as the specific choice. A valid tower ID alone grants no rights.
export function validateAction(s,e,c,x) {
  const def = definitions[x.key]
  if (!def) return
  if (!def.signatures.some(sig => signature(x.args,sig)) ||
      JSON.stringify(def.targets[c.id])!==JSON.stringify(x.args)) throw Error('参数或事件目标不符')
  if (s.map!==e.map || s.actors[0]!==e.nation || !c.id.startsWith(e.id+'.')) throw Error('事件所属不符')
  if (x.key==='repairTower') {
    const [id] = x.args
    const node = owned(s,id)
    if (s.turn < node.repairFrom) throw Error('导管尚在禁修期')
    if (!node.broken && node.tuned) throw Error(id+' 塔体完好，请检查相邻塔及连线')
    if (node.warningOnly && c.id==='A45.A') throw Error('预警已恢复')
  }
}

function shield(s,[id,count]) {
  const node = owned(s,id)
  if (node.broken || node.shield) throw Error('塔体损坏或已有谐振器')
  node.shield = count
  return id+' · 可抵消一次塔损'
}

function breakTower(s,[lock]) {
  const capture = s.civic.towers.captured
  if (!capture || capture.from===s.actors[0]) throw Error('尚未缴获塔芯')
  owned(s,capture.id)
  return capture.id+' · '+damageTower(s,capture.id,lock)
}

function repairTower(s,[id],meta) {
  const node = owned(s,id)
  if(node.dismantled)throw Error('塔体已拆解')
  if (meta.choice==='A45.A') {
    node.warningOnly = true
    node.tuned = false
    return id+' · 低功率预警恢复，仅提供视野'
  }
  node.broken = false
  node.warningOnly = false
  node.tuned = true
  delete node.repairFrom
  return id+' · 维修完成并重新校准'
}

function link(s,[a,b,duration]) {
  const ends = [a,b]
  const nodes = ends.map(id=>owned(s,id))
  if (!nodes.every(t=>online(t,s.turn)) || nodes[0].band!==nodes[1].band) throw Error('端点离线或频段不符')
  const until = s.turn+duration
  s.civic.towers.links.push({ends,until,owner:s.actors[0]})
  return a+' 至 '+b+' 临时接通，至第 '+(until-1)+' 回合'
}

function towerOff(s,[id,duration]) {
  const node = owned(s,id)
  if (!online(node,s.turn)) throw Error('塔已停用')
  node.offUntil = s.turn+duration
  return id+' 停用至第 '+(node.offUntil-1)+' 回合'
}

// A12 names only the direction. The selected home city is the receiving warehouse.
function evacuateEnergy(s,args,meta) {
  const target = meta.city
  if (meta.choice!=='A12.A' || JSON.stringify(args)!=='["energy",4,"east"]') throw Error('东撤指令不符')
  owned(s,'T1')
  // L22 has no inventory in V7. Its stores are supplied through the nearest connected city.
  const {net}=networkFor(s)
  const {closures,permits}=traffic(s.map,s.turn,s.sky,s.civic.network)
  const rights={actor:s.actors[0],turn:s.turn,purpose:'military',permits}
  const cities=Object.keys(s.civic.cities).filter(id=>!s.blocked.includes(id)&&!s.civic.foreign.control[id]?.occupier)
  const connected=cities.map(id=>({id,path:net.plan(id,'L22',closures,rights)})).filter(a=>a.path.ok)
  connected.sort((a,b)=>a.path.distance-b.path.distance||a.id.localeCompare(b.id))
  if(!connected.length)throw Error('施泰尔仓站断联')
  const source=connected[0].id
  if (!cities.includes(target)||point(s,target)[0] <= Math.max(point(s,source)[0],point(s,'L22')[0])) throw Error('请在供货城 '+source+' 以东选定接收城市')
  const delivery = operate(s,{kind:'Send',body:{source,target,quantity:4,cargo:'energy'}},meta.receiptId)
  return '施泰尔东撤能源 4 · '+source+' → '+target+' · '+delivery.ids.join('、')
}

function pulse(s,[percentage],meta) {
  const net = s.civic.towers
  const groups = targets(s).filter(g=>g.units.some(u=>u.hp && !u.air && types.get(u.type).attack))
  if (!groups.length) {
    net.warnings=(net.warnings??0)+1
    net.warningTurn = s.turn+1
    return '无可见先锋，改为民用预警，能源消耗 0'
  }
  const sectors = networkParts(s).filter(part=>part.length>=3 && towerAt(s,part[0]).owner===s.actors[0])
  if (!sectors.length) {
    groups[0].delayedUntil = s.turn
    return '缺少连续三塔，'+groups[0].id+' 迟滞一回合，能源消耗 0'
  }
  if (s.civic.foreign.control[meta.city]?.occupier) throw Error('仓库受占领管制')
  if (s.ledger.balances[meta.city].energy<4) throw Error('共鸣需要四能源')
  post(s,local(s,meta.city),'energy',-4,'A05.A 塔网共鸣')
  const reports = []
  for (const sector of sectors) {
    if (!groups.length) break
    const distance = g=>Math.min(...sector.map(id=>hexDistance(point(s,id),g.position)))
    groups.sort((a,b)=>distance(a)-distance(b)||a.id.localeCompare(b.id))
    const g = groups.shift()
    const u = g.units.find(u=>u.hp && !u.air && types.get(u.type).attack)
    const hp = Math.min(u.hp,Math.round(types.get(u.type).hp*percentage/100))
    applyDamage(s,sector[0],g,u,hp)
    rout(s,g)
    reports.push(sector[0]+' → '+g.id+' 伤害 '+hp)
  }
  net.resonated=s.turn
  return '共鸣消耗能源 4 · '+reports.join('、')
}

function winterLinkLoss(s,[count]) {
  const net = s.civic.towers
  if (!s.sky.winter || s.sky.temperature>=0 || count!==1) throw Error('南线尚未结冰')
  const south = ['T5','T7','T8']
  const ends = towerData.links.find(edge=>edge.every(id=>{
    const node=towerAt(s,id)
    return south.includes(id) && node.owner===s.actors[0] && online(node,s.turn)
  }) && towerAt(s,edge[0]).band===towerAt(s,edge[1]).band)
  if (!ends) throw Error('南线没有可暂停的己方连线')
  for (const id of ends) owned(s,id)
  let end=s.turn+1
  while ([12,1,2].includes(calendarAt(s.epoch,end).date[1])) end++
  net.winterLoss={ends:[...ends],end}
  return '储存能源 3 · '+ends.join(' ↔ ')+' 本冬低温停线，回暖恢复'
}

export function warningCost(s){
  const lodged=s.civic.towers.copies?.some(id=>s.civic.cities[id]?.buildings.DEPOT&&!s.blocked.includes(id)&&
    !s.civic.foreign.control[id]?.occupier&&s.weather.damage[id]?.facilities!==0)
  return lodged?2:6
}
function restoreRelay(s,kind) {
  const net = s.civic.towers
  const stations = ['T2','T4'].filter(id=>towerAt(s,id)?.owner===s.actors[0] && damaged(s,id))
  const station = stations.find(id=>{
    const node=towerAt(s,id)
    return node.power && !(node.repairFrom>s.turn || node.offUntil>s.turn || node.jammedUntil>=s.turn)
  })
  if (!stations.length) throw Error('缺少己方受损或断联的中继塔')
  if (!station) throw Error('中继仍在禁修期、缺电或受干扰')
  owned(s,station)
  net.service={station,kind,turn:s.turn}
  if(kind==='civil')s.sky=forecast(s)
  return station+' · '+(kind==='civil'?'民用预警提前六回合，'+(warningCost(s)===2?'手稿副本抵四，实耗两工业':'消耗六工业'):'军令延误减少一回合，消耗三能源')
}

function civilWarn(s) {
  const result=restoreRelay(s,'civil')
  s.civic.towers.warnings=(s.civic.towers.warnings??0)+1
  return result
}
function militaryLink(s) { return restoreRelay(s,'military') }

export const towerHandlers = {
  shield,breakTower,pulse,towerOff,repairTower,link,winterLinkLoss,civilWarn,militaryLink
}
export function towerAction(s,key,args,meta) {
  const text = key==='cargo' ? evacuateEnergy(s,args,meta) : towerHandlers[key](s,args,meta)
  const net = s.civic.towers
  const evidence = {turn:s.turn,choice:meta.choice,key,text}
  net.log.push(evidence)
  return {evidence}
}
