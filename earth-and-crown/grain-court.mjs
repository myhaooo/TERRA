import {otherCountries,relation} from './relations.mjs'

const fighting=s=>otherCountries(s).some(t=>relation(s,t.id).war)
export function courtReview(s){
  const c=s.civic.finance.court
  if(!c)return
  const d=s.civic.events.decisions.A30
  if(!c.ruled&&s.turn>=c.due){
    const affected=c.sites.filter(id=>s.civic.cities[id]&&!s.blocked.includes(id)&&!s.civic.foreign.control[id]?.occupier)
    for(const id of affected){
      const town=s.civic.cities[id]
      town.trust=Math.min(100,town.trust+c.value)
    }
    c.ruled=s.turn
    c.result=affected.length?affected.join('、')+' 的征募信任已更新':'无受控城镇可执行判决'
    d?.evidence.push({text:'第 '+s.turn+' 回合 · '+c.result})
  }
  if(fighting(s)){c.war=true;return}
  if(c.war&&!c.peace){
    c.peace=s.turn
    d.evidence.push({text:'第 '+s.turn+' 回合 · 停战。'+(c.local?'按地方判例退还已签收的征粮':'中央按战时征收核销，免于退还')})
  }
}
// Only signed consignments count. No second inventory or automatic stock credit.
export function grainPurpose(s,{source,target,cargo}){
  const f=s.civic?.finance,c=f?.court
  if(!c||cargo!=='food')return
  if(c.sites.includes(source)&&target===f.seat){
    if(s.turn<c.due)throw Error('征粮复核中，第 '+c.due+' 回合恢复')
    if(!c.peace&&fighting(s))return '征粮'
  }
  if(c.peace&&c.local&&source===f.seat&&c.dues?.[target]>0)return '偿还征粮券'
}
export function signGrain(s,item){
  const c=s.civic.finance.court
  if(!c||item.receipt.receiver!==item.target)return
  const kind=c.freight?.[item.shipmentId]
  if(!kind)return
  const source=kind==='征粮'?item.source:item.target
  const dues=c.dues??={}
  const quantity=kind==='征粮'?item.quantity:-Math.min(item.quantity,dues[source]??0)
  if(!quantity)return
  dues[source]=(dues[source]??0)+quantity
  s.civic.events.decisions.A30.evidence.push({text:'第 '+s.turn+' 回合 · '+source+' '+kind+' '+Math.abs(quantity)+' 份已签收 · '+item.shipmentId})
}
