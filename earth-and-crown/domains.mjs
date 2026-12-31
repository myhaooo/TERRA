import {review} from './review.mjs'
import {crisis} from './crisis.mjs'
import {historic} from './history.mjs'
import {fieldTurn} from './field-events.mjs'
import {worksTurn} from './works-events.mjs'
import {conferenceTurn} from './conference.mjs'
import {local} from './people.mjs'
import {purchase} from './purchase.mjs'
import {council} from './council.mjs'
import {policy} from './policy.mjs'
import {focus} from './focus.mjs'
import {foreign} from './foreign.mjs'
import {bargain} from './bargain.mjs'
import {war} from './war.mjs'
import {forces} from './forces.mjs'
import {maneuver} from './maneuver.mjs'
import {combat} from './combat.mjs'
import {logistics} from './logistics.mjs'
import {aviation} from './aviation.mjs'
import {towers} from './towers.mjs'
import {officers} from './officers.mjs'
import {events} from './events.mjs'
import {fieldTasks} from './field-tasks.mjs'
import {ai} from './ai.mjs'
const domains={events,officers,towers,aviation,logistics,combat,maneuver,forces,war,bargain,foreign,focus,policy,council,purchase,historic,crisis,review,fieldTasks,ai}

export function initializeDomains(s){
  for(const domain of Object.values(domains))domain.open?.(s)
}
export function domainTurn(s){
  for(const domain of Object.values(domains))domain.turn?.(s)
}
export function monthlyDomains(s){
  if(s.turn%6===0)for(const domain of Object.values(domains))domain.month?.(s)
  for(const domain of Object.values(domains))domain.after?.(s)
  events.afterDiplomacy(s)
  conferenceTurn(s)
  worksTurn(s)
  fieldTurn(s)
}
export function domainView(s,city,mode,query={}){
  if(!Object.hasOwn(domains,mode))return
  local(s,city)
  return domains[mode].view(s,city,query)
}
export function domainOrder(s,{body},requestId){
  const {domain,action,city}=body
  if(!Object.hasOwn(domains,domain))throw Error('未知事务')
  local(s,city)
  if(!domains[domain].order)throw Error('只读事务')
  const result=domains[domain].order(s,body,requestId)
  if(!result)throw Error('无此操作')
  return {domain,action,city,...(typeof result==='string'?{status:result}:result)}
}
