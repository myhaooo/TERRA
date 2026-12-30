import {controller} from './foreign.mjs'
import {observe,point} from './maneuver.mjs'

export function reportPosts(s,e){
  const reports=e.places.map(id=>{
    const actor=controller(s,id)
    if(actor===s.actors[0])observe(s,point(s,id))
    return {id,actor,turn:s.turn}
  })
  s.civic.maneuver.posts=reports
  return {evidence:{text:'军情核查 · '+reports.map(x=>x.id+(x.actor===s.actors[0]?' 仍受控':' 已易手')).join('、')}}
}
export function contractFailure(s,job,error){
  const {meta}=job
  let text
  if(meta.choice==='A31.A'&&controller(s,'B7')!==s.actors[0]){
    const refund=Math.max(0,job.at-s.turn)*250000
    s.civic.gov.industryCredit=(s.civic.gov.industryCredit??0)+refund
    text='普利茅斯易手，停止施工。退还剩余工时的一半，合计 '+refund/1e6+' 工业'
  }else if(meta.choice==='A35.A'&&error?.message.includes('工时不足')){
    const c=s.civic.cities[meta.city]
    c.factoryUntil=Math.max(c.factoryUntil??0,s.turn+3)
    s.civic.gov.goodwill=Math.max(-100,s.civic.gov.goodwill-1)
    text=c.id+' 轮班合同未履行，停工三回合，信誉减一。未扣工业'
  }else return false
  Object.assign(job,{cancelled:s.turn,evidence:{text}})
  return true
}
