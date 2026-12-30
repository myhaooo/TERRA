import data from './content/v7/supplies.json' with {type:'json'}
export const items=new Map(data.items.map(t=>[t.id,t]))
export const owned=o=>o.item && o.status==='已签收' && !o.consumed
export function installed(s,o){
  return owned(o)&&o.target&&!s.blocked.includes(o.location)&&(!o.expires||s.turn<o.expires)
}
export function equipped(s,key,target){
  const orders=s.civic?.trades
  if(!orders?.length)return 0
  let amount=0
  for(const o of orders){
    if(!installed(s,o)||target&&target!==o.target)continue
    const item=items.get(o.item)
    if(item.stat===key)amount+=item.amount
  }
  return amount
}
export function storedWeight(s,city){
  return s.civic?.trades?.filter(o=>owned(o)&&o.location===city&&!o.target).length??0
}
export function specialEffect(s,unit,key){
  const r=s.civic.research
  return unit==='SPEC_'+r.nation?r.special[key]??0:0
}
