// Controlled scenario setup for Node acceptance tests only. No fixtures enter the player build.
import {later} from './story-scenes.mjs'
import {openCampaign} from './warehouse.mjs'
import {events,scan,eligible} from './events.mjs'
import {damageTower} from './tower-grid.mjs'
import {forecast} from './weather.mjs'
import {update} from './relations.mjs'
import {operate} from './freight.mjs'
import {migration,transitPeople} from './people.mjs'
import {point,opponents} from './maneuver.mjs'
import {supplyCheck} from './war-stories.mjs'
import {traffic} from './traffic.mjs'
export const start=(actor,map=1029)=>({map,actor,seed:1,epoch:[map,map===1029?8:11,1],name:map===1029?'四国战争':'泰拉大陆'})
const cases={
  A19:[21,'L1'],A20:[36,'G14'],A21:[42,'V1'],A22:[34,'U1'],A23:[50,'V1'],A24:[38,'G1'],
  A25:[40,'U1'],A26:[62,'L1'],A27:[59,'V5'],A28:[72,'G7'],A29:[73,'U1'],A30:[75,'L1']
}
export function fixture(e,c,probe='inside',seed){
  if(!cases[e.id])return later(e,probe,seed??openCampaign(start(e.nation,e.map),'cases'))
  const [turn,city]=cases[e.id],s=seed??openCampaign(start(e.nation),'cases')
  s.turn=turn
  s.sky=forecast(s)
  const positive=probe!=='rule_false'
  switch(e.id){
    case 'A25':
      if(positive)update(s,'GAU',{war:true})
      break
    case 'A26':
      if(positive){
        s.turn-=22
        migration(s,{kind:'Migrate',body:{city:'L6',target:'L1',count:40}})
        while(s.turn<turn){transitPeople(s);s.turn++}
      }
      s.civic.cities[city].factory={civil:2e6,turn,lines:[]}
      break
    case 'A27':
      s.turn-=2
      migration(s,{kind:'Migrate',body:{city,target:'V3',count:100}})
      s.sky={...s.sky,roads:['FR0027']}
      if(positive)transitPeople(s)
      s.turn++
      transitPeople(s)
      s.turn++
      break
    case 'A28':case 'A30':{
      const t=traffic(s.map,s.turn,s.sky,s.civic.network)
      s.sky={...s.sky,roads:[...t.roads.values()].filter(r=>r.ends.includes(e.places[0])).map(r=>r.id)}
      s.turn-=2
      if(positive)supplyCheck(s,e)
      s.turn++
      supplyCheck(s,e)
      s.turn++
      break
    }
    case 'A29':
      if(positive){
        update(s,'GAU',{war:true})
        const g=opponents(s)[0]
        g.at='B1';g.position=point(s,'B1')
      }
      s.civic.cities[city].factory={civil:2e6,turn,lines:[]}
      break
    case 'A19':if(positive)damageTower(s,'T2');break
    case 'A20':if(positive)migration(s,{kind:'Migrate',body:{city,target:'G1',count:100}});break
    case 'A21':if(!positive)update(s,'GAU',{war:true});break
    case 'A22':
      s.sky={...s.sky,snow:positive?1:0,roads:positive?['FR0011','FR0014']:[],events:[]}
      s.civic.cities[city].factory={civil:2e6,turn:s.turn,lines:[]}
      break
    case 'A23':{
      if(positive)update(s,'GAU',{war:true})
      if(c.id==='A23.A')s.civic.forces.groups.flatMap(g=>g.units).find(u=>u.type==='SHIP').hp--
      else{
        operate(s,{kind:'Send',body:{source:city,target:'V3',quantity:2}},'route')
        s.freight.shipments[0].wait='排队'
      }
      break
    }
    case 'A24':
      if(positive)s.ledger.balances.G19.food=0
      break
  }
  return {s,city}
}
