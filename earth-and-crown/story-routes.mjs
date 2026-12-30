// QA paths. These use the same public orders as the browser and no field injection.
import {openCampaign,ordersFrom} from './warehouse.mjs'
import {startAlert} from './crisis.mjs'
const cache=new Map()
export function regionalOpening(e,probe,opening){
  const key=[e.id,probe,opening.gameId].join('/')
  if(cache.has(key))return structuredClone(cache.get(key))
  const w=ordersFrom(openCampaign,true)({map:1096,actor:e.nation,epoch:[1096,11,1],seed:1,name:'泰拉大陆'},opening.gameId)
  const on=probe!=='rule_false'
  function send(kind,body){
    const r=w.submit(w.operation(kind,body))
    if(!r.accepted)throw Error(kind+' '+r.reason)
  }
  const advance=t=>{while(w.view().turn<t)w.advance(w.view().turn+1)}
  const truck=(source,target,via)=>send('Send',{source,target,quantity:1,cargo:'med',...(via?{via}:{})})
  const plan=(city,lines)=>send('Produce',{city,lines})
  let city
  switch(e.id){
    case 'B13':
      city='SAR01'
      advance(43)
      truck(city,'SAR03')
      if(on)truck(city,'SAR04')
      advance(44)
      break
    case 'B14':
      city='BOL51'
      truck(city,'BOL53','BOL01')
      advance(on?11:4)
      break
    case 'B15':
      city='SIR01'
      truck(city,'SIR02',on?'SIR02':null)
      advance(2)
      break
    case 'B16':
      city='SAM51'
      advance(on?3:2)
      break
    case 'B17':
      city='YEN01'
      plan('YEN07',['REC01','REC04'])
      plan('YEN03',['REC04'])
      send('Build',{type:'STATION',city:'YEN07'})
      advance(13)
      send('Move',{city:'YEN03',station:'YEN07',percent:80})
      advance(on?25:24)
      break
    case 'B18':
      city='RIM54'
      send('Gather',{city,allocation:on?[10,10,80]:[80,10,10],clinic:false})
      advance(7)
      truck(city,'RIM06')
      break
    case 'D07':
      city='KJE01'
      advance(on?13:7)
      break
    case 'D08':
      city='SAM51'
      advance(on?2:1)
      break
    case 'D09':
      city='KZD51'
      for(const k of on?['KZD51','KZD53']:['KZD51'])send('Migrate',{city:k,target:'KZD52',count:100})
      truck(city,'KZD52')
      advance(2)
      break
    case 'D10':
      city='RIM54'
      for(const k of on?[city,'RIM14']:[city])send('Gather',{city:k,allocation:[10,10,80],clinic:false})
      advance(8)
      if(probe!=='before_load')send('Send',{source:'RIM01',target:'RIM06',quantity:2})
      break
    case 'D12':
      city='COL02'
      advance(12)
      plan(city,['REC02','REC09'])
      advance(13)
      send('National',{city,domain:'events',action:'decide',event:'B12',choice:'B12.A'})
      send('Gather',{city:'COL03',allocation:[40,30,30],clinic:on})
      advance(14)
      break
    default:throw Error(e.id)
  }
  const value={city,s:w.snapshot(),journal:JSON.parse(w.checkpoint())}
  cache.set(key,structuredClone(value))
  return value
}

// Paired-campaign QA. A YEN contact is accepted only from a moving URS core.
// The clock is created by the live rules. No B09 decision is copied or implied.
let contact
export function contactOpening(s,probe){
  if(!contact){
    const source=ordersFrom(openCampaign,true)({map:1096,actor:'URS',epoch:[1096,11,1],seed:1,name:'泰拉大陆'},'contact-URS')
    const submit=(kind,body)=>{
      const r=source.submit(source.operation(kind,body))
      if(!r.accepted)throw Error(r.reason)
    }
    for(const city of ['URS01','URS03','URS05'])submit('Produce',{city,lines:['REC01']})
    for(let t=2;t<=5;t++)source.advance(t)
    submit('National',{domain:'crisis',city:'URS07',action:'depart'})
    for(let t=6;t<=12;t++)source.advance(t)
    const u=source.snapshot(),m=u.freight.moves.URS07
    if(!source.view().crisis||!m?.halted||!u.receipts[m.orderId]?.receipt)throw Error('无有效接触回执')
    contact={journal:JSON.parse(source.checkpoint()),move:u.receipts[m.orderId].receipt,position:m.position,
      metrics:u.civic.events.fields,at:u.civic.crisis.clock.startOffsetHours,turn:u.turn}
  }
  s.turn=contact.turn
  s.civic.network.permits=[{purpose:'medical',grantor:'LGD',site:'YEN02',map:1096,actor:'YEN',validFrom:s.turn,permitUntil:s.turn}]
  if(!startAlert(s,contact.metrics,contact.at))throw Error('接触警报未获授权')
  s.civic.crisis.contact=structuredClone(contact)
  s.civic.events.history.push('B09')
  if(probe==='rule_false')s.civic.events.fields.crisisActive=0
  return {s,city:'YEN01'}
}
