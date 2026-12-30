import sources from './content/v7/transit.json' with {type:'json'}

export function localRights(place){
  const {legal,admin,occupier}=place.rights
  const remit=sources.organizations[admin]??''
  return {
    legal,admin,occupier,
    tax:/财政|税权/.test(remit)?admin:legal,
    customs:/通关|封控/.test(remit)?admin:null
  }
}

// Sovereignty follows each hex. Local checks attach only to the actual site.
export function borderChecks(map,atlas,grid){
  const countries=new Set(atlas.countries.map(c=>c.id))
  const relations=sources.relations.filter(r=>r.map===map)
  const offices=new Map()
  for(const site of atlas.cities){
    const {customs,occupier}=localRights(site)
    const checks=[]
    if(customs)checks.push({party:customs,role:'地方边检',site:site.id})
    if(occupier)checks.push({party:occupier,role:'驻军管制',site:site.id})
    if(checks.length)offices.set(site.row*grid.width+site.col,checks)
  }
  const local=cell=>offices.get(cell.row*grid.width+cell.col)
  const stateCheck=new Map([...countries].map(party=>[party,{party,role:'过境',site:null}]))
  function requirements(cell){
    const checks=local(cell)??[]
    if(!cell.region)return checks
    return [stateCheck.get(cell.region),...checks]
  }
  return function policy(request,origin,destination){
    const {actor,turn,purpose,permits=[],cargo=[],withdrawing=false}=request
    if(!countries.has(actor)||!['military','medical','trade','civil'].includes(purpose)||
        !Number.isSafeInteger(turn)||turn<1)throw Error('通行申请无效')
    if(purpose==='medical'&&(!Array.isArray(cargo)||!cargo.length||
        cargo.some(item=>!['med','wounded'].includes(item))))throw Error('医疗许可限医疗物资及伤员')
    const bilateral=new Map()
    for(const r of relations){
      if(r.parties.includes(actor))bilateral.set(r.parties.find(p=>p!==actor),r)
    }
    const grants=permits.filter(p=>p.map===map&&p.actor===actor&&p.purpose===purpose&&
      Number.isSafeInteger(p.permitUntil)&&p.permitUntil>=1&&
      Number.isSafeInteger(p.validFrom??1)&&(p.validFrom??1)>=1&&(p.validFrom??1)<=turn)
    const decisions=new Map()
    // A corridor permission authorizes only its recorded hexes.
    const scoped=new Map(grants.filter(g=>g.cells).map(g=>[g,new Set(g.cells)]))
    const expired='许可已到期，仅准撤出'
    function decision(check,cell){
      if(!scoped.size&&decisions.has(check))return decisions.get(check)
      const {party,site}=check
      const treaty=bilateral.get(party)
      const applicable=grants.filter(g=>g.grantor===party&&(!g.site||g.site===site)&&
        (!g.cells||scoped.get(g).has(cell.col+','+cell.row)))
      let reason=null
      if(party!==actor&&!(purpose==='military'&&treaty?.militaryTransit&&!treaty.war)&&
          !applicable.some(g=>g.permitUntil>=turn)){
        reason=applicable.length?expired:treaty?.war?'交战中，缺少许可':'缺少许可'
      }
      decisions.set(check,reason)
      return reason
    }
    // An expired permit permits exit only from the territory already occupied.
    const exiting=new Set()
    if(withdrawing){
      for(const check of requirements(origin)){
        if(decision(check,origin)===expired&&!requirements(destination).includes(check))exiting.add(check)
      }
    }
    function blockers(cell,previous){
      const blocked=[]
      for(const check of requirements(cell)){
        const reason=decision(check,cell)
        if(!reason)continue
        if(exiting.has(check)&&requirements(previous).includes(check))continue
        blocked.push({...check,reason,col:cell.col,row:cell.row})
      }
      return blocked
    }
    function audit(path){
      const problems=new Map()
      let last=origin
      for(const point of path){
        const cell=grid.get(...point)
        for(const problem of blockers(cell,last)){
          const key=problem.party+'-'+problem.role
          if(!problems.has(key))problems.set(key,problem)
        }
        last=cell
      }
      return [...problems.values()]
    }
    return {audit,allow:(cell,previous=origin)=>!blockers(cell,previous).length}
  }
}
