import data from './content/v7/diplomacy.json' with {type:'json'}
import {relationIndex,relationKey} from './vendor/dot/government.mjs'
import atlas from './atlas.json' with {type:'json'}
export const relations=relationIndex(data.relations)
export const definitions=new Map(data.diplomacy.map(d=>[d.id,d]))
export const otherCountries=s=>atlas[s.map].countries.filter(t=>t.id!==s.actors[0]).map(({id,name})=>({id,name}))
export function relation(s,to,from=s.actors[0],turn=s.turn){
  const key=relationKey(s.map,from,to),f=s.civic.foreign
  const base=relations[key]
  if(!base)throw Error('非本剧本双边关系')
  const r={...base,...f?.changes[key]}
  const active=(f?.agreements??[]).filter(t=>t.key===key&&t.from<=turn&&turn<t.until&&!t.ended)
  const has=id=>active.some(t=>t.id===id)
  return {...r,key,active,embargo:r.embargo||has('BAN'),tariffBP:Math.max(0,r.tariffBP-(has('TRADE')?300:0)),
    militaryTransit:!r.war&&(r.militaryTransit||active.some(t=>t.id==='PASS'&&!t.cells)),nonattack:has('PACT')||has('PEACE')}
}
export function update(s,to,changes,from=s.actors[0]){
  const {key}=relation(s,to,from)
  const d=s.civic.foreign.changes
  d[key]={...d[key],...changes}
}
export function improve(s,to,delta){
  update(s,to,{relation:Math.max(-100,Math.min(100,relation(s,to).relation+delta))})
}
export function permits(s){
  return (s.civic.foreign?.agreements??[]).filter(a=>!a.ended&&['PASS','MED','TRADE','CIVIL'].includes(a.id))
    .flatMap(t=>{
      const purposes={PASS:['military','civil'],MED:['medical'],TRADE:['trade'],CIVIL:['civil']}
      return purposes[t.id].map(purpose=>({
        purpose,grantor:t.grantor??t.to,map:s.map,actor:t.beneficiary??s.actors[0],
        permitUntil:t.until-1,validFrom:t.from,...(t.cells?{cells:t.cells}:{})
      }))
    })
}
