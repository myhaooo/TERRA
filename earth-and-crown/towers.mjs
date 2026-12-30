import data from './content/v7/towerLinks.json' with {type:'json'}
import {hexDistance} from './vendor/dot/map.mjs'
import {types} from './forces.mjs'
import {world} from './freight.mjs'
import {relation} from './relations.mjs'
import {observe,point} from './maneuver.mjs'
import {networkParts,damageTower,winterCut,signalDelay,relayActive} from './tower-grid.mjs'
export {components} from './tower-grid.mjs'
const rules={
  snow:c=>c.terrain==='i'||c.snow,
  open_charge:c=>c.steps>=2&&c.terrain==='.',
  adjacent_factory:c=>c.runningFactory,
  powered_tower:c=>c.network,
  own_territory:c=>c.legal&&c.admin,
  forest:c=>c.terrain==='f',
  escorting_refugees:c=>c.escort==='refugees'&&c.together,
  urban:c=>c.city,
  escorting_envoy:c=>c.escort==='envoy'&&c.together,
  coast:c=>c.sea&&c.light,
  repair_rail:c=>c.repairing&&c.railDamage,
  desert:c=>c.terrain==='d'&&c.water>0,
  adjacent_ally:c=>c.ally,
  disaster:c=>c.disaster,
  cut_supply:c=>c.hungry>=1,
  new_town:c=>c.age>=0&&c.age<12,
  mountain:c=>['m','p'].includes(c.terrain),
  stale_intel:c=>c.stale>=6,
  after_capture:c=>c.participated&&c.sinceCapture===1
}
export function ability(type,context){
  const a=types.get(type)?.ability
  return a&&rules[a.condition](context)?a.bonus:0
}
export function bonus(s,g,u,stat,target=g.position){
  const a=types.get(u.type).ability
  if(!a||a.stat!==stat)return 0
  const {grid}=world(s.map,s.civic?.network),p=g.position,c=grid.get(...p),t=s.civic.towers
  const nearby=x=>hexDistance(x,p)<=2
  const order=g.assignment
  const site=world(s.map,s.civic?.network).sites.get(g.at)
  const rights=s.civic.foreign.control[g.at]??site?.rights
  const convoy=order?.until>=s.turn&&order?.active?order:null
  const events=s.sky.events.filter(e=>hexDistance(p,e.center)<=e.radius)
  const powered=()=>networkParts(s).some(ids=>ids.length>=2&&ids.some(id=>{
    const owner=t.nodes[id].owner
    return nearby(point(s,id))&&(owner===g.actor||relation(s,owner,g.actor).active.some(x=>x.id==='ALLY'))
  }))
  return ability(u.type,{
    terrain:c.terrain,snow:events.some(x=>x.kind==='暴雪'),disaster:events.length>0,
    steps:g.moved>=s.turn-1?g.stride:0,hungry:u.hungry,
    get network(){return powered()},
    legal:(rights?.legal??c.region)===g.actor,admin:(rights?.admin??c.region)===g.actor&&!rights?.occupier,
    city:!!site?.isCity&&(!s.freight.moves[g.at]||s.freight.moves[g.at].phase==='docked'),
    get runningFactory(){return Object.values(s.civic.cities).some(town=>
      town.factory?.lines.some(k=>['REC01','REC02'].includes(k.id)&&k.rate>0)&&hexDistance(p,point(s,town.id))===1)},
    get ally(){return (g.actor===s.actors[0]?s.civic.forces.groups:s.civic.maneuver.armies[g.actor]??[])
      .some(x=>g!==x&&hexDistance(x.position,p)===1&&x.units.some(z=>z.hp&&types.get(z.type).attack))},
    get sea(){return grid.neighbors(...p).some(x=>grid.get(...x).terrain==='~')},
    light:g.beaconPowered,water:u.water,escort:convoy?.kind,together:convoy?.position&&hexDistance(convoy.position,p)===0,
    repairing:convoy?.kind==='repair'&&convoy?.position&&hexDistance(convoy.position,p)===0,railDamage:convoy?.damaged,
    age:s.turn-s.civic.migrations.find(m=>m.target===g.at&&m.project)?.receipt,
    get stale(){return s.turn-Math.max(0,...Object.values(s.civic.maneuver.lastSeen).filter(x=>hexDistance(x.position,target)<=2).map(x=>x.turn))},
    participated:u.captureTurn!=null,sinceCapture:s.turn-u.captureTurn})
}
export function groupBonus(s,g,key){
  return Math.max(0,...g.units.filter(u=>u.hp).map(u=>bonus(s,g,u,key)))
}
export const towers={
  order(s,b){
    const t=s.civic.towers.nodes[b.id]
    if(b.action!=='power'||typeof b.power!=='boolean'||!t||t.owner!==s.actors[0]||t.dismantled||
      t.power===b.power||s.civic.foreign.control[b.id]?.occupier&&s.civic.foreign.control[b.id].occupier!==s.actors[0]||
      Object.keys(b).some(k=>!['domain','action','city','id','power'].includes(k)))throw Error('塔站不可调度')
    t.power=b.power
    const text=b.id+(b.power?' 恢复供电':' 停止供电')+' · 已重新核对连通分量'
    s.civic.towers.log.push({turn:s.turn,text})
    return text
  },
  open(s){
    const nodes={}
    if(s.map===1029)for(const id of new Set(data.links.flat())){
      const legal=world(s.map,s.civic?.network).sites.get(id).legal
      nodes[id]={owner:legal,legal,power:true,tuned:true,band:1}
    }
    s.civic.towers={nodes,links:[],log:[]}
  },turn(s){
    if(s.map!==1029)return
    const net=s.civic.towers
    for(const [id,node] of Object.entries(net.nodes)){
      if(node.warningOnly&&node.owner===s.actors[0]&&node.power)observe(s,point(s,id),2)
      if(node.broken||!s.sky.events.length)continue
      for(const e of s.sky.events){
        const hit=s.weather.hits[e.id+'/'+point(s,id).join(',')]
        if(hit?.turn===s.turn&&!node.broken&&s.sky.winter&&s.sky.temperature<0&&node.frostShield){
          delete node.frostShield
          net.log.push({turn:s.turn,text:id+' · 包覆层抵消凝冻'})
          continue
        }
        if(hit?.turn===s.turn&&!node.broken)net.log.push({turn:s.turn,text:id+' · '+damageTower(s,id)})
      }
    }
  },after(s){
    const net=s.civic.towers
    net.links=net.links.filter(link=>link.until>s.turn+1&&link.ends.every(id=>net.nodes[id]?.owner===link.owner))
  },view(s){
    const nodes=s.civic.towers.nodes
    const spec=s.civic.forces.groups.flatMap(g=>g.units.filter(u=>u.hp&&types.get(u.type).ability).map(u=>{
      const {stat,condition}=types.get(u.type).ability
      return {id:g.id,type:u.type,text:data.conditions[condition],stat,active:bonus(s,g,u,stat)}
    }))
    const {links,log,service}=s.civic.towers
    return {actor:s.actors[0],nodes,parts:networkParts(s),spec,links,log:log.slice(-8),turn:s.turn,cut:winterCut(s),
      service:service&&{...service,active:relayActive(s,service.kind)},delay:signalDelay(s)}
  }
}
