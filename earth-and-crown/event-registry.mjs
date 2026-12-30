import operations from './content/v7/eventOps.json' with {type:'json'}
import {eventActor} from './foreign-events.mjs'
import {local} from './people.mjs'
import {conference} from './conference.mjs'

import {convoys} from './convoys.mjs'
import {mobilities} from './mobile-events.mjs'
import {gateActions} from './gate-events.mjs'
import {works} from './works-events.mjs'
import {fieldActions} from './field-events.mjs'
const handlers={...fieldActions,...works,...gateActions,...conference,...convoys,...mobilities}
export const hasOperation=key=>Object.hasOwn(handlers,key)
export function validateOperation(s,e,c,x){
  const spec=operations[x.key]
  const effects=e.choices.find(row=>row.id===c.id)?.effects.filter(t=>t.op==='command'&&t.key===x.key)
  const target=spec?.targets[c.id]?.[effects?.indexOf(x)]
  const valid=Array.isArray(x.args)&&spec?.signatures.some(types=>types.length===x.args.length&&
    types.every((kind,i)=>kind==='int'?Number.isSafeInteger(x.args[i]):kind==='string'&&typeof x.args[i]==='string'))
  if(!valid||!target||JSON.stringify(x.args)!==JSON.stringify(target))throw Error('参数或事件目标不符')
  if(s.map!==e.map||eventActor(s,e)!==s.actors[0]||s.civic.gov.nation!==s.actors[0]||!c.id.startsWith(e.id+'.'))
    throw Error('无事件决策权')
}
export function runOperation(s,e,meta,x){
  validateOperation(s,e,{id:meta.choice},x)
  const city=local(s,meta.city)
  if(s.civic.foreign.control[city.id]?.occupier)throw Error('所选城市受占领管制')
  const output=handlers[x.key](s,x.args,{...meta,city,actor:s.actors[0],e,key:x.key})
  const result=typeof output==='string'?{text:output}:output
  if(!result?.text)throw Error('缺少领域回执')
  const {shipments,...evidence}=result
  return {shipments,evidence:{key:x.key,choice:meta.choice,turn:s.turn,...evidence}}
}
