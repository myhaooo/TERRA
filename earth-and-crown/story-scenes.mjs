// QA-only opening conditions. An event and both branches always share a single baseline.
import {update,otherCountries,relation} from './relations.mjs'
import {forecast} from './weather.mjs'
import {operate,world,travel,moveExhibit} from './freight.mjs'
import {moveTurn} from './relocation.mjs'
import {point,opponents} from './maneuver.mjs'
import {traffic} from './traffic.mjs'
import {damageTower} from './tower-grid.mjs'
import {migration,transitPeople} from './people.mjs'
import {events,table} from './events.mjs'
import {nationScene} from './country-fixtures.mjs'
import {regionalOpening,contactOpening} from './story-routes.mjs'
import {startAlert} from './crisis.mjs'
import {shiftCoast} from './coast.mjs'
import {build} from './construction.mjs'
import {supplyCheck} from './war-stories.mjs'

const scenes={
  A31:[79,'V3'],A32:[85,'G4'],A33:[86,'L4'],A34:[85,'U8'],A35:[91,'V18'],A36:[97,'G1'],
  A37:[98,'L2'],A38:[102,'U5'],A39:[109,'V10'],A40:[115,'G5'],A41:[123,'L1'],A42:[133,'V1'],
  A43:[127,'U2'],A44:[134,'G2'],A45:[140,'L3'],A46:[150,'V1'],A47:[151,'U1'],A48:[157,'G1'],
  C01:[172,'G1'],C02:[180,'L1'],C03:[183,'V1'],C04:[180,'U1'],C05:[200,'G2'],C06:[217,'G1'],
  C07:[222,'V1'],C08:[244,'U3'],C09:[236,'L1'],C10:[283,'G1'],C11:[310,'G1'],C12:[333,'G1']
}
function industry(s,city,n){
  s.civic.cities[city].factory={civil:n*1e6,turn:s.turn,lines:[]}
}
function mobilize(s,city){
  operate(s,{kind:'Move',body:{city,percent:80}},'caravan')
  for(let i=0;i<2;i++)moveTurn(s,world(s.map))
}
function war(s,on=true,enemy='GAU'){update(s,enemy,{war:on})}
function historical(e,probe,s){
  const t=e.trigger
  // Controlled epoch only, never a selectable 1096 start. No synthetic predecessor decisions.
  events.open(s)
  const year=e.id==='B23'?1048:Math.floor((t.years[0]+(t.years[1]??t.years[0]))/2)
  s.epoch=[year,t.month??(t.months?Number(t.months[0].slice(-2)):5),1]
  s.turn=1
  s.sky=forecast(s)
  const fields=s.civic.events.fields
  const conditions=t.all??(t.check?[t.check]:[])
  for(const q of conditions)fields[q.field]=q.value
  let city=s.civic.finance.seat
  if(e.id[0]==='D'&&t.historyOrDecision){
    const p=t.historyOrDecision
    if(s.civic.era.mode==='inherited'||!s.civic.era.background.includes(p))throw Error('缺失独立剧本前提 '+p)
    s.civic.events.history.push(p)
    if(e.id==='D01'||e.id==='D02')city='IBR02'
    if(e.id==='D02')operate(s,{kind:'Send',body:{source:city,target:'IBR09',quantity:1,cargo:'med'}},'caravan')
  }
  if(e.id==='B02'){
    s.civic.era.mode='inherited'
    shiftCoast(s,'reverse')
    s.civic.era.side='before'
  }
  if(e.id==='B22')s.civic.combat.pool.push(...['SIR','LAT'].map(actor=>({actor,city,unit:actor,captured:1})))
  if(e.id==='B20')city='MIN04'
  if(e.id==='D04')city='MIN04'
  if(['B23','D05','D06'].includes(e.id))city='BOL53'
  if(e.id==='B06')update(s,'VIC',{war:false,relation:65})
  if(e.id==='B03')fields.modulesDue=25
  if(e.id==='B08'){
    city='KZD51'
    s.civic.combat.pool.push(...['KZD','VIC'].map(actor=>({actor,city,unit:actor,captured:1})))
  }
  if(e.id==='B09'){
    city='URS07'
    s.epoch=[1096,11,1];s.turn=12;s.sky=forecast(s)
    industry(s,'URS01',8)
    if(!startAlert(s,{...fields},126))throw Error('核心警报开局失败')
  }
  if(e.id==='B10'){s.epoch=[1097,1,1];s.sky=forecast(s)}
  if(e.id==='B11')fields.delegates=['SIR']
  if(e.id==='B12'){city='COL02';s.civic.cities[city].plan=['REC02','REC09'];fields.energy=s.ledger.balances[city].energy}
  if(probe==='rule_false'){const q=conditions[0];fields[q.field]=q.value+(q.op==='<='?1:-1)}
  return {s,city}
}
export function later(e,probe,s){
  if(e.id[0]==='N')return nationScene(s,e,probe)
  if(e.id==='D11'){const result=contactOpening(s,probe);s.sky=forecast(s);return result}
  if(/^D(0[789]|10|12)$/.test(e.id))return regionalOpening(e,probe,s)
  if(e.id[0]==='D'&&Number(e.id.slice(1))<=6)return historical(e,probe,s)
  if(e.id[0]==='B'&&(Number(e.id.slice(1))<=12||Number(e.id.slice(1))>=19))return historical(e,probe,s)
  if(e.id.startsWith('B')&&Number(e.id.slice(1))<=18)return regionalOpening(e,probe,s)
  const [t,city]=scenes[e.id],on=probe!=='rule_false'
  s.turn=t
  s.sky=forecast(s)
  const c=s.civic.cities[city],f=s.civic.events.fields
  switch(e.id){
    case 'A31':
      war(s,on)
      industry(s,city,4)
      operate(s,{kind:'Send',body:{source:city,target:'V5',quantity:2}},'wagon')
      break
    case 'A32':
      if(on)mobilize(s,city)
      industry(s,city,2)
      s.weather.damage[city]={hull:45,facilities:100}
      break
    case 'A33':
      if(on)s.ledger.balances[city].food=0
      s.weather.damage[city]={facilities:60}
      break
    case 'A34':
      war(s,on)
      mobilize(s,city)
      industry(s,city,3)
      s.weather.damage[city]={hull:45,facilities:100}
      break
    case 'A35':
      if(on)s.ledger.balances[city].food=0
      c.plan=['REC01']
      break
    case 'A36':
      war(s,true,'VIC');war(s,on,'LEI')
      c.shortage=1000
      break
    case 'A37':case 'A38':
      if(!on){s.turn=e.id==='A37'?86:120;s.sky=forecast(s)}
      if(e.id==='A37')industry(s,city,4)
      break
    case 'A39':war(s,on);break
    case 'A40':
      if(on){
        const g=opponents(s).find(g=>g.actor==='LEI')
        g.at='G10';g.position=point(s,'G10')
      }else for(const g of opponents(s))g.position=[1,1]
      break
    case 'A41':war(s,on);industry(s,city,3);break
    case 'A42':
      if(!on)s.blocked=Object.keys(s.civic.cities)
      s.civic.combat.pool.push(...['VIC','GAU'].map(actor=>({actor,city,unit:actor,captured:2})))
      break
    case 'A43':case 'A47':war(s,on);break
    case 'A44':case 'A48':{
      if(!on&&e.id==='A48'){s.turn=155;s.sky=forecast(s)}
      const groups=opponents(s)
      for(const g of groups)g.position=[1,1]
      if(on&&e.id==='A44'){groups[0].at='G22';groups[0].position=point(s,'G22')}
      if(e.id==='A48')migration(s,{kind:'Migrate',body:{city,target:'G3',count:80}})
      break
    }
    case 'A45':
      if(on)damageTower(s,'T4')
      industry(s,city,2)
      break
    case 'A46':
      if(on){
        s.turn-=9
        migration(s,{kind:'Migrate',body:{city:'V6',target:'V1',count:101}})
        while(s.turn<t){transitPeople(s);s.turn++}
      }
      break
    case 'C01':
      c.plan=['REC01']
      build(s,{kind:'Build',body:{city,type:'DEPOT',target:{}}})
      if(!on)s.blocked=Object.keys(s.civic.cities)
      break
    case 'C02':
      if(on)damageTower(s,'T2')
      industry(s,city,6)
      break
    case 'C03':case 'C04':
      if(!on)s.blocked=Object.keys(s.civic.cities)
      break
    case 'C05':{
      if(!on){s.blocked=Object.keys(s.civic.cities);break}
      s.turn=134
      moveExhibit(s,{actor:'GAU',choice:'A44.A'},'G22','G21',1,'量床')
      while(s.turn<t){travel(s);s.turn++;s.sky=forecast(s)}
      const {shipmentId}=s.freight.shipments[0]
      operate(s,{kind:'Receive',body:{shipmentId}},'signed')
      s.ledger.balances[city].supply=24
      s.weather.damage[city]={facilities:55}
      break
    }
    case 'C06':
      if(on)migration(s,{kind:'Migrate',body:{city,target:'G3',count:100}})
      break
    case 'C07':
      if(!on)s.blocked=Object.keys(s.civic.cities)
      break
    case 'C08':
      for(const id of ['U7','U4','U9','U10']){
        if(!s.ledger.balances[id])continue
        s.ledger.balances[id].food=on?0:500
      }
      s.ledger.balances[city].ore=4
      if(!on)for(const b of Object.values(s.ledger.balances))if('food' in b)b.food=500
      break
    case 'C09':{
      const blocked=s.blocked
      s.blocked=Object.keys(s.civic.cities).filter(k=>k!=='L1')
      for(const turn of [13,14]){s.turn=turn;s.sky=forecast(s);supplyCheck(s,table.get('A04'))}
      events.order(s,{city:'L1',action:'decide',event:'A04',choice:'A04.A'},'A04-terms')
      s.blocked=on?blocked:Object.keys(s.civic.cities)
      s.turn=t;s.sky=forecast(s)
      break
    }
    case 'C10':
      if(!on)s.blocked=Object.keys(s.civic.cities)
      break
    case 'C11':
      industry(s,city,6)
      if(on)s.civic.network.gateRules=[{gate:'B3',choice:'controlled-limit',from:250,roads:['FR0006','FR0007'],limit:4}]
      break
    case 'C12':
      update(s,'VIC',{relation:65,war:false})
      if(!on)s.blocked=Object.keys(s.civic.cities)
      break
    default:throw Error('No setup '+e.id)
  }
  return {s,city}
}
