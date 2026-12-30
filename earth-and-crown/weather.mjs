import {traffic} from './traffic.mjs'
import {relayActive} from './tower-grid.mjs'
import config from './content/v7/weather.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {calendarAt,sample} from './turns.ts'
import {hexDistance} from './vendor/dot/map.mjs'
import {transact} from './vendor/dot/ledger.mjs'

const locations=new Map()
function places(map){
  if(!locations.has(map))locations.set(map,new Map(atlas[map].cities.map(t=>[t.id,t])))
  return locations.get(map)
}
const point=(e,i)=>e.origin.map((n,k)=>n+e.delta[k]*i)
export function forecast(state){
  const {epoch,map,seed,turn}=state
  const [year,month]=calendarAt(epoch,turn).date
  const winter=[12,1,2].includes(month)
  const season=winter?'冬季':month<=5?'春季':month<=8?'夏季':'秋季'
  const version=year*4+Math.floor(month/3)
  const events=[],roads=[]
  const baseWarning=relayActive(state,'civil')?Math.max(6,config.warning):config.warning
  const warning=baseWarning+(state.civic?.towers?.warningTurn===turn?1:0)+(state.civic?.research?.effects.forecast??0)+(state.civic?.gov?.modifiers.forecast??0)+(state.civic?.gov?.grants?.forecast??0)
  if(turn>=state.weather.from){
    for(const pattern of config[map]){
      const y=month===12&&pattern.month===1?year+1:year
      const start=((y-epoch[0])*12+pattern.month-epoch[1])*6+pattern.segment
      const end=start+pattern.duration-1
      if(turn<start-warning||turn>end||start<state.weather.from)continue
      const site=places(map).get(pattern.site)
      const id=[map,y,pattern.id].join('/')
      const e={...pattern,id,start,end,name:site.name,origin:[site.col,site.row],
        confidence:turn>=start?100:Math.min(95,85-6*(start-turn)+sample(seed,start,'weather',id,0)%11)}
      e.center=point(e,Math.max(0,turn-start))
      e.last=point(e,e.duration-1)
      events.push(e)
      if(turn>=start&&e.road)roads.push(e.road)
    }
  }
  const temperature=config.temperature[month-1]+sample(seed,turn,'climate',String(map),0)%5-2
  return {version,season,temperature,winter,warning,snow:winter?Math.max(1,3-temperature):0,events,roads}
}

export function weatherState(from){
  return {from,hits:{},damage:{},heating:{},cold:0,beds:0}
}
function heat(state,cityList){
  const {weather,ledger,turn}=state
  const actions=[]
  const share=weather.shared
  const donor=share?.remaining&&state.civic.cities[share.source]
  let surplus=donor&&!state.civic.foreign.control[donor.id]?.occupier?Math.max(0,ledger.balances[donor.id].energy-Math.ceil(donor.population/config.heat.people)):0
  if(donor)share.remaining--
  const layers=state.civic?.logistics?.insulation
  // U30 is a warehouse. Its winter relief follows a live link to a city.
  let beneficiary
  if(layers?.U30&&!state.civic.foreign.control.U30?.occupier){
    const net=traffic(state.map,turn,state.sky,state.civic.network)
    const near=new Set()
    for(const r of net.roads.values())if(r.ends.includes('U30')&&net.capacity({roadId:r.id})>0)
      for(const k of r.ends)if(!state.civic.foreign.control[k]?.occupier)near.add(k)
    const short=c=>Math.ceil(state.civic.cities[c.id].population/config.heat.people)-
      ledger.balances[c.id].energy-Math.floor(ledger.balances[c.id].timber/config.heat.wood)
    beneficiary=cityList.filter(c=>near.has(c.id)&&state.civic.cities[c.id]?.population).sort((x,y)=>short(y)-short(x))[0]
  }
  let gap=0
  for(const city of cityList){
    const stock=ledger.balances[city.id]
    if(!stock)continue
    const town=state.civic?.cities[city.id]
    const required=Math.ceil((town?.population??city.population)/config.heat.people)
    const protection=beneficiary===city?1:0
    if(protection)layers.U30--
    const demand=required-protection
    const energy=Math.min(stock.energy??0,demand)
    const wood=Math.min(Math.floor((stock.timber??0)/config.heat.wood),demand-energy)
    const shared=Math.min(surplus,demand-energy-wood)
    if(shared){
      surplus-=shared
      const gift={account:donor.id,key:'energy',quantity:shared,reservation:'share/'+turn+'/'+city.id}
      actions.push({...gift,type:'reserve'},{...gift,type:'consume'})
    }
    const grants=state.civic?.gov?.grants
    const relief=Math.min(grants?.heat??0,Math.max(0,demand-energy-wood-shared))
    if(relief)grants.heat-=relief
    const missing=demand-energy-wood-shared-relief
    gap+=missing
    weather.heating[city.id]={turn,demand,...(protection?{protection}:{}),energy,wood:wood*config.heat.wood,missing,...(relief?{relief}:{}),...(shared?{shared}:{})}
    for(const [key,quantity] of [['energy',energy],['timber',wood*config.heat.wood]]){
      if(!quantity)continue
      const op={account:city.id,key,quantity,reservation:['heat',turn,city.id,key].join('/')}
      actions.push({...op,type:'reserve'},{...op,type:'consume'})
    }
  }
  if(actions.length){
    const result=transact(ledger,{id:'heat/'+turn,actions})
    if(!result.accepted||result.replayed)throw Error('供暖账本不一致')
    state.ledger=result.state
  }
  if(gap)weather.cold+=config.heat.stability
  weather.beds=gap*config.heat.beds
}
export function finishWeather(state){
  const {map,turn,weather,sky}=state
  if(turn<weather.from)return
  const cities=[...atlas[map].cities,...(state.civic?.towns??[])].filter(t=>t.isCity&&!state.blocked?.includes(t.id)&&Object.hasOwn(state.ledger.balances,t.id))
  if(turn%6===0){
    if(sky.winter)heat(state,cities)
    else weather.beds=0
  }
  const {width,height,rows}=atlas[map].grid
  for(const e of sky.events){
    if(turn<e.start)continue
    const [x,y]=e.center
    for(let r=y-e.radius;r<=y+e.radius;r++)for(let c=x-e.radius;c<=x+e.radius;c++){
      if(c<0||r<0||c>=width||r>=height||hexDistance([c,r],e.center)>e.radius||'~#?'.includes(rows[r][c]))continue
      const key=e.id+'/'+c+','+r
      if(weather.hits[key])continue
      const receipt={id:e.id,cell:[c,r],turn,impacts:[]}
      weather.hits[key]=receipt
      for(const city of cities){
        const move=state.freight.moves[city.id]
        const gone=move&&move.phase!=='preparing'
        const old=city.col===c&&city.row===r
        const hit=gone?move.position[0]===c&&move.position[1]===r:old
        if(!old&&!hit)continue
        const residents=state.civic?.cities[city.id]?.population??city.population
        const present=gone?(old?move.old.population:0)+(hit?residents-move.old.population:0):residents
        const entity=hit?city.id:move.siteId
        const d=weather.damage[entity]??={hull:100,facilities:100}
        if(hit)d.hull=Math.max(0,d.hull-config.damage.hull)
        d.facilities=Math.max(0,d.facilities-config.damage.facilities)
        receipt.impacts.push({city:city.id,entity,present,evacuated:Math.max(0,residents-present),...d})
      }
    }
  }
}
export function weatherView(state){
  const {weather,sky,turn}=state
  const impacts=Object.values(weather.hits).flatMap(h=>h.impacts.map(i=>({...i,turn:h.turn})))
  return structuredClone({...sky,turn,impacts,heating:weather.heating,beds:weather.beds,cold:weather.cold})
}
