import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {table} from './events.mjs'
import {auditCountry} from './country-audit.mjs'
import {context,branch,legacy,historyCheck} from './v8-evidence.mjs'
const [dir,card,filter]=process.argv.slice(2)
const version='v0.1.'+(Number(card.slice(1))-1)
const load=path=>JSON.parse(readFileSync(dir+'/'+path,'utf8'))
const save=(path,data)=>writeFileSync(dir+'/'+path,JSON.stringify(data,null,2))
const {cases,manifest_sha256}=load(card+'-full.json')
const results=[]
const samples={A31:'VIC-56',A32:'GAU-59',A37:'LEI-103',A43:'URS-115',A47:'URS-143',C01:'GAU-163',C07:'VIC-187',B09:'URS-12',B10:'KJE-13',B11:'LAT-85',B12:'COL-13',B13:'SAR-44',B14:'BOL-11',B15:'SIR-2',B16:'SAM-3',B17:'YEN-25',B18:'RIM-7',D07:'KJE-14',D08:'SAM-2',D09:'KZD-2',D10:'RIM-8',D12:'COL-14',NURS07:'URS-7',NKAZ01:'KAZ-10',NVIC01:'VIC-12',NVIC05:'VIC-42',NLEI01:'LEI-12',NYEN01:'YEN-10',NHIG01:'HIG-10',NKZD01:'KZD-10',NSIR01:'SIR-10',NLAT01:'LAT-10',NIBR01:'IBR-10',NRIM01:'RIM-10',NSAR01:'SAR-10',NMIN01:'MIN-10',NSIE01:'SIE-10',NBOL01:'BOL-10',NCOL01:'COL-10',NKJE01:'KJE-10',NSAM01:'SAM-10',NGAU01:'GAU-12'}
let bad=0
const national=cases.filter(r=>r.kind==='national')
if(national.length&&(!filter||filter==='country')){
  const actor=load(card+'-audit.json')[0].nation
  const record=auditCountry(actor,national)
  save(card+'-national.json',record)
  results.push(...record.results)
  console.log(actor,national.length,'country observations')
}
for(const row of load(card+'-audit.json')){
  const e=table.get(row.id)
  if(filter&&!filter.split(',').includes(e.id))continue
  try{
    const ctx=context(e,version)
    const outputs=Object.fromEntries(e.choices.map(c=>[c.id,branch(ctx,c)]))
    save(e.id+'.json',ctx.report)
    results.push(...legacy(ctx,cases.filter(x=>x.event_id===e.id),outputs))
    let msg=e.id+' fixture'
    if(row.reachabilityCategory==='PAST_HISTORICAL_RECORD_ONLY'){
      save(e.id+'-history.json',historyCheck(e,version))
      msg+=' + history'
    }
    if(samples[e.id]&&existsSync(dir+'/samples/'+samples[e.id]+'.json')){
      const normal=context(e,version,load('samples/'+samples[e.id]+'.json').journal)
      for(const c of e.choices)branch(normal,c)
      save(e.id+'-normal.json',normal.report)
      msg+=' + normal'
    }
    console.log(msg,'OK')
  }catch(err){console.log(e.id,'ERROR',err.message.slice(0,180),err.stack.split('\n').filter(l=>l.includes('file:')).slice(0,2).join(' '));bad++}
}
if(!filter&&!bad)save(card+'-trace.json',{trace_kind:'game_runtime',manifest_sha256,game_version:version,adapter_version:'V8.1',results})
process.exitCode=bad?1:0
