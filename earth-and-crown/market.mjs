import {marketPrice,foodRequirement} from './vendor/dot/economy.mjs'
import {goods} from './production.mjs'
import {residents} from './people.mjs'
import {reach} from './finance.mjs'
import inputs from './content/v7/production.json' with {type:'json'}

export function marketInputs(s,c,key){
  const stock=s.ledger.balances[c.id][key]??0
  const reserve=key==='food'?foodRequirement(c.population):key==='energy'&&s.sky.winter?Math.ceil(c.population/10000):0
  const planned=inputs.recipes.reduce((n,r)=>n+(c.plan?.includes(r.id)?(r.input[key]??0)*(c.buildings[r.facility]??0):0),0)
  const military=key==='supply'?Math.ceil(c.active/800):0
  const restock=Math.max(0,(c.targets?.[key]??0)-stock)
  const orders=(s.civic.projects??[]).filter(p=>p.city===c.id&&p.status==='待料').reduce((n,p)=>n+(p.need[key]??0),0)
  return {reserve,stock,planned,restock,military,orders,supply:Math.max(0,stock-reserve),demand:reserve+planned+military+restock+orders}
}
export function marketLink(s,c,key){
  const loads=s.freight.shipments.filter(m=>m.cargo===key&&(m.target===c.id||m.source===c.id)&&
    (!m.receipt||m.receipt.turn>s.turn-6)&&!m.trade)
  let flow=0,reserved=0,total=0
  if(loads.length){
    const connected=reach(s,c.id)
    for(const m of loads){
      const other=m.target===c.id?m.source:m.target
      reserved+=m.quantity
      if(!m.receipt||!connected.has(other))continue
      flow+=m.quantity
      total+=m.quantity*(s.civic.cities[other]?.prices?.[key]?.priceCents??goods[key].price*100)
    }
  }
  for(const order of s.civic.trades??[]){
    if(order.city!==c.id||order.good!==key||(order.closed&&order.closed<=s.turn-6)||['已取消','退回','全损'].includes(order.status))continue
    reserved+=order.quantity
    if(order.status==='已签收'&&!order.blocked){
      flow+=order.quantity;total+=order.quantity*order.unitPriceCents
    }
  }
  return {reserved,flow,marketCents:flow?Math.round(total/flow):0}
}
export function updatePrices(s){
  if(s.civic.priced===s.turn)return
  const next={}
  for(const c of residents(s)){
    const prices=next[c.id]={}
    for(const [key,g] of Object.entries(goods)){
      const baseCents=g.price*100,previousCents=c.prices?.[key]?.priceCents??baseCents
      const factors={...marketInputs(s,c,key),...marketLink(s,c,key)}
      prices[key]={...factors,previousCents,...marketPrice({baseCents,previousCents,...factors}),until:s.turn+6}
    }
  }
  for(const [id,prices] of Object.entries(next))s.civic.cities[id].prices=prices
  s.civic.priced=s.turn
}
export function marketView(s,c){
  return Object.entries(goods).map(([key,g])=>{
    const last=c.prices?.[key]
    const priceCents=last?.priceCents??g.price*100
    const current=marketInputs(s,c,key)
    return {key,priceCents,current,last,until:last?.until??6}
  })
}
