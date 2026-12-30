import test from 'node:test'
import assert from 'node:assert/strict'
import {openCampaign,createOrders} from './warehouse.mjs'
import {at,historic,install,inheritLayers,coastalPatch} from './history.mjs'
import {verifyCoast,cells} from './coast.mjs'
import {operate,travel,world} from './freight.mjs'
import {networkFor} from './roads.mjs'
import {maritime} from './sea.mjs'
import {scan} from './events.mjs'
import {domainOrder} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'
import atlas from './atlas.json' with {type:'json'}
const scene=actor=>['GAU','LEI'].includes(actor)?{actor,map:1029,epoch:[1029,8,1],seed:1}:{actor,map:1096,epoch:[1096,11,1],seed:1}
const game=actor=>openCampaign(scene(actor),'historical')
test('T079 X11 independent starts use 13 layers without early event replay',()=>{
  for(const actor of ['GAU','LEI','KAZ','URS','IBR','YEN','SAR']){
    const s=game(actor),h=s.civic.era
    assert.equal(at(s).length,13)
    assert.equal(h.background.length,s.map===1096?20:0)
    assert.ok(h.applied[s.map===1096?'crisis':'war'])
    for(const phase of ['beforeOrders','afterOrders','interrupt'])scan(s,phase)
    assert.ok(!s.civic.events.queue.some(k=>h.background.includes(k)))
    assert.equal(s.civic.events.history.length,0)
    assert.throws(()=>install(s,'settlement'),/预览/)
    const w=createOrders(scene(actor),'preview')
    const city=w.view().account
    assert.equal(w.economy(city,'historic').layers.length,13)
    assert.equal(w.submit(w.operation('National',{domain:'historic',city,action:'load',flags:{}})).accepted,false)
    assert.deepEqual(createOrders(scene(actor),'preview',JSON.parse(w.checkpoint())).economy(city,'historic'),w.economy(city,'historic'))
  }
})
test('T079 no inherited change by date, no silent overwrite of player administration or name',()=>{
  const s=game('LEI')
  assert.equal(at(s,'1031-10-21').find(l=>l.id==='settlement').status,'missingFlag')
  const m=game('IBR')
  m.civic.gov.names={LEI01:{name:'本局旧称'}}
  m.civic.foreign.control.VIC01={occupier:'VIC',legal:'VIC'}
  inheritLayers(m,{confirmed:['double','commission'],flags:{new_court:true,invited:true},side:'after'})
  assert.equal(m.civic.gov.names.LEI01.name,'本局旧称')
  assert.equal(m.civic.foreign.control.VIC01.occupier,'VIC')
  assert.equal(m.civic.era.records.length,2)
  const before=structuredClone(m)
  assert.throws(()=>inheritLayers(m,{confirmed:['civil','armistice'],flags:{}}),/清册/)
  assert.deepEqual(m,before)
})
test('T079 peace receipts use T044 actual returns only, never the proposed partition',()=>{
  const s=game('LEI')
  s.turn=157
  const f=s.civic.foreign
  f.actions.push({id:'PEACE',key:'D1',status:'签署',handover:['G1','G4']})
  f.control.G4={legal:'GAU',admin:'GAU',occupier:'URS'}
  const ledger=structuredClone(s.ledger)
  s.civic.events.fields.GAU_CAPITULATES=true
  historic.turn(s)
  assert.ok(!s.civic.era.applied.settlement)
  f.agreements.push({id:'PEACE',parties:['GAU','LEI'],source:'D1',from:157})
  historic.turn(s);historic.turn(s)
  assert.deepEqual(s.civic.era.records.at(-1).transfers,[{city:'G1',owner:'GAU',treaty:'D1'}])
  assert.deepEqual(s.ledger,ledger)
  assert.equal(f.control.G4.occupier,'URS')
})
test('T079 H02 coastal grid roundtrip and incompatible roads or duplicate patches rejected',()=>{
  const modern=atlas[1096].grid.rows
  const old=coastalPatch(modern,'reverse')
  assert.equal(old.changed,174)
  assert.deepEqual(coastalPatch(old.rows,'forward').rows,modern)
  assert.throws(()=>coastalPatch(old.rows,'reverse'),/collision/)
  assert.deepEqual(verifyCoast(old.rows).open,['SEA2','SEA3'])
  assert.equal(verifyCoast(modern).open.length,4)
  const invalid=modern.slice(),[x,y]=atlas[1096].roads[0][0]
  invalid[y]=invalid[y].slice(0,x)+'~'+invalid[y].slice(x+1)
  assert.throws(()=>verifyCoast(invalid),/invalid path/)
})
test('T079 H02 live order, hold cargo, berth recheck then resume, never debit twice',()=>{
  const s=game('IBR')
  s.epoch=[1038,1,1]
  const coord=cells[0]
  inheritLayers(s,{confirmed:['south'],flags:{},side:'before'})
  assert.equal(networkFor(s).grid.get(...coord).terrain,coord[2])
  assert.equal(world(1096).grid.get(...coord).terrain,coord[3])
  const body={source:'IBR07',target:'IBR02',mode:'sea',quantity:1,cargo:'food'}
  operate(s,{kind:'Send',body},'v')
  travel(s);s.turn++
  const stock=s.ledger.balances.IBR07.food
  const days=s.freight.shipments[0].daysLeft
  inheritLayers(s,{confirmed:['silence'],flags:{sea_silence:true},side:'after'})
  const item=s.freight.shipments[0]
  assert.equal(item.wait,'停航待改道')
  travel(s);assert.equal(days,item.daysLeft)
  const resume=()=>operate(s,{kind:'Resume',body:{shipmentId:item.shipmentId}},'r')
  assert.throws(resume,/SEA_LOCKED/)
  const req={kind:'National',schema:6,idempotencyKey:'try',turn:s.turn,phase:s.phase,expectedRevision:s.revision,actor:'IBR',gameId:s.gameId,map:s.map,
    body:{city:'IBR07',domain:'historic',action:'trial',route:'SEA2'}}
  assert.match(execute(s,req,domainOrder).reason,/须先/)
  const net=s.civic.network
  net.beacons={IBR07:true,IBR02:true}
  net.surveys.SEA2={actor:'IBR',at:s.turn}
  s.civic.foreign.agreements.push({source:'D1',from:1,until:20,parties:['IBR','SIE'],maritime:'SEA2'})
  const result=execute(s,req,domainOrder)
  assert.ok(result.accepted,result.reason)
  Object.assign(s,result.state)
  resume()
  assert.equal(s.freight.shipments[0].status,'moving')
  assert.equal(stock,s.ledger.balances.IBR07.food)
  assert.equal(maritime(s.map,s.turn+6,'IBR',s.civic.network).routes[1].missing.includes('航路未开放'),true)
})
