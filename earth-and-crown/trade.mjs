import {relation as bilateral} from './relations.mjs'
import inputs from './content/v7/production.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {tradeQuote} from './vendor/dot/economy.mjs'
import {transact} from './vendor/dot/ledger.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {goods,room} from './production.mjs'
import {cash} from './finance.mjs'
import {local} from './people.mjs'

const seller=id=>'@seller/'+id
const offers=s=>s.map===1096?inputs.trade.offers.filter(x=>x.buyer===s.actors[0]):[]
function relation(s,o){
  const base=inputs.relations.find(r=>r.map===s.map&&r.parties.includes(o.origin)&&r.parties.includes(s.actors[0]))
  if(!s.civic.foreign||!base)return base
  const r=bilateral(s,o.origin)
  return {...r,embargo:r.embargo||base.embargo}
}
const authorized=(s,o)=>{const r=relation(s,o);return !!r&&!r.embargo&&!r.war}
function permission(s,o){
  const permits=traffic(s.map,s.turn,s.sky,s.civic?.network).permits
  return {actor:s.actors[0],turn:s.turn,purpose:'trade',permits:[...permits,
    {map:s.map,actor:s.actors[0],purpose:'trade',grantor:o.origin,permitUntil:s.turn}]}
}
export function tradeAccess(s,item,segment,offset){
  const o=s.civic.trades.find(t=>t.id===item.trade)
  if(!o||(!item.returning&&!authorized(s,o)))return false
  const {policy,grid}=networkFor(s),path=segment.path.slice(offset)
  return !policy(permission(s,o),grid.get(...path[0]),grid.get(...path.at(-1))).audit(path).length
}
export function quote(s,city,o){
  const c=local(s,city)
  if(!o||!authorized(s,o))throw Error('禁运或缺少贸易协议')
  if(s.freight.moves[city])throw Error('接收站移动中')
  if(s.civic.trades.some(t=>t.offer===o.id&&!t.closed))throw Error('已有在办合同')
  const {good,quantity,origin}=o
  if(good==='food'&&s.civic.finance?.grainReview?.due>s.turn)throw Error('征粮复核中')
  const g=goods[good]
  const unitPriceCents=c.prices?.[good]?.priceCents??g.price*100
  if(unitPriceCents*10000>g.price*100*o.maxPriceBP)throw Error('超过合同限价')
  const candidates=atlas[s.map].cities.filter(t=>t.isCity&&t.legal===origin&&t.rights.admin===origin&&!t.rights.occupier)
  const site=networkFor(s).sites.get(city)
  const dist=t=>(t.col-site.col)**2+(t.row-site.row)**2
  const road=traffic(s.map,s.turn,s.sky,s.civic?.network)
  let chosen
  for(const t of candidates.sort((x,y)=>dist(x)-dist(y))){
    const stock=s.ledger.balances[seller(t.id)]??fields[s.map].info[t.id].storage
    if(stock[good]<quantity)continue
    const route=networkFor(s).net.plan(t.id,city,road.closures,permission(s,o))
    if(!route.ok||route.segments.some(r=>road.capacity(r)<g.weight))continue
    chosen={source:t.id,route};break
  }
  if(!chosen)throw Error('货源不足或缺少过境许可')
  const {source,route}=chosen
  const tariffBP=Math.min(3000,Math.max(0,relation(s,o).tariffBP+(s.civic.research?.effects.tariffBP??0)+(s.civic.gov?.modifiers.tariffBP??0)))
  const price=tradeQuote({quantity,unitPriceCents,weightPerUnit:g.weight,length:route.distance,tariffBP})
  const haulBP=s.civic.research?.effects.haulCostBP??0
  if(haulBP){
    price.haulCents=Math.round(price.haulCents*Math.max(5000,10000+haulBP)/10000)
    price.escrowCents=price.valueCents+price.haulCents+price.tariffCents
  }
  return {...price,unitPriceCents,source,city,quantity,good,offer:o.id,origin,route,until:Math.ceil(s.turn/o.recheck)*o.recheck}
}
function journal(s,id,actions){
  const r=transact(s.ledger,{id,actions})
  if(!r.accepted||r.replayed)throw Error(r.reason??'STALE')
  s.ledger=r.state
}
const line=o=>({account:seller(o.source),key:o.good,quantity:o.quantity,reservation:o.id})
function dispatch(s,o){
  if(!authorized(s,o)||s.turn>o.until)throw Error('报价过期或已禁运，请取消')
  const road=traffic(s.map,s.turn,s.sky,s.civic?.network)
  const cap=Math.floor(Math.min(12,...o.route.segments.map(r=>road.capacity(r)))/goods[o.good].weight)
  if(!cap||o.route.segments.some(r=>!tradeAccess(s,{trade:o.id},r,0)))throw Error('道路或通行许可失效')
  journal(s,o.id+'/send',[{...line(o),type:'consume',to:'@cargo'}])
  const list=s.freight.shipments,sequence=list.length+1
  for(let left=o.quantity;left>0;left-=cap){
    const quantity=Math.min(left,cap),shipmentId='S'+(list.length+1)
    list.push({shipmentId,trade:o.id,source:o.source,target:o.city,station:o.city,receiver:o.city,created:s.turn,
      segments:o.route.segments,distance:o.route.distance,pathIndex:0,totalTravel:0,weight:quantity*goods[o.good].weight,
      priority:0,cargo:o.good,batch:o.ids.length+1,sequence,quantity,mode:'road',address:'site',stage:'road',wait:'',status:'moving',receipt:null})
    o.ids.push(shipmentId)
  }
  o.status='在途'
}
function settle(s,o,items,returning){
  if(items.some(x=>x.status!=='arrived'))throw Error('尚未全数到站')
  if(!returning){
    if(!authorized(s,o))throw Error('制裁中，可退运')
    if(s.freight.moves[o.city]||room(s,local(s,o.city))<o.weight)throw Error('接收仓移动或容量不足')
  }
  const to=returning?seller(o.source):o.city
  journal(s,o.id+'/close',[{type:'transfer',account:'@cargo',key:o.good,quantity:o.quantity,to}])
  if(o.item&&!returning){
    s.ledger.balances['@item/'+o.id]={}
    journal(s,o.id+'/item',[{type:'transfer',account:o.city,key:'gear',quantity:1,to:'@item/'+o.id}])
    o.location=o.city
  }
  for(const m of items){
    m.status='received';m.receipt={turn:s.turn,quantity:m.quantity,receiver:to,id:o.id}
  }
  if(returning){
    cash(s,o.escrowCents,'退运退款 '+o.id,o.city)
    o.status='退回'
  }else{
    o.status='已签收'
    const fees={}
    let left=o.haulCents
    for(const [i,r] of o.route.segments.entries()){
      const fee=i===o.route.segments.length-1?left:Math.floor(o.haulCents*r.length/o.route.distance)
      const owner=r.through[0]??o.origin
      fees[owner]=(fees[owner]??0)+fee
      left-=fee
    }
    o.payout={seller:o.valueCents,tariff:o.tariffCents,fees}
    cash(s,o.tariffCents+(fees[s.actors[0]]??0),'进口关税及本地运费 '+o.id,o.city)
  }
  o.closed=s.turn
}
export function tradeLoss(s,id,guarantee=0){
  const o=s.civic.trades.find(t=>t.id===id)
  if(!o||o.closed||o.status!=='在途'||!Number.isSafeInteger(guarantee)||guarantee<0)return false
  const paid=Math.min(guarantee,s.civic.insurance??0,o.valueCents)
  const share=Math.floor((o.valueCents-paid)/2)
  const op={account:'@cargo',key:o.good,quantity:o.quantity,reservation:'loss/'+id}
  journal(s,id+'/loss',[{...op,type:'reserve'},{...op,type:'consume'}])
  s.civic.insurance=(s.civic.insurance??0)-paid
  cash(s,o.escrowCents-share,'损失退款 '+id,o.city)
  o.payout={seller:paid+share,insurance:paid,buyerLoss:share,sellerLoss:o.valueCents-paid-share}
  o.status='全损';o.closed=s.turn
  for(const item of s.freight.shipments.filter(x=>x.trade===id))item.status='lost'
  return true
}
export function tradeOrder(s,{kind,body}){
  const trades=s.civic.trades
  if(['Import','ShipImport'].includes(kind)&&s.civic.network?.tradeUntil>s.turn)throw Error('商队停运中')
  if(kind==='Import'){
    const q=quote(s,body.city,offers(s).find(x=>x.id===body.offer))
    return reserveImport(s,q,body)
  }
  return continueImport(s,kind,body)
}
export function reserveImport(s,q,body){
    const trades=s.civic.trades
    if(q.escrowCents!==body.amount||q.until!==body.until)throw Error('报价已变更')
    const id='I'+(trades.length+1),o={...q,id,ids:[],status:'已托管'}
    cash(s,-q.escrowCents,'贸易托管 '+id,q.city)
    s.ledger.balances[seller(q.source)]??={...fields[s.map].info[q.source].storage}
    journal(s,id+'/hold',[{...line(o),type:'reserve'}])
    trades.push(o)
    return {idTrade:id,status:'已托管 '+(q.escrowCents/100).toFixed(2),source:q.source,city:q.city}
}
export function continueImport(s,kind,body){
  const o=s.civic.trades.find(t=>t.id===body.id)
  if(!o||o.closed)throw Error('合同已关闭')
  local(s,o.city)
  const items=s.freight.shipments.filter(m=>m.trade===o.id)
  if(kind==='CancelImport'&&o.status==='已托管'){
    journal(s,o.id+'/cancel',[{...line(o),type:'release'}])
    cash(s,o.escrowCents,'取消托管 '+o.id,o.city)
    o.closed=s.turn;o.status='已取消'
  }else if(kind==='ShipImport'&&o.status==='已托管')dispatch(s,o)
  else if(kind==='ReturnImport'&&o.status==='在途'){
    for(const m of items){
      let length=m.pathIndex
      const back=[]
      for(const leg of m.segments){
        if(!length)break
        const n=Math.min(length,leg.length)
        back.unshift({...leg,from:leg.to,to:leg.from,path:leg.path.slice(0,n+1).reverse(),length:n})
        length-=n
      }
      m.segments=back;m.returning=true;m.distance=m.pathIndex;m.pathIndex=0
      m.status=m.distance?'moving':'arrived';m.wait=''
    }
    o.status='退运中'
  }else if(kind==='ReceiveImport'&&items.length)settle(s,o,items,o.status==='退运中')
  else throw Error('操作条件不符')
  return {status:o.status,idTrade:o.id,shipments:o.ids.slice()}
}
export function tradeView(s,city){
  const quotes=offers(s).map(o=>{
    try{
      const {route,...q}=quote(s,city,o)
      return {...q,distance:route.distance}
    }catch(e){return {offer:o.id,reason:e.message}}
  })
  const trades=s.civic.trades.filter(o=>!o.item).map(({route,...o})=>({...o,blocked:!authorized(s,o),
    loads:s.freight.shipments.filter(m=>m.trade===o.id).map(m=>({id:m.shipmentId,at:m.pathIndex,length:m.distance,wait:m.wait}))}))
  return {quotes,trades}
}
