import {openLabor} from './labor.mjs'
import atlas from './atlas.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import config from './content/v7/civic.json' with {type:'json'}
import {verifyOpening,cents} from './vendor/dot/economy.mjs'

// The V7 start row is a checksum. Never credit the national stocks to a city.
export function openAccounts(state){
  if(state.civic)throw Error('城市账户已开立')
  const {map,ledger}=state, actor=state.actors[0]
  const start=config.starts.find(s=>s.map===map&&s.id===actor)
  const sites=atlas[map].cities.filter(t=>t.region===actor&&t.isCity)
  const rows=sites.map(t=>({...t,...config.cities[map][t.id],
    storage:ledger.balances[t.id],buildings:fields[map].info[t.id].buildings}))
  const audit=verifyOpening(rows,start)
  const cities={}
  for(const row of rows){
    const {id,population,market,infrastructure}=row
    cities[id]={id,population,market,infrastructure,...structuredClone(config.cities[map][id]),
      remainder:0,productionRemainders:{}}
  }
  state.civic={cities,treasury:cents(start.treasury),stability:start.stability}
  openLabor(state)
  return audit
}

const empty=()=>Object.fromEntries(Object.keys(config.resources).map(k=>[k,0]))
export function accounts(state){
  const {ledger,civic,blocked}=state
  const stocks=empty(),opening=empty(),inTransit=empty(),issued=empty()
  const rows={},holds={}
  let population=0
  for(const h of Object.values(ledger.reservations)){
    const held=holds[h.account]??=empty()
    held[h.key]+=h.quantity
  }
  for(const [id,free] of Object.entries(ledger.balances)){
    if(blocked.includes(id)||id.startsWith('@seller/')||id.startsWith('@item/'))continue
    const dest=id==='@cargo'?inTransit:id.startsWith('@issue/')?issued:stocks
    const city=civic.cities[id],initial=fields[state.map].info[id]?.storage
    const held=holds[id]??empty(),storage=empty()
    for(const k in stocks){
      storage[k]=(free[k]??0)+held[k]
      dest[k]+=storage[k]
      if(initial)opening[k]+=initial[k]??0
    }
    if(dest!==stocks)continue
    population+=city?.population??0
    rows[id]={id,storage,held,initial:initial??empty(),...city}
  }
  return structuredClone({turn:state.turn,treasury:civic.treasury,stability:Math.max(0,civic.stability-state.weather.cold),
    population,migrations:civic.migrations??[],rows,stocks,opening,inTransit,issued,resources:config.resources,restricted:blocked.length})
}

// Trace immutable transaction actions in commit order, including holds and transfers.
export function trace(state,id,key){
  if(!Object.hasOwn(config.resources,key)||typeof id!=='string'||id.startsWith('@')||
    state.blocked.includes(id)||!Object.hasOwn(state.ledger.balances,id))return []
  const lines=[]
  for(const {fingerprint} of Object.values(state.ledger.receipts)){
    for(const a of JSON.parse(fingerprint)){
      if(a.key!==key||(a.account!==id&&a.to!==id))continue
      const type=a.to===id?'入库':a.type==='reserve'?'预留':a.type==='release'?'归还可用':a.to?'出库':'消耗'
      lines.push({type,quantity:a.quantity,other:a.to===id?a.account:a.to??''})
    }
  }
  for(const f of state.civic.cities[id]?.flows??[]){
    if(f.key===key)lines.push({type:'第 '+f.turn+' 回合 '+f.reason,quantity:f.n,other:''})
  }
  return lines
}
