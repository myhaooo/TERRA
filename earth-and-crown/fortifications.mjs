import {buildings} from './production.mjs'
import {point} from './maneuver.mjs'
import {hexDistance} from './vendor/dot/map.mjs'

export function fortifications(s,g){
  const id=g.at,c=s.civic.cities[id]
  if(!c||g.actor!==(s.civic.foreign.control[id]?.occupier??s.actors[0])||
    !g.units.some(u=>u.hp&&!u.air)||hexDistance(g.position,point(s,id)))return {cover:0,sight:0,fort:0,aa:0}
  const gain=(key,stat)=>(c.buildings[key]??0)*buildings[key].effect[stat]
  return {cover:Math.min(.45,(gain('TRENCH','coverBP')+gain('BUNKER','coverBP'))/10000),
    sight:gain('TOWER','sight'),fort:Math.max(0,gain('FORT','siegeHP')-(s.civic.aviation.damage[id]??0)),
    aa:gain('AA','interceptBP')?buildings.AA.effect.interceptBP/10000:0}
}
